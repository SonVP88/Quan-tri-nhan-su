namespace QTNSHRM.Models;

public static class WorkTaskConst
{
    public static readonly string[] TaskTypes = ["Task", "Bug", "Feature", "Support"];
    public static readonly string[] Priorities = ["Low", "Medium", "High", "Urgent"];
    public static readonly string[] ProjectStatuses = ["Active", "On Hold", "Completed"];

    public static readonly string[] StandardStatuses = ["Todo", "InProgress", "Review", "Done", "Cancelled"];
    public static readonly string[] BugStatuses = ["Todo", "InProgress", "Fixed", "Testing", "Reopened", "Done", "Cancelled"];

    public static string[] StatusesFor(string taskType) =>
        string.Equals(taskType, "Bug", StringComparison.OrdinalIgnoreCase) ? BugStatuses : StandardStatuses;

    public static string NormalizeType(string? type)
    {
        if (string.IsNullOrWhiteSpace(type)) return "Task";
        return TaskTypes.FirstOrDefault(t => string.Equals(t, type.Trim(), StringComparison.OrdinalIgnoreCase)) ?? type.Trim();
    }
}

public class WorkUserDto
{
    public int Id { get; set; }
    public int? EmployeeId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string RoleCode { get; set; } = string.Empty;
    public string? DepartmentName { get; set; }
    public string? PositionName { get; set; }
    public string? AvatarUrl { get; set; }
}

public class WorkPhaseDto
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public string Status { get; set; } = "Active";
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public int TaskCount { get; set; }
    public int DoneCount { get; set; }
}

public class WorkProjectDto
{
    public int Id { get; set; }
    public string ProjectCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Status { get; set; } = "Active";
    public bool Active { get; set; }
    public int? ManagerUserId { get; set; }
    public string? ManagerName { get; set; }
    public int? DepartmentId { get; set; }
    public string? DepartmentName { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public List<int> MemberUserIds { get; set; } = [];
    public List<WorkUserDto> Members { get; set; } = [];
    public List<WorkPhaseDto> Phases { get; set; } = [];
    public int TaskCount { get; set; }
    public int DoneTaskCount { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class WorkProjectRequest
{
    public string ProjectCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Status { get; set; }
    public bool? Active { get; set; }
    public int? ManagerUserId { get; set; }
    public int? DepartmentId { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public List<int>? MemberUserIds { get; set; }
    public List<string>? InitialPhases { get; set; }
}

public class WorkPhaseRequest
{
    public string Name { get; set; } = string.Empty;
    public int? SortOrder { get; set; }
    public string? Status { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
}

public class WorkTaskFilter
{
    public string? Scope { get; set; } // all, mine, created
    public int? ProjectId { get; set; }
    public int? PhaseId { get; set; }
    public int? AssigneeId { get; set; }
    public string? Status { get; set; }
    public string? TaskType { get; set; }
    public string? Priority { get; set; }
    public string? Q { get; set; }
}

public class WorkTaskRequest
{
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int? AssigneeId { get; set; }
    public List<int>? AssigneeIds { get; set; }
    public List<int>? CcUserIds { get; set; }
    public int? CreatedBy { get; set; }
    public string? Status { get; set; }
    public string? TaskType { get; set; }
    public string? Priority { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public DateOnly? Deadline { get; set; }
    public decimal? EstimatedHours { get; set; }
    public decimal? ActualHours { get; set; }
    public int? ParentTaskId { get; set; }
    public int? ProjectId { get; set; }
    public int? PhaseId { get; set; }
    public string? Source { get; set; }
    public string? RecurrenceRule { get; set; }
    public int? RecurrenceInterval { get; set; }
    public string? CustomFieldsJson { get; set; }
}

public class WorkTaskStatusRequest
{
    public string Status { get; set; } = string.Empty;
    public decimal? ActualHours { get; set; }
}

public class WorkTaskCommentRequest
{
    public string Content { get; set; } = string.Empty;
    public List<int>? MentionedUserIds { get; set; }
}

public class WorkTaskChecklistRequest
{
    public string? Title { get; set; }
    public bool? IsDone { get; set; }
}

public class WorkTaskDto
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int? AssigneeId { get; set; }
    public string? AssigneeName { get; set; }
    public List<WorkUserDto> Assignees { get; set; } = [];
    public List<WorkUserDto> CcUsers { get; set; } = [];
    public int CreatedBy { get; set; }
    public string CreatedByName { get; set; } = string.Empty;
    public string Status { get; set; } = "Todo";
    public string TaskType { get; set; } = "Task";
    public string Priority { get; set; } = "Medium";
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public DateOnly? Deadline { get; set; }
    public string DeadlineState { get; set; } = "none"; // none, ok, soon, overdue, done
    public decimal EstimatedHours { get; set; }
    public decimal ActualHours { get; set; }
    public int? ParentTaskId { get; set; }
    public string? ParentTaskTitle { get; set; }
    public int? ProjectId { get; set; }
    public string? ProjectCode { get; set; }
    public string? ProjectName { get; set; }
    public int? PhaseId { get; set; }
    public string? PhaseName { get; set; }
    public string Source { get; set; } = "Internal";
    public int SubTaskCount { get; set; }
    public int SubTaskDoneCount { get; set; }
    public int CommentCount { get; set; }
    public int ChecklistCount { get; set; }
    public int ChecklistDoneCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public string? RecurrenceRule { get; set; }
    public int RecurrenceInterval { get; set; } = 1;
    public string? CustomFieldsJson { get; set; }
}

public record WorkHubDashboardDto(
    int TotalTasks,
    int TodoCount,
    int InProgressCount,
    int ReviewCount,
    int DoneCount,
    int OverdueCount,
    double CompletionRate,
    Dictionary<string, int> ByPriority,
    List<WorkHubProjectProgressDto> ProjectProgress
);

public record WorkHubProjectProgressDto(int ProjectId, string ProjectName, int Total, int Done);

public record WorkTaskAutomationDto(
    int Id,
    string Name,
    string TriggerEvent,
    string? ConditionStatus,
    string ActionType,
    string? ActionPayloadJson,
    bool IsActive,
    DateTime CreatedAt
);

public record CreateWorkTaskAutomationRequest(
    string Name,
    string TriggerEvent,
    string? ConditionStatus,
    string ActionType,
    string? ActionPayloadJson = null
);

public class WorkTaskCommentDto
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public int UserId { get; set; }
    public string UserName { get; set; } = string.Empty;
    public string? AvatarUrl { get; set; }
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public class WorkTaskChecklistItemDto
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public string Title { get; set; } = string.Empty;
    public bool IsDone { get; set; }
    public int SortOrder { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class WorkTaskHistoryDto
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public int ChangedBy { get; set; }
    public string ChangedByName { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public class WorkTaskDetailDto
{
    public WorkTaskDto Task { get; set; } = null!;
    public List<WorkTaskDto> SubTasks { get; set; } = [];
    public List<WorkTaskCommentDto> Comments { get; set; } = [];
    public List<WorkTaskChecklistItemDto> Checklist { get; set; } = [];
    public List<WorkTaskHistoryDto> History { get; set; } = [];
}

public class WorkHubLookupsDto
{
    public List<WorkUserDto> Users { get; set; } = [];
    public List<WorkProjectDto> Projects { get; set; } = [];
    public List<object> Departments { get; set; } = [];
    public bool CanManage { get; set; }
    public int CurrentUserId { get; set; }
}
