namespace QTNSHRM.Models;

public record CheckInRequest(
    bool IsWfh = false,
    double? Latitude = null,
    double? Longitude = null,
    string? Notes = null
);

public record CheckOutRequest(
    double? Latitude = null,
    double? Longitude = null,
    string? Notes = null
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
    DateTime? CheckOutTime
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

