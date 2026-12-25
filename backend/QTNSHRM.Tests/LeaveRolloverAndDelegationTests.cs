using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class LeaveRolloverAndDelegationTests
{
    private static readonly int Year = VietnamTimeHelper.Now().Year;
    private static readonly FakeCurrentUserProvider Hr = new() { UserId = 1, EmployeeId = 1, Role = "HR" };

    private static async Task SetSourceAsync(QTNSHRM.Context.QTNSHRMDbContext ctx, decimal total, decimal used)
    {
        await ctx.LeaveBalances.Where(b => b.LeaveTypeId == 1).ToListAsync().ContinueWith(t => ctx.LeaveBalances.RemoveRange(t.Result));
        await ctx.SaveChangesAsync();
        ctx.LeaveBalances.Add(new LeaveBalance { EmployeeId = 3, LeaveTypeId = 1, Year = Year, TotalDays = total, UsedDays = used });
        var emp = await ctx.Employees.FindAsync(3);
        emp!.Status = "Official";
        emp.HireDate = new DateOnly(Year - 1, 6, 1);
        await ctx.SaveChangesAsync();
    }

    [Fact]
    public async Task Rollover_OpensEveryLeaveType_CapsCarry_AndIsRepeatable()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SetSourceAsync(ctx, 12m, 2m);
        var svc = new LeaveService(ctx, Hr, new FixedRules(new() { LeaveCarryOverMode = "Limited", MaxLeaveCarryOverDays = 5m, CarryOverExpiry = "Date" }));

        var row = (await svc.PreviewRolloverAsync(Year, Year + 1)).Rows.Single(r => r.EmployeeId == 3);
        Assert.Equal((10m, 5m, 5m, 12m, false), (row.UnusedDays, row.CarryDays, row.LostDays, row.NewQuotaDays, row.AlreadyOpened));

        await svc.RolloverLeaveBalancesAsync(Year, Year + 1);
        var opened = await ctx.LeaveBalances.Where(b => b.EmployeeId == 3 && b.Year == Year + 1).ToListAsync();
        Assert.Equal(await ctx.LeaveTypes.CountAsync(t => t.IsActive), opened.Count);
        var annual = opened.Single(b => b.LeaveTypeId == 1);
        Assert.Equal((12m, 5m), (annual.TotalDays, annual.CarriedOverDays));
        Assert.Equal(new DateOnly(Year + 1, 3, 31), annual.CarriedOverExpireDate);

        // Năm mới đã dùng 1 ngày và nhân sự nâng định mức; năm cũ phát sinh thêm 7 ngày nghỉ rồi chạy lại.
        annual.UsedDays = 1m;
        annual.TotalDays = 15m;
        (await ctx.LeaveBalances.SingleAsync(b => b.EmployeeId == 3 && b.LeaveTypeId == 1 && b.Year == Year)).UsedDays = 9m;
        await ctx.SaveChangesAsync();
        await svc.RolloverLeaveBalancesAsync(Year, Year + 1);
        await svc.RolloverLeaveBalancesAsync(Year, Year + 1);

        annual = await ctx.LeaveBalances.SingleAsync(b => b.EmployeeId == 3 && b.LeaveTypeId == 1 && b.Year == Year + 1);
        Assert.Equal((15m, 1m, 3m), (annual.TotalDays, annual.UsedDays, annual.CarriedOverDays));
        var ledger = await ctx.LeaveLedgers.Where(l => l.EmployeeId == 3 && l.TransactionType == "CarryOver").ToListAsync();
        Assert.Equal(new[] { 5m, -2m }, ledger.OrderBy(l => l.Id).Select(l => l.DeltaDays));
    }

    [Theory]
    [InlineData(5, 1, 1, 13)]   // tròn 5 năm vào 01/01
    [InlineData(5, 1, 2, 12)]   // thiếu 1 ngày
    [InlineData(10, 1, 1, 14)]
    public async Task Rollover_AddsSeniorityDays(int yearsBefore, int month, int day, int expected)
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SetSourceAsync(ctx, 12m, 0m);
        (await ctx.Employees.FindAsync(3))!.HireDate = new DateOnly(Year + 1 - yearsBefore, month, day);
        await ctx.SaveChangesAsync();
        var row = (await new LeaveService(ctx, Hr).PreviewRolloverAsync(Year, Year + 1)).Rows.Single(r => r.EmployeeId == 3);
        Assert.Equal(expected, row.NewQuotaDays);
    }

    [Fact]
    public async Task Rollover_ProbationGetsNoAnnualQuota_ResignedIsSkipped_AndFarYearRejected()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SetSourceAsync(ctx, 0m, 0m);
        var emp = (await ctx.Employees.FindAsync(3))!;
        emp.Status = "Probation";
        await ctx.SaveChangesAsync();
        var svc = new LeaveService(ctx, Hr);
        Assert.Equal(0m, (await svc.PreviewRolloverAsync(Year, Year + 1)).Rows.Single(r => r.EmployeeId == 3).NewQuotaDays);
        emp.Status = "Resigned";
        await ctx.SaveChangesAsync();
        Assert.DoesNotContain((await svc.PreviewRolloverAsync(Year, Year + 1)).Rows, r => r.EmployeeId == 3);
        await Assert.ThrowsAsync<AppException>(() => svc.PreviewRolloverAsync(Year + 5, Year + 6));
    }

    [Fact]
    public async Task Balance_ExposesFullYearQuota_SoAdjustingDoesNotSaveAccruedNumber()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SetSourceAsync(ctx, 12m, 0m);
        var b = (await new LeaveService(ctx, Hr).GetBalancesAsync(3, Year)).Single(x => x.LeaveTypeCode == "ANNUAL");
        Assert.Equal(12m, b.AnnualQuotaDays);
    }

    [Fact]
    public async Task Delegation_RejectsOverlapAndPast_AllowsAfterCancel()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var me = new FakeCurrentUserProvider { UserId = 2, EmployeeId = 2, Role = "Manager" };
        var svc = new ApprovalService(ctx, me, new LeaveService(ctx, me));

        var made = await svc.CreateDelegationAsync(new UpsertDelegationRequest(3, today, today.AddDays(3)));
        await Assert.ThrowsAsync<AppException>(() => svc.CreateDelegationAsync(new UpsertDelegationRequest(1, today.AddDays(3), today.AddDays(9))));
        await Assert.ThrowsAsync<AppException>(() => svc.CreateDelegationAsync(new UpsertDelegationRequest(3, today.AddDays(-9), today.AddDays(-1))));
        await svc.DeleteDelegationAsync(made.Id);
        await svc.CreateDelegationAsync(new UpsertDelegationRequest(1, today.AddDays(3), today.AddDays(9)));
        Assert.Single(await svc.GetMyDelegationsAsync());
    }

    [Fact]
    public async Task EmployeeSort_BySalary_IsIgnoredForPeopleWhoCannotSeeSalaries()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var i = 0;
        foreach (var e in await ctx.Employees.OrderBy(e => e.EmployeeCode).ToListAsync()) e.BaseSalary = 90_000_000m - 1_000_000m * i++;
        await ctx.SaveChangesAsync();

        var byHr = await new EmployeeService(ctx, Hr).GetPagedAsync(1, 50, null, null, null, sortBy: "baseSalary");
        Assert.Equal(byHr.Items.OrderBy(x => x.BaseSalary).Select(x => x.Id), byHr.Items.Select(x => x.Id));
        var mgr = new FakeCurrentUserProvider { UserId = 2, EmployeeId = 2, Role = "Manager", DataScope = "All" };
        var byMgr = await new EmployeeService(ctx, mgr).GetPagedAsync(1, 50, null, null, null, sortBy: "baseSalary");
        Assert.Equal(byMgr.Items.OrderBy(x => x.EmployeeCode).Select(x => x.Id), byMgr.Items.Select(x => x.Id));
    }

    [Fact]
    public async Task Calendar_HidesLeaveTypeAndPendingRequests_FromColleagues()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        foreach (var e in await ctx.Employees.ToListAsync()) { e.DepartmentId = 1; e.ManagerId = e.Id == 3 ? 2 : null; e.Status = "Official"; }
        foreach (var d in await ctx.Departments.ToListAsync()) d.ManagerId = null;
        ApprovalRequest Leave(string code, string status, string start, string end) => new()
        {
            RequestCode = code, RequesterId = 3, RequestType = "Leave", Category = "Attendance", Title = "Nghỉ", Status = status, SubmittedAt = new DateTime(2026, 5, 1),
            PayloadJson = $"{{\"leaveTypeId\":1,\"startDate\":\"{start}\",\"endDate\":\"{end}\",\"session\":\"FullDay\"}}"
        };
        ctx.ApprovalRequests.AddRange(Leave("A", "Approved", "2026-05-30", "2026-06-02"), Leave("B", "Pending", "2026-06-10", "2026-06-10"), Leave("C", "Approved", "2026-07-01", "2026-07-01"));
        await ctx.SaveChangesAsync();

        async Task<IReadOnlyList<LeaveCalendarItemDto>> As(int id, string role) => await new LeaveService(ctx,
            new FakeCurrentUserProvider { UserId = id, EmployeeId = id, Role = role }).GetCalendarAsync(6, 2026);

        var colleague = Assert.Single(await As(1, "Employee"));
        Assert.Null(colleague.LeaveTypeName);
        var manager = await As(2, "Employee");
        Assert.Equal(2, manager.Count);
        Assert.All(manager, i => Assert.Equal("Phép năm", i.LeaveTypeName));
        Assert.Equal(2, (await As(3, "Employee")).Count);
    }

    [Fact]
    public void Normalize_StripsVietnameseMarks() => Assert.Equal("dang hoang nam", TextSearch.Normalize(" Đặng Hoàng NAM "));

    [Fact]
    public async Task ImageUpload_ChecksContent_AndReadsOnlyFromUploadFolder()
    {
        var root = Path.Combine(Path.GetTempPath(), "qtns-img-" + Guid.NewGuid().ToString("N"));
        try
        {
            static Microsoft.AspNetCore.Http.FormFile File(byte[] b) => new(new MemoryStream(b), 0, b.Length, "file", "anh.png");
            var png = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2 };
            var url = await ImageFiles.SaveAsync(File(png), root);
            Assert.StartsWith("/uploads/images/", url);
            Assert.Equal(png, ImageFiles.TryRead(url, root));
            Assert.Equal(png, ImageFiles.TryRead("data:image/png;base64," + Convert.ToBase64String(png), root));

            await Assert.ThrowsAsync<AppException>(() => ImageFiles.SaveAsync(File("<script>alert(1)</script>"u8.ToArray()), root));
            await Assert.ThrowsAsync<AppException>(() => ImageFiles.SaveAsync(File(new byte[ImageFiles.MaxBytes + 1]), root));
            await System.IO.File.WriteAllBytesAsync(Path.Combine(root, "secret.png"), png);
            Assert.Null(ImageFiles.TryRead("/uploads/images/../../secret.png", root));
            Assert.Null(ImageFiles.TryRead("http://localhost/a.png", root));
        }
        finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }

    [Theory]
    [InlineData("@Minh Thư tạo giúp đơn nghỉ", true)]
    [InlineData("nhờ @minh thư.", true)]
    [InlineData("@Bot xem giúp", true)]
    [InlineData("@Minh Thương ơi", false)]
    [InlineData("@Botany", false)]
    [InlineData("Minh Thư nghỉ hôm nay", false)]
    public void Bot_IsMentioned_ByConfiguredName(string content, bool expected)
        => Assert.Equal(expected, AiBot.IsMentioned(content, "Minh Thư"));

    [Fact]
    public void Bot_NameIsValidated()
    {
        Assert.Equal("Trợ lý AI", AiBot.Validate("  "));
        Assert.Equal("Minh Thư", AiBot.Validate(" Minh   Thư "));
        foreach (var bad in new[] { "A", "@Bot", "<b>x</b>", new string('a', 31) })
            Assert.Throws<AppException>(() => AiBot.Validate(bad));
    }

    private sealed class FixedRules(AttendanceRulesSettings rules) : ISystemSettingService
    {
        public AttendanceRulesSettings Rules { get; set; } = rules;
        public Task<T> GetAsync<T>(string key, CancellationToken ct = default) where T : class, new() => Task.FromResult(Rules as T ?? new T());
        public Task<CompanySmtpSettings> GetSmtpDecryptedAsync(CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<SystemSettingItemDto>> GetAllMaskedAsync(CancellationToken ct = default) => throw new NotSupportedException();
        public Task<PublicSystemSettingsDto> GetPublicAsync(CancellationToken ct = default) => throw new NotSupportedException();
        public Task<SystemSettingItemDto> UpdateAsync(string key, System.Text.Json.JsonElement value, int? userId, CancellationToken ct = default) => throw new NotSupportedException();
    }

    [Fact]
    public async Task Rollover_Default_CarriesEverything_WithoutExpiry_AndFollowsChangedRules()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SetSourceAsync(ctx, 12m, 2m);
        var rules = new FixedRules(new());
        var svc = new LeaveService(ctx, Hr, rules);
        await svc.RolloverLeaveBalancesAsync(Year, Year + 1);
        var opened = await ctx.LeaveBalances.SingleAsync(b => b.EmployeeId == 3 && b.LeaveTypeId == 1 && b.Year == Year + 1);
        Assert.Equal((10m, (DateOnly?)null), (opened.CarriedOverDays, opened.CarriedOverExpireDate));

        // Chỉ đổi hạn dùng rồi chạy lại: hạn mới phải được áp dụng dù số ngày không đổi.
        rules.Rules = new() { CarryOverExpiry = "Date", CarryOverExpireMonthDay = "06-30" };
        await svc.RolloverLeaveBalancesAsync(Year, Year + 1);
        Assert.Equal((10m, (DateOnly?)new DateOnly(Year + 1, 6, 30)), (opened.CarriedOverDays, opened.CarriedOverExpireDate));

        rules.Rules = new() { LeaveCarryOverMode = "None" };
        Assert.Equal(0m, (await svc.PreviewRolloverAsync(Year, Year + 1)).Rows.Single(r => r.EmployeeId == 3).CarryDays);
    }

    [Theory]
    [InlineData(10, 12)]  // còn 10 ngày cũ + 12 - 10 đã nghỉ
    [InlineData(30, 24)]  // không gộp quá 3 năm: hai năm trước cộng năm mới
    public async Task Rollover_KeepsOlderCarry_UpToThreeYears(int carried, int expected)
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SetSourceAsync(ctx, 12m, carried == 10 ? 10m : 0m);
        (await ctx.Employees.FindAsync(3))!.HireDate = new DateOnly(Year - 4, 1, 1);
        (await ctx.LeaveBalances.SingleAsync(b => b.EmployeeId == 3 && b.LeaveTypeId == 1 && b.Year == Year)).CarriedOverDays = carried;
        await ctx.SaveChangesAsync();
        Assert.Equal(expected, (await new LeaveService(ctx, Hr).PreviewRolloverAsync(Year, Year + 1)).Rows.Single(r => r.EmployeeId == 3).CarryDays);
    }

    [Fact]
    public async Task ExpiredCarry_AlreadyTaken_IsNotDeductedFromNewYearLeave()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SetSourceAsync(ctx, 12m, 6m);
        var b = await ctx.LeaveBalances.SingleAsync(x => x.EmployeeId == 3 && x.LeaveTypeId == 1 && x.Year == Year);
        b.CarriedOverDays = 5m;
        b.CarriedOverExpireDate = new DateOnly(Year, 3, 31);
        foreach (var (from, to, days) in new[] { ("03-02", "03-05", 4), ("04-06", "04-07", 2) })
            ctx.ApprovalRequests.Add(new ApprovalRequest
            {
                RequestCode = $"T{from}", RequestType = "Leave", RequesterId = 3, Title = "Nghỉ", Status = "Approved", SubmittedAt = DateTime.UtcNow,
                PayloadJson = $"{{\"leaveTypeId\":1,\"totalDays\":{days},\"startDate\":\"{Year}-{from}\",\"endDate\":\"{Year}-{to}\"}}"
            });
        await ctx.SaveChangesAsync();
        var svc = new LeaveService(ctx, Hr);

        // 4 ngày cũ đã nghỉ trước hạn, 1 ngày cũ hết hạn, năm nay chỉ mất 2 ngày.
        Assert.Equal(12m + 4m - 6m, (await svc.ValidateBalanceAsync(3, 1, 1m, Year, new DateOnly(Year, 12, 1), new DateOnly(Year, 12, 1))).RemainingDays);
        // Ngày nghỉ sau hạn không được dùng phép cũ, dù nộp đơn lúc nào.
        Assert.Equal(4m + 4m - 6m, (await svc.ValidateBalanceAsync(3, 1, 1m, Year, new DateOnly(Year, 4, 20), new DateOnly(Year, 4, 20))).RemainingDays);
        Assert.Equal(3m + 5m - 6m, (await svc.ValidateBalanceAsync(3, 1, 1m, Year, new DateOnly(Year, 3, 30), new DateOnly(Year, 3, 30))).RemainingDays);
    }

    [Fact]
    public void MonthsWorked_CountsHireMonth_WhenHalfOfWorkingDaysAreWorked()
    {
        Assert.Equal(12, LeaveMath.MonthsWorked(new DateOnly(2020, 5, 5), 2026, 12));
        Assert.Equal(7, LeaveMath.MonthsWorked(new DateOnly(2026, 6, 16), 2026, 12));  // 11/22 ngày công
        Assert.Equal(6, LeaveMath.MonthsWorked(new DateOnly(2026, 6, 17), 2026, 12));
        Assert.Equal(0, LeaveMath.MonthsWorked(new DateOnly(2027, 1, 1), 2026, 12));
        Assert.Equal(7m, LeaveMath.Accrued(12m, new DateOnly(2026, 6, 16), 2026, 12));
    }
}
