using QTNSHRM.Data;
using QTNSHRM.Services;
using QuestPDF.Infrastructure;
using QTNSHRM.Common;
using QTNSHRM.Models;

namespace QTNSHRM.Tests;

public class AnalyticsServiceTests
{
    [Fact]
    public async Task Dashboard_CurrentMonthDefault_ClampsPeriodEndToToday()
    {
        using var db = TestDbFactory.CreateInMemoryContext();
        var now = VietnamTimeHelper.Now();
        var admin = new FakeCurrentUserProvider
        {
            UserId = 5,
            EmployeeId = 5,
            Role = "SuperAdmin",
            DataScope = "All",
            Permissions = [Permissions.AnalyticsView, Permissions.PayrollManage]
        };
        var dashboard = await new AnalyticsService(db, admin).GetDashboardAsync(now.Year, now.Month);

        Assert.Equal(new DateOnly(now.Year, now.Month, 1), dashboard.PeriodStartDate);
        Assert.Equal(DateOnly.FromDateTime(now), dashboard.PeriodEndDate);
    }

    [Fact]
    public async Task Dashboard_UsesSelectedRangeAndDataScopeForEmployeeMetrics()
    {
        using var db = TestDbFactory.CreateInMemoryContext();
        db.AttendanceLogs.AddRange(
            new AttendanceLog { EmployeeId = 3, WorkShiftId = 1, WorkDate = new DateOnly(2026, 12, 2), Status = "Late", LateMinutes = 15, OvertimeHours = 2m },
            new AttendanceLog { EmployeeId = 2, WorkShiftId = 1, WorkDate = new DateOnly(2026, 12, 3), Status = "Absent" });
        db.ApprovalRequests.AddRange(
            new ApprovalRequest
            {
                RequestCode = "REQ-PAID-LEAVE", RequesterId = 3, RequestType = "Leave", Status = "Approved",
                SubmittedAt = new DateTime(2026, 12, 5, 2, 0, 0, DateTimeKind.Utc),
                PayloadJson = "{\"startDate\":\"2026-12-02\",\"endDate\":\"2026-12-02\",\"totalDays\":1,\"leaveTypeId\":1}"
            },
            new ApprovalRequest
            {
                RequestCode = "REQ-UNPAID-LEAVE", RequesterId = 3, RequestType = "Leave", Status = "Approved",
                SubmittedAt = new DateTime(2026, 12, 5, 2, 0, 0, DateTimeKind.Utc),
                PayloadJson = "{\"startDate\":\"2026-12-03\",\"endDate\":\"2026-12-03\",\"totalDays\":0.5,\"leaveTypeId\":2}"
            },
            new ApprovalRequest
            {
                RequestCode = "REQ-PENDING-LEAVE", RequesterId = 3, RequestType = "Leave", Status = "Pending",
                SubmittedAt = new DateTime(2026, 12, 5, 2, 0, 0, DateTimeKind.Utc),
                PayloadJson = "{\"startDate\":\"2026-12-04\",\"endDate\":\"2026-12-04\",\"totalDays\":1,\"leaveTypeId\":1}"
            },
            new ApprovalRequest
            {
                RequestCode = "REQ-OT", RequesterId = 3, RequestType = "OT", Status = "Pending",
                SubmittedAt = new DateTime(2026, 12, 5, 2, 0, 0, DateTimeKind.Utc),
                PayloadJson = "{\"otHours\":3}"
            });
        await db.SaveChangesAsync();

        var employeeScope = new FakeCurrentUserProvider
        {
            UserId = 3,
            EmployeeId = 3,
            Role = "Employee",
            DataScope = "Self"
        };
        var dashboard = await new AnalyticsService(db, employeeScope).GetDashboardAsync(
            year: 2026,
            month: 12,
            fromDate: new DateOnly(2026, 12, 1),
            toDate: new DateOnly(2026, 12, 10));

        Assert.Equal(new DateOnly(2026, 12, 1), dashboard.PeriodStartDate);
        Assert.Equal(new DateOnly(2026, 12, 10), dashboard.PeriodEndDate);
        Assert.Equal(1, dashboard.Kpis.TotalEmployees);
        Assert.Equal(15m, dashboard.AttendanceBreakdown.TotalLateMinutes);
        Assert.Equal(0, dashboard.AttendanceBreakdown.AbsentCount);
        Assert.Equal(1m, dashboard.LeaveSummary!.PaidLeaveDays);
        Assert.Equal(0.5m, dashboard.LeaveSummary.UnpaidLeaveDays);
        Assert.Equal(1, dashboard.LeaveSummary.PendingLeaveRequests);
        Assert.Equal(2m, dashboard.OvertimeSummary!.TotalOvertimeHours);
        Assert.Equal(3m, dashboard.OvertimeSummary.PendingApprovalHours);
        Assert.Null(dashboard.MonthlyPayrollTrend);
        Assert.Single(dashboard.DepartmentDetails!);
    }

    [Fact]
    public async Task Dashboard_ReportsHeadcountMovementAndOnlyPublishedPayroll()
    {
        using var db = TestDbFactory.CreateInMemoryContext();
        var resigned = db.Employees.Single(e => e.Id == 4);
        resigned.Status = "Resigned";
        resigned.TerminationDate = new DateOnly(2026, 12, 6);
        db.Employees.Add(new Employee
        {
            Id = 6, EmployeeCode = "NV006", FullName = "New Hire", Email = "new@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, HireDate = new DateOnly(2026, 12, 5), Status = "Official"
        });
        db.PayrollPeriods.AddRange(
            new PayrollPeriod
            {
                Id = 1, PeriodCode = "PAY-2026-12", PeriodType = "Monthly", Year = 2026, Month = 12,
                StartDate = new DateOnly(2026, 12, 1), EndDate = new DateOnly(2026, 12, 31), Status = "Paid"
            },
            new PayrollPeriod
            {
                Id = 2, PeriodCode = "PAY-2026-11", PeriodType = "Monthly", Year = 2026, Month = 11,
                StartDate = new DateOnly(2026, 11, 1), EndDate = new DateOnly(2026, 11, 30), Status = "Draft"
            });
        db.Payslips.AddRange(
            new Payslip { Id = 1, PayrollPeriodId = 1, EmployeeId = 3, GrossSalary = 30_000_000m, NetSalary = 25_000_000m, TotalEmployerCost = 35_000_000m },
            new Payslip { Id = 2, PayrollPeriodId = 2, EmployeeId = 3, GrossSalary = 90_000_000m, NetSalary = 80_000_000m, TotalEmployerCost = 100_000_000m });
        await db.SaveChangesAsync();

        var admin = new FakeCurrentUserProvider
        {
            UserId = 5, EmployeeId = 5, Role = "SuperAdmin", DataScope = "All",
            Permissions = [QTNSHRM.Common.Permissions.AnalyticsView, QTNSHRM.Common.Permissions.PayrollManage]
        };
        var dashboard = await new AnalyticsService(db, admin).GetDashboardAsync(
            year: 2026,
            month: 12,
            fromDate: new DateOnly(2026, 12, 1),
            toDate: new DateOnly(2026, 12, 10));

        Assert.Equal(5, dashboard.Kpis.HeadcountAtPeriodStart);
        Assert.Equal(5, dashboard.Kpis.TotalEmployees);
        Assert.Equal(1, dashboard.Kpis.NewHiresThisMonth);
        Assert.Equal(1, dashboard.Kpis.ResignationsInPeriod);
        Assert.Single(dashboard.MonthlyPayrollTrend!);
        Assert.Equal(30_000_000m, dashboard.MonthlyPayrollTrend![0].TotalGrossSalary);
        Assert.Equal(35_000_000m, dashboard.MonthlyPayrollTrend[0].TotalEmployerCost);
        var department = Assert.Single(dashboard.DepartmentDetails!);
        Assert.Equal(1, department.NewHires);
        Assert.Equal(1, department.Resignations);
    }

    [Fact]
    public async Task AnalyticsExports_GenerateExcelAndPdfUsingScopedDashboard()
    {
        QuestPDF.Settings.License = LicenseType.Community;
        using var db = TestDbFactory.CreateInMemoryContext();
        var currentUser = new FakeCurrentUserProvider
        {
            UserId = 5,
            EmployeeId = 5,
            Role = "SuperAdmin",
            DataScope = "All",
            Permissions = [QTNSHRM.Common.Permissions.AnalyticsView, QTNSHRM.Common.Permissions.PayrollManage]
        };
        var analytics = new AnalyticsService(db, currentUser);
        var exportService = new ExcelPdfService(db, null!, null!, currentUser, analyticsService: analytics);

        var excel = await exportService.ExportHrAnalyticsExcelAsync(
            2026, 12, null, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 10));
        var pdf = await exportService.ExportHrAnalyticsPdfAsync(
            2026, 12, null, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 10));

        Assert.True(excel.Length > 100);
        Assert.True(pdf.Length > 100);
        Assert.Equal((byte)'%', pdf[0]);
    }

    [Fact]
    public async Task AbsenceRate_UsesCompanyHolidaysAndGroupSchedule()
    {
        using var db = TestDbFactory.CreateInMemoryContext();
        db.AttendanceLogs.Add(new AttendanceLog
        {
            EmployeeId = 3,
            WorkShiftId = 1,
            WorkDate = new DateOnly(2026, 12, 7),
            Status = "Absent"
        });
        var group = new AttendanceGroup
        {
            Id = 1,
            GroupCode = "NIGHT",
            GroupName = "Night Group",
            IsActive = true
        };
        foreach (var day in new[] { 1, 2, 3, 4 })
            group.Schedule.Add(new AttendanceGroupScheduleDay { DayOfWeek = day, IsWorkingDay = true });
        group.Schedule.Add(new AttendanceGroupScheduleDay { DayOfWeek = 5, IsWorkingDay = false });
        group.Members.Add(new AttendanceGroupMember { EmployeeId = 3 });
        db.AttendanceGroups.Add(group);
        await db.SaveChangesAsync();

        var settings = new FakeSystemSettingService
        {
            AttendanceRules = new AttendanceRulesSettings
            {
                Holidays = [new HolidayRuleItem { Date = "2026-12-09", Name = "Test Holiday" }]
            }
        };
        var employeeScope = new FakeCurrentUserProvider
        {
            UserId = 3,
            EmployeeId = 3,
            Role = "Employee",
            DataScope = "Self"
        };
        var dashboard = await new AnalyticsService(db, employeeScope, settings).GetDashboardAsync(
            year: 2026,
            month: 12,
            fromDate: new DateOnly(2026, 12, 7),
            toDate: new DateOnly(2026, 12, 11));

        // Working days = Mon 07, Tue 08, Thu 10 (Wed 09 holiday, Fri 11 off by group schedule).
        Assert.Equal(1, dashboard.AttendanceBreakdown.AbsentCount);
        Assert.Equal(33.33m, dashboard.AttendanceBreakdown.AbsenceRatePercent);
    }

    private sealed class FakeSystemSettingService : ISystemSettingService
    {
        public AttendanceRulesSettings AttendanceRules { get; set; } = new();

        public Task<T> GetAsync<T>(string key, CancellationToken cancellationToken = default) where T : class, new()
        {
            if (typeof(T) == typeof(AttendanceRulesSettings))
                return Task.FromResult((T)(object)AttendanceRules);
            return Task.FromResult(new T());
        }

        public Task<CompanySmtpSettings> GetSmtpDecryptedAsync(CancellationToken cancellationToken = default)
            => throw new NotImplementedException();
        public Task<IReadOnlyList<SystemSettingItemDto>> GetAllMaskedAsync(CancellationToken cancellationToken = default)
            => throw new NotImplementedException();
        public Task<PublicSystemSettingsDto> GetPublicAsync(CancellationToken cancellationToken = default)
            => throw new NotImplementedException();
        public Task<SystemSettingItemDto> UpdateAsync(string key, System.Text.Json.JsonElement value, int? userId, CancellationToken cancellationToken = default)
            => throw new NotImplementedException();
    }
}
