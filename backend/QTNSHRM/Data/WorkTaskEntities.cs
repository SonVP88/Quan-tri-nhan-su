namespace QTNSHRM.Data;

public class WorkProject
{
    public int Id { get; set; }
    public string ProjectCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Status { get; set; } = "Active"; // Active, On Hold, Completed
    public bool Active { get; set; } = true;
    public int? ManagerUserId { get; set; }
    public int? DepartmentId { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public int? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public User? ManagerUser { get; set; }
    public Department? Department { get; set; }
    public User? CreatedByUser { get; set; }
    public ICollection<WorkProjectMember> Members { get; set; } = new List<WorkProjectMember>();
    public ICollection<WorkProjectPhase> Phases { get; set; } = new List<WorkProjectPhase>();
    public ICollection<WorkTask> Tasks { get; set; } = new List<WorkTask>();
}

public class WorkProjectMember
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public int UserId { get; set; }
    public string Role { get; set; } = "Member"; // Manager, Member
    public DateTime JoinedAt { get; set; } = DateTime.UtcNow;

    public WorkProject Project { get; set; } = null!;
    public User User { get; set; } = null!;
}

public class WorkProjectPhase
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; } = 1;
    public string Status { get; set; } = "Active"; // Active, Completed
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public WorkProject Project { get; set; } = null!;
}

public class WorkTask
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int? AssigneeId { get; set; }
    public int CreatedBy { get; set; }
    public string Status { get; set; } = "Todo";
    public string TaskType { get; set; } = "Task"; // Task, Bug, Feature, Support
    public string Priority { get; set; } = "Medium"; // Low, Medium, High, Urgent
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public DateOnly? Deadline { get; set; }
    public decimal EstimatedHours { get; set; } = 0;
    public decimal ActualHours { get; set; } = 0;
    public int? ParentTaskId { get; set; }
    public int? ProjectId { get; set; }
    public int? PhaseId { get; set; }
    public string Source { get; set; } = "Internal";
    public string? FollowerUserIdsJson { get; set; }
    public int? SourceRoomId { get; set; }
    public int? SourceMessageId { get; set; }
    public DateTime? DueDate { get; set; }
    public DateTime? ReminderSentAt { get; set; }
    public string? RecurrenceRule { get; set; } // None | Daily | Weekly | Monthly
    public int RecurrenceInterval { get; set; } = 1;
    public DateTime? NextRecurrenceAt { get; set; }
    public string? CustomFieldsJson { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }

    public User? Assignee { get; set; }
    public User CreatedByUser { get; set; } = null!;
    public WorkTask? ParentTask { get; set; }
    public WorkProject? Project { get; set; }
    public WorkProjectPhase? Phase { get; set; }
    public ICollection<WorkTask> SubTasks { get; set; } = new List<WorkTask>();
    public ICollection<WorkTaskAssignee> TaskAssignees { get; set; } = new List<WorkTaskAssignee>();
    public ICollection<WorkTaskComment> Comments { get; set; } = new List<WorkTaskComment>();
    public ICollection<WorkTaskChecklistItem> ChecklistItems { get; set; } = new List<WorkTaskChecklistItem>();
    public ICollection<WorkTaskHistory> Histories { get; set; } = new List<WorkTaskHistory>();
}

public class WorkTaskAssignee
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public int UserId { get; set; }
    public string Kind { get; set; } = "Co"; // Co, Cc

    public WorkTask Task { get; set; } = null!;
    public User User { get; set; } = null!;
}

public class WorkTaskComment
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public int UserId { get; set; }
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public WorkTask Task { get; set; } = null!;
    public User User { get; set; } = null!;
}

public class WorkTaskChecklistItem
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public string Title { get; set; } = string.Empty;
    public bool IsDone { get; set; } = false;
    public int SortOrder { get; set; } = 0;
    public int? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public WorkTask Task { get; set; } = null!;
    public User? CreatedByUser { get; set; }
}

public class WorkTaskHistory
{
    public int Id { get; set; }
    public int TaskId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public int ChangedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public WorkTask Task { get; set; } = null!;
    public User ChangedByUser { get; set; } = null!;
}

public class WorkTaskAutomation
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string TriggerEvent { get; set; } = "StatusChanged"; // StatusChanged | TaskCreated | Overdue
    public string? ConditionStatus { get; set; }
    public string ActionType { get; set; } = "NotifyAssignee"; // NotifyAssignee | NotifyCreator | CreateFollowUpTask
    public string? ActionPayloadJson { get; set; }
    public bool IsActive { get; set; } = true;
    public int? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

