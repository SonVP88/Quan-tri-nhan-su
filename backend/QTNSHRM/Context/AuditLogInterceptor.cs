using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using QTNSHRM.Data;
using QTNSHRM.Provider;

namespace QTNSHRM.Context;

public class AuditLogInterceptor : SaveChangesInterceptor
{
    private static readonly HashSet<Type> AuditedTypes = new()
    {
        typeof(Employee),
        typeof(Contract),
        typeof(AttendanceLog),
        typeof(Payslip),
        typeof(Role),
        typeof(User),
        typeof(ApprovalRequest),
        typeof(ApprovalStep),
        typeof(ApprovalDelegation),
        typeof(WorkProject),
        typeof(WorkProjectPhase),
        typeof(WorkTask),
        typeof(WorkTaskAssignee),
        typeof(WorkTaskComment),
        typeof(WorkTaskChecklistItem),
        typeof(ChatRoom),
        typeof(ChatRoomMember),
        typeof(ChatMessage)
    };

    // Không ghi giá trị nhạy cảm/khối lượng lớn vào AuditLog
    private static readonly HashSet<string> ExcludedProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "PasswordHash",
        "RefreshToken",
        "PasswordResetToken",
        "FaceDescriptorJson",
        "FacePendingDescriptorJson",
        "Content",
        "AttachmentsJson",
        "MentionedUserIdsJson",
        "ActionCardJson"
    };

    private readonly ICurrentUserProvider _currentUser;
    private readonly List<PendingAuditEntry> _pendingEntries = new();
    private bool _isSavingAuditLogs;

    public AuditLogInterceptor(ICurrentUserProvider currentUser)
    {
        _currentUser = currentUser;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        if (_isSavingAuditLogs || eventData.Context is null)
            return base.SavingChangesAsync(eventData, result, cancellationToken);

        _pendingEntries.Clear();
        CaptureAuditEntries(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    public override async ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData,
        int result,
        CancellationToken cancellationToken = default)
    {
        if (_isSavingAuditLogs || eventData.Context is null || _pendingEntries.Count == 0)
            return await base.SavedChangesAsync(eventData, result, cancellationToken);

        _isSavingAuditLogs = true;
        try
        {
            var auditLogs = _pendingEntries.Select(p =>
            {
                var entityId = p.Entry.Properties
                    .FirstOrDefault(prop => prop.Metadata.IsPrimaryKey())?.CurrentValue?.ToString();

                return new AuditLog
                {
                    UserId = _currentUser.UserId,
                    Action = p.Action,
                    EntityName = p.EntityName,
                    EntityId = entityId,
                    OldValues = p.OldValues.Count > 0 ? JsonSerializer.Serialize(p.OldValues) : null,
                    NewValues = p.NewValues.Count > 0 ? JsonSerializer.Serialize(p.NewValues) : null,
                    IpAddress = _currentUser.IpAddress,
                    UserAgent = _currentUser.UserAgent,
                    CreatedAt = DateTime.UtcNow
                };
            }).ToList();

            _pendingEntries.Clear();
            eventData.Context.Set<AuditLog>().AddRange(auditLogs);
            await eventData.Context.SaveChangesAsync(cancellationToken);
        }
        finally
        {
            _isSavingAuditLogs = false;
        }

        return await base.SavedChangesAsync(eventData, result, cancellationToken);
    }

    private void CaptureAuditEntries(DbContext context)
    {
        context.ChangeTracker.DetectChanges();

        foreach (var entry in context.ChangeTracker.Entries())
        {
            if (!AuditedTypes.Contains(entry.Entity.GetType()))
                continue;

            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted))
                continue;

            var pending = new PendingAuditEntry
            {
                Entry = entry,
                EntityName = entry.Entity.GetType().Name,
                Action = entry.State switch
                {
                    EntityState.Added => "CREATE",
                    EntityState.Modified => "UPDATE",
                    EntityState.Deleted => "DELETE",
                    _ => "UNKNOWN"
                }
            };

            foreach (var prop in entry.Properties)
            {
                if (prop.Metadata.IsPrimaryKey() || prop.IsTemporary)
                    continue;

                var propName = prop.Metadata.Name;
                if (ExcludedProperties.Contains(propName))
                    continue;
                switch (entry.State)
                {
                    case EntityState.Added:
                        pending.NewValues[propName] = prop.CurrentValue;
                        break;
                    case EntityState.Deleted:
                        pending.OldValues[propName] = prop.OriginalValue;
                        break;
                    case EntityState.Modified when prop.IsModified:
                        pending.OldValues[propName] = prop.OriginalValue;
                        pending.NewValues[propName] = prop.CurrentValue;
                        break;
                }
            }

            if (entry.State == EntityState.Modified && pending.NewValues.Count == 0)
                continue;

            _pendingEntries.Add(pending);
        }
    }

    private sealed class PendingAuditEntry
    {
        public EntityEntry Entry { get; init; } = null!;
        public string EntityName { get; init; } = string.Empty;
        public string Action { get; init; } = string.Empty;
        public Dictionary<string, object?> OldValues { get; } = new();
        public Dictionary<string, object?> NewValues { get; } = new();
    }
}
