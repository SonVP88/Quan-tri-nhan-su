using System.Text.Json.Serialization;
using QTNSHRM.Common;

namespace QTNSHRM.Models;

public record CheckInRequest(
    bool IsWfh = false,
    double? Latitude = null,
    double? Longitude = null,
    string? Notes = null,
    string? PhotoBase64 = null,
    /// <summary>Khung khuôn mặt trong ảnh: x, y, rộng, cao. Máy chủ tự so mặt từ ảnh, không nhận điểm từ máy khách.</summary>
    double[]? FaceBox = null,
    int? ShiftId = null,
    string? WifiBssid = null
);

public record CheckOutRequest(
    double? Latitude = null,
    double? Longitude = null,
    string? Notes = null,
    string? PhotoBase64 = null,
    /// <summary>Khung khuôn mặt trong ảnh: x, y, rộng, cao. Máy chủ tự so mặt từ ảnh, không nhận điểm từ máy khách.</summary>
    double[]? FaceBox = null,
    string? WifiBssid = null
);

public record AttendanceLogDto(
    int Id,
    int EmployeeId,
    string EmployeeCode,
    string EmployeeName,
    int WorkShiftId,
    string ShiftName,
    DateOnly WorkDate,
    [property: JsonConverter(typeof(NullableLocalDateTimeJsonConverter))] DateTime? CheckInTime,
    [property: JsonConverter(typeof(NullableLocalDateTimeJsonConverter))] DateTime? CheckOutTime,
    string? CheckInSource,
    string? CheckOutSource,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? CheckInPhotoUrl,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? CheckOutPhotoUrl,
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
    IReadOnlyList<AttendanceLogDto> Logs,
    DateOnly Today,
    int StandardWorkDays,
    int MissingDays,
    IReadOnlyList<MyTimesheetDayDto> Days
);

public record MyTimesheetDayDto(
    DateOnly WorkDate,
    bool IsWorkingDay,
    bool IsHoliday,
    bool IsEmploymentDay,
    string? HolidayName,
    bool HasPendingExplanation,
    AttendanceCorrectionDto? Correction = null,
    IReadOnlyList<LateEarlyPermitDto>? Permits = null
);

/// <summary>Đơn xin đi muộn/về sớm của một ngày. Minutes là mức được duyệt, hoặc mức đang xin nếu chưa duyệt.</summary>
public record LateEarlyPermitDto(string RequestCode, string SubType, int Minutes, bool IsApproved);

/// <summary>Giờ chấm công ban đầu của ngày đã được duyệt sửa công (giờ vào/ra để trống nếu hôm đó không chấm công).</summary>
public record AttendanceCorrectionDto(
    string RequestCode,
    [property: JsonConverter(typeof(NullableLocalDateTimeJsonConverter))] DateTime? OriginalCheckIn,
    [property: JsonConverter(typeof(NullableLocalDateTimeJsonConverter))] DateTime? OriginalCheckOut,
    int OriginalLateMinutes,
    int OriginalEarlyLeaveMins,
    DateTime? ApprovedAt,
    string? OriginalCheckInSource = null,
    string? OriginalCheckOutSource = null
);

public record AttendanceDayCellDto(
    int Day,
    string Status, // Present, Late, EarlyLeave, WFH, Absent, OnLeave, Holiday, None
    decimal WorkHours,
    int LateMinutes,
    [property: JsonConverter(typeof(NullableLocalDateTimeJsonConverter))] DateTime? CheckInTime,
    [property: JsonConverter(typeof(NullableLocalDateTimeJsonConverter))] DateTime? CheckOutTime,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? CheckInPhotoUrl = null,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? CheckOutPhotoUrl = null,
    decimal? FaceMatchScore = null,
    string? CheckInIp = null,
    string? WifiLabel = null,
    bool IsCorrected = false
);

/// <summary>Một lượt chấm vào/ra trong ngày.</summary>
public record AttendancePunchDto(
    [property: JsonConverter(typeof(NullableLocalDateTimeJsonConverter))] DateTime? CheckInTime,
    [property: JsonConverter(typeof(NullableLocalDateTimeJsonConverter))] DateTime? CheckOutTime,
    string? CheckInSource,
    string? CheckOutSource,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? CheckInPhotoUrl,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? CheckOutPhotoUrl,
    decimal? FaceMatchScore,
    string? CheckInIp,
    string? OfficeName
);

/// <summary>Toàn bộ thông tin chấm công một ngày của một nhân viên, dành cho người quản lý đối chiếu.</summary>
public record AttendanceDayDetailDto(
    int EmployeeId,
    DateOnly WorkDate,
    string ShiftName,
    TimeOnly ShiftStart,
    TimeOnly ShiftEnd,
    int GraceMinutes,
    AttendanceLogDto? Log,
    IReadOnlyList<AttendancePunchDto> Punches,
    AttendanceCorrectionDto? Correction,
    bool HasPendingCorrection,
    IReadOnlyList<LateEarlyPermitDto>? Permits = null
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
    bool IsActive,
    IReadOnlyList<string>? WifiBssids = null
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
    bool IsActive = true,
    IReadOnlyList<string>? WifiBssids = null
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
    bool HasRegisteredFace,
    bool FacePendingReview = false,
    string? ShiftName = null,
    TimeOnly? ShiftStart = null,
    TimeOnly? ShiftEnd = null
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
    IReadOnlyList<AttendanceDayCellDto> Days,
    string? AvatarUrl = null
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

public record AttendanceGroupShiftDto(
    int Id,
    int WorkShiftId,
    string ShiftCode,
    string ShiftName,
    string StartTime,
    string EndTime,
    bool IsDefault
);

public record AttendanceGroupScheduleDayDto(
    int DayOfWeek,
    bool IsWorkingDay,
    int? WorkShiftId,
    string? ShiftName
);

public record AttendanceGroupMemberDto(
    int EmployeeId,
    string EmployeeCode,
    string FullName,
    string DepartmentName
);

public record AttendanceGroupDto(
    int Id,
    string GroupCode,
    string GroupName,
    string? Description,
    string Timezone,
    bool? RequireFaceMatch,
    decimal? FaceMatchThreshold,
    bool? RequireOfficeNetwork,
    bool? AllowWfhBypassNetwork,
    bool? AllowGps,
    bool? AllowWifi,
    bool AllowMultiplePunches,
    bool RequireOvertimeApproval,
    bool IsActive,
    IReadOnlyList<AttendanceGroupShiftDto> Shifts,
    IReadOnlyList<AttendanceGroupScheduleDayDto> Schedule,
    IReadOnlyList<AttendanceGroupMemberDto> Members
);

public record UpsertAttendanceGroupRequest(
    string GroupCode,
    string GroupName,
    string? Description = null,
    string Timezone = "Asia/Ho_Chi_Minh",
    bool? RequireFaceMatch = null,
    decimal? FaceMatchThreshold = null,
    bool? RequireOfficeNetwork = null,
    bool? AllowWfhBypassNetwork = null,
    bool? AllowGps = null,
    bool? AllowWifi = null,
    bool AllowMultiplePunches = true,
    bool RequireOvertimeApproval = true,
    bool IsActive = true,
    IReadOnlyList<int>? ShiftIds = null,
    int? DefaultShiftId = null,
    IReadOnlyList<int>? EmployeeIds = null,
    IReadOnlyList<UpsertAttendanceGroupScheduleDay>? Schedule = null
);

public record UpsertAttendanceGroupScheduleDay(
    int DayOfWeek,
    bool IsWorkingDay,
    int? WorkShiftId = null
);

public record AttendanceAnomalyDto(
    int EmployeeId,
    string EmployeeCode,
    string FullName,
    DateOnly WorkDate,
    string Type,
    string Detail,
    string Status
);
