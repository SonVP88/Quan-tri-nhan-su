using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IAttendanceService
{
    Task<AttendanceLogDto> CheckInAsync(CheckInRequest request, CancellationToken cancellationToken = default);
    Task<AttendanceLogDto> CheckOutAsync(CheckOutRequest request, CancellationToken cancellationToken = default);
    Task<MyTimesheetResponse> GetMyTimesheetAsync(int month, int year, CancellationToken cancellationToken = default);
    Task<AttendanceSummaryResponse> GetSummaryAsync(int month, int year, int? departmentId, CancellationToken cancellationToken = default);
    Task<AttendanceLogDto> UpsertManualLogAsync(ManualAttendanceLogRequest request, CancellationToken cancellationToken = default);
}

public class AttendanceService : IAttendanceService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;

    public AttendanceService(QTNSHRMDbContext dbContext, ICurrentUserProvider currentUser)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
    }

    public async Task<AttendanceLogDto> CheckInAsync(CheckInRequest request, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var employee = await _dbContext.Employees
            .Include(e => e.DefaultShift)
            .FirstOrDefaultAsync(e => e.Id == empId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");

        var shift = employee.DefaultShift
            ?? await _dbContext.WorkShifts.FirstOrDefaultAsync(w => w.IsActive, cancellationToken)
            ?? throw new AppException("Chưa cấu hình ca làm việc trong hệ thống.");

        var nowLocal = VietnamTimeHelper.Now();
        var today = DateOnly.FromDateTime(nowLocal);

        var lockedPeriod = await _dbContext.PayrollPeriods
            .AsNoTracking()
            .FirstOrDefaultAsync(p =>
                (p.Status == "Closed" || p.Status == "Locked" || p.Status == "Paid") &&
                p.StartDate <= today && today <= p.EndDate, cancellationToken);
        if (lockedPeriod is not null)
            throw new AppException($"Kỳ lương tháng {lockedPeriod.Month:00}/{lockedPeriod.Year} đã chốt/phát hành, không thể chấm công vào kỳ này.", 400);

        var existing = await _dbContext.AttendanceLogs
            .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == today, cancellationToken);

        if (existing is not null)
            throw new AppException($"Bạn đã check-in hôm nay lúc {existing.CheckInTime:HH:mm}.", 400);

        var shiftStartDt = today.ToDateTime(shift.StartTime);
        var graceDeadline = shiftStartDt.AddMinutes(shift.GraceMinutes);

        int lateMinutes = 0;
        if (!request.IsWfh && nowLocal > graceDeadline)
        {
            lateMinutes = (int)Math.Ceiling((nowLocal - shiftStartDt).TotalMinutes);
        }

        string source = request.IsWfh
            ? "WFH"
            : (request.Latitude.HasValue && request.Longitude.HasValue
                ? $"GPS({request.Latitude:F4},{request.Longitude:F4})"
                : $"IP({_currentUser.IpAddress ?? "Web"})");

        string status = request.IsWfh
            ? "WFH"
            : (lateMinutes > 0 ? "Late" : "Present");

        var log = new AttendanceLog
        {
            EmployeeId = empId,
            WorkShiftId = shift.Id,
            WorkDate = today,
            CheckInTime = nowLocal,
            CheckInSource = source,
            LateMinutes = lateMinutes,
            Status = status,
            Notes = request.Notes?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.AttendanceLogs.Add(log);
        await _dbContext.SaveChangesAsync(cancellationToken);

        return MapDto(log, employee, shift);
    }

    public async Task<AttendanceLogDto> CheckOutAsync(CheckOutRequest request, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var nowLocal = VietnamTimeHelper.Now();
        var today = DateOnly.FromDateTime(nowLocal);

        var lockedPeriod = await _dbContext.PayrollPeriods
            .AsNoTracking()
            .FirstOrDefaultAsync(p =>
                (p.Status == "Closed" || p.Status == "Locked" || p.Status == "Paid") &&
                p.StartDate <= today && today <= p.EndDate, cancellationToken);
        if (lockedPeriod is not null)
            throw new AppException($"Kỳ lương tháng {lockedPeriod.Month:00}/{lockedPeriod.Year} đã chốt/phát hành, không thể chấm công vào kỳ này.", 400);

        var log = await _dbContext.AttendanceLogs
            .Include(a => a.Employee)
            .Include(a => a.WorkShift)
            .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == today, cancellationToken)
            ?? throw new AppException("Bạn chưa check-in hôm nay nên không thể check-out.", 400);

        if (log.CheckOutTime.HasValue)
            throw new AppException($"Bạn đã check-out hôm nay lúc {log.CheckOutTime:HH:mm}.", 400);

        var shift = log.WorkShift;
        var shiftEndDt = today.ToDateTime(shift.EndTime);

        int earlyLeaveMins = 0;
        if (log.Status != "WFH" && nowLocal < shiftEndDt)
        {
            earlyLeaveMins = (int)Math.Ceiling((shiftEndDt - nowLocal).TotalMinutes);
        }

        decimal workHours = 0m;
        if (log.CheckInTime.HasValue)
        {
            var span = nowLocal - log.CheckInTime.Value;
            // Subtract break duration if check-in/out spans across lunch break
            if (shift.BreakStartTime.HasValue && shift.BreakEndTime.HasValue)
            {
                var breakStart = today.ToDateTime(shift.BreakStartTime.Value);
                var breakEnd = today.ToDateTime(shift.BreakEndTime.Value);
                if (log.CheckInTime.Value < breakStart && nowLocal > breakEnd)
                {
                    span -= (breakEnd - breakStart);
                }
            }
            workHours = Math.Max(0m, Math.Round((decimal)span.TotalHours, 2));
        }

        decimal otHours = workHours > shift.WorkingHours
            ? Math.Round(workHours - shift.WorkingHours, 2)
            : 0m;

        string outSource = log.Status == "WFH"
            ? "WFH"
            : (request.Latitude.HasValue && request.Longitude.HasValue
                ? $"GPS({request.Latitude:F4},{request.Longitude:F4})"
                : $"IP({_currentUser.IpAddress ?? "Web"})");

        log.CheckOutTime = nowLocal;
        log.CheckOutSource = outSource;
        log.EarlyLeaveMins = earlyLeaveMins;
        log.WorkHours = workHours;
        log.OvertimeHours = otHours;

        if (log.Status != "WFH")
        {
            if (log.LateMinutes > 0) log.Status = "Late";
            else if (earlyLeaveMins > 0) log.Status = "EarlyLeave";
            else log.Status = "Present";
        }

        if (!string.IsNullOrWhiteSpace(request.Notes))
        {
            log.Notes = string.IsNullOrWhiteSpace(log.Notes)
                ? request.Notes.Trim()
                : $"{log.Notes} | {request.Notes.Trim()}";
        }
        log.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        return MapDto(log, log.Employee, shift);
    }

    public async Task<MyTimesheetResponse> GetMyTimesheetAsync(int month, int year, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var nowLocal = VietnamTimeHelper.Now();
        month = month is >= 1 and <= 12 ? month : nowLocal.Month;
        year = year is >= 2000 and <= 2100 ? year : nowLocal.Year;

        var startDate = new DateOnly(year, month, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);
        var today = DateOnly.FromDateTime(nowLocal);

        var logs = await _dbContext.AttendanceLogs
            .AsNoTracking()
            .Include(a => a.Employee)
            .Include(a => a.WorkShift)
            .Where(a => a.EmployeeId == empId && a.WorkDate >= startDate && a.WorkDate <= endDate)
            .OrderByDescending(a => a.WorkDate)
            .ToListAsync(cancellationToken);

        var todayLogEntity = logs.FirstOrDefault(l => l.WorkDate == today)
            ?? await _dbContext.AttendanceLogs
                .AsNoTracking()
                .Include(a => a.Employee)
                .Include(a => a.WorkShift)
                .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == today, cancellationToken);

        var dtoList = logs.Select(l => MapDto(l, l.Employee, l.WorkShift)).ToList();

        return new MyTimesheetResponse(
            Month: month,
            Year: year,
            TodayLog: todayLogEntity is null ? null : MapDto(todayLogEntity, todayLogEntity.Employee, todayLogEntity.WorkShift),
            PresentDays: logs.Count(l => l.Status is "Present" or "Late" or "EarlyLeave" or "WFH"),
            LateDays: logs.Count(l => l.Status == "Late" || l.LateMinutes > 0),
            WfhDays: logs.Count(l => l.Status == "WFH"),
            TotalWorkHours: logs.Sum(l => l.WorkHours),
            TotalOvertimeHours: logs.Sum(l => l.OvertimeHours),
            Logs: dtoList
        );
    }

    public async Task<AttendanceSummaryResponse> GetSummaryAsync(
        int month,
        int year,
        int? departmentId,
        CancellationToken cancellationToken = default)
    {
        var nowLocal = VietnamTimeHelper.Now();
        month = month is >= 1 and <= 12 ? month : nowLocal.Month;
        year = year is >= 2000 and <= 2100 ? year : nowLocal.Year;

        var daysInMonth = DateTime.DaysInMonth(year, month);
        var startDate = new DateOnly(year, month, 1);
        var endDate = new DateOnly(year, month, daysInMonth);

        var empQuery = _dbContext.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .Where(e => e.Status != "Resigned");

        if (string.Equals(_currentUser.Role, "Manager", StringComparison.OrdinalIgnoreCase) && _currentUser.EmployeeId.HasValue)
        {
            var managedDeptIds = await GetManagedDepartmentIdsAsync(_currentUser.EmployeeId.Value, cancellationToken);
            var mgrEmpId = _currentUser.EmployeeId.Value;
            empQuery = empQuery.Where(e =>
                managedDeptIds.Contains(e.DepartmentId) ||
                e.ManagerId == mgrEmpId ||
                e.Id == mgrEmpId);
        }

        if (departmentId.HasValue)
        {
            empQuery = empQuery.Where(e => e.DepartmentId == departmentId.Value);
        }

        var employees = await empQuery.OrderBy(e => e.EmployeeCode).ToListAsync(cancellationToken);
        var empIds = employees.Select(e => e.Id).ToList();

        var logs = await _dbContext.AttendanceLogs
            .AsNoTracking()
            .Where(a => empIds.Contains(a.EmployeeId) && a.WorkDate >= startDate && a.WorkDate <= endDate)
            .ToListAsync(cancellationToken);

        var logLookup = logs.ToDictionary(l => (l.EmployeeId, l.WorkDate.Day));

        var summaries = employees.Select(emp =>
        {
            var empLogs = logs.Where(l => l.EmployeeId == emp.Id).ToList();
            var days = new List<AttendanceDayCellDto>(daysInMonth);

            for (int day = 1; day <= daysInMonth; day++)
            {
                if (logLookup.TryGetValue((emp.Id, day), out var log))
                {
                    days.Add(new AttendanceDayCellDto(day, log.Status, log.WorkHours, log.LateMinutes, log.CheckInTime, log.CheckOutTime));
                }
                else
                {
                    days.Add(new AttendanceDayCellDto(day, "None", 0m, 0, null, null));
                }
            }

            return new EmployeeAttendanceSummaryDto(
                emp.Id,
                emp.EmployeeCode,
                emp.FullName,
                emp.Department.DepartmentName,
                empLogs.Count(l => l.Status is "Present" or "Late" or "EarlyLeave" or "WFH"),
                empLogs.Count(l => l.Status == "Late" || l.LateMinutes > 0),
                empLogs.Count(l => l.Status == "WFH"),
                empLogs.Sum(l => l.WorkHours),
                empLogs.Sum(l => l.OvertimeHours),
                days
            );
        }).ToList();

        return new AttendanceSummaryResponse(month, year, daysInMonth, summaries);
    }

    public async Task<AttendanceLogDto> UpsertManualLogAsync(ManualAttendanceLogRequest request, CancellationToken cancellationToken = default)
    {
        var lockedPeriod = await _dbContext.PayrollPeriods
            .AsNoTracking()
            .FirstOrDefaultAsync(p =>
                (p.Status == "Closed" || p.Status == "Locked" || p.Status == "Paid") &&
                p.StartDate <= request.WorkDate && request.WorkDate <= p.EndDate, cancellationToken);
        if (lockedPeriod is not null)
            throw new AppException($"Kỳ lương tháng {lockedPeriod.Month:00}/{lockedPeriod.Year} đã chốt/phát hành, không thể sửa log công.", 400);

        var emp = await _dbContext.Employees
            .Include(e => e.DefaultShift)
            .FirstOrDefaultAsync(e => e.Id == request.EmployeeId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy nhân viên.");

        var shift = emp.DefaultShift ?? await _dbContext.WorkShifts.FirstAsync(cancellationToken);

        DateTime? checkInDt = !string.IsNullOrWhiteSpace(request.CheckInTime)
            ? request.WorkDate.ToDateTime(TimeOnly.Parse(request.CheckInTime))
            : null;
        DateTime? checkOutDt = !string.IsNullOrWhiteSpace(request.CheckOutTime)
            ? request.WorkDate.ToDateTime(TimeOnly.Parse(request.CheckOutTime))
            : null;

        int lateMins = 0;
        if (checkInDt.HasValue)
        {
            var grace = request.WorkDate.ToDateTime(shift.StartTime).AddMinutes(shift.GraceMinutes);
            if (checkInDt.Value > grace)
                lateMins = (int)Math.Ceiling((checkInDt.Value - request.WorkDate.ToDateTime(shift.StartTime)).TotalMinutes);
        }

        decimal workHours = 0m;
        if (checkInDt.HasValue && checkOutDt.HasValue && checkOutDt.Value > checkInDt.Value)
        {
            workHours = Math.Max(0m, Math.Round((decimal)(checkOutDt.Value - checkInDt.Value).TotalHours - 1m, 2));
        }

        var log = await _dbContext.AttendanceLogs
            .FirstOrDefaultAsync(a => a.EmployeeId == emp.Id && a.WorkDate == request.WorkDate, cancellationToken);

        if (log is null)
        {
            log = new AttendanceLog
            {
                EmployeeId = emp.Id,
                WorkShiftId = shift.Id,
                WorkDate = request.WorkDate,
                CheckInTime = checkInDt,
                CheckOutTime = checkOutDt,
                CheckInSource = "HRManual",
                CheckOutSource = "HRManual",
                LateMinutes = lateMins,
                WorkHours = workHours,
                Status = request.Status,
                Notes = request.Notes?.Trim(),
                CreatedAt = DateTime.UtcNow
            };
            _dbContext.AttendanceLogs.Add(log);
        }
        else
        {
            log.CheckInTime = checkInDt;
            log.CheckOutTime = checkOutDt;
            log.LateMinutes = lateMins;
            log.WorkHours = workHours;
            log.Status = request.Status;
            log.Notes = request.Notes?.Trim();
            log.UpdatedAt = DateTime.UtcNow;
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
        return MapDto(log, emp, shift);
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
            {
                queue.Enqueue(child.Id);
            }
        }

        return result;
    }

    private static AttendanceLogDto MapDto(AttendanceLog l, Employee emp, WorkShift shift) => new(
        l.Id,
        l.EmployeeId,
        emp.EmployeeCode,
        emp.FullName,
        l.WorkShiftId,
        shift.ShiftName,
        l.WorkDate,
        l.CheckInTime,
        l.CheckOutTime,
        l.CheckInSource,
        l.CheckOutSource,
        l.LateMinutes,
        l.EarlyLeaveMins,
        l.WorkHours,
        l.OvertimeHours,
        l.Status,
        l.Notes
    );
}

