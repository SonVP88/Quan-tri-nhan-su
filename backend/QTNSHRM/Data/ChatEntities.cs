namespace QTNSHRM.Data;

public class ChatRoom
{
    public int Id { get; set; }
    public string RoomType { get; set; } = "Direct"; // Direct, Department, Group
    public string? Name { get; set; }
    public string? Description { get; set; }
    public int? DepartmentId { get; set; }
    public string? AvatarUrl { get; set; }
    public bool OnlyAdminCanSend { get; set; } = false;
    public bool AllowMemberInvite { get; set; } = true;
    public int? PinnedMessageId { get; set; }
    public bool IsDissolved { get; set; } = false;
    public string? LastMessagePreview { get; set; }
    public DateTime? LastMessageAt { get; set; }
    public int? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Department? Department { get; set; }
    public User? CreatedByUser { get; set; }
    public ICollection<ChatRoomMember> Members { get; set; } = new List<ChatRoomMember>();
    public ICollection<ChatMessage> Messages { get; set; } = new List<ChatMessage>();
}

public class ChatRoomMember
{
    public int Id { get; set; }
    public int RoomId { get; set; }
    public int UserId { get; set; }
    public string MemberRole { get; set; } = "Member"; // Owner, Admin, Member
    public int? LastReadMessageId { get; set; }
    public bool IsMuted { get; set; } = false;
    public DateTime JoinedAt { get; set; } = DateTime.UtcNow;

    public ChatRoom Room { get; set; } = null!;
    public User User { get; set; } = null!;
}

public class ChatMessage
{
    public int Id { get; set; }
    public int RoomId { get; set; }
    public int? SenderUserId { get; set; }
    public bool IsBotMessage { get; set; } = false;
    public string MessageType { get; set; } = "Text"; // Text, Image, File, System, AiActionCard
    public string Content { get; set; } = string.Empty;
    public string? AttachmentsJson { get; set; }
    public string? MentionedUserIdsJson { get; set; }
    public int? ReplyToMessageId { get; set; }
    public string? ActionCardJson { get; set; }
    public int? ActionRequestedByUserId { get; set; }
    public string? ActionStatus { get; set; } // Pending, Confirmed, Cancelled
    public bool IsRecalled { get; set; } = false;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ChatRoom Room { get; set; } = null!;
    public User? SenderUser { get; set; }
    public User? ActionRequestedByUser { get; set; }
    public ChatMessage? ReplyToMessage { get; set; }
}

public class ChatMessageReaction
{
    public int Id { get; set; }
    public int MessageId { get; set; }
    public int UserId { get; set; }
    public string Emoji { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ChatMessage Message { get; set; } = null!;
    public User User { get; set; } = null!;
}

