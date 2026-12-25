using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class ApprovalServiceTests
{
    private static ApprovalService CreateService(Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
    {
        var leaveService = new LeaveService(ctx, user);
        return new ApprovalService(ctx, user, leaveService);
    }

    [Fact]
    public async Task ProfileUpdate_IsRoutedToHr_AndAppliedOnlyAfterApproval()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var employeeUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var employeeService = CreateService(ctx, employeeUser);
        var request = await employeeService.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "ProfileUpdate",
            Title: "Cập nhật số điện thoại và ngân hàng",
            Reason: "Tôi vừa đổi số điện thoại",
            ExtraFields: new Dictionary<string, string?>
            {
                ["phoneNumber"] = "0900000000",
                ["bankName"] = "Vietcombank",
                ["bankAccountNo"] = "123456789"
            },
            ConfirmProfilePayload: true));

        Assert.Equal("HR", request.Category);
        Assert.Single(request.Steps);
        Assert.Equal(1, request.Steps[0].ApproverId);
        Assert.Equal("Pending", request.Status);
        Assert.Equal("", ctx.Employees.Single(e => e.Id == 3).PhoneNumber ?? "");

        var hrService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 1, EmployeeId = 1, Role = "HR" });
        var approved = await hrService.ApproveAsync(request.Id, "Đã xác minh");

        Assert.Equal("Approved", approved.Status);
        var employee = ctx.Employees.Single(e => e.Id == 3);
        Assert.Equal("0900000000", employee.PhoneNumber);
        Assert.Equal("Vietcombank", employee.BankName);
        Assert.Equal("123456789", employee.BankAccountNo);
        Assert.Contains(ctx.EmployeeHistories, h => h.EmployeeId == 3 && h.EventType == "ProfileUpdated");
    }

    [Fact]
    public async Task ProfileUpdate_RejectsFieldsOutsideSelfServiceAllowlist()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var employeeUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var service = CreateService(ctx, employeeUser);
        await Assert.ThrowsAsync<AppException>(() => service.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "ProfileUpdate",
            Title: "Cập nhật hồ sơ",
            Reason: "Thử chỉnh lương",
            ExtraFields: new Dictionary<string, string?> { ["baseSalary"] = "99999999" },
            ConfirmProfilePayload: true)));
    }

    [Fact]
    public async Task CreateLeave_Under3Days_RoutesToDirectManagerOnly()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var service = CreateService(ctx, devUser);

        var created = await service.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Nghỉ phép 2 ngày",
            Reason: "Việc gia đình",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 12, 21),
            EndDate: new DateOnly(2026, 12, 22),
            TotalDays: 2m
        ));

        Assert.Single(created.Steps);
        Assert.Equal(2, created.Steps[0].ApproverId); // DirectManager (Emp 2)
        Assert.Equal("Pending", created.Steps[0].Status);
    }

    [Fact]
    public async Task CreateLeave_Over3Days_AutoRoutesStep1ManagerAndStep2HR()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var service = CreateService(ctx, devUser);

        var created = await service.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Nghỉ phép 4 ngày",
            Reason: "Du lịch",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 12, 22),
            EndDate: new DateOnly(2026, 12, 25),
            TotalDays: 4m
        ));

        Assert.Equal(2, created.Steps.Count);
        Assert.Equal(2, created.Steps[0].ApproverId); // Manager
        Assert.Equal("Pending", created.Steps[0].Status);
        Assert.Equal(1, created.Steps[1].ApproverId); // HR
        Assert.Equal("Waiting", created.Steps[1].Status);
    }

    [Fact]
    public async Task CreateOvertime_Over4Hours_AutoRoutesStep2HR()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var service = CreateService(ctx, devUser);

        var created = await service.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "OT",
            Title: "OT triển khai hệ thống",
            Reason: "Release",
            WorkDate: new DateOnly(2026, 12, 19),
            StartTime: "09:00",
            EndTime: "15:00",
            OtHours: 6m
        ));

        Assert.Equal(2, created.Steps.Count);
        Assert.Equal("HR", created.Steps[1].StepRole);
    }

    [Fact]
    public async Task CreateLeave_OverlappingDates_ThrowsAppException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var service = CreateService(ctx, devUser);

        await service.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Đơn 1",
            Reason: "Test",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 12, 20),
            EndDate: new DateOnly(2026, 12, 22),
            TotalDays: 3m
        ));

        await Assert.ThrowsAnyAsync<AppException>(() => service.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Đơn trùng",
            Reason: "Test",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 12, 21),
            EndDate: new DateOnly(2026, 12, 23),
            TotalDays: 3m
        )));
    }

    [Fact]
    public async Task Approve_SelfRequest_ThrowsForbiddenException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var service = CreateService(ctx, devUser);

        var created = await service.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "OT",
            Title: "OT 2h",
            Reason: "Fix bug",
            WorkDate: new DateOnly(2026, 12, 18),
            OtHours: 2m
        ));

        await Assert.ThrowsAsync<ForbiddenException>(() => service.ApproveAsync(created.Id, "Tự duyệt"));
    }

    [Fact]
    public async Task ApproveAndCancelLeave_UpdatesAndRefundsLeaveBalanceAndAttendance()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var devService = CreateService(ctx, devUser);

        var created = await devService.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Nghỉ 2 ngày",
            Reason: "Cá nhân",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 12, 21),
            EndDate: new DateOnly(2026, 12, 22),
            TotalDays: 2m
        ));

        var mgrUser = new FakeCurrentUserProvider { UserId = 2, EmployeeId = 2, Role = "Manager" };
        var mgrService = CreateService(ctx, mgrUser);
        var approved = await mgrService.ApproveAsync(created.Id, "Đồng ý");

        Assert.Equal("Approved", approved.Status);
        var balance = ctx.LeaveBalances.First(b => b.EmployeeId == 3 && b.LeaveTypeId == 1);
        Assert.Equal(2m, balance.UsedDays);
        Assert.Equal(0m, balance.PendingDays);
        Assert.Equal(2, ctx.AttendanceLogs.Count(a => a.EmployeeId == 3 && a.Status == "OnLeave"));

        // Cancel approved leave -> refunds UsedDays and removes OnLeave logs
        var cancelled = await devService.CancelAsync(created.Id, "Hoãn lịch");
        Assert.Equal("Cancelled", cancelled.Status);
        Assert.Equal(0m, balance.UsedDays);
        Assert.Equal(0, ctx.AttendanceLogs.Count(a => a.EmployeeId == 3 && a.Status == "OnLeave"));
    }

    [Fact]
    public async Task CancelApprovedLeave_LockedPayrollPeriod_ThrowsAppException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var devService = CreateService(ctx, devUser);

        var created = await devService.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Nghỉ 1 ngày",
            Reason: "Cá nhân",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 12, 10),
            EndDate: new DateOnly(2026, 12, 10),
            TotalDays: 1m
        ));

        var mgrService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 2, EmployeeId = 2, Role = "Manager" });
        await mgrService.ApproveAsync(created.Id, "OK");

        // Lock December 2026 payroll period
        ctx.PayrollPeriods.Add(new PayrollPeriod
        {
            PeriodCode = "PAY-2026-12",
            Year = 2026,
            Month = 12,
            StartDate = new DateOnly(2026, 12, 1),
            EndDate = new DateOnly(2026, 12, 31),
            Status = "Closed"
        });
        await ctx.SaveChangesAsync();

        await Assert.ThrowsAsync<AppException>(() => devService.CancelAsync(created.Id, "Muốn hủy sau khi chốt lương"));
    }

    [Theory]
    [InlineData(3_000_000, new[] { "DirectManager", "CB" })]
    [InlineData(12_000_000, new[] { "DirectManager", "CB", "HR" })]
    [InlineData(25_000_000, new[] { "DirectManager", "CB", "SuperAdmin" })]
    public async Task CreateFinanceRequest_RoutesByAmountThreshold(decimal amount, string[] expectedRoles)
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });

        var created = await devService.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Payment",
            Title: $"Thanh toán {amount:N0}",
            Reason: "Chi phí dự án",
            TotalAmount: amount,
            Items: new[] { new ExpenseLineItemDto("Hạng mục dự án", 1, amount, amount) }
        ));

        Assert.Equal("Finance", created.Category);
        Assert.Equal("Unpaid", created.PaymentStatus);
        Assert.Equal(expectedRoles, created.Steps.Select(s => s.StepRole).ToArray());
    }

    [Fact]
    public async Task ApproveFinanceRequest_AndMarkPaid_TransitionsPaymentStatus()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });
        var mgrService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 2, EmployeeId = 2, Role = "Manager" });
        var cbService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 4, EmployeeId = 4, Role = "CB", Permissions = new[] { QTNSHRM.Common.Permissions.PayrollManage } });

        var created = await devService.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Reimbursement",
            Title: "Hoàn ứng tiếp khách",
            Reason: "Tiếp khách hàng",
            Items: new[] { new ExpenseLineItemDto("Ăn trưa", 2, 1_500_000m, 3_000_000m) },
            Attachments: new[] { new AttachmentItemDto("receipt.png", "/uploads/receipt.png", 1024, "image/png") }
        ));

        Assert.Equal(3_000_000m, created.TotalAmount);
        Assert.Equal("Unpaid", created.PaymentStatus);

        await mgrService.ApproveAsync(created.Id, "Duyệt");
        var approved = await cbService.ApproveAsync(created.Id, "Hợp lệ");

        Assert.Equal("Approved", approved.Status);
        Assert.Equal("Unpaid", approved.PaymentStatus);

        await Assert.ThrowsAsync<QTNSHRM.Common.ForbiddenException>(() => cbService.MarkPaidAsync(created.Id, new MarkPaidRequest(null, null)));
        var accountant = CreateService(ctx, new FakeCurrentUserProvider { UserId = 1, EmployeeId = 1, Role = "Accountant" });
        var paid = await accountant.MarkPaidAsync(created.Id, new MarkPaidRequest("/uploads/unc.png", "FT26349001"));
        Assert.Equal("Paid", paid.PaymentStatus);
        Assert.Equal("/uploads/unc.png", paid.PaymentProofUrl);
        Assert.NotNull(paid.PaidAt);
    }

    [Fact]
    public async Task RemindOverdueApprovals_CreatesNotificationForPendingApproverOnce()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var request = new ApprovalRequest
        {
            RequestCode = "REQ-OVERDUE-001",
            RequesterId = 3,
            RequestType = "General",
            Category = "Admin",
            Title = "Đơn chờ duyệt quá hạn",
            PayloadJson = "{}",
            Status = "Pending",
            SubmittedAt = DateTime.UtcNow.AddHours(-30),
            CreatedAt = DateTime.UtcNow.AddHours(-30)
        };
        request.Steps.Add(new ApprovalStep
        {
            StepOrder = 1,
            ApproverId = 2,
            StepRole = "DirectManager",
            Status = "Pending",
            CreatedAt = DateTime.UtcNow.AddHours(-30)
        });
        ctx.ApprovalRequests.Add(request);
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });
        var first = await service.RemindOverdueApprovalsAsync();
        var second = await service.RemindOverdueApprovalsAsync();

        Assert.Equal(1, first);
        Assert.Equal(0, second);
        var reminder = Assert.Single(ctx.Notifications.Where(n => n.Type == "ApprovalReminder"));
        Assert.Equal(2, reminder.UserId);
        Assert.Equal(request.Id, reminder.ReferenceId);
        Assert.Contains("/approvals?requestId=", reminder.ActionUrl);
    }
}
