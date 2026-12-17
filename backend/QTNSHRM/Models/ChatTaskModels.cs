namespace QTNSHRM.Models;

public record ChatTaskDto(
    int Id,
    string Title,
    string? Description,
    int CreatorUserId,
    string CreatorName,
    int AssigneeUserId,
    string AssigneeName,
    List<int> FollowerUserIds,
    int? SourceRoomId,
    int? SourceMessageId,
    string Priority,
    string Status,
    DateTime? DueDate,
    DateTime? CompletedAt,
    DateTime? ReminderSentAt,
    bool IsOverdue,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public record ChatTaskSummaryDto(
    int TodoCount,
    int InProgressCount,
    int OverdueCount,
    int DoneCount
);

public record ChatTaskListResponse(
    List<ChatTaskDto> Items,
    ChatTaskSummaryDto Summary
);

public record CreateChatTaskRequest(
    string Title,
    string? Description = null,
    int AssigneeUserId = 0,
    List<int>? FollowerUserIds = null,
    int? SourceRoomId = null,
    int? SourceMessageId = null,
    string? Priority = "Medium",
    DateTime? DueDate = null
);

public record UpdateChatTaskRequest(
    string? Title = null,
    string? Description = null,
    int? AssigneeUserId = null,
    List<int>? FollowerUserIds = null,
    string? Priority = null,
    DateTime? DueDate = null
);

public record UpdateChatTaskStatusRequest(
    string Status
);

