namespace QTNSHRM.Data;

public class AiConversation
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public User User { get; set; } = null!;
    public ICollection<AiMessage> Messages { get; set; } = new List<AiMessage>();
}

public class AiMessage
{
    public int Id { get; set; }
    public int ConversationId { get; set; }
    public string Role { get; set; } = "user"; // user | assistant
    public string Content { get; set; } = string.Empty;
    public string? AttachmentsJson { get; set; }
    public string? ThinkingStepsJson { get; set; }
    public string? ActionCardJson { get; set; }
    public string? ActionStatus { get; set; } // Pending | Confirmed | Cancelled
    public int? DurationMs { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public AiConversation Conversation { get; set; } = null!;
}

public class KnowledgeDocument
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public string Category { get; set; } = "Policy";
    public string AllowedRolesJson { get; set; } = "[\"All\"]";
    public string? AllowedDepartmentIdsJson { get; set; }
    public bool IsActive { get; set; } = true;
    public int? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class AiUserMemory
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string MemoryKey { get; set; } = string.Empty;
    public string MemoryValue { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class AiAuditLog
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string ActionType { get; set; } = string.Empty; // ChatStream | KnowledgeQuery | WorkflowAiNode | McpContext
    public string PromptSummary { get; set; } = string.Empty;
    public string? ToolsInvokedJson { get; set; }
    public int CreditsUsed { get; set; } = 1;
    public string Status { get; set; } = "Success";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

