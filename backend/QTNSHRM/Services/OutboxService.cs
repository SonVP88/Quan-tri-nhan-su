using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

public interface IOutboxService
{
    Task EnqueueNotificationAsync(int userId, NotificationDto notification, CancellationToken ct = default);
    Task EnqueueEmailAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default);
}

public class OutboxService : IOutboxService
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);
    private readonly QTNSHRMDbContext _db;

    public OutboxService(QTNSHRMDbContext db)
    {
        _db = db;
    }

    public Task EnqueueNotificationAsync(int userId, NotificationDto notification, CancellationToken ct = default)
    {
        _db.OutboxMessages.Add(new OutboxMessage
        {
            Type = "Notification",
            PayloadJson = JsonSerializer.Serialize(new NotificationOutboxPayload(userId, notification), WebJson),
            CreatedAt = DateTime.UtcNow
        });
        return Task.CompletedTask;
    }

    public Task EnqueueEmailAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default)
    {
        _db.OutboxMessages.Add(new OutboxMessage
        {
            Type = "Email",
            PayloadJson = JsonSerializer.Serialize(new EmailOutboxPayload(toEmail, subject, htmlBody), WebJson),
            CreatedAt = DateTime.UtcNow
        });
        return Task.CompletedTask;
    }
}

public sealed record EmailOutboxPayload(string ToEmail, string Subject, string HtmlBody);
public sealed record NotificationOutboxPayload(int UserId, NotificationDto Notification);

/// <summary>
/// Worker gửi outbox sau commit. Chạy nền, có retry, không làm fail request nghiệp vụ.
/// </summary>
public class OutboxDispatcher : BackgroundService
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<OutboxDispatcher> _logger;

    public OutboxDispatcher(IServiceScopeFactory scopeFactory, ILogger<OutboxDispatcher> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await DispatchBatchAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Outbox dispatcher error");
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task DispatchBatchAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<QTNSHRMDbContext>();
        var hub = scope.ServiceProvider.GetRequiredService<IHubContext<NotificationHub>>();
        var emailService = scope.ServiceProvider.GetService<IEmailService>();

        var now = DateTime.UtcNow;
        var messages = await db.OutboxMessages
            .Where(m => m.Status == "Pending" && (m.NextAttemptAt == null || m.NextAttemptAt <= now))
            .OrderBy(m => m.Id)
            .Take(50)
            .ToListAsync(ct);

        if (messages.Count == 0) return;

        foreach (var message in messages)
        {
            try
            {
                if (message.Type == "Notification")
                {
                    var payload = JsonSerializer.Deserialize<NotificationOutboxPayload>(message.PayloadJson, WebJson)
                        ?? throw new InvalidOperationException("Invalid notification outbox payload.");
                    await hub.Clients.Group($"user_{payload.UserId}")
                        .SendAsync("ReceiveNotification", payload.Notification, ct);
                }
                else if (message.Type == "Email")
                {
                    var payload = JsonSerializer.Deserialize<EmailOutboxPayload>(message.PayloadJson, WebJson)
                        ?? throw new InvalidOperationException("Invalid email outbox payload.");
                    if (emailService is null)
                        throw new InvalidOperationException("Email service is not configured.");
                    await emailService.SendEmailAsync(payload.ToEmail, payload.Subject, payload.HtmlBody, ct);
                }
                else
                {
                    throw new InvalidOperationException($"Unknown outbox type: {message.Type}");
                }

                message.Status = "Sent";
                message.ProcessedAt = DateTime.UtcNow;
                message.LastError = null;
            }
            catch (Exception ex)
            {
                message.Attempts++;
                message.LastError = ex.Message.Length > 900 ? ex.Message[..900] : ex.Message;
                message.NextAttemptAt = DateTime.UtcNow.AddSeconds(Math.Min(300, 5 * (int)Math.Pow(2, Math.Min(6, message.Attempts))));
                if (message.Attempts >= 6)
                    message.Status = "Failed";
                _logger.LogWarning(ex, "Outbox message {Id} failed (attempt {Attempts})", message.Id, message.Attempts);
            }
        }

        await db.SaveChangesAsync(ct);
    }
}
