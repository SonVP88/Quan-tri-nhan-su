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
            StartDate: new DateOnly(2026, 12, 20),
            EndDate: new DateOnly(2026, 12, 21),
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

        await Assert.ThrowsAsync<AppException>(() => service.CreateAsync(new CreateApprovalRequestDto(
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
            StartDate: new DateOnly(2026, 12, 20),
            EndDate: new DateOnly(2026, 12, 21),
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
}

