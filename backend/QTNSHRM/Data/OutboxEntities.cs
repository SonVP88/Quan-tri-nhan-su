namespace QTNSHRM.Data;

/// <summary>
/// Bảng outbox dùng để gửi thông báo/email sau khi transaction đã commit,
/// tránh việc side-effect (SignalR/email) xảy ra dù dữ liệu bị rollback.
/// </summary>
public class OutboxMessage
{
    public long Id { get; set; }
    public string Type { get; set; } = string.Empty; // Notification | Email
    public string PayloadJson { get; set; } = string.Empty;
    public string Status { get; set; } = "Pending"; // Pending | Sent | Failed
    public int Attempts { get; set; }
    public DateTime? NextAttemptAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ProcessedAt { get; set; }
    public string? LastError { get; set; }
}
