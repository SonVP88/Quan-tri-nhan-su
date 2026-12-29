namespace QTNSHRM.Models;

public class AiProviderConfig
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = string.Empty;
    public string ProviderType { get; set; } = "Gemini"; // Gemini | OpenAICompatible
    public string? BaseUrl { get; set; }
    public string EncryptedApiKey { get; set; } = string.Empty;
    public string ChatModel { get; set; } = "gemini-3.5-flash-lite";
    public string AgentModel { get; set; } = "gemini-4-hydrogen";
    public string FallbackModel { get; set; } = "gemini-3.8-flash";
    public string ThinkingLevel { get; set; } = "low";
    public int Priority { get; set; } = 1;
    public bool IsActive { get; set; } = true;
    public DateTime? LastTestedAt { get; set; }
    public string LastStatus { get; set; } = "Untested"; // Untested | Healthy | RateLimited | Invalid
}

public class AiSettingsData
{
    public List<AiProviderConfig> Providers { get; set; } = new();
    public string ExecutionMode { get; set; } = "AskBeforeWrite"; // AskBeforeWrite | ReadOnly
    public bool EnableAutoFailover { get; set; } = true;
    public List<string> EnabledSkills { get; set; } = new()
    {
        "nghi-phep", "hoan-ung", "tra-luong", "duyet-don", "soat-luong", "nhac-viec", "hoi-quy-che", "giao-viec"
    };
    public int DailyLimitPerUser { get; set; } = 50;
    /// <summary>Tên hiển thị của AI Agent trong Tin nhắn, cũng là tên để nhắc tới bằng @.</summary>
    public string BotName { get; set; } = QTNSHRM.Common.AiBot.DefaultName;
}

public record AiProviderDto(
    Guid Id,
    string Name,
    string ProviderType,
    string? BaseUrl,
    string MaskedApiKey,
    string ChatModel,
    string AgentModel,
    string FallbackModel,
    string ThinkingLevel,
    int Priority,
    bool IsActive,
    DateTime? LastTestedAt,
    string LastStatus
);

public record UpsertAiProviderRequest(
    string Name,
    string ProviderType,
    string? BaseUrl,
    string? ApiKey,
    string ChatModel = "gemini-3.5-flash-lite",
    string AgentModel = "gemini-4-hydrogen",
    string FallbackModel = "gemini-3.8-flash",
    string ThinkingLevel = "low",
    int Priority = 1,
    bool IsActive = true
);

public record UpdateAiGeneralSettingsRequest(
    string ExecutionMode,
    bool EnableAutoFailover,
    List<string> EnabledSkills,
    int DailyLimitPerUser,
    string? BotName = null
);

public record AiGeneralSettingsDto(
    string ExecutionMode,
    bool EnableAutoFailover,
    List<string> EnabledSkills,
    int DailyLimitPerUser,
    IReadOnlyList<AiProviderDto> Providers,
    string BotName
);

public record TestAiProviderResultDto(
    Guid ProviderId,
    string Status,
    long LatencyMs,
    string Message,
    DateTime TestedAt
);

public record AiConversationDto(
    int Id,
    string Title,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public record AiThinkingStepDto(
    string Type, // tool | policy
    string Label
);

public record AiActionCardDto(
    string Type, // CreateApproval | ApproveOrReject | SendNotification
    string Title,
    string Summary,
    object Payload
);

public record AiMessageDto(
    int Id,
    int ConversationId,
    string Role,
    string Content,
    string? AttachmentsJson,
    string? ThinkingStepsJson,
    string? ActionCardJson,
    string? ActionStatus,
    int? DurationMs,
    DateTime CreatedAt
);

public record AiChatStreamRequest(
    int? ConversationId,
    string Message,
    IReadOnlyList<int>? MentionedEmployeeIds = null,
    string? SkillCode = null,
    string? Mode = null, // Chat | Agent
    string? ImageBase64 = null,
    string? Language = null,
    Guid? ProviderId = null,
    string? ModelName = null
);

