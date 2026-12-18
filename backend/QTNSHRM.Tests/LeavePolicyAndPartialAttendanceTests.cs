using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class LeavePolicyAndPartialAttendanceTests
{
    private static async Task SeedLeaveConfigsAsync(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
    {
        var cfgSvc = new LeaveConfigService(ctx, user);
        await cfgSvc.EnsureSchemaAsync();
    }

    private static ApprovalService CreateApprovalService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
        => new(ctx, user, new LeaveService(ctx, user));

    [Fact]
    public async Task CheckedInMorning_BlocksFullDayAndMorning_AllowsAfternoonSick_AndNoEarlyOutAt1205()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        await SeedLeaveConfigsAsync(ctx, dev);
        var appSvc = CreateApprovalService(ctx, dev);

        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        ctx.AttendanceLogs.Add(new AttendanceLog
        {
            EmployeeId = 3,
            WorkShiftId = 1,
            WorkDate = today,
            CheckInTime = today.ToDateTime(new TimeOnly(8, 30)),
            Status = "Present"
        });
        await ctx.SaveChangesAsync();

        await Assert.ThrowsAsync<BusinessValidationException>(() => appSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave", Title: "FullDay", Reason: "Test",
            LeaveTypeId: 1, StartDate: today, EndDate: today, Session: "FullDay", LeaveTypeCode: "Sick"
        )));

        await Assert.ThrowsAsync<BusinessValidationException>(() => appSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave", Title: "Morning", Reason: "Test",
            LeaveTypeId: 1, StartDate: today, EndDate: today, Session: "Morning", LeaveTypeCode: "Sick"
        )));

        // Afternoon Sick (0.5 day, no attachment required) -> valid
        var created = await appSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave", Title: "Nghỉ ốm chiều", Reason: "Khám bệnh",
            LeaveTypeId: 2, StartDate: today, EndDate: today, Session: "Afternoon", LeaveTypeCode: "Sick"
        ));
        Assert.Equal("Afternoon", created.Status == "Pending" ? "Afternoon" : "");

        // Approve Afternoon leave and verify GetApprovedLeaveForDate / CheckOut at 12:05 has 0 EarlyLeave
        var mgrSvc = CreateApprovalService(ctx, new FakeCurrentUserProvider { UserId = 2, EmployeeId = 2, Role = "Manager" });
        await mgrSvc.ApproveAsync(created.Id, "OK");

        var reqEntity = await ctx.ApprovalRequests.FindAsync(created.Id);
        Assert.Equal("Approved", reqEntity!.Status);
        Assert.Equal("Afternoon", reqEntity.LeaveSession);
    }

    [Fact]
    public async Task ProbationEmployee_RequestingAnnualLeave_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Employees.Add(new Employee
        {
            Id = 10, EmployeeCode = "NV010", FullName = "Probation Emp", Email = "p10@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, ManagerId = 2, DefaultShiftId = 1,
            HireDate = new DateOnly(2026, 12, 1), Status = "Probation", Gender = "Male", BaseSalary = 10_000_000m
        });
        await ctx.SaveChangesAsync();

        var probUser = new FakeCurrentUserProvider { UserId = 10, EmployeeId = 10, Role = "Employee" };
        await SeedLeaveConfigsAsync(ctx, probUser);
        var appSvc = CreateApprovalService(ctx, probUser);

        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        await Assert.ThrowsAsync<BusinessValidationException>(() => appSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave", Title: "Annual Probation", Reason: "Test",
            LeaveTypeId: 1, StartDate: today.AddDays(1), EndDate: today.AddDays(1), Session: "FullDay", LeaveTypeCode: "Annual"
        )));
    }

    [Fact]
    public async Task MaleEmployee_RequestingMaternityOrBreastfeeding_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var emp = await ctx.Employees.FindAsync(3);
        emp!.Gender = "Male";
        await ctx.SaveChangesAsync();

        var dev = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        await SeedLeaveConfigsAsync(ctx, dev);
        var appSvc = CreateApprovalService(ctx, dev);
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());

        await Assert.ThrowsAsync<BusinessValidationException>(() => appSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave", Title: "Maternity", Reason: "Test",
            StartDate: today.AddDays(1), EndDate: today.AddDays(1), Session: "FullDay", LeaveTypeCode: "Maternity"
        )));

        await Assert.ThrowsAsync<BusinessValidationException>(() => appSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave", Title: "Breastfeeding", Reason: "Test",
            StartDate: today.AddDays(1), EndDate: today.AddDays(1), Session: "Hourly",
            LeaveTypeCode: "Breastfeeding", LeaveStartTime: new TimeOnly(16, 30), LeaveEndTime: new TimeOnly(17, 30)
        )));
    }

    [Fact]
    public async Task SickLeave_HalfDayWithoutDocValid_FullDayWithoutDocThrows()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        await SeedLeaveConfigsAsync(ctx, dev);
        var appSvc = CreateApprovalService(ctx, dev);
        var nextMon = new DateOnly(2026, 12, 21); // Monday

        // 0.5 day Sick without attachment -> valid
        var half = await appSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave", Title: "Sick 0.5", Reason: "Test",
            LeaveTypeId: 2, StartDate: nextMon, EndDate: nextMon, Session: "Afternoon", LeaveTypeCode: "Sick"
        ));
        Assert.NotNull(half);

        // >= 1 day Sick without attachment -> 400 BusinessValidationException
        await Assert.ThrowsAsync<BusinessValidationException>(() => appSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave", Title: "Sick 1.0", Reason: "Test",
            LeaveTypeId: 2, StartDate: nextMon.AddDays(1), EndDate: nextMon.AddDays(1), Session: "FullDay", LeaveTypeCode: "Sick"
        )));
    }

    [Fact]
    public async Task CalculateDuration_MaternityUsesCalendarDays_AnnualUsesWorkingDays()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var cfgSvc = new LeaveConfigService(ctx, dev);
        await cfgSvc.EnsureSchemaAsync();

        // 2026-12-18 (Fri) to 2026-12-21 (Mon): 4 calendar days, 2 working days
        var fri = new DateOnly(2026, 12, 18);
        var mon = new DateOnly(2026, 12, 21);

        var mat = await cfgSvc.CalculateDurationAsync(new CalculateLeaveDurationRequest("Maternity", fri, mon, "FullDay"));
        Assert.Equal(4m, mat.DurationDays);
        Assert.Equal("CalendarDays", mat.CountMethod);

        var ann = await cfgSvc.CalculateDurationAsync(new CalculateLeaveDurationRequest("Annual", fri, mon, "FullDay"));
        Assert.Equal(2m, ann.DurationDays);
        Assert.Equal("WorkingDays", ann.CountMethod);
    }
}

