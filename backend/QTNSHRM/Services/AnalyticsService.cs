using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IAnalyticsService
{
    Task<HrAnalyticsDashboardDto> GetDashboardAsync(int? year = null, int? month = null, int? departmentId = null, CancellationToken cancellationToken = default);
}

public class AnalyticsService : IAnalyticsService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;

    public AnalyticsService(QTNSHRMDbContext dbContext, ICurrentUserProvider currentUser)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
    }

    public async Task<HrAnalyticsDashboardDto> GetDashboardAsync(int? year = null, int? month = null, int? departmentId = null, CancellationToken cancellationToken = default)
    {
        var now = VietnamTimeHelper.Now();
        int targetYear = year ?? now.Year;
        int targetMonth = month ?? now.Month;
        var today = DateOnly.FromDateTime(now);
        var monthStart = new DateOnly(targetYear, targetMonth, 1);
        var monthEnd = new DateOnly(targetYear, targetMonth, DateTime.DaysInMonth(targetYear, targetMonth));

        var employeesQuery = _dbContext.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .AsQueryable();

        var dataScope = GetEffectiveDataScope();
        var isAllScope = dataScope.Equals("All", StringComparison.OrdinalIgnoreCase);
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

        if (departmentId.HasValue)
            employeesQuery = employeesQuery.Where(e => e.DepartmentId == departmentId.Value);

        var employees = await employeesQuery.ToListAsync(cancellationToken);

        var activeEmployees = employees.Where(e => e.Status != "Resigned").ToList();
        int totalEmployees = activeEmployees.Count;
        int newHiresThisMonth = employees.Count(e => e.HireDate >= monthStart && e.HireDate <= monthEnd);
        int prevMonthActive = employees.Count(e => e.HireDate < monthStart && (e.TerminationDate == null || e.TerminationDate >= monthStart));
        decimal headcountChangePercent = prevMonthActive > 0
            ? Math.Round((decimal)(totalEmployees - prevMonthActive) / prevMonthActive * 100m, 1)
            : 0m;
        int resignedThisYear = employees.Count(e => e.Status == "Resigned" && e.TerminationDate.HasValue && e.TerminationDate.Value.Year == targetYear);
        decimal turnoverRate = totalEmployees > 0
            ? Math.Round((decimal)resignedThisYear / totalEmployees * 100m, 1)
            : 0m;

        var scopedEmployeeIds = employees.Select(e => e.Id).ToList();
        var pendingApprovalQuery = _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => r.Status == "Pending");
        if (!isAllScope)
            pendingApprovalQuery = pendingApprovalQuery.Where(r => scopedEmployeeIds.Contains(r.RequesterId));
        int pendingApprovals = await pendingApprovalQuery.CountAsync(cancellationToken);

        var contractThreshold = today.AddDays(30);
        var expiringContractQuery = _dbContext.Contracts
            .AsNoTracking()
            .Where(c => c.Status == "Active" && c.EndDate != null && c.EndDate <= contractThreshold);
        if (!isAllScope)
            expiringContractQuery = expiringContractQuery.Where(c => scopedEmployeeIds.Contains(c.EmployeeId));
        int expiringContractsCount = await expiringContractQuery.CountAsync(cancellationToken);

        // Chart 1: Department Distribution
        var deptDist = activeEmployees
            .GroupBy(e => e.Department.DepartmentName)
            .Select(g => new DepartmentHeadcountDto(g.Key, g.Count()))
            .OrderByDescending(x => x.EmployeeCount)
            .ToList();

        // Chart 2: Last 6 Months Headcount Trend
        var trend = new List<HeadcountTrendPointDto>();
        for (int i = 5; i >= 0; i--)
        {
            var mStart = monthStart.AddMonths(-i);
            var mEnd = new DateOnly(mStart.Year, mStart.Month, DateTime.DaysInMonth(mStart.Year, mStart.Month));

            int hires = employees.Count(e => e.HireDate >= mStart && e.HireDate <= mEnd);
            int resigns = employees.Count(e => e.TerminationDate.HasValue && e.TerminationDate.Value >= mStart && e.TerminationDate.Value <= mEnd);
            trend.Add(new HeadcountTrendPointDto($"T{mStart.Month}/{mStart.Year % 100:00}", hires, resigns));
        }

        // Chart 3: Current Month Attendance Breakdown
        var monthLogs = await _dbContext.AttendanceLogs
            .AsNoTracking()
            .Where(a => a.WorkDate >= monthStart && a.WorkDate <= monthEnd)
            .ToListAsync(cancellationToken);
        if (!isAllScope)
        {
            var scopedSet = scopedEmployeeIds.ToHashSet();
            monthLogs = monthLogs.Where(a => scopedSet.Contains(a.EmployeeId)).ToList();
        }

        var attendanceBreakdown = new AttendanceBreakdownDto(
            OnTimeCount: monthLogs.Count(a => a.Status is "Present" or "WFH"),
            LateCount: monthLogs.Count(a => a.Status is "Late" or "EarlyLeave"),
            OnLeaveCount: monthLogs.Count(a => a.Status == "OnLeave"),
            AbsentCount: monthLogs.Count(a => a.Status == "Absent")
        );

        // Chart 4: Monthly Payroll Trend (SuperAdmin, HR, CB only)
        IReadOnlyList<MonthlyPayrollPointDto>? payrollTrend = null;
        if (_currentUser.Role is "SuperAdmin" or "HR" or "CB"
            || _currentUser.Permissions.Contains(Permissions.PayrollManage, StringComparer.OrdinalIgnoreCase)
            || _currentUser.Permissions.Contains(Permissions.PayrollApprove, StringComparer.OrdinalIgnoreCase))
        {
            var periods = await _dbContext.PayrollPeriods
                .AsNoTracking()
                .Include(p => p.Payslips)
                .Where(p => p.Year == today.Year)
                .OrderBy(p => p.Month)
                .ToListAsync(cancellationToken);

            payrollTrend = periods
                .Select(p =>
                {
                    var slips = isAllScope
                        ? p.Payslips
                        : p.Payslips.Where(ps => scopedEmployeeIds.Contains(ps.EmployeeId)).ToList();
                    return new MonthlyPayrollPointDto(
                        $"T{p.Month:00}/{p.Year}",
                        slips.Sum(ps => ps.GrossSalary),
                        slips.Sum(ps => ps.NetSalary));
                })
                .ToList();
        }

        return new HrAnalyticsDashboardDto(
            new KpiSummaryDto(totalEmployees, newHiresThisMonth, headcountChangePercent, turnoverRate, pendingApprovals, expiringContractsCount),
            deptDist,
            trend,
            attendanceBreakdown,
            payrollTrend
        );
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
