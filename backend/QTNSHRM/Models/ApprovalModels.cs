namespace QTNSHRM.Models;

public record CreateApprovalRequestDto(
    string RequestType, // Leave, OT, LateEarly, AttendanceFix
    string Title,
    string? Reason,
    // Leave fields
    int? LeaveTypeId = null,
    DateOnly? StartDate = null,
    DateOnly? EndDate = null,
    decimal? TotalDays = null,
    // OT / LateEarly / AttendanceFix fields
    DateOnly? WorkDate = null,
    string? StartTime = null,
    string? EndTime = null,
    decimal? OtHours = null,
    string? SubType = null, // Late | EarlyLeave
    int? Minutes = null
);

public record ApprovalActionRequest(string? Comment);

public record ApprovalStepDto(
    int Id,
    int StepOrder,
    int ApproverId,
    string ApproverCode,
    string ApproverName,
    string? StepRole,
    string Status,
    string? Comment,
    DateTime? ActionAt
);

public record ApprovalRequestDto(
    int Id,
    string RequestCode,
    int RequesterId,
    string RequesterCode,
    string RequesterName,
    string DepartmentName,
    string RequestType,
    string Title,
    string? Reason,
    string PayloadJson,
    int CurrentStep,
    string Status,
    DateTime SubmittedAt,
    DateTime? CompletedAt,
    IReadOnlyList<ApprovalStepDto> Steps
);

public record ApprovalCenterResponse(
    int PendingApprovalCount,
    IReadOnlyList<ApprovalRequestDto> MyRequests,
    IReadOnlyList<ApprovalRequestDto> PendingMyApproval,
    IReadOnlyList<ApprovalRequestDto> ProcessedByMe
);

public record NotificationDto(
    int Id,
    string Title,
    string Message,
    string Type,
    int? ReferenceId,
    string? ActionUrl,
    bool IsRead,
    DateTime CreatedAt
);

