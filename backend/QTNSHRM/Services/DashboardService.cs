using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public record DashboardPersonDto(int EmployeeId, string EmployeeCode, string FullName, string Detail);
public record DashboardTeamDto(int Total, bool IsWorkingDay, int CheckedIn, int Late,
    IReadOnlyList<DashboardPersonDto> OnLeave, IReadOnlyList<DashboardPersonDto> Remote, IReadOnlyList<DashboardPersonDto> NotCheckedIn);
public record DashboardHrDto(IReadOnlyList<DashboardPersonDto> Contracts, IReadOnlyList<DashboardPersonDto> Probations,
    IReadOnlyList<DashboardPersonDto> Leaving, int OverdueChecklistItems);
public record DashboardExecutiveDto(int Headcount, int HiredThisMonth, int LeftThisMonth, int PendingRequests, int PayrollWaitingApproval);
public record DashboardOverviewDto(DashboardTeamDto? Team, DashboardHrDto? Hr, DashboardExecutiveDto? Executive);

public interface IDashboardService
{
    Task<DashboardOverviewDto> GetOverviewAsync(CancellationToken ct = default);
}

/// <summary>Số liệu "cần chú ý hôm nay" theo vai trò. Nhân viên thường không nhận dữ liệu của người khác.</summary>
public class DashboardService : IDashboardService
{
    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _user;
    private readonly ISystemSettingService? _settings;

    public DashboardService(QTNSHRMDbContext db, ICurrentUserProvider user, ISystemSettingService? settings = null)
    {
        _db = db;
        _user = user;
        _settings = settings;
    }

    public async Task<DashboardOverviewDto> GetOverviewAsync(CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var isHr = _user.IsHr();
        var isExecutive = _user.Has(Permissions.PayrollApprove);
        return new DashboardOverviewDto(
            isHr || isExecutive || _user.IsManager() ? await GetTeamAsync(isHr || isExecutive, today, ct) : null,
            isHr ? await GetHrAsync(today, ct) : null,
            isExecutive ? await GetExecutiveAsync(today, ct) : null);
    }

    private async Task<DashboardTeamDto?> GetTeamAsync(bool wholeCompany, DateOnly today, CancellationToken ct)
    {
        var query = _db.Employees.AsNoTracking()
            .Where(e => e.Status != "Resigned" && e.HireDate <= today && (e.TerminationDate == null || e.TerminationDate >= today));
        if (!wholeCompany)
        {
            if (_user.EmployeeId is not int me) return null;
            var deptIds = await GetManagedDepartmentIdsAsync(me, ct);
            query = query.Where(e => e.Id != me && (e.ManagerId == me || deptIds.Contains(e.DepartmentId)));
        }

        var people = await query.OrderBy(e => e.EmployeeCode)
            .Select(e => new { e.Id, e.EmployeeCode, e.FullName, Department = e.Department.DepartmentName })
            .ToListAsync(ct);
        if (people.Count == 0) return null;

        var ids = people.Select(p => p.Id).ToList();
        var logs = await _db.AttendanceLogs.AsNoTracking()
            .Where(a => a.WorkDate == today && ids.Contains(a.EmployeeId))
            .Select(a => new { a.EmployeeId, a.Status, a.CheckInTime, a.LateMinutes })
            .ToDictionaryAsync(a => a.EmployeeId, ct);

        var attendance = _settings is null
            ? new AttendanceRulesSettings()
            : await _settings.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, ct);
        var isWorkingDay = today.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)
            && !attendance.Holidays.Any(h => DateOnly.TryParse(h.Date, out var d) && d == today);

        var onLeave = new List<DashboardPersonDto>();
        var remote = new List<DashboardPersonDto>();
        var missing = new List<DashboardPersonDto>();
        int checkedIn = 0, late = 0;
        foreach (var p in people)
        {
            var log = logs.GetValueOrDefault(p.Id);
            var dto = new DashboardPersonDto(p.Id, p.EmployeeCode, p.FullName, p.Department);
            if (log?.Status == "OnLeave" && log.CheckInTime is null) onLeave.Add(dto);
            else if (log?.Status == "WFH") remote.Add(dto);
            else if (log?.CheckInTime is not null)
            {
                checkedIn++;
                if (log.LateMinutes > 0) late++;
            }
            // Có bản ghi "Present" mà không có giờ vào là đi công tác đã duyệt
            else if (log?.Status == "Present") remote.Add(dto);
            else if (isWorkingDay) missing.Add(dto);
        }
        return new DashboardTeamDto(people.Count, isWorkingDay, checkedIn, late, onLeave, remote, missing);
    }

    private async Task<DashboardHrDto> GetHrAsync(DateOnly today, CancellationToken ct)
    {
        var rules = _settings is null
            ? new AutomationRulesSettings()
            : await _settings.GetAsync<AutomationRulesSettings>(SettingKeys.AutomationRules, ct);

        var limit = today.AddDays(30);
        var contracts = (await _db.Contracts.AsNoTracking()
                .Where(c => (c.Status == "Active" || c.Status == "Expired") && c.EndDate != null && c.EndDate <= limit && c.Employee.Status != "Resigned"
                    && !_db.Contracts.Any(n => n.EmployeeId == c.EmployeeId && n.StartDate > c.StartDate && (n.Status == "Active" || n.Status == "Draft")))
                .OrderBy(c => c.EndDate)
                .Select(c => new { c.EmployeeId, c.Employee.EmployeeCode, c.Employee.FullName, End = c.EndDate!.Value })
                .ToListAsync(ct))
            .Select(c => new DashboardPersonDto(c.EmployeeId, c.EmployeeCode, c.FullName, Remaining(c.End, today))).ToList();

        var onProbation = await _db.Employees.AsNoTracking().Where(e => e.Status == "Probation").ToListAsync(ct);
        var ends = await ProbationPolicy.GetEndDatesAsync(_db, rules, onProbation, ct);
        var probations = onProbation.Where(e => ends[e.Id] <= limit).OrderBy(e => ends[e.Id])
            .Select(e => new DashboardPersonDto(e.Id, e.EmployeeCode, e.FullName, Remaining(ends[e.Id], today))).ToList();

        var leaving = (await _db.Employees.AsNoTracking()
                .Where(e => e.Status != "Resigned" && e.TerminationDate != null)
                .OrderBy(e => e.TerminationDate).ToListAsync(ct))
            .Select(e => new DashboardPersonDto(e.Id, e.EmployeeCode, e.FullName, $"Làm đến {e.TerminationDate:dd/MM/yyyy}")).ToList();

        var now = DateTime.UtcNow;
        var overdue = await _db.LifecycleChecklistTasks.AsNoTracking()
            .CountAsync(t => !t.IsCompleted && t.DueDate < now
                && !_db.WorkTasks.Any(w => w.Id == t.WorkTaskId && (w.Status == "Done" || w.Status == "Cancelled")), ct);
        return new DashboardHrDto(contracts, probations, leaving, overdue);
    }

    private async Task<DashboardExecutiveDto> GetExecutiveAsync(DateOnly today, CancellationToken ct)
    {
        var from = new DateOnly(today.Year, today.Month, 1);
        var to = from.AddMonths(1).AddDays(-1);
        return new DashboardExecutiveDto(
            await _db.Employees.CountAsync(e => e.Status != "Resigned" && e.HireDate <= today, ct),
            await _db.Employees.CountAsync(e => e.HireDate >= from && e.HireDate <= to, ct),
            await _db.Employees.CountAsync(e => e.TerminationDate >= from && e.TerminationDate <= to, ct),
            await _db.ApprovalRequests.CountAsync(r => r.Status == "Pending", ct),
            await _db.PayrollPeriods.CountAsync(p => p.Status == "PendingApproval", ct));
    }

    private static string Remaining(DateOnly end, DateOnly today)
    {
        var days = end.DayNumber - today.DayNumber;
        return days < 0 ? $"Quá hạn {-days} ngày" : days == 0 ? "Hết hạn hôm nay" : $"Còn {days} ngày";
    }

    private async Task<List<int>> GetManagedDepartmentIdsAsync(int managerId, CancellationToken ct)
    {
        var all = await _db.Departments.AsNoTracking().Select(d => new { d.Id, d.ParentId, d.ManagerId }).ToListAsync(ct);
        var result = new HashSet<int>();
        var queue = new Queue<int>(all.Where(d => d.ManagerId == managerId).Select(d => d.Id));
        while (queue.Count > 0)
        {
            var id = queue.Dequeue();
            if (!result.Add(id)) continue;
            foreach (var child in all.Where(d => d.ParentId == id)) queue.Enqueue(child.Id);
        }
        return result.ToList();
    }
}
