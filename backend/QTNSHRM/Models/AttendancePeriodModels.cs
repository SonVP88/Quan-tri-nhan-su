namespace QTNSHRM.Models;

public record AttendancePeriodSummaryDto(
    int Id,
    int Month,
    int Year,
    string Status,
    DateTime? ConfirmDeadline,
    DateTime? LockedAt,
    string? LockedByName,
    int TotalActiveEmployees,
    int ConfirmedCount,
    int DisputedCount,
    int PendingCount,
    string? MyConfirmationStatus,
    string? MyDisputeNote,
    int PendingRequestCount = 0
);

public record AttendanceConfirmationDto(
    int EmployeeId,
    string EmployeeCode,
    string FullName,
    string? AvatarUrl,
    string DepartmentName,
    string Status,
    string? DisputeNote,
    DateTime? ConfirmedAt
);

public record ResolveAttendanceDisputeRequest(string Reply);

public record OpenAttendanceConfirmRequest(
    DateTime? ConfirmDeadline = null
);

public record MyAttendanceConfirmRequest(
    bool Confirmed,
    string? DisputeNote = null
);

public record UnlockAttendancePeriodRequest(
    string Reason
);

