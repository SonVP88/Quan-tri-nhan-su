namespace QTNSHRM.Models;

public record ChatMemberDto(
    int UserId,
    int? EmployeeId,
    string FullName,
    string Email,
    string? AvatarUrl,
    string? PositionName,
    string? DepartmentName,
    string MemberRole,
    bool IsOnline
);

public record ChatRoomDto(
    int Id,
    string RoomType,
    string Name,
    string? Description,
    int? DepartmentId,
    string? AvatarUrl,
    bool OnlyAdminCanSend,
    bool AllowMemberInvite,
    int? PinnedMessageId,
    ChatMessageDto? PinnedMessage,
    bool IsDissolved,
    string MyRole,
    string? LastMessagePreview,
    DateTime? LastMessageAt,
    int UnreadCount,
    int? PeerUserId,
    bool IsOnline,
    bool IsMuted,
    int MemberCount,
    List<ChatMemberDto> Members
);

public record ChatMessageDto(
    int Id,
    int RoomId,
    int? SenderUserId,
    string SenderName,
    string? SenderAvatarUrl,
    bool IsBotMessage,
    string MessageType,
    string Content,
    string? AttachmentsJson,
    string? MentionedUserIdsJson,
    int? ReplyToMessageId,
    string? ActionCardJson,
    int? ActionRequestedByUserId,
    string? ActionStatus,
    bool IsRecalled,
    DateTime CreatedAt
);

public record CreateGroupRoomRequest(
    string Name,
    List<int> MemberUserIds
);

public record AddGroupMembersRequest(
    List<int> MemberUserIds
);

public record UpdateGroupRoomRequest(
    string? Name,
    string? Description,
    string? AvatarUrl,
    bool? OnlyAdminCanSend,
    bool? AllowMemberInvite
);

public record UpdateMemberRoleRequest(
    string MemberRole
);

public record SendChatMessageRequest(
    string Content,
    string? MessageType = "Text",
    string? AttachmentsJson = null,
    List<int>? MentionedUserIds = null,
    int? ReplyToMessageId = null,
    bool MentionBot = false
);

public record MarkChatReadRequest(
    int? LastMessageId = null
);

public record ChatUploadResultDto(
    string Url,
    string FileName,
    string ContentType,
    long Size
);

