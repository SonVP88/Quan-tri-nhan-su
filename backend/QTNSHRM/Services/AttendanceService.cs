using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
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
    Task<AttendanceDayDetailDto> GetDayDetailAsync(int employeeId, DateOnly workDate, CancellationToken cancellationToken = default);
    Task<AttendanceLogDto> UpsertManualLogAsync(ManualAttendanceLogRequest request, CancellationToken cancellationToken = default);
    Task<NetworkCheckDto> GetNetworkStatusAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<OfficeLocationDto>> GetOfficeLocationsAsync(CancellationToken cancellationToken = default);
    Task<OfficeLocationDto> CreateOfficeLocationAsync(UpsertOfficeLocationRequest request, CancellationToken cancellationToken = default);
    Task<OfficeLocationDto> UpdateOfficeLocationAsync(int id, UpsertOfficeLocationRequest request, CancellationToken cancellationToken = default);
    Task DeleteOfficeLocationAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<AttendanceGroupDto>> GetAttendanceGroupsAsync(CancellationToken cancellationToken = default);
    Task<AttendanceGroupDto> GetAttendanceGroupAsync(int id, CancellationToken cancellationToken = default);
    Task<AttendanceGroupDto> CreateAttendanceGroupAsync(UpsertAttendanceGroupRequest request, CancellationToken cancellationToken = default);
    Task<AttendanceGroupDto> UpdateAttendanceGroupAsync(int id, UpsertAttendanceGroupRequest request, CancellationToken cancellationToken = default);
    Task DeleteAttendanceGroupAsync(int id, CancellationToken cancellationToken = default);
    Task<AttendanceGroupDto?> GetMyAttendanceGroupAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<AttendanceAnomalyDto>> GetAttendanceAnomaliesAsync(int month, int year, int? groupId, CancellationToken cancellationToken = default);
}

public partial class AttendanceService : IAttendanceService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IWebHostEnvironment? _env;
    private readonly ISystemSettingService? _settingService;
    private readonly IFaceRecognizer? _faces;

    public AttendanceService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        IWebHostEnvironment? env = null,
        ISystemSettingService? settingService = null,
        IFaceRecognizer? faces = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _env = env;
        _settingService = settingService;
        _faces = faces;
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

        if (await _dbContext.AttendancePeriods.AsNoTracking().AnyAsync(ap => ap.Year == today.Year && ap.Month == today.Month && ap.Status == "Locked", cancellationToken))
            throw new AppException($"Bảng công tháng {today.Month:00}/{today.Year} đã chốt, không thể chấm công vào kỳ này.", 400);

        var lockedPeriod = await _dbContext.PayrollPeriods
            .AsNoTracking()
            .FirstOrDefaultAsync(p =>
                (p.Status == "Closed" || p.Status == "Locked" || p.Status == "Paid") &&
                p.StartDate <= today && today <= p.EndDate, cancellationToken);
        if (lockedPeriod is not null)
            throw new AppException($"Kỳ lương tháng {lockedPeriod.Month:00}/{lockedPeriod.Year} đã chốt/phát hành, không thể chấm công vào kỳ này.", 400);

        var attendanceGroup = await GetEmployeeAttendanceGroupAsync(empId, cancellationToken);
        if (attendanceGroup is not null)
            return await CheckInWithGroupAsync(employee, request, attendanceGroup, cancellationToken);

        var existing = await _dbContext.AttendanceLogs
            .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == today, cancellationToken);

        if (existing is not null)
            throw new BusinessValidationException("workDate", $"Bạn đã chấm công vào hôm nay lúc {existing.CheckInTime:HH:mm}.");

        var (clientIp, matchedOffice, hasRemoteApproval) = await ValidateOfficeWifiAndGetMatchAsync(
            empId, today, request.IsWfh, cancellationToken, null, request.WifiBssid, request.Latitude, request.Longitude);
        var (faceScore, photoUrl) = await VerifyFaceAndSavePhotoAsync(employee, request.FaceBox, request.PhotoBase64, "in", cancellationToken);

        var shiftStartDt = today.ToDateTime(shift.StartTime);
        var approvedMorningLeave = await GetApprovedLeaveForDateAsync(empId, today, cancellationToken);
        if (approvedMorningLeave is { LeaveSession: "Morning" })
        {
            var attRules = _settingService is not null
                ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
                : new AttendanceRulesSettings();
            var afternoonStart = TimeOnly.TryParse(attRules.AfternoonShiftStart, out var asTime) ? asTime : new TimeOnly(13, 30);
            shiftStartDt = today.ToDateTime(afternoonStart);
        }
        else if (approvedMorningLeave is { LeaveSession: "Hourly", LeaveDurationHours: > 0 } &&
                 approvedMorningLeave.LeaveStartTime <= shift.StartTime)
        {
            shiftStartDt = shiftStartDt.AddHours((double)approvedMorningLeave.LeaveDurationHours.Value);
        }
        shiftStartDt = shiftStartDt.AddMinutes((await LateEarlyPermits.GetAllowanceAsync(_dbContext, empId, today, cancellationToken)).Late);
        var graceDeadline = shiftStartDt.AddMinutes(shift.GraceMinutes);

        int lateMinutes = 0;
        if (!request.IsWfh && !hasRemoteApproval && nowLocal > graceDeadline)
        {
            lateMinutes = (int)Math.Ceiling((nowLocal - shiftStartDt).TotalMinutes);
        }

        string source = (request.IsWfh || hasRemoteApproval)
            ? "WFH"
            : (matchedOffice is not null
                ? $"WiFi:{matchedOffice.WifiLabel ?? matchedOffice.Name}"
                : (request.Latitude.HasValue && request.Longitude.HasValue
                    ? FormattableString.Invariant($"GPS({request.Latitude:F4},{request.Longitude:F4})")
                    : $"IP({clientIp})"));

        string status = (request.IsWfh || hasRemoteApproval)
            ? "WFH"
            : (lateMinutes > 0 ? "Late" : "Present");

        var log = new AttendanceLog
        {
            EmployeeId = empId,
            WorkShiftId = shift.Id,
            WorkDate = today,
            CheckInTime = nowLocal,
            CheckInSource = source,
            CheckInPhotoUrl = photoUrl,
            FaceMatchScore = faceScore,
            CheckInIp = clientIp,
            OfficeLocationId = matchedOffice?.Id,
            LateMinutes = lateMinutes,
            Status = status,
            Notes = request.Notes?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.AttendanceLogs.Add(log);
        await _dbContext.SaveChangesAsync(cancellationToken);

        log.OfficeLocation = matchedOffice;
        return MapDto(log, employee, shift);
    }

    public async Task<AttendanceLogDto> CheckOutAsync(CheckOutRequest request, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var nowLocal = VietnamTimeHelper.Now();
        var today = DateOnly.FromDateTime(nowLocal);

        if (await _dbContext.AttendancePeriods.AsNoTracking().AnyAsync(ap => ap.Year == today.Year && ap.Month == today.Month && ap.Status == "Locked", cancellationToken))
            throw new AppException($"Bảng công tháng {today.Month:00}/{today.Year} đã chốt, không thể chấm công ra trong kỳ này.", 400);

        var lockedPeriod = await _dbContext.PayrollPeriods
            .AsNoTracking()
            .FirstOrDefaultAsync(p =>
                (p.Status == "Closed" || p.Status == "Locked" || p.Status == "Paid") &&
                p.StartDate <= today && today <= p.EndDate, cancellationToken);
        if (lockedPeriod is not null)
            throw new AppException($"Kỳ lương tháng {lockedPeriod.Month:00}/{lockedPeriod.Year} đã chốt/phát hành, không thể chấm công vào kỳ này.", 400);

        var attendanceGroup = await GetEmployeeAttendanceGroupAsync(empId, cancellationToken);
        if (attendanceGroup is not null)
            return await CheckOutWithGroupAsync(request, attendanceGroup, cancellationToken);

        var log = await _dbContext.AttendanceLogs
            .Include(a => a.Employee)
            .Include(a => a.WorkShift)
            .Include(a => a.OfficeLocation)
            .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == today, cancellationToken)
            ?? throw new BusinessValidationException("checkOutTime", "Bạn chưa chấm công vào hôm nay nên không thể chấm công ra.");

        if (log.CheckOutTime.HasValue)
            throw new BusinessValidationException("checkOutTime", $"Bạn đã chấm công ra hôm nay lúc {log.CheckOutTime:HH:mm}.");

        if (log.CheckInTime.HasValue && nowLocal <= log.CheckInTime.Value)
            throw new BusinessValidationException("checkOutTime", "Giờ ra phải lớn hơn giờ vào.");

        await ValidateOfficeWifiAndGetMatchAsync(
            empId, today, log.Status == "WFH", cancellationToken, null, request.WifiBssid, request.Latitude, request.Longitude);
        var (faceScore, photoUrl) = await VerifyFaceAndSavePhotoAsync(log.Employee, request.FaceBox, request.PhotoBase64, "out", cancellationToken);

        var shift = log.WorkShift;
        var shiftEndDt = today.ToDateTime(shift.EndTime);
        var approvedLeave = await GetApprovedLeaveForDateAsync(empId, today, cancellationToken);
        if (approvedLeave is { LeaveSession: "Afternoon" })
        {
            var attRules = _settingService is not null
                ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
                : new AttendanceRulesSettings();
            var morningEnd = TimeOnly.TryParse(attRules.MorningShiftEnd, out var meTime) ? meTime : new TimeOnly(12, 0);
            shiftEndDt = today.ToDateTime(morningEnd);
        }
        else if (approvedLeave is { LeaveSession: "Hourly", LeaveDurationHours: > 0 } &&
                 approvedLeave.LeaveEndTime >= shift.EndTime)
        {
            shiftEndDt = shiftEndDt.AddHours(-(double)approvedLeave.LeaveDurationHours.Value);
        }

        shiftEndDt = shiftEndDt.AddMinutes(-(await LateEarlyPermits.GetAllowanceAsync(_dbContext, empId, today, cancellationToken)).Early);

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
                ? FormattableString.Invariant($"GPS({request.Latitude:F4},{request.Longitude:F4})")
                : $"IP({_currentUser.IpAddress ?? "Web"})");

        log.CheckOutTime = nowLocal;
        log.CheckOutSource = outSource;
        if (!string.IsNullOrWhiteSpace(photoUrl))
            log.CheckOutPhotoUrl = photoUrl;
        if (faceScore.HasValue)
            log.FaceMatchScore = faceScore;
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

    private async Task<ApprovalRequest?> GetApprovedLeaveForDateAsync(int employeeId, DateOnly date, CancellationToken ct)
    {
        var approvedLeaves = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequesterId == employeeId &&
                        (r.RequestType == "Leave" || r.RequestType == "LEAVE") &&
                        r.Status == "Approved")
            .OrderByDescending(r => r.Id)
            .ToListAsync(ct);

        var targetStr = date.ToString("yyyy-MM-dd");
        foreach (var r in approvedLeaves)
        {
            using var doc = JsonDocument.Parse(r.PayloadJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("startDate", out var sEl) && root.TryGetProperty("endDate", out var eEl))
            {
                if (string.CompareOrdinal(sEl.GetString(), targetStr) <= 0 &&
                    string.CompareOrdinal(targetStr, eEl.GetString()) <= 0)
                {
                    return r;
                }
            }
        }
        return null;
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

        var employee = await _dbContext.Employees.AsNoTracking()
            .FirstOrDefaultAsync(e => e.Id == empId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");

        var logs = await _dbContext.AttendanceLogs
            .AsNoTracking()
            .Include(a => a.Employee)
            .Include(a => a.WorkShift)
            .Include(a => a.OfficeLocation)
            .Where(a => a.EmployeeId == empId && a.WorkDate >= startDate && a.WorkDate <= endDate)
            .OrderByDescending(a => a.WorkDate)
            .ToListAsync(cancellationToken);

        var todayLogEntity = logs.FirstOrDefault(l => l.WorkDate == today)
            ?? await _dbContext.AttendanceLogs
                .AsNoTracking()
                .Include(a => a.Employee)
                .Include(a => a.WorkShift)
                .Include(a => a.OfficeLocation)
                .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == today, cancellationToken);

        var dtoList = logs.Select(l => MapDto(l, l.Employee, l.WorkShift)).ToList();
        var logDates = dtoList.Select(l => l.WorkDate).ToHashSet();

        var attendanceRules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();
        var holidays = new Dictionary<DateOnly, string?>();
        foreach (var holiday in attendanceRules.Holidays)
        {
            if (DateOnly.TryParse(holiday.Date, out var holidayDate))
                holidays[holidayDate] = string.IsNullOrWhiteSpace(holiday.Name) ? null : holiday.Name.Trim();
        }

        var scheduleRow = await _dbContext.AttendanceGroupMembers
            .AsNoTracking()
            .Where(m => m.EmployeeId == empId && m.AttendanceGroup.IsActive)
            .Select(m => new
            {
                Days = m.AttendanceGroup.Schedule.Select(s => new { s.DayOfWeek, s.IsWorkingDay }).ToList()
            })
            .FirstOrDefaultAsync(cancellationToken);
        var schedule = scheduleRow?.Days.Count > 0
            ? scheduleRow.Days.ToDictionary(d => d.DayOfWeek, d => d.IsWorkingDay)
            : null;

        var pendingExplanationDates = await GetPendingAttendanceFixDatesAsync(empId, cancellationToken);
        var corrections = await GetApprovedCorrectionsAsync(empId, logs, cancellationToken);
        var permits = await LateEarlyPermits.LoadAsync(_dbContext, empId, startDate, endDate, cancellationToken, includePending: true);
        var days = new List<MyTimesheetDayDto>();
        for (var date = startDate; date <= endDate; date = date.AddDays(1))
        {
            var isEmploymentDay = date >= employee.HireDate
                && (!employee.TerminationDate.HasValue || date <= employee.TerminationDate.Value);
            holidays.TryGetValue(date, out var holidayName);
            var isHoliday = holidays.ContainsKey(date);
            var isWorkingDay = isEmploymentDay && !isHoliday &&
                (schedule is not null
                    ? schedule.TryGetValue((int)date.DayOfWeek, out var workingDay) && workingDay
                    : date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday));

            days.Add(new MyTimesheetDayDto(
                date,
                isWorkingDay,
                isHoliday,
                isEmploymentDay,
                holidayName,
                pendingExplanationDates.Contains(date),
                corrections.GetValueOrDefault(date),
                permits.GetValueOrDefault(date)));
        }

        var standardWorkDays = days.Count(d => d.IsWorkingDay);
        var missingDays = days.Count(d => d.IsWorkingDay && d.WorkDate < today && !logDates.Contains(d.WorkDate));

        return new MyTimesheetResponse(
            Month: month,
            Year: year,
            TodayLog: todayLogEntity is null ? null : MapDto(todayLogEntity, todayLogEntity.Employee, todayLogEntity.WorkShift),
            PresentDays: logs.Count(l => l.Status is "Present" or "Late" or "EarlyLeave" or "WFH"),
            LateDays: logs.Count(l => l.Status == "Late" || l.LateMinutes > 0),
            WfhDays: logs.Count(l => l.Status == "WFH"),
            TotalWorkHours: logs.Sum(l => l.WorkHours),
            TotalOvertimeHours: logs.Sum(l => l.OvertimeHours),
            Logs: dtoList,
            Today: today,
            StandardWorkDays: standardWorkDays,
            MissingDays: missingDays,
            Days: days
        );
    }

    /// <summary>Các ngày đang mang giờ do đơn sửa công đã duyệt, kèm giờ chấm công ban đầu.</summary>
    private async Task<Dictionary<DateOnly, AttendanceCorrectionDto>> GetApprovedCorrectionsAsync(
        int employeeId, IReadOnlyCollection<AttendanceLog> logs, CancellationToken cancellationToken)
    {
        var result = new Dictionary<DateOnly, AttendanceCorrectionDto>();
        var fixedLogs = logs.Where(l => l.CheckInSource == "ManualExplanation").ToDictionary(l => l.WorkDate);
        if (fixedLogs.Count == 0) return result;

        var approved = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequesterId == employeeId && r.Status == "Approved"
                && (r.RequestType == "AttendanceFix" || r.RequestType == "ATTENDANCE_EXPLANATION"))
            .OrderBy(r => r.CompletedAt).ThenBy(r => r.Id)
            .Select(r => new { r.RequestCode, r.PayloadJson, r.CompletedAt })
            .ToListAsync(cancellationToken);
        foreach (var item in approved)
        {
            var payload = JsonNode.Parse(item.PayloadJson);
            // Đơn duyệt trước khi hệ thống lưu giờ cũ thì không có gì để đối chiếu.
            if (payload?["approvedLateMinutes"] is null ||
                !DateOnly.TryParse(payload["workDate"]?.ToString(), out var date) || !fixedLogs.ContainsKey(date)) continue;

            // Sửa nhiều lần trong một ngày: giữ giờ chấm công thật của lần đầu.
            if (result.TryGetValue(date, out var first))
            {
                result[date] = first with { RequestCode = item.RequestCode, ApprovedAt = item.CompletedAt };
                continue;
            }
            var previous = payload["previousLog"];
            result[date] = new AttendanceCorrectionDto(
                item.RequestCode,
                previous?["CheckInTime"]?.GetValue<DateTime>(),
                previous?["CheckOutTime"]?.GetValue<DateTime>(),
                previous?["LateMinutes"]?.GetValue<int>() ?? 0,
                previous?["EarlyLeaveMins"]?.GetValue<int>() ?? 0,
                item.CompletedAt,
                previous?["CheckInSource"]?.ToString(),
                previous?["CheckOutSource"]?.ToString());
        }

        // Ngày đã được Nhân sự sửa tay sau đó thì giờ hiện tại không còn là của đơn.
        foreach (var date in result.Keys.ToList())
            if (fixedLogs[date].Notes?.EndsWith(result[date].RequestCode, StringComparison.Ordinal) != true) result.Remove(date);
        return result;
    }

    private async Task<HashSet<DateOnly>> GetPendingAttendanceFixDatesAsync(int employeeId, CancellationToken cancellationToken)
    {
        var payloads = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequesterId == employeeId
                && r.Status == "Pending"
                && (r.RequestType == "AttendanceFix" || r.RequestType == "ATTENDANCE_EXPLANATION"))
            .Select(r => r.PayloadJson)
            .ToListAsync(cancellationToken);
        var dates = new HashSet<DateOnly>();
        foreach (var payload in payloads)
        {
            if (string.IsNullOrWhiteSpace(payload)) continue;
            try
            {
                using var doc = JsonDocument.Parse(payload);
                if (doc.RootElement.TryGetProperty("workDate", out var workDateElement))
                {
                    var raw = workDateElement.GetString();
                    if (DateOnly.TryParse(raw, out var workDate)) dates.Add(workDate);
                }
            }
            catch (JsonException)
            {
                // Bỏ qua payload lỗi; nhật ký công vẫn được hiển thị bình thường.
            }
        }
        return dates;
    }

    /// <summary>Giới hạn danh sách nhân viên theo phạm vi dữ liệu của người đang xem.</summary>
    private async Task<IQueryable<Employee>> ApplyDataScopeAsync(IQueryable<Employee> empQuery, CancellationToken cancellationToken)
    {
        var dataScope = GetEffectiveDataScope();
        if (string.Equals(dataScope, "Self", StringComparison.OrdinalIgnoreCase))
        {
            var selfEmpId = _currentUser.EmployeeId;
            empQuery = selfEmpId.HasValue
                ? empQuery.Where(e => e.Id == selfEmpId.Value)
                : empQuery.Where(e => false);
        }
        else if (string.Equals(dataScope, "DepartmentSubtree", StringComparison.OrdinalIgnoreCase) && _currentUser.EmployeeId.HasValue)
        {
            var managedDeptIds = await GetManagedDepartmentIdsAsync(_currentUser.EmployeeId.Value, cancellationToken);
            var mgrEmpId = _currentUser.EmployeeId.Value;
            empQuery = empQuery.Where(e =>
                managedDeptIds.Contains(e.DepartmentId) ||
                e.ManagerId == mgrEmpId ||
                e.Id == mgrEmpId);
        }
        return empQuery;
    }

    public async Task<AttendanceDayDetailDto> GetDayDetailAsync(int employeeId, DateOnly workDate, CancellationToken cancellationToken = default)
    {
        var visible = await ApplyDataScopeAsync(
            _dbContext.Employees.AsNoTracking().Include(e => e.DefaultShift).Where(e => e.Id == employeeId), cancellationToken);
        var employee = await visible.FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy nhân viên trong phạm vi bạn được xem.");

        var log = await _dbContext.AttendanceLogs.AsNoTracking()
            .Include(a => a.WorkShift)
            .Include(a => a.OfficeLocation)
            .FirstOrDefaultAsync(a => a.EmployeeId == employeeId && a.WorkDate == workDate, cancellationToken);
        var shift = log?.WorkShift ?? employee.DefaultShift
            ?? await _dbContext.WorkShifts.AsNoTracking().OrderBy(w => w.Id).FirstAsync(cancellationToken);

        var punches = await (
            from punch in _dbContext.AttendancePunches.AsNoTracking()
            where punch.EmployeeId == employeeId && punch.WorkDate == workDate
            join office in _dbContext.OfficeLocations.AsNoTracking() on punch.OfficeLocationId equals (int?)office.Id into offices
            from office in offices.DefaultIfEmpty()
            orderby punch.CheckInTime
            select new AttendancePunchDto(
                punch.CheckInTime, punch.CheckOutTime, punch.CheckInSource, punch.CheckOutSource,
                punch.CheckInPhotoUrl, punch.CheckOutPhotoUrl, punch.FaceMatchScore, punch.CheckInIp,
                office != null ? office.Name : null)).ToListAsync(cancellationToken);

        var corrections = log is null
            ? new Dictionary<DateOnly, AttendanceCorrectionDto>()
            : await GetApprovedCorrectionsAsync(employeeId, new[] { log }, cancellationToken);
        var pendingDates = await GetPendingAttendanceFixDatesAsync(employeeId, cancellationToken);

        return new AttendanceDayDetailDto(
            employeeId, workDate, shift.ShiftName, shift.StartTime, shift.EndTime, shift.GraceMinutes,
            log is null ? null : MapDto(log, employee, shift),
            punches, corrections.GetValueOrDefault(workDate), pendingDates.Contains(workDate),
            (await LateEarlyPermits.LoadAsync(_dbContext, employeeId, workDate, workDate, cancellationToken, includePending: true)).GetValueOrDefault(workDate));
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

        empQuery = await ApplyDataScopeAsync(empQuery, cancellationToken);

        if (departmentId.HasValue)
        {
            empQuery = empQuery.Where(e => e.DepartmentId == departmentId.Value);
        }

        var employees = await empQuery.OrderBy(e => e.EmployeeCode).ToListAsync(cancellationToken);
        var empIds = employees.Select(e => e.Id).ToList();

        var logs = await _dbContext.AttendanceLogs
            .AsNoTracking()
            .Include(a => a.OfficeLocation)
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
                    days.Add(new AttendanceDayCellDto(
                        day, log.Status, log.WorkHours, log.LateMinutes, log.CheckInTime, log.CheckOutTime,
                        log.CheckInPhotoUrl, log.CheckOutPhotoUrl, log.FaceMatchScore, log.CheckInIp,
                        log.OfficeLocation?.WifiLabel ?? log.OfficeLocation?.Name,
                        log.CheckInSource == "ManualExplanation"));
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
                days,
                emp.AvatarUrl
            );
        }).ToList();

        return new AttendanceSummaryResponse(month, year, daysInMonth, summaries);
    }

    public async Task<AttendanceLogDto> UpsertManualLogAsync(ManualAttendanceLogRequest request, CancellationToken cancellationToken = default)
    {
        if (await _dbContext.AttendancePeriods.AsNoTracking().AnyAsync(ap => ap.Year == request.WorkDate.Year && ap.Month == request.WorkDate.Month && ap.Status == "Locked", cancellationToken))
            throw new AppException($"Bảng công tháng {request.WorkDate.Month:00}/{request.WorkDate.Year} đã chốt, không thể sửa bản ghi chấm công.", 400);
        var lockedPeriod = await _dbContext.PayrollPeriods
            .AsNoTracking()
            .FirstOrDefaultAsync(p =>
                (p.Status == "Closed" || p.Status == "Locked" || p.Status == "Paid") &&
                p.StartDate <= request.WorkDate && request.WorkDate <= p.EndDate, cancellationToken);
        if (lockedPeriod is not null)
            throw new AppException($"Kỳ lương tháng {lockedPeriod.Month:00}/{lockedPeriod.Year} đã chốt/phát hành, không thể sửa bản ghi chấm công.", 400);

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
            var allowed = (await LateEarlyPermits.GetAllowanceAsync(_dbContext, emp.Id, request.WorkDate, cancellationToken)).Late;
            var expectedStart = request.WorkDate.ToDateTime(shift.StartTime).AddMinutes(allowed);
            if (checkInDt.Value > expectedStart.AddMinutes(shift.GraceMinutes))
                lateMins = (int)Math.Ceiling((checkInDt.Value - expectedStart).TotalMinutes);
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

    private string GetEffectiveDataScope()
    {
        var scope = _currentUser.DataScope;
        if (!string.IsNullOrWhiteSpace(scope))
            return scope.Trim();

        // Tương thích token cũ chưa có claim DataScope
        var role = _currentUser.Role ?? string.Empty;
        if (role.Equals("Employee", StringComparison.OrdinalIgnoreCase)) return "Self";
        if (role.Equals("Manager", StringComparison.OrdinalIgnoreCase)) return "DepartmentSubtree";
        return "All";
    }

    public async Task<NetworkCheckDto> GetNetworkStatusAsync(CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var employee = await _dbContext.Employees.AsNoTracking().Include(e => e.DefaultShift).FirstAsync(e => e.Id == empId, cancellationToken);
        // Cùng cách chọn ca với lúc chấm công vào
        var shift = employee.DefaultShift ?? await _dbContext.WorkShifts.AsNoTracking().FirstOrDefaultAsync(w => w.IsActive, cancellationToken);
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var clientIp = _currentUser.IpAddress ?? "127.0.0.1";
        var offices = await _dbContext.OfficeLocations.AsNoTracking().Where(o => o.IsActive).ToListAsync(cancellationToken);
        var attRules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();
        var matched = offices.FirstOrDefault(o => IsIpAllowed(clientIp, ParseIps(o.AllowedIpsJson)));
        var fallback = matched ?? offices.FirstOrDefault();
        var hasRemote = await HasApprovedWfhOrTripTodayAsync(empId, today, cancellationToken);

        return new NetworkCheckDto(
            ClientIp: clientIp,
            IsOfficeWifi: !attRules.RequireOfficeWifi || matched is not null || offices.Count == 0,
            HasApprovedRemoteToday: hasRemote,
            OfficeLocationId: matched?.Id,
            OfficeName: matched?.Name ?? fallback?.Name,
            WifiLabel: matched?.WifiLabel ?? fallback?.WifiLabel,
            RequireFaceMatch: attRules.RequireFaceMatch,
            FaceMatchThreshold: attRules.FaceMatchThreshold,
            HasRegisteredFace: FaceTemplates.IsRegistered(employee.FaceDescriptorJson),
            FacePendingReview: employee.FacePendingDescriptorJson is not null,
            ShiftName: shift?.ShiftName,
            ShiftStart: shift?.StartTime,
            ShiftEnd: shift?.EndTime
        );
    }

    public async Task<IReadOnlyList<OfficeLocationDto>> GetOfficeLocationsAsync(CancellationToken cancellationToken = default)
    {
        var list = await _dbContext.OfficeLocations
            .AsNoTracking()
            .OrderBy(o => o.Id)
            .ToListAsync(cancellationToken);
        return list.Select(MapOfficeDto).ToList();
    }

    public async Task<OfficeLocationDto> CreateOfficeLocationAsync(UpsertOfficeLocationRequest request, CancellationToken cancellationToken = default)
    {
        var entity = new OfficeLocation
        {
            Name = request.Name.Trim(),
            AllowedIpsJson = JsonSerializer.Serialize(request.AllowedIps ?? Array.Empty<string>()),
            WifiBssidsJson = JsonSerializer.Serialize(request.WifiBssids ?? Array.Empty<string>()),
            WifiLabel = request.WifiLabel?.Trim(),
            Latitude = request.Latitude,
            Longitude = request.Longitude,
            RadiusMeters = request.RadiusMeters,
            RequireFaceMatch = request.RequireFaceMatch,
            FaceMatchThreshold = request.FaceMatchThreshold,
            IsActive = request.IsActive,
            CreatedAt = DateTime.UtcNow
        };
        _dbContext.OfficeLocations.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
        return MapOfficeDto(entity);
    }

    public async Task<OfficeLocationDto> UpdateOfficeLocationAsync(int id, UpsertOfficeLocationRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.OfficeLocations.FirstOrDefaultAsync(o => o.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy văn phòng mã {id}.");

        entity.Name = request.Name.Trim();
        entity.AllowedIpsJson = JsonSerializer.Serialize(request.AllowedIps ?? Array.Empty<string>());
        entity.WifiBssidsJson = JsonSerializer.Serialize(request.WifiBssids ?? Array.Empty<string>());
        entity.WifiLabel = request.WifiLabel?.Trim();
        entity.Latitude = request.Latitude;
        entity.Longitude = request.Longitude;
        entity.RadiusMeters = request.RadiusMeters;
        entity.RequireFaceMatch = request.RequireFaceMatch;
        entity.FaceMatchThreshold = request.FaceMatchThreshold;
        entity.IsActive = request.IsActive;
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return MapOfficeDto(entity);
    }

    public async Task DeleteOfficeLocationAsync(int id, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.OfficeLocations.FirstOrDefaultAsync(o => o.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy văn phòng mã {id}.");
        _dbContext.OfficeLocations.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    private async Task<(string ClientIp, OfficeLocation? MatchedOffice, bool HasRemoteApproval)> ValidateOfficeWifiAndGetMatchAsync(
        int empId,
        DateOnly today,
        bool isWfhRequest,
        CancellationToken cancellationToken,
        AttendanceGroup? group = null,
        string? wifiBssid = null,
        double? latitude = null,
        double? longitude = null)
    {
        var clientIp = _currentUser.IpAddress ?? "127.0.0.1";
        var offices = await _dbContext.OfficeLocations
            .AsNoTracking()
            .Where(o => o.IsActive)
            .ToListAsync(cancellationToken);

        var attRules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();

        var allowWifiMethod = group?.AllowWifi ?? true;
        var allowGpsMethod = group?.AllowGps ?? true;
        OfficeLocation? matched = null;
        if (allowWifiMethod)
        {
            matched = offices.FirstOrDefault(o =>
                IsIpAllowed(clientIp, ParseIps(o.AllowedIpsJson)) ||
                IsBssidAllowed(wifiBssid, ParseIps(o.WifiBssidsJson)));
        }
        if (matched is null && allowGpsMethod && latitude.HasValue && longitude.HasValue)
        {
            matched = offices
                .Where(o => o.Latitude.HasValue && o.Longitude.HasValue &&
                            DistanceMeters(latitude.Value, longitude.Value, (double)o.Latitude!.Value, (double)o.Longitude!.Value) <= o.RadiusMeters)
                .OrderBy(o => DistanceMeters(latitude.Value, longitude.Value, (double)o.Latitude!.Value, (double)o.Longitude!.Value))
                .FirstOrDefault();
        }
        var hasRemote = await HasApprovedWfhOrTripTodayAsync(empId, today, cancellationToken);

        var requireOfficeNetwork = group?.RequireOfficeNetwork ?? attRules.RequireOfficeWifi;
        var allowWfhBypass = group?.AllowWfhBypassNetwork ?? attRules.AllowWfhBypassWifi;
        if (requireOfficeNetwork && offices.Count > 0 && matched is null && !hasRemote && !(allowWfhBypass && isWfhRequest))
        {
            throw new AppException(
                $"IP hiện tại ({clientIp}) không thuộc mạng Wi-Fi văn phòng được phép chấm công. Vui lòng kết nối Wi-Fi công ty hoặc gửi đơn Làm từ xa/Công tác.",
                400);
        }

        return (clientIp, matched ?? offices.FirstOrDefault(), hasRemote);
    }

    private async Task<(decimal? Score, string? PhotoUrl)> VerifyFaceAndSavePhotoAsync(
        Employee employee,
        double[]? faceBox,
        string? photoBase64,
        string tag,
        CancellationToken cancellationToken,
        AttendanceGroup? group = null)
    {
        var attRules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();

        decimal? score = null;
        var requireFace = group?.RequireFaceMatch ?? attRules.RequireFaceMatch;
        var threshold = group?.FaceMatchThreshold ?? attRules.FaceMatchThreshold;

        var templates = FaceTemplates.Parse(employee.FaceDescriptorJson);
        if (requireFace)
        {
            if (templates.Length < FaceTemplates.RequiredAngles)
            {
                if (employee.FacePendingDescriptorJson is not null)
                    throw new AppException("Ảnh khuôn mặt của bạn đang chờ Nhân sự duyệt. Trong lúc chờ, hãy gửi quản lý xác minh lần chấm công này.", 400);
                throw new AppException(
                    "Bạn chưa đăng ký khuôn mặt chấm công đủ các góc. Vui lòng vào Hồ sơ cá nhân > Đăng ký khuôn mặt để cấu hình trước khi chấm công.",
                    400);
            }

            if (string.IsNullOrWhiteSpace(photoBase64))
                throw new AppException("Vui lòng bật máy ảnh và chụp khuôn mặt để xác thực chấm công.", 400);

            score = FaceTemplates.Score(DescribeFace(photoBase64, faceBox), templates);
            if (score < threshold)
            {
                throw new AppException(
                    $"Xác thực khuôn mặt không đạt ({score:F1}% < {threshold:F0}%). Vui lòng giữ thẳng mặt và thử lại.",
                    400);
            }
        }
        else if (templates.Length > 0 && faceBox is not null && !string.IsNullOrWhiteSpace(photoBase64))
        {
            score = FaceTemplates.Score(DescribeFace(photoBase64, faceBox), templates);
        }

        if (string.IsNullOrWhiteSpace(photoBase64) || _env is null) return (score, null);
        var photoUrl = await FacePhotos.SaveAsync(FacePhotos.Decode(photoBase64), _env,
            $"attendance/{VietnamTimeHelper.Now():yyyyMM}", $"att_{tag}_{employee.Id}", cancellationToken);
        return (score, photoUrl);
    }

    private double[] DescribeFace(string photoBase64, double[]? box) =>
        (_faces ?? throw new InvalidOperationException("Chưa cấu hình bộ nhận diện khuôn mặt."))
            .Describe(FacePhotos.Decode(photoBase64), box);

    private async Task<bool> HasApprovedWfhOrTripTodayAsync(int empId, DateOnly today, CancellationToken cancellationToken)
    {
        var approved = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => r.RequesterId == empId &&
                        r.Status == "Approved" &&
                        (r.RequestType == "WFH" || r.RequestType == "BusinessTrip" || r.RequestType == "BUSINESS_TRIP"))
            .Select(r => r.PayloadJson)
            .ToListAsync(cancellationToken);

        foreach (var json in approved)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;
                if (root.TryGetProperty("startDate", out var sEl) && root.TryGetProperty("endDate", out var eEl))
                {
                    var s = DateOnly.Parse(sEl.GetString()!);
                    var e = DateOnly.Parse(eEl.GetString()!);
                    if (s <= today && today <= e) return true;
                }
            }
            catch { /* ignore malformed payload */ }
        }
        return false;
    }

    private static List<string> ParseIps(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new List<string>();
        try { return JsonSerializer.Deserialize<List<string>>(json) ?? new List<string>(); }
        catch { return new List<string>(); }
    }

    private static string NormalizeBssid(string? value)
        => (value ?? string.Empty).Trim().Replace(":", string.Empty).Replace("-", string.Empty).ToLowerInvariant();

    private static bool IsBssidAllowed(string? wifiBssid, IReadOnlyList<string> allowedBssids)
    {
        if (string.IsNullOrWhiteSpace(wifiBssid) || allowedBssids.Count == 0) return false;
        var normalized = NormalizeBssid(wifiBssid);
        return allowedBssids.Any(b => NormalizeBssid(b) == normalized);
    }

    private static double DistanceMeters(double lat1, double lon1, double lat2, double lon2)
    {
        const double earthRadius = 6_371_000;
        var dLat = (lat2 - lat1) * Math.PI / 180.0;
        var dLon = (lon2 - lon1) * Math.PI / 180.0;
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2)
                + Math.Cos(lat1 * Math.PI / 180.0) * Math.Cos(lat2 * Math.PI / 180.0)
                * Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        return earthRadius * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
    }

    private static bool IsIpAllowed(string clientIp, IReadOnlyList<string> allowedIps)
    {
        if (allowedIps.Count == 0) return false;
        if (!IPAddress.TryParse(clientIp, out var clientAddr)) return false;

        var normalizedClient = clientAddr.ToString();
        var isLocal = IPAddress.IsLoopback(clientAddr);

        foreach (var entry in allowedIps)
        {
            var trimmed = entry.Trim();
            if (string.IsNullOrEmpty(trimmed)) continue;

            if (trimmed.Contains('/'))
            {
                var parts = trimmed.Split('/');
                if (parts.Length == 2 && IPAddress.TryParse(parts[0], out var baseIp) && int.TryParse(parts[1], out var prefix))
                {
                    if (IsInCidr(clientAddr, baseIp, prefix)) return true;
                }
            }
            else if (IPAddress.TryParse(trimmed, out var allowedAddr))
            {
                if (allowedAddr.Equals(clientAddr) || allowedAddr.ToString() == normalizedClient) return true;
                if (isLocal && IPAddress.IsLoopback(allowedAddr)) return true;
            }
        }
        return false;
    }

    private static bool IsInCidr(IPAddress address, IPAddress network, int prefixLength)
    {
        var addrBytes = address.GetAddressBytes();
        var netBytes = network.GetAddressBytes();
        if (addrBytes.Length != netBytes.Length) return false;

        int fullBytes = prefixLength / 8;
        int remainingBits = prefixLength % 8;

        for (int i = 0; i < fullBytes && i < addrBytes.Length; i++)
        {
            if (addrBytes[i] != netBytes[i]) return false;
        }
        if (remainingBits > 0 && fullBytes < addrBytes.Length)
        {
            int mask = (byte)(0xFF << (8 - remainingBits));
            if ((addrBytes[fullBytes] & mask) != (netBytes[fullBytes] & mask)) return false;
        }
        return true;
    }

    private static OfficeLocationDto MapOfficeDto(OfficeLocation o) => new(
        o.Id, o.Name, ParseIps(o.AllowedIpsJson), o.WifiLabel, o.Latitude, o.Longitude,
        o.RadiusMeters, o.RequireFaceMatch, o.FaceMatchThreshold, o.IsActive, ParseIps(o.WifiBssidsJson));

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
        l.CheckInPhotoUrl,
        l.CheckOutPhotoUrl,
        l.FaceMatchScore,
        l.CheckInIp,
        l.OfficeLocationId,
        l.OfficeLocation?.Name,
        l.OfficeLocation?.WifiLabel,
        l.LateMinutes,
        l.EarlyLeaveMins,
        l.WorkHours,
        l.OvertimeHours,
        l.Status,
        l.Notes
    );
}
