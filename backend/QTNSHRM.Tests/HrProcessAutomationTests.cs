using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class HrProcessAutomationTests
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(VietnamTimeHelper.Now());

    private static HrAutomationService Automation(QTNSHRMDbContext ctx, FakeSystemSettingService? settings = null) =>
        new(ctx, new OnboardingOkrService(ctx, settings), settings);

    private static ApprovalService Approvals(QTNSHRMDbContext ctx, int userId, string role, FakeSystemSettingService? settings = null)
    {
        var user = new FakeCurrentUserProvider { UserId = userId, EmployeeId = userId, Role = role };
        return new ApprovalService(ctx, user, new LeaveService(ctx, user), settingService: settings, hrAutomation: Automation(ctx, settings));
    }

    private static async Task<ApprovalRequestDto> SubmitAndApproveResignationAsync(QTNSHRMDbContext ctx, DateOnly lastDay)
    {
        var request = await Approvals(ctx, 3, "Employee").CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Resignation", Title: "Xin nghỉ việc", Reason: "Lý do cá nhân",
            LastWorkingDate: lastDay, HandoverNote: "Bàn giao dự án A"));
        foreach (var step in request.Steps.OrderBy(s => s.StepOrder))
        {
            var role = step.ApproverId switch { 1 => "HR", 2 => "Manager", _ => "SuperAdmin" };
            request = await Approvals(ctx, step.ApproverId, role).ApproveAsync(request.Id, "Đồng ý");
        }
        return request;
    }

    [Fact]
    public async Task ApprovedResignation_SetsLastDay_CreatesChecklistForRightPeople_AndNotifiesHr()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var lastDay = Today.AddDays(30);
        var approved = await SubmitAndApproveResignationAsync(ctx, lastDay);

        Assert.Equal("Approved", approved.Status);
        var emp = ctx.Employees.Single(e => e.Id == 3);
        Assert.Equal(lastDay, emp.TerminationDate);
        Assert.Equal("Official", emp.Status);
        Assert.True(ctx.Users.Single(u => u.Id == 3).IsActive);
        Assert.Contains(ctx.EmployeeHistories, h => h.EmployeeId == 3 && h.EventType == "ResignationApproved");

        var items = ctx.LifecycleChecklistTasks.Where(t => t.EmployeeId == 3 && t.WorkflowType == "Offboarding").ToList();
        Assert.Equal(5, items.Count);
        Assert.All(items, i => Assert.True(ctx.WorkTasks.Any(w => w.Id == i.WorkTaskId)));
        Assert.Equal(3, items.Single(i => i.Category == "Employee").AssigneeUserId);
        Assert.Equal(2, items.Single(i => i.Category == "Manager").AssigneeUserId);
        Assert.Equal(1, items.Single(i => i.Category == "HR").AssigneeUserId);
        Assert.Equal(5, items.Single(i => i.Category == "IT").AssigneeUserId);
        Assert.Equal(4, items.Single(i => i.Category == "CB").AssigneeUserId);
        Assert.Equal(lastDay.AddDays(-1), DateOnly.FromDateTime(items.Single(i => i.Category == "Employee").DueDate!.Value));
        Assert.Contains("Bàn giao dự án A", ctx.WorkTasks.Single(w => w.AssigneeId == 3).Description);

        var notice = ctx.Notifications.Single(n => n.UserId == 1 && n.Type == "Offboarding");
        Assert.Contains("Phép năm 2026 còn 12 ngày", notice.Message);
    }

    [Fact]
    public async Task Checklist_IsNotCreatedTwice_WhileStillOpen()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var service = new OnboardingOkrService(ctx);
        Assert.Equal(5, await service.CreateChecklistAsync(3, "Offboarding", 1, Today));
        Assert.Equal(0, await service.CreateChecklistAsync(3, "Offboarding", 1, Today));
        await Assert.ThrowsAsync<AppException>(() => service.TriggerLifecycleWorkflowAsync(3, "Offboarding", 1));
    }

    [Theory]
    [InlineData(0, "Official", true)]
    [InlineData(-1, "Resigned", false)]
    public async Task Account_IsLockedOnlyAfterLastWorkingDay(int offset, string status, bool active)
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Employees.Single(e => e.Id == 3).TerminationDate = Today.AddDays(offset);
        ctx.Users.Single(u => u.Id == 3).RefreshToken = "old";
        await ctx.SaveChangesAsync();

        await Automation(ctx).ProcessDueResignationsAsync();

        Assert.Equal(status, ctx.Employees.Single(e => e.Id == 3).Status);
        var user = ctx.Users.Single(u => u.Id == 3);
        Assert.Equal(active, user.IsActive);
        Assert.Equal(active ? "old" : null, user.RefreshToken);
        Assert.Equal(0, await Automation(ctx).ProcessDueResignationsAsync());
    }

    [Fact]
    public async Task LastSuperAdmin_IsNotLocked_AndSettingOffKeepsAccount()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Employees.Single(e => e.Id == 5).TerminationDate = Today.AddDays(-1);
        await ctx.SaveChangesAsync();
        await Automation(ctx).ProcessDueResignationsAsync();
        Assert.True(ctx.Users.Single(u => u.Id == 5).IsActive);
        Assert.Contains(ctx.Notifications, n => n.UserId == 1 && n.Message.Contains("quản trị viên duy nhất"));

        ctx.Employees.Single(e => e.Id == 3).TerminationDate = Today.AddDays(-1);
        await ctx.SaveChangesAsync();
        var settings = new FakeSystemSettingService { AutomationRules = new() { AutoDisableAccountOnResign = false } };
        await Automation(ctx, settings).ProcessDueResignationsAsync();
        Assert.Equal("Resigned", ctx.Employees.Single(e => e.Id == 3).Status);
        Assert.True(ctx.Users.Single(u => u.Id == 3).IsActive);
    }

    [Fact]
    public async Task CancelledResignation_ClearsDateAndOpenChecklist_ButNotAfterResigned()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var approved = await SubmitAndApproveResignationAsync(ctx, Today.AddDays(20));
        var request = ctx.ApprovalRequests.Single(r => r.Id == approved.Id);

        await Automation(ctx).CancelResignationAsync(request, 1);
        Assert.Null(ctx.Employees.Single(e => e.Id == 3).TerminationDate);
        Assert.Empty(ctx.LifecycleChecklistTasks);
        Assert.All(ctx.WorkTasks, w => Assert.Equal("Cancelled", w.Status));

        ctx.Employees.Single(e => e.Id == 3).Status = "Resigned";
        await ctx.SaveChangesAsync();
        await Assert.ThrowsAsync<AppException>(() => Automation(ctx).CancelResignationAsync(request, 1));
    }

    private static Contract NewContract(int employeeId, string number, string type, DateOnly start, DateOnly? end, string status = "Active", decimal allowance = 0) =>
        new() { EmployeeId = employeeId, ContractNumber = number, ContractType = type, StartDate = start, EndDate = end, Status = status, BaseSalary = 10_000_000m, AllowanceAmount = allowance };

    private static RenewContractRequest Renewal(DateOnly start, DateOnly? end, string type = "FixedTerm", string number = "NEW-1") =>
        new(number, type, start, end, 12_000_000m, 500_000m, null, null);

    [Fact]
    public async Task OverdueContracts_AreExpired_AndLeaversContractsTerminated()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Contracts.AddRange(
            NewContract(3, "OVER", "FixedTerm", Today.AddDays(-365), Today.AddDays(-1)),
            NewContract(2, "TODAY", "FixedTerm", Today.AddDays(-365), Today),
            NewContract(4, "LEFT", "Indefinite", Today.AddDays(-365), null));
        var left = ctx.Employees.Single(e => e.Id == 4);
        left.Status = "Resigned";
        left.TerminationDate = Today.AddDays(-3);
        await ctx.SaveChangesAsync();

        Assert.Equal(2, await Automation(ctx).CloseOverdueContractsAsync());
        Assert.Equal("Expired", ctx.Contracts.Single(c => c.ContractNumber == "OVER").Status);
        Assert.Equal("Active", ctx.Contracts.Single(c => c.ContractNumber == "TODAY").Status);
        var terminated = ctx.Contracts.Single(c => c.ContractNumber == "LEFT");
        Assert.Equal("Terminated", terminated.Status);
        Assert.Equal(Today.AddDays(-3), terminated.EndDate);
        Assert.Contains(ctx.Notifications, n => n.UserId == 1 && n.Type == "ContractAlert" && n.Title.Contains("OVER"));
        Assert.Equal(0, await Automation(ctx).CloseOverdueContractsAsync());
    }

    [Fact]
    public async Task Renew_CreatesNextContract_KeepsOldUntilItsEnd_AndRejectsInvalidCases()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var end = Today.AddDays(10);
        ctx.Contracts.Add(NewContract(3, "OLD", "FixedTerm", Today.AddDays(-355), end));
        await ctx.SaveChangesAsync();
        var id = ctx.Contracts.Single().Id;
        var service = new ContractService(ctx);

        await Assert.ThrowsAsync<BusinessValidationException>(() => service.RenewAsync(id, Renewal(end, end.AddDays(300))));
        await Assert.ThrowsAsync<BusinessValidationException>(() => service.RenewAsync(id, Renewal(end.AddDays(1), end.AddDays(1).AddMonths(36))));
        await Assert.ThrowsAsync<BusinessValidationException>(() => service.RenewAsync(id, Renewal(end.AddDays(1), null)));

        var created = await service.RenewAsync(id, Renewal(end.AddDays(1), end.AddYears(1)));
        Assert.Equal("Active", created.Status);
        Assert.Equal("Active", ctx.Contracts.Single(c => c.Id == id).Status);
        Assert.True((await service.GetAllAsync(3, null)).Single(c => c.Id == id).HasSuccessor);
        Assert.Empty(await service.GetExpiringAsync(30));
        await Assert.ThrowsAsync<AppException>(() => service.RenewAsync(id, Renewal(end.AddDays(1), end.AddYears(1), number: "NEW-2")));

        // Đã đủ 2 hợp đồng xác định thời hạn: lần tiếp theo phải là không xác định thời hạn
        var next = created.EndDate!.Value.AddDays(1);
        await Assert.ThrowsAsync<BusinessValidationException>(() => service.RenewAsync(created.Id, Renewal(next, next.AddYears(1), number: "NEW-3")));
        Assert.Null((await service.RenewAsync(created.Id, Renewal(next, null, "Indefinite", "NEW-3"))).EndDate);
    }

    [Fact]
    public void Payroll_UsesContractInForceDuringPeriod_EvenAfterItExpired()
    {
        DateOnly start = new(2026, 12, 1), end = new(2026, 12, 31);
        var old = NewContract(3, "A", "FixedTerm", new(2026, 1, 1), new(2026, 12, 21), "Expired", 1m);
        var future = NewContract(3, "B", "FixedTerm", new(2027, 1, 1), null, "Active", 2m);
        Assert.Equal("A", PayrollService.SelectContractForPeriod(new[] { future, old }, start, end)!.ContractNumber);
        Assert.Equal("B", PayrollService.SelectContractForPeriod(new[] { future, old }, new(2027, 1, 1), new(2027, 1, 31))!.ContractNumber);
        Assert.Equal("A", PayrollService.SelectContractForPeriod(new[] { old }, new(2027, 1, 1), new(2027, 1, 31))!.ContractNumber);
    }

    [Theory]
    [InlineData(5, true, 4)]
    [InlineData(-90, true, 0)]
    [InlineData(5, false, 0)]
    public async Task NewHire_GetsOnboardingChecklist_UnlessOldRecordOrSettingOff(int hireOffset, bool enabled, int expected)
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Employees.Single(e => e.Id == 3).HireDate = Today.AddDays(hireOffset);
        await ctx.SaveChangesAsync();
        var settings = new FakeSystemSettingService { AutomationRules = new() { AutoOnboardingChecklist = enabled } };
        Assert.Equal(expected, await new OnboardingOkrService(ctx, settings).StartOnboardingForNewHireAsync(3, 1));
        if (expected == 0) return;
        Assert.Equal(5, ctx.LifecycleChecklistTasks.Single(t => t.Category == "IT").AssigneeUserId);
        Assert.Equal(2, ctx.LifecycleChecklistTasks.Single(t => t.Category == "Manager").AssigneeUserId);
    }

    [Fact]
    public async Task Checklist_FollowsEditedTemplate_AndReflectsWorkTaskCompletion()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var settings = new FakeSystemSettingService();
        settings.AutomationRules.LifecycleTemplates = new()
        {
            new() { WorkflowType = "Onboarding", Title = "Làm thẻ ra vào", AssigneeRole = "HR", DueDays = 10 }
        };
        var service = new OnboardingOkrService(ctx, settings);
        Assert.Equal(1, await service.CreateChecklistAsync(3, "Onboarding", 1, Today));
        var item = ctx.LifecycleChecklistTasks.Single();
        Assert.Contains("Làm thẻ ra vào", item.Title);
        Assert.Equal(Today.AddDays(10), DateOnly.FromDateTime(item.DueDate!.Value));

        ctx.WorkTasks.Single().Status = "Done";
        await ctx.SaveChangesAsync();
        Assert.Equal(0, await service.CountOpenAsync(3, "Onboarding"));
    }

    [Fact]
    public async Task ProbationEnd_UsesContract_ThenPosition_ThenDefault()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var emp = ctx.Employees.Single(e => e.Id == 3);
        var rules = new AutomationRulesSettings { ProbationDays = 45 };
        async Task<DateOnly> EndAsync() => (await ProbationPolicy.GetEndDatesAsync(ctx, rules, new[] { emp }))[3];

        Assert.Equal(emp.HireDate.AddDays(45), await EndAsync());
        rules.ProbationDaysByPosition.Add(new() { PositionId = 1, Days = 180 });
        Assert.Equal(emp.HireDate.AddDays(180), await EndAsync());
        ctx.Contracts.Add(NewContract(3, "TV", "Probation", emp.HireDate, emp.HireDate.AddDays(30), "Expired"));
        await ctx.SaveChangesAsync();
        Assert.Equal(emp.HireDate.AddDays(30), await EndAsync());
    }

    [Theory]
    [InlineData("2026-12-18T03:00:00", "2026-12-21T02:59:00", 0)]
    [InlineData("2026-12-18T03:00:00", "2026-12-21T03:00:00", 1)]
    [InlineData("2026-12-14T03:00:00", "2026-12-17T03:00:00", 3)]
    [InlineData("2026-12-11T03:00:00", "2026-12-18T03:00:00", 5)]
    public void WorkingDays_SkipWeekends(string from, string to, int expected) =>
        Assert.Equal(expected, ApprovalService.CountWorkingDays(DateTime.Parse(from), DateTime.Parse(to)));

    private static ApprovalRequest PendingRequest(int requesterId, int approverId, DateTime submittedAt)
    {
        var r = new ApprovalRequest { RequestCode = "R1", RequesterId = requesterId, RequestType = "General", Category = "Other", Title = "Đơn A", PayloadJson = "{}", Status = "Pending", CurrentStep = 1, SubmittedAt = submittedAt };
        r.Steps.Add(new ApprovalStep { StepOrder = 1, ApproverId = approverId, StepRole = "DirectManager", Status = "Pending" });
        return r;
    }

    [Fact]
    public async Task OverdueApproval_MovesToManagersManager_OnceUntilNextLimit()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Employees.Single(e => e.Id == 2).ManagerId = 5;
        ctx.ApprovalRequests.Add(PendingRequest(3, 2, DateTime.UtcNow.AddDays(-10)));
        await ctx.SaveChangesAsync();

        Assert.Equal(1, await Approvals(ctx, 1, "HR").EscalateOverdueApprovalsAsync());
        Assert.Equal(5, ctx.ApprovalSteps.Single().ApproverId);
        Assert.Equal(new[] { 2, 3, 5 }, ctx.Notifications.Select(n => n.UserId).OrderBy(x => x).ToArray());
        Assert.Single(ctx.AuditLogs.Where(a => a.Action == "ApprovalEscalated"));
        Assert.Equal(0, await Approvals(ctx, 1, "HR").EscalateOverdueApprovalsAsync());
        Assert.Equal("Approved", (await Approvals(ctx, 5, "SuperAdmin").ApproveAsync(ctx.ApprovalRequests.Single().Id, "OK")).Status);
    }

    [Fact]
    public async Task Escalation_RespectsLimitAndOffSwitch_ButNotForLockedApprover()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Employees.Single(e => e.Id == 2).ManagerId = 5;
        ctx.ApprovalRequests.Add(PendingRequest(3, 2, DateTime.UtcNow.AddHours(-2)));
        await ctx.SaveChangesAsync();
        Assert.Equal(0, await Approvals(ctx, 1, "HR").EscalateOverdueApprovalsAsync());

        ctx.Users.Single(u => u.Id == 2).IsActive = false;
        await ctx.SaveChangesAsync();
        var off = new FakeSystemSettingService { WorkflowRules = new() { EscalateAfterDays = 0 } };
        Assert.Equal(0, await Approvals(ctx, 1, "HR", off).EscalateOverdueApprovalsAsync());
        Assert.Equal(1, await Approvals(ctx, 1, "HR").EscalateOverdueApprovalsAsync());
        Assert.Equal(5, ctx.ApprovalSteps.Single().ApproverId);
    }

    [Fact]
    public async Task PayrollPrecheck_WarnsOnlyWhenNoAttendanceButPaidDays()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.PayrollPeriods.Add(new PayrollPeriod { Id = 1, PeriodCode = "2026-11", Month = 11, Year = 2026, StartDate = new(2026, 11, 1), EndDate = new(2026, 11, 30), Status = "Calculated" });
        ctx.Payslips.AddRange(
            new Payslip { PayrollPeriodId = 1, EmployeeId = 2, ActualWorkDays = 21m, NetSalary = 1 },
            new Payslip { PayrollPeriodId = 1, EmployeeId = 3, ActualWorkDays = 21m, NetSalary = 1 },
            new Payslip { PayrollPeriodId = 1, EmployeeId = 4, ActualWorkDays = 0m, NetSalary = 1 });
        ctx.AttendanceLogs.Add(new AttendanceLog { EmployeeId = 2, WorkShiftId = 1, WorkDate = new(2026, 11, 3), Status = "Present" });
        await ctx.SaveChangesAsync();
        var user = new FakeCurrentUserProvider { UserId = 5, EmployeeId = 5, Role = "SuperAdmin" };
        var result = await new TaxPolicyService(ctx, user).PreFlightCheckAsync(1);
        var hits = result.Warnings.Where(w => w.Contains("bản ghi chấm công")).ToList();
        Assert.Single(hits);
        Assert.StartsWith("NV003", hits[0]);
    }

    [Fact]
    public async Task Dashboard_ShowsOnlyWhatEachRoleNeeds()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.AttendanceLogs.Add(new AttendanceLog { EmployeeId = 3, WorkShiftId = 1, WorkDate = Today, Status = "OnLeave" });
        ctx.Contracts.Add(NewContract(3, "SAP-HET", "FixedTerm", Today.AddDays(-300), Today.AddDays(-2), "Expired"));
        await ctx.SaveChangesAsync();
        Task<DashboardOverviewDto> For(int id, string role) =>
            new DashboardService(ctx, new FakeCurrentUserProvider { UserId = id, EmployeeId = id, Role = role }).GetOverviewAsync();

        var employee = await For(3, "Employee");
        Assert.True(employee is { Team: null, Hr: null, Executive: null });

        var manager = await For(2, "Manager");
        Assert.Equal(1, manager.Team!.Total);
        Assert.Equal(3, manager.Team.OnLeave.Single().EmployeeId);
        Assert.True(manager is { Hr: null, Executive: null });

        var hr = await For(1, "HR");
        Assert.Equal("Quá hạn 2 ngày", hr.Hr!.Contracts.Single().Detail);
        Assert.Null(hr.Executive);

        var director = await For(5, "Director");
        Assert.Equal(5, director.Executive!.Headcount);
        Assert.Null(director.Hr);
    }
}
