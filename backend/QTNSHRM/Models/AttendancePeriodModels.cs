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
    string? MyDisputeNote
);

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

