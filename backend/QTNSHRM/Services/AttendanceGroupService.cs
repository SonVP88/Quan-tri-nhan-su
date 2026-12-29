using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

public partial class AttendanceService
{
    public async Task<IReadOnlyList<AttendanceGroupDto>> GetAttendanceGroupsAsync(CancellationToken cancellationToken = default)
    {
        var groups = await _dbContext.AttendanceGroups
            .AsNoTracking()
            .Include(g => g.Shifts).ThenInclude(s => s.WorkShift)
            .Include(g => g.Schedule).ThenInclude(s => s.WorkShift)
            .Include(g => g.Members).ThenInclude(m => m.Employee).ThenInclude(e => e.Department)
            .OrderBy(g => g.GroupName)
            .ToListAsync(cancellationToken);
        return groups.Select(MapGroupDto).ToList();
    }

    public async Task<AttendanceGroupDto> GetAttendanceGroupAsync(int id, CancellationToken cancellationToken = default)
    {
        var group = await LoadGroupAsync(id, cancellationToken);
        return MapGroupDto(group);
    }

    public async Task<AttendanceGroupDto?> GetMyAttendanceGroupAsync(CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId;
        if (!empId.HasValue) return null;
        var membership = await _dbContext.AttendanceGroupMembers
            .AsNoTracking()
            .Where(m => m.EmployeeId == empId.Value && m.AttendanceGroup.IsActive)
            .Select(m => new { m.AttendanceGroupId })
            .FirstOrDefaultAsync(cancellationToken);
        return membership is null ? null : await GetAttendanceGroupAsync(membership.AttendanceGroupId, cancellationToken);
    }

    public async Task<AttendanceGroupDto> CreateAttendanceGroupAsync(UpsertAttendanceGroupRequest request, CancellationToken cancellationToken = default)
    {
        ValidateGroupFields(request);
        var shiftIds = NormalizeIds(request.ShiftIds);
        if (shiftIds.Count == 0)
            throw new AppException("Nhóm chấm công phải có ít nhất một ca làm việc.");
        var employeeIds = NormalizeIds(request.EmployeeIds);
        await ValidateGroupReferencesAsync(shiftIds, employeeIds, cancellationToken);
        var defaultShiftId = ResolveDefaultShiftId(shiftIds, request.DefaultShiftId);
        var code = request.GroupCode.Trim();
        if (await _dbContext.AttendanceGroups.AnyAsync(g => g.GroupCode == code, cancellationToken))
            throw new AppException($"Mã nhóm '{code}' đã tồn tại.", 409);

        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;

        if (employeeIds.Count > 0)
        {
            var oldMemberships = await _dbContext.AttendanceGroupMembers
                .Where(m => employeeIds.Contains(m.EmployeeId))
                .ToListAsync(cancellationToken);
            _dbContext.AttendanceGroupMembers.RemoveRange(oldMemberships);
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        var group = new AttendanceGroup
        {
            GroupCode = code,
            GroupName = request.GroupName.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            Timezone = string.IsNullOrWhiteSpace(request.Timezone) ? "Asia/Ho_Chi_Minh" : request.Timezone.Trim(),
            RequireFaceMatch = request.RequireFaceMatch,
            FaceMatchThreshold = request.FaceMatchThreshold,
            RequireOfficeNetwork = request.RequireOfficeNetwork,
            AllowWfhBypassNetwork = request.AllowWfhBypassNetwork,
            AllowGps = request.AllowGps,
            AllowWifi = request.AllowWifi,
            AllowMultiplePunches = request.AllowMultiplePunches,
            RequireOvertimeApproval = request.RequireOvertimeApproval,
            IsActive = request.IsActive,
            CreatedAt = DateTime.UtcNow
        };
        foreach (var shiftId in shiftIds)
            group.Shifts.Add(new AttendanceGroupShift { WorkShiftId = shiftId, IsDefault = shiftId == defaultShiftId });
        foreach (var employeeId in employeeIds)
            group.Members.Add(new AttendanceGroupMember { EmployeeId = employeeId, AssignedAt = DateTime.UtcNow });
        ApplyGroupSchedule(group, request.Schedule, shiftIds, defaultShiftId);

        _dbContext.AttendanceGroups.Add(group);
        await _dbContext.SaveChangesAsync(cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetAttendanceGroupAsync(group.Id, cancellationToken);
    }

    public async Task<AttendanceGroupDto> UpdateAttendanceGroupAsync(int id, UpsertAttendanceGroupRequest request, CancellationToken cancellationToken = default)
    {
        ValidateGroupFields(request);
        var group = await _dbContext.AttendanceGroups
            .Include(g => g.Shifts)
            .Include(g => g.Schedule)
            .Include(g => g.Members)
            .FirstOrDefaultAsync(g => g.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhóm chấm công mã {id}.");

        var code = request.GroupCode.Trim();
        if (await _dbContext.AttendanceGroups.AnyAsync(g => g.Id != id && g.GroupCode == code, cancellationToken))
            throw new AppException($"Mã nhóm '{code}' đã tồn tại.", 409);

        var currentShiftIds = group.Shifts.Select(s => s.WorkShiftId).Distinct().ToList();
        var requestedShiftIds = request.ShiftIds is null ? currentShiftIds : NormalizeIds(request.ShiftIds);
        if (requestedShiftIds.Count == 0)
            throw new AppException("Nhóm chấm công phải có ít nhất một ca làm việc.");
        var employeeIds = request.EmployeeIds is null ? null : NormalizeIds(request.EmployeeIds);
        await ValidateGroupReferencesAsync(requestedShiftIds, employeeIds ?? [], cancellationToken);

        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;

        group.GroupCode = code;
        group.GroupName = request.GroupName.Trim();
        group.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        group.Timezone = string.IsNullOrWhiteSpace(request.Timezone) ? "Asia/Ho_Chi_Minh" : request.Timezone.Trim();
        group.RequireFaceMatch = request.RequireFaceMatch;
        group.FaceMatchThreshold = request.FaceMatchThreshold;
        group.RequireOfficeNetwork = request.RequireOfficeNetwork;
        group.AllowWfhBypassNetwork = request.AllowWfhBypassNetwork;
        group.AllowGps = request.AllowGps;
        group.AllowWifi = request.AllowWifi;
        group.AllowMultiplePunches = request.AllowMultiplePunches;
        group.RequireOvertimeApproval = request.RequireOvertimeApproval;
        group.IsActive = request.IsActive;
        group.UpdatedAt = DateTime.UtcNow;

        if (request.ShiftIds is not null)
        {
            _dbContext.AttendanceGroupShifts.RemoveRange(group.Shifts);
            group.Shifts.Clear();
            await _dbContext.SaveChangesAsync(cancellationToken);
            await AddGroupShiftsAsync(group, requestedShiftIds, request.DefaultShiftId, cancellationToken);
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        else if (request.DefaultShiftId.HasValue)
        {
            if (!requestedShiftIds.Contains(request.DefaultShiftId.Value))
                throw new AppException("Ca mặc định phải thuộc nhóm chấm công.");
            foreach (var shift in group.Shifts)
                shift.IsDefault = shift.WorkShiftId == request.DefaultShiftId.Value;
        }

        if (employeeIds is not null)
        {
            var newSet = employeeIds.ToHashSet();
            var removeCurrent = group.Members.Where(m => !newSet.Contains(m.EmployeeId)).ToList();
            _dbContext.AttendanceGroupMembers.RemoveRange(removeCurrent);
            var otherGroupMemberships = await _dbContext.AttendanceGroupMembers
                .Where(m => m.AttendanceGroupId != id && employeeIds.Contains(m.EmployeeId))
                .ToListAsync(cancellationToken);
            _dbContext.AttendanceGroupMembers.RemoveRange(otherGroupMemberships);
            await _dbContext.SaveChangesAsync(cancellationToken);

            var existingIds = await _dbContext.AttendanceGroupMembers
                .Where(m => m.AttendanceGroupId == id)
                .Select(m => m.EmployeeId)
                .ToListAsync(cancellationToken);
            foreach (var employeeId in employeeIds.Where(e => !existingIds.Contains(e)))
                group.Members.Add(new AttendanceGroupMember { EmployeeId = employeeId, AssignedAt = DateTime.UtcNow });
        }

        if (request.Schedule is not null)
        {
            var effectiveShiftIds = request.ShiftIds is null ? currentShiftIds : requestedShiftIds;
            var defaultShiftId = request.DefaultShiftId
                ?? group.Shifts.FirstOrDefault(s => s.IsDefault)?.WorkShiftId
                ?? effectiveShiftIds[0];
            if (group.Schedule.Count > 0)
            {
                _dbContext.AttendanceGroupScheduleDays.RemoveRange(group.Schedule);
                group.Schedule.Clear();
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            ApplyGroupSchedule(group, request.Schedule, effectiveShiftIds, defaultShiftId);
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetAttendanceGroupAsync(id, cancellationToken);
    }

    public async Task DeleteAttendanceGroupAsync(int id, CancellationToken cancellationToken = default)
    {
        var group = await _dbContext.AttendanceGroups
            .Include(g => g.Shifts)
            .Include(g => g.Schedule)
            .Include(g => g.Members)
            .FirstOrDefaultAsync(g => g.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhóm chấm công mã {id}.");
        _dbContext.AttendanceGroupShifts.RemoveRange(group.Shifts);
        _dbContext.AttendanceGroupScheduleDays.RemoveRange(group.Schedule);
        _dbContext.AttendanceGroupMembers.RemoveRange(group.Members);
        _dbContext.AttendanceGroups.Remove(group);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<AttendanceAnomalyDto>> GetAttendanceAnomaliesAsync(
        int month,
        int year,
        int? groupId,
        CancellationToken cancellationToken = default)
    {
        var nowLocal = VietnamTimeHelper.Now();
        month = month is >= 1 and <= 12 ? month : nowLocal.Month;
        year = year is >= 2000 and <= 2100 ? year : nowLocal.Year;
        var today = DateOnly.FromDateTime(nowLocal);
        var startDate = new DateOnly(year, month, 1);
        var endDate = new DateOnly(year, month, DateTime.DaysInMonth(year, month));
        var until = endDate > today ? today : endDate;
        if (until < startDate) return Array.Empty<AttendanceAnomalyDto>();

        var empQuery = _dbContext.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .Where(e => e.Status != "Resigned" && e.HireDate <= until);
        if (groupId.HasValue)
        {
            empQuery = empQuery.Where(e =>
                _dbContext.AttendanceGroupMembers.Any(m => m.EmployeeId == e.Id && m.AttendanceGroupId == groupId.Value));
        }

        var dataScope = GetEffectiveDataScope();
        if (dataScope.Equals("Self", StringComparison.OrdinalIgnoreCase))
        {
            var selfId = _currentUser.EmployeeId;
            empQuery = selfId.HasValue ? empQuery.Where(e => e.Id == selfId.Value) : empQuery.Where(e => false);
        }
        else if (dataScope.Equals("DepartmentSubtree", StringComparison.OrdinalIgnoreCase))
        {
            if (!_currentUser.EmployeeId.HasValue)
            {
                empQuery = empQuery.Where(e => false);
            }
            else
            {
                var managerId = _currentUser.EmployeeId.Value;
                var managedDeptIds = await GetManagedDepartmentIdsAsync(managerId, cancellationToken);
                empQuery = empQuery.Where(e =>
                    managedDeptIds.Contains(e.DepartmentId) || e.ManagerId == managerId || e.Id == managerId);
            }
        }

        var employees = await empQuery.OrderBy(e => e.EmployeeCode).ToListAsync(cancellationToken);
        if (employees.Count == 0) return Array.Empty<AttendanceAnomalyDto>();
        var employeeIds = employees.Select(e => e.Id).ToList();

        var logs = await _dbContext.AttendanceLogs
            .AsNoTracking()
            .Where(a => employeeIds.Contains(a.EmployeeId) && a.WorkDate >= startDate && a.WorkDate <= until)
            .ToListAsync(cancellationToken);
        var punches = await _dbContext.AttendancePunches
            .AsNoTracking()
            .Where(p => employeeIds.Contains(p.EmployeeId) && p.WorkDate >= startDate && p.WorkDate <= until)
            .ToListAsync(cancellationToken);
        var rules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();
        var holidays = new HashSet<DateOnly>();
        foreach (var holiday in rules.Holidays)
        {
            if (DateOnly.TryParse(holiday.Date, out var d)) holidays.Add(d);
        }

        var logsByKey = logs.ToDictionary(l => (l.EmployeeId, l.WorkDate));
        var punchesByKey = punches.GroupBy(p => (p.EmployeeId, p.WorkDate)).ToDictionary(g => g.Key, g => g.ToList());
        var scheduleRows = await _dbContext.AttendanceGroupMembers
            .AsNoTracking()
            .Where(m => employeeIds.Contains(m.EmployeeId))
            .Select(m => new
            {
                m.EmployeeId,
                Days = m.AttendanceGroup.Schedule.Select(s => new { s.DayOfWeek, s.IsWorkingDay }).ToList()
            })
            .ToListAsync(cancellationToken);
        var scheduleByEmployee = scheduleRows.ToDictionary(
            x => x.EmployeeId,
            x => x.Days.ToDictionary(d => d.DayOfWeek, d => d.IsWorkingDay));
        var result = new List<AttendanceAnomalyDto>();

        void Add(Employee emp, DateOnly date, string type, string detail, string status)
            => result.Add(new AttendanceAnomalyDto(emp.Id, emp.EmployeeCode, emp.FullName, date, type, detail, status));

        for (var date = startDate; date <= until; date = date.AddDays(1))
        {
            if (holidays.Contains(date)) continue;

            foreach (var emp in employees)
            {
                if (emp.HireDate > date) continue;
                if (emp.TerminationDate.HasValue && emp.TerminationDate.Value < date) continue;
                var isWorkday = scheduleByEmployee.TryGetValue(emp.Id, out var workDays) && workDays.Count > 0
                    ? workDays.TryGetValue((int)date.DayOfWeek, out var workingDay) && workingDay
                    : date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday);
                if (!isWorkday) continue;

                logsByKey.TryGetValue((emp.Id, date), out var log);
                punchesByKey.TryGetValue((emp.Id, date), out var dayPunches);
                dayPunches ??= new List<AttendancePunch>();

                if (log is null)
                {
                    if (date < today)
                        Add(emp, date, "Absent", "Không có dữ liệu chấm công trong ngày làm việc.", "Absent");
                    else if (dayPunches.Any(p => p.CheckOutTime == null))
                        Add(emp, date, "OpenPunch", "Đang có phiên chấm công chưa chấm công ra.", "Warning");
                    continue;
                }

                if (log.Status is "OnLeave" or "Holiday") continue;
                if (!log.CheckInTime.HasValue)
                {
                    Add(emp, date, "MissingCheckIn", "Có bản ghi công nhưng thiếu giờ vào.", "Warning");
                }
                if (log.CheckInTime.HasValue && !log.CheckOutTime.HasValue && date < today)
                    Add(emp, date, "MissingCheckOut", "Chưa có giờ ra.", "Warning");
                if (dayPunches.Any(p => p.CheckOutTime == null))
                    Add(emp, date, "OpenPunch", "Đang có phiên chấm công chưa chấm công ra.", "Warning");
                if (log.LateMinutes > 0)
                    Add(emp, date, "Late", $"Đi muộn {log.LateMinutes} phút.", "Late");
                if (log.EarlyLeaveMins > 0)
                    Add(emp, date, "EarlyLeave", $"Về sớm {log.EarlyLeaveMins} phút.", "EarlyLeave");
            }
        }

        return result
            .OrderBy(a => a.WorkDate)
            .ThenBy(a => a.EmployeeCode)
            .ThenBy(a => a.Type)
            .ToList();
    }

    private async Task<AttendanceGroup> GetEmployeeAttendanceGroupAsync(int employeeId, CancellationToken ct)
    {
            var membership = await _dbContext.AttendanceGroupMembers
            .AsNoTracking()
            .Where(m => m.EmployeeId == employeeId && m.AttendanceGroup.IsActive)
            .Select(m => m.AttendanceGroupId)
            .FirstOrDefaultAsync(ct);
        return membership == 0
            ? null!
            : await _dbContext.AttendanceGroups
                .AsNoTracking()
                .Include(g => g.Shifts).ThenInclude(s => s.WorkShift)
                .Include(g => g.Schedule).ThenInclude(s => s.WorkShift)
                .FirstAsync(g => g.Id == membership, ct);
    }

    private static WorkShift SelectGroupShift(AttendanceGroup group, Employee employee, int? requestedShiftId, DateTime nowLocal)
    {
        var shifts = group.Shifts
            .Select(s => s.WorkShift!)
            .Where(s => s is not null && s.IsActive)
            .ToList();
        if (shifts.Count == 0)
            throw new AppException("Nhóm chấm công chưa cấu hình ca làm việc hợp lệ.");

        if (group.Schedule.Count > 0)
        {
            var weekday = (int)nowLocal.DayOfWeek;
            var scheduleDay = group.Schedule.FirstOrDefault(s => s.DayOfWeek == weekday)
                ?? throw new AppException("Hôm nay không có lịch làm việc trong nhóm chấm công của bạn.");
            if (!scheduleDay.IsWorkingDay)
                throw new AppException("Hôm nay là ngày nghỉ theo lịch nhóm chấm công.");
            var scheduledShift = scheduleDay.WorkShiftId.HasValue
                ? shifts.FirstOrDefault(s => s.Id == scheduleDay.WorkShiftId.Value)
                : null;
            if (scheduledShift is null)
                throw new AppException("Ca làm việc theo lịch nhóm không còn hoạt động. Vui lòng liên hệ bộ phận Nhân sự hoặc Quản trị hệ thống.");
            if (requestedShiftId.HasValue && requestedShiftId.Value != scheduledShift.Id)
                throw new AppException("Ca làm việc được chọn không đúng lịch phân ca của nhóm.");
            return scheduledShift;
        }

        if (requestedShiftId.HasValue)
        {
            var requested = shifts.FirstOrDefault(s => s.Id == requestedShiftId.Value);
            if (requested is null)
                throw new AppException("Ca làm việc được chọn không thuộc nhóm chấm công của bạn.");
            return requested;
        }
        if (employee.DefaultShiftId.HasValue)
        {
            var ownShift = shifts.FirstOrDefault(s => s.Id == employee.DefaultShiftId.Value);
            if (ownShift is not null) return ownShift;
        }

        var nowTime = TimeOnly.FromDateTime(nowLocal);
        var current = shifts.FirstOrDefault(s =>
        {
            var start = s.StartTime;
            var end = s.EndTime;
            var inWindow = end >= start
                ? nowTime >= start && nowTime <= end
                : nowTime >= start || nowTime <= end;
            return inWindow;
        });
        if (current is not null) return current;

        var defaultShift = group.Shifts.FirstOrDefault(s => s.IsDefault)?.WorkShift;
        return defaultShift ?? shifts[0];
    }

    private async Task<AttendanceLogDto> CheckInWithGroupAsync(
        Employee employee,
        CheckInRequest request,
        AttendanceGroup group,
        CancellationToken cancellationToken)
    {
        var nowLocal = VietnamTimeHelper.Now();
        var today = DateOnly.FromDateTime(nowLocal);
        var shift = SelectGroupShift(group, employee, request.ShiftId, nowLocal);

        var existingLog = await _dbContext.AttendanceLogs
            .FirstOrDefaultAsync(a => a.EmployeeId == employee.Id && a.WorkDate == today, cancellationToken);
        if (existingLog?.Status is "OnLeave" or "Holiday")
            throw new AppException("Hôm nay bạn đang nghỉ phép/ngày lễ nên không thể chấm công.", 400);

        var hasOpenPunch = await _dbContext.AttendancePunches.AnyAsync(p =>
            p.EmployeeId == employee.Id && p.WorkDate == today && p.CheckOutTime == null, cancellationToken);
        if (hasOpenPunch)
            throw new AppException("Bạn đang trong phiên chấm công chưa chấm công ra. Vui lòng chấm công ra trước khi chấm công vào lại.", 400);

        var hasAnyPunch = await _dbContext.AttendancePunches.AnyAsync(p =>
            p.EmployeeId == employee.Id && p.WorkDate == today, cancellationToken);
        if (!hasAnyPunch && existingLog?.CheckInTime is not null && !existingLog.CheckOutTime.HasValue)
            throw new AppException("Bạn đang trong phiên chấm công chưa chấm công ra. Vui lòng chấm công ra trước khi chấm công vào lại.", 400);
        if (!group.AllowMultiplePunches && (hasAnyPunch || existingLog?.CheckInTime is not null))
            throw new AppException("Nhóm chấm công của bạn không cho phép nhiều phiên chấm công vào/ra trong ngày.", 400);

        var (clientIp, matchedOffice, hasRemoteApproval) = await ValidateOfficeWifiAndGetMatchAsync(
            employee.Id, today, request.IsWfh, cancellationToken, group,
            request.WifiBssid, request.Latitude, request.Longitude);
        var (faceScore, photoUrl) = await VerifyFaceAndSavePhotoAsync(
            employee, request.FaceDescriptor, request.PhotoBase64, "in", cancellationToken, group);

        var isWfh = request.IsWfh || hasRemoteApproval;
        string source = isWfh
            ? "WFH"
            : (matchedOffice is not null
                ? $"WiFi:{matchedOffice.WifiLabel ?? matchedOffice.Name}"
                : (request.Latitude.HasValue && request.Longitude.HasValue
                    ? FormattableString.Invariant($"GPS({request.Latitude:F4},{request.Longitude:F4})")
                    : $"IP({clientIp})"));

        var punch = new AttendancePunch
        {
            EmployeeId = employee.Id,
            WorkShiftId = shift.Id,
            AttendanceGroupId = group.Id,
            WorkDate = today,
            CheckInTime = nowLocal,
            CheckInSource = source,
            CheckInPhotoUrl = photoUrl,
            FaceMatchScore = faceScore,
            CheckInIp = clientIp,
            OfficeLocationId = matchedOffice?.Id,
            IsWfh = isWfh,
            Notes = request.Notes?.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        _dbContext.AttendancePunches.Add(punch);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var log = await RecalculateGroupDailyLogAsync(employee, today, shift, group, cancellationToken);
        if (log.OfficeLocation is null && matchedOffice is not null)
            log.OfficeLocation = matchedOffice;
        return MapDto(log, employee, shift);
    }

    private async Task<AttendanceLogDto> CheckOutWithGroupAsync(
        CheckOutRequest request,
        AttendanceGroup group,
        CancellationToken cancellationToken)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var employee = await _dbContext.Employees.FirstAsync(e => e.Id == empId, cancellationToken);
        var nowLocal = VietnamTimeHelper.Now();
        var today = DateOnly.FromDateTime(nowLocal);

        var punches = await _dbContext.AttendancePunches
            .Where(p => p.EmployeeId == empId && p.WorkDate == today)
            .OrderBy(p => p.CheckInTime)
            .ToListAsync(cancellationToken);
        var openPunch = punches.LastOrDefault(p => p.CheckOutTime == null);

        if (openPunch is null)
        {
            var legacyLog = await _dbContext.AttendanceLogs
                .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == today, cancellationToken);
            if (legacyLog?.CheckInTime is not null && !legacyLog.CheckOutTime.HasValue)
            {
                openPunch = new AttendancePunch
                {
                    EmployeeId = empId,
                    WorkShiftId = legacyLog.WorkShiftId,
                    AttendanceGroupId = group.Id,
                    WorkDate = today,
                    CheckInTime = legacyLog.CheckInTime.Value,
                    CheckInSource = legacyLog.CheckInSource,
                    CheckInPhotoUrl = legacyLog.CheckInPhotoUrl,
                    FaceMatchScore = legacyLog.FaceMatchScore,
                    CheckInIp = legacyLog.CheckInIp,
                    OfficeLocationId = legacyLog.OfficeLocationId,
                    IsWfh = legacyLog.Status == "WFH",
                    CreatedAt = DateTime.UtcNow
                };
                _dbContext.AttendancePunches.Add(openPunch);
            }
            else
            {
                throw new AppException("Bạn chưa chấm công vào hoặc đã chấm công ra hôm nay.", 400);
            }
        }

        var shift = group.Shifts.FirstOrDefault(s => s.WorkShiftId == openPunch.WorkShiftId)?.WorkShift
            ?? await _dbContext.WorkShifts.AsNoTracking().FirstOrDefaultAsync(w => w.Id == openPunch.WorkShiftId, cancellationToken)
            ?? SelectGroupShift(group, employee, null, nowLocal);

        await ValidateOfficeWifiAndGetMatchAsync(
            empId, today, openPunch.IsWfh, cancellationToken, group,
            request.WifiBssid, request.Latitude, request.Longitude);
        var (faceScore, photoUrl) = await VerifyFaceAndSavePhotoAsync(
            employee, request.FaceDescriptor, request.PhotoBase64, "out", cancellationToken, group);

        openPunch.CheckOutTime = nowLocal;
        openPunch.CheckOutSource = openPunch.IsWfh
            ? "WFH"
            : (request.Latitude.HasValue && request.Longitude.HasValue
                ? FormattableString.Invariant($"GPS({request.Latitude:F4},{request.Longitude:F4})")
                : $"IP({_currentUser.IpAddress ?? "Web"})");
        if (!string.IsNullOrWhiteSpace(photoUrl)) openPunch.CheckOutPhotoUrl = photoUrl;
        if (faceScore.HasValue) openPunch.FaceMatchScore = faceScore;
        if (!string.IsNullOrWhiteSpace(request.Notes))
            openPunch.Notes = string.IsNullOrWhiteSpace(openPunch.Notes) ? request.Notes.Trim() : $"{openPunch.Notes} | {request.Notes.Trim()}";
        openPunch.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        var log = await RecalculateGroupDailyLogAsync(employee, today, shift, group, cancellationToken);
        return MapDto(log, employee, shift);
    }

    private async Task<AttendanceLog> RecalculateGroupDailyLogAsync(
        Employee employee,
        DateOnly today,
        WorkShift shift,
        AttendanceGroup group,
        CancellationToken cancellationToken)
    {
        var punches = await _dbContext.AttendancePunches
            .Where(p => p.EmployeeId == employee.Id && p.WorkDate == today)
            .OrderBy(p => p.CheckInTime)
            .ToListAsync(cancellationToken);
        if (punches.Count == 0)
            throw new AppException("Không có dữ liệu chấm công để tổng hợp.");

        var log = await _dbContext.AttendanceLogs
            .FirstOrDefaultAsync(a => a.EmployeeId == employee.Id && a.WorkDate == today, cancellationToken);
        if (log is null)
        {
            log = new AttendanceLog
            {
                EmployeeId = employee.Id,
                WorkShiftId = shift.Id,
                WorkDate = today,
                CreatedAt = DateTime.UtcNow
            };
            _dbContext.AttendanceLogs.Add(log);
        }

        var first = punches[0];
        var last = punches[^1];
        var hasOpen = punches.Any(p => !p.CheckOutTime.HasValue);
        var workHours = 0m;
        foreach (var punch in punches.Where(p => p.CheckOutTime.HasValue))
            workHours += CalculatePunchWorkHours(punch, shift, today);
        workHours = Math.Round(workHours, 2);

        var (lateAllowed, earlyAllowed) = await LateEarlyPermits.GetAllowanceAsync(_dbContext, employee.Id, today, cancellationToken);
        var shiftStart = today.ToDateTime(shift.StartTime).AddMinutes(lateAllowed);
        var graceDeadline = shiftStart.AddMinutes(shift.GraceMinutes);
        var lateMinutes = 0;
        if (!first.IsWfh && first.CheckInTime > graceDeadline)
            lateMinutes = (int)Math.Ceiling((first.CheckInTime - shiftStart).TotalMinutes);

        var shiftEnd = today.ToDateTime(shift.EndTime).AddMinutes(-earlyAllowed);
        var earlyLeaveMins = 0;
        if (!hasOpen && !last.IsWfh && last.CheckOutTime.HasValue && last.CheckOutTime.Value < shiftEnd)
            earlyLeaveMins = (int)Math.Ceiling((shiftEnd - last.CheckOutTime.Value).TotalMinutes);

        log.WorkShiftId = shift.Id;
        log.CheckInTime = first.CheckInTime;
        log.CheckOutTime = last.CheckOutTime;
        log.CheckInSource = first.CheckInSource;
        log.CheckOutSource = last.CheckOutSource;
        log.CheckInPhotoUrl = first.CheckInPhotoUrl;
        log.CheckOutPhotoUrl = last.CheckOutPhotoUrl;
        log.FaceMatchScore = first.FaceMatchScore ?? last.FaceMatchScore;
        log.CheckInIp = first.CheckInIp;
        log.OfficeLocationId = first.OfficeLocationId;
        log.LateMinutes = lateMinutes;
        log.EarlyLeaveMins = earlyLeaveMins;
        log.WorkHours = workHours;
        log.OvertimeHours = hasOpen || group.RequireOvertimeApproval
            ? 0m
            : Math.Max(0m, Math.Round(workHours - shift.WorkingHours, 2));
        log.Status = punches.All(p => p.IsWfh)
            ? "WFH"
            : (lateMinutes > 0 ? "Late" : (earlyLeaveMins > 0 ? "EarlyLeave" : "Present"));
        log.Notes = string.Join(" | ", punches
            .Select(p => p.Notes)
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .Distinct()) is { Length: > 0 } notes ? notes : log.Notes;
        log.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        if (log.OfficeLocationId.HasValue)
        {
            var office = await _dbContext.OfficeLocations.AsNoTracking()
                .FirstOrDefaultAsync(o => o.Id == log.OfficeLocationId.Value, cancellationToken);
            if (office is not null) log.OfficeLocation = office;
        }
        return log;
    }

    private static decimal CalculatePunchWorkHours(AttendancePunch punch, WorkShift shift, DateOnly date)
    {
        if (!punch.CheckOutTime.HasValue) return 0m;
        var span = punch.CheckOutTime.Value - punch.CheckInTime;
        if (span <= TimeSpan.Zero) return 0m;
        if (shift.BreakStartTime.HasValue && shift.BreakEndTime.HasValue)
        {
            var breakStart = date.ToDateTime(shift.BreakStartTime.Value);
            var breakEnd = date.ToDateTime(shift.BreakEndTime.Value);
            var overlapStart = punch.CheckInTime > breakStart ? punch.CheckInTime : breakStart;
            var overlapEnd = punch.CheckOutTime.Value < breakEnd ? punch.CheckOutTime.Value : breakEnd;
            if (overlapEnd > overlapStart) span -= (overlapEnd - overlapStart);
        }
        return Math.Max(0m, Math.Round((decimal)span.TotalHours, 2));
    }

    private async Task<AttendanceGroup> LoadGroupAsync(int id, CancellationToken cancellationToken)
    {
        return await _dbContext.AttendanceGroups
            .AsNoTracking()
            .Include(g => g.Shifts).ThenInclude(s => s.WorkShift)
            .Include(g => g.Schedule).ThenInclude(s => s.WorkShift)
            .Include(g => g.Members).ThenInclude(m => m.Employee).ThenInclude(e => e.Department)
            .FirstOrDefaultAsync(g => g.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhóm chấm công mã {id}.");
    }

    private static AttendanceGroupDto MapGroupDto(AttendanceGroup g) => new(
        g.Id,
        g.GroupCode,
        g.GroupName,
        g.Description,
        g.Timezone,
        g.RequireFaceMatch,
        g.FaceMatchThreshold,
        g.RequireOfficeNetwork,
        g.AllowWfhBypassNetwork,
        g.AllowGps,
        g.AllowWifi,
        g.AllowMultiplePunches,
        g.RequireOvertimeApproval,
        g.IsActive,
        g.Shifts.OrderBy(s => s.WorkShiftId).Select(s => new AttendanceGroupShiftDto(
            s.Id,
            s.WorkShiftId,
            s.WorkShift?.ShiftCode ?? string.Empty,
            s.WorkShift?.ShiftName ?? string.Empty,
            s.WorkShift?.StartTime.ToString("HH:mm") ?? string.Empty,
            s.WorkShift?.EndTime.ToString("HH:mm") ?? string.Empty,
            s.IsDefault)).ToList(),
        g.Schedule.OrderBy(s => s.DayOfWeek).Select(s => new AttendanceGroupScheduleDayDto(
            s.DayOfWeek,
            s.IsWorkingDay,
            s.WorkShiftId,
            s.WorkShift?.ShiftName)).ToList(),
        g.Members.OrderBy(m => m.Employee?.EmployeeCode).Select(m => new AttendanceGroupMemberDto(
            m.EmployeeId,
            m.Employee?.EmployeeCode ?? string.Empty,
            m.Employee?.FullName ?? string.Empty,
            m.Employee?.Department?.DepartmentName ?? string.Empty)).ToList());

    private void ValidateGroupFields(UpsertAttendanceGroupRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.GroupCode))
            throw new AppException("Vui lòng nhập mã nhóm chấm công.");
        if (string.IsNullOrWhiteSpace(request.GroupName))
            throw new AppException("Vui lòng nhập tên nhóm chấm công.");
        if (request.FaceMatchThreshold is < 0 or > 100)
            throw new AppException("Ngưỡng nhận diện khuôn mặt phải từ 0 đến 100.");
    }

    private static List<int> NormalizeIds(IEnumerable<int>? ids)
        => (ids ?? Array.Empty<int>()).Where(id => id > 0).Distinct().ToList();

    private static int ResolveDefaultShiftId(IReadOnlyList<int> shiftIds, int? requestedDefault)
    {
        if (requestedDefault.HasValue)
        {
            if (!shiftIds.Contains(requestedDefault.Value))
                throw new AppException("Ca mặc định phải thuộc nhóm chấm công.");
            return requestedDefault.Value;
        }
        return shiftIds[0];
    }

    private async Task ValidateGroupReferencesAsync(IReadOnlyList<int> shiftIds, IReadOnlyList<int> employeeIds, CancellationToken ct)
    {
        var validShifts = await _dbContext.WorkShifts.AsNoTracking()
            .CountAsync(w => shiftIds.Contains(w.Id) && w.IsActive, ct);
        if (validShifts != shiftIds.Count)
            throw new AppException("Có ca làm việc không tồn tại hoặc đã ngừng hoạt động.");
        if (employeeIds.Count > 0)
        {
            var validEmployees = await _dbContext.Employees.AsNoTracking()
                .CountAsync(e => employeeIds.Contains(e.Id) && e.Status != "Resigned", ct);
            if (validEmployees != employeeIds.Count)
                throw new AppException("Có nhân viên không tồn tại hoặc đã nghỉ việc.");
        }
    }

    private async Task AddGroupShiftsAsync(AttendanceGroup group, IReadOnlyList<int> shiftIds, int? requestedDefault, CancellationToken ct)
    {
        var defaultShiftId = ResolveDefaultShiftId(shiftIds, requestedDefault);
        foreach (var shiftId in shiftIds)
        {
            group.Shifts.Add(new AttendanceGroupShift
            {
                WorkShiftId = shiftId,
                IsDefault = shiftId == defaultShiftId,
                CreatedAt = DateTime.UtcNow
            });
        }
        await Task.CompletedTask;
    }

    private static void ApplyGroupSchedule(
        AttendanceGroup group,
        IReadOnlyList<UpsertAttendanceGroupScheduleDay>? schedule,
        IReadOnlyList<int> shiftIds,
        int defaultShiftId)
    {
        group.Schedule.Clear();
        if (schedule is null || schedule.Count == 0) return;

        var seenDays = new HashSet<int>();
        foreach (var day in schedule.OrderBy(d => d.DayOfWeek))
        {
            if (day.DayOfWeek is < 0 or > 6)
                throw new AppException("Ngày trong tuần của lịch phân ca không hợp lệ.");
            if (!seenDays.Add(day.DayOfWeek))
                throw new AppException("Lịch phân ca bị trùng ngày trong tuần.");

            if (day.IsWorkingDay)
            {
                var shiftId = day.WorkShiftId ?? defaultShiftId;
                if (!shiftIds.Contains(shiftId))
                    throw new AppException("Ca làm việc trong lịch phân ca phải thuộc nhóm chấm công.");
                group.Schedule.Add(new AttendanceGroupScheduleDay
                {
                    DayOfWeek = day.DayOfWeek,
                    IsWorkingDay = true,
                    WorkShiftId = shiftId,
                    CreatedAt = DateTime.UtcNow
                });
            }
            else
            {
                group.Schedule.Add(new AttendanceGroupScheduleDay
                {
                    DayOfWeek = day.DayOfWeek,
                    IsWorkingDay = false,
                    WorkShiftId = null,
                    CreatedAt = DateTime.UtcNow
                });
            }
        }
    }
}
