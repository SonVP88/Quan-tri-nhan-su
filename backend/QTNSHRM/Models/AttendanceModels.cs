namespace QTNSHRM.Models;

public record CheckInRequest(
    bool IsWfh = false,
    double? Latitude = null,
    double? Longitude = null,
    string? Notes = null,
    string? PhotoBase64 = null,
    double[]? FaceDescriptor = null
);

public record CheckOutRequest(
    double? Latitude = null,
    double? Longitude = null,
    string? Notes = null,
    string? PhotoBase64 = null,
    double[]? FaceDescriptor = null
);

public record AttendanceLogDto(
    int Id,
    int EmployeeId,
    string EmployeeCode,
    string EmployeeName,
    int WorkShiftId,
    string ShiftName,
    DateOnly WorkDate,
    DateTime? CheckInTime,
    DateTime? CheckOutTime,
    string? CheckInSource,
    string? CheckOutSource,
    string? CheckInPhotoUrl,
    string? CheckOutPhotoUrl,
    decimal? FaceMatchScore,
    string? CheckInIp,
    int? OfficeLocationId,
    string? OfficeLocationName,
    string? WifiLabel,
    int LateMinutes,
    int EarlyLeaveMins,
    decimal WorkHours,
    decimal OvertimeHours,
    string Status,
    string? Notes
);

public record MyTimesheetResponse(
    int Month,
    int Year,
    AttendanceLogDto? TodayLog,
    int PresentDays,
    int LateDays,
    int WfhDays,
    decimal TotalWorkHours,
    decimal TotalOvertimeHours,
    IReadOnlyList<AttendanceLogDto> Logs
);

public record AttendanceDayCellDto(
    int Day,
    string Status, // Present, Late, EarlyLeave, WFH, Absent, OnLeave, Holiday, None
    decimal WorkHours,
    int LateMinutes,
    DateTime? CheckInTime,
    DateTime? CheckOutTime,
    string? CheckInPhotoUrl = null,
    string? CheckOutPhotoUrl = null,
    decimal? FaceMatchScore = null,
    string? CheckInIp = null,
    string? WifiLabel = null
);

public record OfficeLocationDto(
    int Id,
    string Name,
    IReadOnlyList<string> AllowedIps,
    string? WifiLabel,
    decimal? Latitude,
    decimal? Longitude,
    int RadiusMeters,
    bool RequireFaceMatch,
    decimal FaceMatchThreshold,
    bool IsActive
);

public record UpsertOfficeLocationRequest(
    string Name,
    IReadOnlyList<string> AllowedIps,
    string? WifiLabel,
    decimal? Latitude = null,
    decimal? Longitude = null,
    int RadiusMeters = 200,
    bool RequireFaceMatch = true,
    decimal FaceMatchThreshold = 80.00m,
    bool IsActive = true
);

public record NetworkCheckDto(
    string ClientIp,
    bool IsOfficeWifi,
    bool HasApprovedRemoteToday,
    int? OfficeLocationId,
    string? OfficeName,
    string? WifiLabel,
    bool RequireFaceMatch,
    decimal FaceMatchThreshold,
    bool HasRegisteredFace
);

public record EmployeeAttendanceSummaryDto(
    int EmployeeId,
    string EmployeeCode,
    string FullName,
    string DepartmentName,
    int PresentDays,
    int LateDays,
    int WfhDays,
    decimal TotalWorkHours,
    decimal TotalOvertimeHours,
    IReadOnlyList<AttendanceDayCellDto> Days
);

public record AttendanceSummaryResponse(
    int Month,
    int Year,
    int DaysInMonth,
    IReadOnlyList<EmployeeAttendanceSummaryDto> Employees
);

public record ManualAttendanceLogRequest(
    int EmployeeId,
    DateOnly WorkDate,
    string? CheckInTime,
    string? CheckOutTime,
    string Status,
    string? Notes
);

