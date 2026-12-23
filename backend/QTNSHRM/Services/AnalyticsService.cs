using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IAnalyticsService
{
    Task<HrAnalyticsDashboardDto> GetDashboardAsync(
        int? year = null,
        int? month = null,
        int? departmentId = null,
        DateOnly? fromDate = null,
        DateOnly? toDate = null,
        CancellationToken cancellationToken = default);
}

public class AnalyticsService : IAnalyticsService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly ISystemSettingService? _settingService;

    public AnalyticsService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        ISystemSettingService? settingService = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _settingService = settingService;
    }

    public async Task<HrAnalyticsDashboardDto> GetDashboardAsync(
        int? year = null,
        int? month = null,
        int? departmentId = null,
        DateOnly? fromDate = null,
        DateOnly? toDate = null,
        CancellationToken cancellationToken = default)
    {
        var now = VietnamTimeHelper.Now();
        int targetYear = year ?? now.Year;
        int targetMonth = month is >= 1 and <= 12 ? month.Value : now.Month;
        var today = DateOnly.FromDateTime(now);
        var periodStart = fromDate ?? new DateOnly(targetYear, targetMonth, 1);
        var periodEnd = toDate ?? new DateOnly(targetYear, targetMonth, DateTime.DaysInMonth(targetYear, targetMonth));
        if (periodEnd < periodStart)
            throw new BusinessValidationException("toDate", "Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.");
        if (periodEnd > today)
        {
            if (toDate.HasValue)
                throw new BusinessValidationException("toDate", "Ngày kết thúc báo cáo không được ở tương lai.");
            periodEnd = today;
        }
        if (periodEnd < periodStart) periodEnd = periodStart;

        var employeesQuery = _dbContext.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .AsQueryable();

        var dataScope = GetEffectiveDataScope();
        if (dataScope.Equals("Self", StringComparison.OrdinalIgnoreCase))
        {
            var selfId = _currentUser.EmployeeId;
            employeesQuery = selfId.HasValue
                ? employeesQuery.Where(e => e.Id == selfId.Value)
                : employeesQuery.Where(e => false);
        }
        else if (dataScope.Equals("DepartmentSubtree", StringComparison.OrdinalIgnoreCase))
        {
            var managerEmpId = _currentUser.EmployeeId;
            if (!managerEmpId.HasValue)
            {
                employeesQuery = employeesQuery.Where(e => false);
            }
            else
            {
                var managedDeptIds = await GetManagedDepartmentIdsAsync(managerEmpId.Value, cancellationToken);
                employeesQuery = employeesQuery.Where(e =>
                    managedDeptIds.Contains(e.DepartmentId) ||
                    e.ManagerId == managerEmpId.Value ||
                    e.Id == managerEmpId.Value);
            }
        }
        else if (!dataScope.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            // Fail closed for unknown/invalid scopes; never interpret an unexpected value as company-wide access.
            employeesQuery = employeesQuery.Where(e => false);
        }

        if (departmentId.HasValue)
        {
            var departmentIds = await GetDepartmentSubtreeIdsAsync(departmentId.Value, cancellationToken);
            employeesQuery = employeesQuery.Where(e => departmentIds.Contains(e.DepartmentId));
        }

        var employees = await employeesQuery.ToListAsync(cancellationToken);
        var scopedEmployeeIds = employees.Select(e => e.Id).ToList();
        var activeEmployees = employees.Where(e => e.HireDate <= periodEnd &&
            (!e.TerminationDate.HasValue || e.TerminationDate.Value >= periodEnd) &&
            (e.Status != "Resigned" || (e.TerminationDate.HasValue && e.TerminationDate.Value >= periodEnd))).ToList();
        var openingEmployees = employees.Where(e => e.HireDate < periodStart &&
            (!e.TerminationDate.HasValue || e.TerminationDate.Value >= periodStart)).ToList();
        int totalEmployees = activeEmployees.Count;
        int hiresInPeriod = employees.Count(e => e.HireDate >= periodStart && e.HireDate <= periodEnd);
        int resignationsInPeriod = employees.Count(e => e.TerminationDate.HasValue &&
            e.TerminationDate.Value >= periodStart && e.TerminationDate.Value <= periodEnd);
        int openingHeadcount = openingEmployees.Count;
        decimal headcountChangePercent = openingHeadcount > 0
            ? Math.Round((decimal)(totalEmployees - openingHeadcount) / openingHeadcount * 100m, 1)
            : 0m;
        decimal averageHeadcount = (openingHeadcount + totalEmployees) / 2m;
        decimal turnoverRate = averageHeadcount > 0
            ? Math.Round((decimal)resignationsInPeriod / averageHeadcount * 100m, 1)
            : 0m;

        var pendingApprovalQuery = _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => r.Status == "Pending");
        pendingApprovalQuery = pendingApprovalQuery.Where(r => scopedEmployeeIds.Contains(r.RequesterId));
        int pendingApprovals = await pendingApprovalQuery.CountAsync(cancellationToken);

        var contractThreshold = periodEnd.AddDays(30);
        var expiringContractQuery = _dbContext.Contracts
            .AsNoTracking()
            .Where(c => c.Status == "Active" && c.EndDate != null && c.EndDate >= periodStart && c.EndDate <= contractThreshold)
            .Where(c => scopedEmployeeIds.Contains(c.EmployeeId));
        int expiringContractsCount = await expiringContractQuery.CountAsync(cancellationToken);

        // Chart: Headcount by department, limited to employees active at the period end.
        var deptDist = activeEmployees
            .GroupBy(e => e.Department.DepartmentName)
            .Select(g => new DepartmentHeadcountDto(g.Key, g.Count()))
            .OrderByDescending(x => x.EmployeeCount)
            .ToList();

        // Keep an easily readable 6-month movement trend ending at the selected period.
        var trend = new List<HeadcountTrendPointDto>();
        for (int i = 5; i >= 0; i--)
        {
            var mStart = new DateOnly(periodEnd.Year, periodEnd.Month, 1).AddMonths(-i);
            var mEnd = new DateOnly(mStart.Year, mStart.Month, DateTime.DaysInMonth(mStart.Year, mStart.Month));

            int hires = employees.Count(e => e.HireDate >= mStart && e.HireDate <= mEnd);
            int resigns = employees.Count(e => e.TerminationDate.HasValue && e.TerminationDate.Value >= mStart && e.TerminationDate.Value <= mEnd);
            trend.Add(new HeadcountTrendPointDto($"T{mStart.Month}/{mStart.Year % 100:00}", hires, resigns));
        }

        // Attendance and absence metrics are aggregated only for scoped employees.
        var monthLogs = await _dbContext.AttendanceLogs
            .AsNoTracking()
            .Where(a => a.WorkDate >= periodStart && a.WorkDate <= periodEnd && scopedEmployeeIds.Contains(a.EmployeeId))
            .ToListAsync(cancellationToken);
        var periodStartUtc = DateTime.SpecifyKind(periodStart.ToDateTime(TimeOnly.MinValue), DateTimeKind.Utc).AddHours(-7);
        var periodEndExclusiveUtc = DateTime.SpecifyKind(periodEnd.AddDays(1).ToDateTime(TimeOnly.MinValue), DateTimeKind.Utc).AddHours(-7);
        var attendanceRules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();
        var holidays = attendanceRules.Holidays
            .Select(h => DateOnly.TryParse(h.Date, out var date) ? date : (DateOnly?)null)
            .Where(d => d.HasValue)
            .Select(d => d!.Value)
            .ToHashSet();
        var groupScheduleRows = await _dbContext.AttendanceGroupMembers.AsNoTracking()
            .Where(m => scopedEmployeeIds.Contains(m.EmployeeId) && m.AttendanceGroup.IsActive)
            .Select(m => new
            {
                m.EmployeeId,
                Days = m.AttendanceGroup.Schedule.Select(s => new { s.DayOfWeek, s.IsWorkingDay }).ToList()
            })
            .ToListAsync(cancellationToken);
        var scheduleByEmployee = groupScheduleRows
            .GroupBy(x => x.EmployeeId)
            .ToDictionary(
                g => g.Key,
                g => g.First().Days.GroupBy(d => d.DayOfWeek).ToDictionary(d => d.Key, d => d.First().IsWorkingDay));
        var scheduledWorkDays = employees.Sum(e => CountEmployeeScheduledDays(
            e, periodStart, periodEnd, scheduleByEmployee, holidays));
        var absentCount = monthLogs.Count(a => a.Status == "Absent");
        var attendanceBreakdown = new AttendanceBreakdownDto(
            OnTimeCount: monthLogs.Count(a => a.Status is "Present" or "WFH"),
            LateCount: monthLogs.Count(a => a.Status is "Late" or "EarlyLeave"),
            OnLeaveCount: monthLogs.Count(a => a.Status == "OnLeave"),
            AbsentCount: absentCount,
            TotalLateMinutes: monthLogs.Sum(a => (decimal)a.LateMinutes),
            AbsenceRatePercent: scheduledWorkDays > 0 ? Math.Round((decimal)absentCount / scheduledWorkDays * 100m, 2) : 0m,
            EarlyLeaveCount: monthLogs.Count(a => a.EarlyLeaveMins > 0)
        );

        var leaveSummary = await GetLeaveAnalyticsAsync(scopedEmployeeIds, periodStart, periodEnd, cancellationToken);

        var overtimeRequests = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => scopedEmployeeIds.Contains(r.RequesterId) &&
                (r.RequestType == "OT" || r.RequestType == "OVERTIME") &&
                r.SubmittedAt >= periodStartUtc && r.SubmittedAt < periodEndExclusiveUtc)
            .Select(r => new { r.Status, r.PayloadJson })
            .ToListAsync(cancellationToken);
        decimal pendingOtHours = 0m;
        foreach (var item in overtimeRequests.Where(r => r.Status == "Pending"))
        {
            try
            {
                using var payload = System.Text.Json.JsonDocument.Parse(item.PayloadJson);
                if (payload.RootElement.TryGetProperty("otHours", out var hours) && hours.TryGetDecimal(out var value)) pendingOtHours += value;
            }
            catch { /* ignore malformed legacy requests */ }
        }
        var overtimeSummary = new OvertimeAnalyticsDto(monthLogs.Sum(l => l.OvertimeHours), pendingOtHours,
            overtimeRequests.Count(r => r.Status == "Pending"));

        // Payroll amounts are restricted to users with payroll permissions and published periods only.
        IReadOnlyList<MonthlyPayrollPointDto>? payrollTrend = null;
        var canViewPayroll = _currentUser.Role is "SuperAdmin" or "HR" or "CB"
            || _currentUser.Permissions.Contains(Permissions.PayrollManage, StringComparer.OrdinalIgnoreCase)
            || _currentUser.Permissions.Contains(Permissions.PayrollApprove, StringComparer.OrdinalIgnoreCase);
        var payrollByDepartment = new Dictionary<int, (decimal Gross, decimal Net, decimal Employer)>();
        if (canViewPayroll)
        {
            var periods = await _dbContext.PayrollPeriods
                .AsNoTracking()
                .Include(p => p.Payslips)
                .Where(p => (p.Status == "Paid" || p.Status == "TaxFiled") &&
                    p.StartDate <= periodEnd && p.EndDate >= periodStart && p.PeriodType == "Monthly")
                .OrderBy(p => p.Month)
                .ToListAsync(cancellationToken);

            payrollTrend = periods
                .Select(p =>
                {
                    var slips = p.Payslips.Where(ps => scopedEmployeeIds.Contains(ps.EmployeeId)).ToList();
                    return new MonthlyPayrollPointDto(
                        $"T{p.Month:00}/{p.Year}",
                        slips.Sum(ps => ps.GrossSalary),
                        slips.Sum(ps => ps.NetSalary),
                        slips.Sum(ps => ps.TotalEmployerCost));
                })
                .ToList();

            var allPublishedPayslips = periods.SelectMany(p => p.Payslips)
                .Where(ps => scopedEmployeeIds.Contains(ps.EmployeeId)).ToList();
            var departmentLookup = employees.ToDictionary(e => e.Id, e => e.DepartmentId);
            foreach (var group in allPublishedPayslips.GroupBy(ps => departmentLookup.GetValueOrDefault(ps.EmployeeId)))
                payrollByDepartment[group.Key] = (group.Sum(ps => ps.GrossSalary), group.Sum(ps => ps.NetSalary), group.Sum(ps => ps.TotalEmployerCost));
        }

        var employeesByDepartment = employees.GroupBy(e => e.DepartmentId).ToDictionary(g => g.Key, g => g.ToList());
        var logsByDepartment = monthLogs.GroupBy(l => employees.FirstOrDefault(e => e.Id == l.EmployeeId)?.DepartmentId ?? 0)
            .ToDictionary(g => g.Key, g => g.ToList());
        var departmentDetails = employees.Where(e => e.HireDate <= periodEnd).GroupBy(e => e.DepartmentId)
            .Select(group =>
            {
                var dept = group.First().Department;
                var groupEmployees = employeesByDepartment.GetValueOrDefault(group.Key) ?? new List<Employee>();
                var groupLogs = logsByDepartment.GetValueOrDefault(group.Key) ?? new List<AttendanceLog>();
                payrollByDepartment.TryGetValue(group.Key, out var pay);
                var groupActive = group.Count(e => e.HireDate <= periodEnd &&
                    (!e.TerminationDate.HasValue || e.TerminationDate.Value >= periodEnd) &&
                    (e.Status != "Resigned" || (e.TerminationDate.HasValue && e.TerminationDate.Value >= periodEnd)));
                return new AnalyticsDepartmentReportDto(
                    group.Key,
                    dept.DepartmentName,
                    groupActive,
                    groupEmployees.Count(e => e.HireDate >= periodStart && e.HireDate <= periodEnd),
                    groupEmployees.Count(e => e.TerminationDate.HasValue && e.TerminationDate.Value >= periodStart && e.TerminationDate.Value <= periodEnd),
                    groupLogs.Count(l => l.Status is "Present" or "Late" or "EarlyLeave" or "WFH"),
                    groupLogs.Count(l => l.Status == "OnLeave"),
                    groupLogs.Count(l => l.Status == "Absent"),
                    groupLogs.Sum(l => l.OvertimeHours),
                    canViewPayroll ? pay.Gross : null,
                    canViewPayroll ? pay.Net : null,
                    canViewPayroll ? pay.Employer : null);
            })
            .OrderByDescending(d => d.Headcount).ThenByDescending(d => d.Resignations)
            .ToList();

        return new HrAnalyticsDashboardDto(
            new KpiSummaryDto(totalEmployees, hiresInPeriod, headcountChangePercent, turnoverRate, pendingApprovals,
                expiringContractsCount, openingHeadcount, resignationsInPeriod),
            deptDist,
            trend,
            attendanceBreakdown,
            payrollTrend,
            periodStart,
            periodEnd,
            leaveSummary,
            overtimeSummary,
            departmentDetails
        );
    }

    private static int CountWeekdays(DateOnly start, DateOnly end)
    {
        var total = 0;
        for (var date = start; date <= end; date = date.AddDays(1))
            if (date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)) total++;
        return total;
    }

    private async Task<LeaveAnalyticsDto> GetLeaveAnalyticsAsync(
        IReadOnlyCollection<int> scopedEmployeeIds, DateOnly periodStart, DateOnly periodEnd, CancellationToken ct)
    {
        var requests = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => scopedEmployeeIds.Contains(r.RequesterId) &&
                (r.Status == "Pending" || r.Status == "Approved") &&
                (r.RequestType == "Leave" || r.RequestType == "LEAVE"))
            .Select(r => new { r.Status, r.PayloadJson, r.LeaveTypeCode })
            .ToListAsync(ct);
        var leaveTypes = await _dbContext.LeaveTypes.AsNoTracking()
            .Select(t => new { t.Id, t.LeaveTypeCode, t.IsPaid })
            .ToListAsync(ct);
        var paidById = leaveTypes.ToDictionary(t => t.Id, t => t.IsPaid);
        var paidByCode = leaveTypes.ToDictionary(t => t.LeaveTypeCode, t => t.IsPaid, StringComparer.OrdinalIgnoreCase);
        decimal paidDays = 0m;
        decimal unpaidDays = 0m;
        var pendingCount = 0;
        foreach (var request in requests)
        {
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(request.PayloadJson);
                var root = doc.RootElement;
                if (!root.TryGetProperty("startDate", out var startEl) || !DateOnly.TryParse(startEl.GetString(), out var start)) continue;
                if (!root.TryGetProperty("endDate", out var endEl) || !DateOnly.TryParse(endEl.GetString(), out var end)) end = start;
                if (end < periodStart || start > periodEnd) continue;
                var duration = root.TryGetProperty("totalDays", out var daysEl) && daysEl.TryGetDecimal(out var parsed) ? parsed : 0m;
                if (request.Status == "Pending")
                {
                    pendingCount++;
                    continue;
                }
                bool isPaid = false;
                if (root.TryGetProperty("leaveTypeId", out var idEl) && idEl.TryGetInt32(out var leaveTypeId))
                    isPaid = paidById.GetValueOrDefault(leaveTypeId);
                else if (!string.IsNullOrWhiteSpace(request.LeaveTypeCode))
                    isPaid = paidByCode.GetValueOrDefault(request.LeaveTypeCode);
                if (isPaid) paidDays += duration;
                else unpaidDays += duration;
            }
            catch { /* malformed historic approval payload is excluded from aggregate */ }
        }
        var remaining = await _dbContext.LeaveBalances.AsNoTracking()
            .Where(b => scopedEmployeeIds.Contains(b.EmployeeId) && b.Year == periodEnd.Year)
            .SumAsync(b => b.TotalDays + b.CarriedOverDays - b.UsedDays - b.PendingDays, ct);
        return new LeaveAnalyticsDto(paidDays, unpaidDays, pendingCount, remaining);
    }

    private static int CountEmployeeScheduledDays(
        Employee employee,
        DateOnly start,
        DateOnly end,
        IReadOnlyDictionary<int, Dictionary<int, bool>> scheduleByEmployee,
        IReadOnlySet<DateOnly> holidays)
    {
        var from = employee.HireDate > start ? employee.HireDate : start;
        var to = employee.TerminationDate.HasValue && employee.TerminationDate.Value < end ? employee.TerminationDate.Value : end;
        if (to < from) return 0;
        scheduleByEmployee.TryGetValue(employee.Id, out var schedule);
        var total = 0;
        for (var date = from; date <= to; date = date.AddDays(1))
        {
            if (holidays.Contains(date)) continue;
            if (schedule is { Count: > 0 })
            {
                if (schedule.TryGetValue((int)date.DayOfWeek, out var working) && working) total++;
            }
            else if (date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))
            {
                total++;
            }
        }
        return total;
    }

    private async Task<HashSet<int>> GetDepartmentSubtreeIdsAsync(int rootId, CancellationToken ct)
    {
        var departments = await _dbContext.Departments.AsNoTracking()
            .Select(d => new { d.Id, d.ParentId }).ToListAsync(ct);
        if (!departments.Any(d => d.Id == rootId)) throw new NotFoundException($"Không tìm thấy phòng ban Id = {rootId}.");
        var result = new HashSet<int> { rootId };
        var queue = new Queue<int>();
        queue.Enqueue(rootId);
        while (queue.Count > 0)
        {
            var parentId = queue.Dequeue();
            foreach (var child in departments.Where(d => d.ParentId == parentId))
                if (result.Add(child.Id)) queue.Enqueue(child.Id);
        }
        return result;
    }

    private string GetEffectiveDataScope()
    {
        var scope = _currentUser.DataScope;
        if (!string.IsNullOrWhiteSpace(scope))
            return scope.Trim();

        var role = _currentUser.Role ?? string.Empty;
        if (role.Equals("Employee", StringComparison.OrdinalIgnoreCase)) return "Self";
        if (role.Equals("Manager", StringComparison.OrdinalIgnoreCase)) return "DepartmentSubtree";
        return "All";
    }

    private async Task<HashSet<int>> GetManagedDepartmentIdsAsync(int managerEmployeeId, CancellationToken cancellationToken)
    {
        var allDepts = await _dbContext.Departments
            .AsNoTracking()
            .Select(d => new { d.Id, d.ParentId, d.ManagerId })
            .ToListAsync(cancellationToken);

        var result = new HashSet<int>();
        var queue = new Queue<int>(allDepts.Where(d => d.ManagerId == managerEmployeeId).Select(d => d.Id));
        while (queue.Count > 0)
        {
            var current = queue.Dequeue();
            if (!result.Add(current)) continue;
            foreach (var child in allDepts.Where(d => d.ParentId == current))
                queue.Enqueue(child.Id);
        }
        return result;
    }
}
