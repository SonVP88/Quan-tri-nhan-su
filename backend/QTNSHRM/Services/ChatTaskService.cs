using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IChatTaskService
{
    Task<ChatTaskListResponse> GetTasksAsync(string? scope, string? status, string? priority, bool overdueOnly, string? keyword, CancellationToken ct = default);
    Task<ChatTaskListResponse> GetTasksForAgentAsync(int userId, string role, int? employeeId, string? scope, bool onlyOverdue, CancellationToken ct = default);
    Task<ChatTaskDto> CreateTaskAsync(CreateChatTaskRequest request, CancellationToken ct = default);
    Task<ChatTaskDto> CreateTaskAsUserAsync(int creatorUserId, CreateChatTaskRequest request, CancellationToken ct = default);
    Task<ChatTaskDto> UpdateTaskAsync(int id, UpdateChatTaskRequest request, CancellationToken ct = default);
    Task<ChatTaskDto> UpdateStatusAsync(int id, string status, CancellationToken ct = default);
    Task DeleteTaskAsync(int id, CancellationToken ct = default);
}

public class ChatTaskService : IChatTaskService
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);
    private static readonly HashSet<string> ValidPriorities = new(StringComparer.OrdinalIgnoreCase) { "Low", "Medium", "High", "Urgent" };
    private static readonly HashSet<string> ValidStatuses = new(
        WorkTaskConst.StandardStatuses.Concat(WorkTaskConst.BugStatuses),
        StringComparer.OrdinalIgnoreCase);

    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IHubContext<ChatHub> _chatHub;
    private readonly IHubContext<NotificationHub>? _notifHub;
    private readonly IOutboxService? _outbox;

    public ChatTaskService(
        QTNSHRMDbContext db,
        ICurrentUserProvider currentUser,
        IHubContext<ChatHub> chatHub,
        IHubContext<NotificationHub>? notifHub = null,
        IOutboxService? outbox = null)
    {
        _db = db;
        _currentUser = currentUser;
        _chatHub = chatHub;
        _notifHub = notifHub;
        _outbox = outbox;
    }

    private int RequireUserId() => _currentUser.UserId ?? throw new UnauthorizedException();

    public Task<ChatTaskListResponse> GetTasksAsync(string? scope, string? status, string? priority, bool overdueOnly, string? keyword, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var role = _currentUser.Role ?? "Employee";
        return QueryTasksInternalAsync(userId, role, _currentUser.EmployeeId, scope, status, priority, overdueOnly, keyword, ct);
    }

    public Task<ChatTaskListResponse> GetTasksForAgentAsync(int userId, string role, int? employeeId, string? scope, bool onlyOverdue, CancellationToken ct = default)
        => QueryTasksInternalAsync(userId, role, employeeId, scope, null, null, onlyOverdue, null, ct);

    private async Task<ChatTaskListResponse> QueryTasksInternalAsync(
        int userId,
        string role,
        int? employeeId,
        string? scope,
        string? status,
        string? priority,
        bool overdueOnly,
        string? keyword,
        CancellationToken ct)
    {
        var isSuperAdmin = role.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase);
        var effectiveScope = !string.IsNullOrWhiteSpace(_currentUser.DataScope)
            ? _currentUser.DataScope!
            : role.Equals("Manager", StringComparison.OrdinalIgnoreCase) ? "DepartmentSubtree"
            : role.Equals("Employee", StringComparison.OrdinalIgnoreCase) ? "Self"
            : "All";
        var isManager = effectiveScope.Equals("DepartmentSubtree", StringComparison.OrdinalIgnoreCase);
        var canSeeAll = isSuperAdmin
            || (_currentUser.Permissions.Contains(Permissions.TasksManage, StringComparer.OrdinalIgnoreCase)
                && effectiveScope.Equals("All", StringComparison.OrdinalIgnoreCase));

        HashSet<int> teamUserIds = new();
        if (isManager && employeeId.HasValue)
        {
            var managedDeptIds = await _db.Departments
                .AsNoTracking()
                .Where(d => d.ManagerId == employeeId.Value && d.IsActive)
                .Select(d => d.Id)
                .ToListAsync(ct);

            var teamUids = await _db.Users
                .AsNoTracking()
                .Include(u => u.Employee)
                .Where(u => u.IsActive && u.Employee != null &&
                    (u.Employee.ManagerId == employeeId.Value || managedDeptIds.Contains(u.Employee.DepartmentId)))
                .Select(u => u.Id)
                .ToListAsync(ct);
            teamUserIds = teamUids.ToHashSet();
        }

        var allTasks = await _db.WorkTasks
            .AsNoTracking()
            .Include(t => t.CreatedByUser).ThenInclude(u => u.Employee)
            .Include(t => t.Assignee).ThenInclude(u => u!.Employee)
            .Include(t => t.TaskAssignees)
            .OrderByDescending(t => t.CreatedAt)
            .ToListAsync(ct);

        var nowUtc = DateTime.UtcNow;
        var scoped = allTasks.Where(t =>
        {
            var followers = ParseFollowers(t.FollowerUserIdsJson);
            var assigneeId = t.AssigneeId ?? t.CreatedBy;

            if (string.Equals(scope, "assigned_to_me", StringComparison.OrdinalIgnoreCase))
                return assigneeId == userId;
            if (string.Equals(scope, "created_by_me", StringComparison.OrdinalIgnoreCase))
                return t.CreatedBy == userId;
            if (string.Equals(scope, "following", StringComparison.OrdinalIgnoreCase))
                return followers.Contains(userId);
            if (string.Equals(scope, "team", StringComparison.OrdinalIgnoreCase))
                return canSeeAll || (isManager && (teamUserIds.Contains(assigneeId) || teamUserIds.Contains(t.CreatedBy)));

            if (canSeeAll) return true;
            if (t.CreatedBy == userId || assigneeId == userId || followers.Contains(userId)) return true;
            if (t.TaskAssignees.Any(a => a.UserId == userId)) return true;
            if (isManager && (teamUserIds.Contains(assigneeId) || teamUserIds.Contains(t.CreatedBy))) return true;
            return false;
        }).ToList();

        var summary = new ChatTaskSummaryDto(
            TodoCount: scoped.Count(t => t.Status.Equals("Todo", StringComparison.OrdinalIgnoreCase)),
            InProgressCount: scoped.Count(t => t.Status.Equals("InProgress", StringComparison.OrdinalIgnoreCase)),
            OverdueCount: scoped.Count(t => IsTaskOverdue(t, nowUtc)),
            DoneCount: scoped.Count(t => t.Status.Equals("Done", StringComparison.OrdinalIgnoreCase))
        );

        IEnumerable<WorkTask> filtered = scoped;
        if (!string.IsNullOrWhiteSpace(status))
            filtered = filtered.Where(t => t.Status.Equals(status.Trim(), StringComparison.OrdinalIgnoreCase));
        if (!string.IsNullOrWhiteSpace(priority))
            filtered = filtered.Where(t => t.Priority.Equals(priority.Trim(), StringComparison.OrdinalIgnoreCase));
        if (overdueOnly)
            filtered = filtered.Where(t => IsTaskOverdue(t, nowUtc));
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var kw = keyword.Trim();
            filtered = filtered.Where(t =>
                t.Title.Contains(kw, StringComparison.OrdinalIgnoreCase)
                || (t.Description?.Contains(kw, StringComparison.OrdinalIgnoreCase) ?? false));
        }

        return new ChatTaskListResponse(filtered.Select(t => MapDto(t, nowUtc)).ToList(), summary);
    }

    public Task<ChatTaskDto> CreateTaskAsync(CreateChatTaskRequest request, CancellationToken ct = default)
        => CreateTaskAsUserAsync(RequireUserId(), request, ct);

    public async Task<ChatTaskDto> CreateTaskAsUserAsync(int creatorUserId, CreateChatTaskRequest request, CancellationToken ct = default)
    {
        var title = (request.Title ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(title))
            throw new AppException("Vui lòng nhập tiêu đề công việc.");

        var assigneeUserId = request.AssigneeUserId > 0 ? request.AssigneeUserId : creatorUserId;
        var assigneeUser = await _db.Users.AsNoTracking().Include(u => u.Employee)
            .FirstOrDefaultAsync(u => u.Id == assigneeUserId && u.IsActive, ct)
            ?? throw new BusinessValidationException("assigneeUserId", "Người được giao việc phải là tài khoản đang hoạt động.");

        if (request.DueDate.HasValue && request.DueDate.Value.ToUniversalTime() < DateTime.UtcNow.AddMinutes(-1))
            throw new BusinessValidationException("dueDate", "Hạn chót công việc không được nhỏ hơn thời điểm hiện tại.");

        var priority = ValidPriorities.Contains(request.Priority ?? "") ? NormalizePriority(request.Priority!) : "Medium";
        var followers = (request.FollowerUserIds ?? []).Where(id => id > 0).Distinct().ToList();

        if (request.SourceRoomId.HasValue)
        {
            var isMember = await _db.ChatRoomMembers.AsNoTracking()
                .AnyAsync(m => m.RoomId == request.SourceRoomId.Value && m.UserId == creatorUserId, ct);
            if (!isMember)
                throw new ForbiddenException("Bạn không phải thành viên của phòng trò chuyện này.");
        }

        var now = DateTime.UtcNow;
        var task = new WorkTask
        {
            Title = title,
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            CreatedBy = creatorUserId,
            AssigneeId = assigneeUserId,
            FollowerUserIdsJson = followers.Count > 0 ? JsonSerializer.Serialize(followers, WebJson) : null,
            SourceRoomId = request.SourceRoomId,
            SourceMessageId = request.SourceMessageId,
            Priority = priority,
            Status = "Todo",
            TaskType = "Task",
            Source = request.SourceRoomId.HasValue ? "Chat" : "Internal",
            DueDate = request.DueDate,
            Deadline = request.DueDate.HasValue ? DateOnly.FromDateTime(request.DueDate.Value) : null,
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.WorkTasks.Add(task);
        await _db.SaveChangesAsync(ct);

        var assigneeName = assigneeUser.Employee?.FullName ?? assigneeUser.Email;

        // If created from a Chat room, post a TaskCard message into that room
        if (request.SourceRoomId.HasValue)
        {
            var room = await _db.ChatRooms.Include(r => r.Members).FirstOrDefaultAsync(r => r.Id == request.SourceRoomId.Value, ct);
            if (room is not null)
            {
                var cardJson = JsonSerializer.Serialize(new
                {
                    taskId = task.Id,
                    title = task.Title,
                    assigneeUserId,
                    assigneeName,
                    priority = task.Priority,
                    dueDate = task.DueDate,
                    status = task.Status
                }, WebJson);

                var creator = await _db.Users.AsNoTracking().Include(u => u.Employee).FirstOrDefaultAsync(u => u.Id == creatorUserId, ct);
                var creatorName = creator?.Employee?.FullName ?? creator?.Email ?? $"User #{creatorUserId}";

                var chatMsg = new ChatMessage
                {
                    RoomId = room.Id,
                    SenderUserId = creatorUserId,
                    IsBotMessage = false,
                    MessageType = "TaskCard",
                    Content = $"Đã giao việc: {task.Title}",
                    ReplyToMessageId = request.SourceMessageId,
                    ActionCardJson = cardJson,
                    CreatedAt = now
                };
                _db.ChatMessages.Add(chatMsg);
                room.LastMessagePreview = $"[Công việc] {task.Title}";
                room.LastMessageAt = now;
                await _db.SaveChangesAsync(ct);

                var msgDto = new ChatMessageDto(
                    chatMsg.Id,
                    chatMsg.RoomId,
                    chatMsg.SenderUserId,
                    creatorName,
                    creator?.Employee?.AvatarUrl,
                    false,
                    "TaskCard",
                    chatMsg.Content,
                    null,
                    null,
                    chatMsg.ReplyToMessageId,
                    chatMsg.ActionCardJson,
                    null,
                    null,
                    false,
                    chatMsg.CreatedAt
                );
                await _chatHub.Clients.Group($"room_{room.Id}").SendAsync("ReceiveMessage", msgDto, ct);
            }
        }

        // Notify assignee if different from creator
        if (assigneeUserId != creatorUserId)
        {
            await SendNotificationAsync(
                assigneeUserId,
                "TaskAssigned",
                "Bạn được giao công việc mới",
                $"Công việc \"{task.Title}\" đã được giao cho bạn.",
                request.SourceRoomId.HasValue ? $"/messages?roomId={request.SourceRoomId.Value}" : "/work-hub",
                ct);
        }

        return await LoadTaskDtoByIdAsync(task.Id, ct);
    }

    public async Task<ChatTaskDto> UpdateTaskAsync(int id, UpdateChatTaskRequest request, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.Include(t => t.TaskAssignees).FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy công việc.");

        EnsureCanModify(task, userId);

        if (request.Title is not null)
        {
            var trimmed = request.Title.Trim();
            if (string.IsNullOrWhiteSpace(trimmed))
                throw new AppException("Tiêu đề công việc không được để trống.");
            task.Title = trimmed;
        }
        if (request.Description is not null)
            task.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        if (request.AssigneeUserId.HasValue && request.AssigneeUserId.Value > 0)
        {
            var exists = await _db.Users.AnyAsync(u => u.Id == request.AssigneeUserId.Value && u.IsActive, ct);
            if (!exists) throw new NotFoundException("Không tìm thấy người thực hiện.");
            task.AssigneeId = request.AssigneeUserId.Value;
        }
        if (request.FollowerUserIds is not null)
        {
            var f = request.FollowerUserIds.Where(x => x > 0).Distinct().ToList();
            task.FollowerUserIdsJson = f.Count > 0 ? JsonSerializer.Serialize(f, WebJson) : null;
        }
        if (!string.IsNullOrWhiteSpace(request.Priority) && ValidPriorities.Contains(request.Priority))
            task.Priority = NormalizePriority(request.Priority);
        if (request.DueDate.HasValue)
        {
            task.DueDate = request.DueDate.Value;
            task.Deadline = DateOnly.FromDateTime(request.DueDate.Value);
            task.ReminderSentAt = null;
        }

        task.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return await LoadTaskDtoByIdAsync(task.Id, ct);
    }

    public async Task<ChatTaskDto> UpdateStatusAsync(int id, string status, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.Include(t => t.TaskAssignees).FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy công việc.");

        EnsureCanModify(task, userId);

        if (!ValidStatuses.Contains(status ?? ""))
            throw new AppException("Trạng thái không hợp lệ.");

        var normalized = NormalizeStatus(status!);
        task.Status = normalized;
        task.CompletedAt = normalized == "Done" ? DateTime.UtcNow : null;
        task.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        if (normalized == "Done" && task.CreatedBy != userId)
        {
            await SendNotificationAsync(
                task.CreatedBy,
                "TaskCompleted",
                "Công việc đã hoàn thành",
                $"Công việc \"{task.Title}\" đã được đánh dấu hoàn thành.",
                task.SourceRoomId.HasValue ? $"/messages?roomId={task.SourceRoomId.Value}" : "/work-hub",
                ct);
        }

        if (task.SourceRoomId.HasValue)
        {
            // Update TaskCard metadata in ChatMessages so history reload also reflects newStatus
            var cardMessages = await _db.ChatMessages
                .Where(m => m.RoomId == task.SourceRoomId.Value && m.MessageType == "TaskCard" && m.ActionCardJson != null)
                .ToListAsync(ct);

            foreach (var cm in cardMessages)
            {
                try
                {
                    var dict = JsonSerializer.Deserialize<Dictionary<string, object?>>(cm.ActionCardJson!, WebJson);
                    if (dict is not null && dict.TryGetValue("taskId", out var tidVal) && int.TryParse(tidVal?.ToString(), out var tid) && tid == task.Id)
                    {
                        dict["status"] = normalized;
                        cm.ActionCardJson = JsonSerializer.Serialize(dict, WebJson);
                    }
                }
                catch { /* ignore malformed json */ }
            }
            await _db.SaveChangesAsync(ct);

            await _chatHub.Clients.Group($"room_{task.SourceRoomId.Value}")
                .SendAsync("TaskCardUpdated", task.SourceRoomId.Value, task.Id, normalized, ct);
        }

        return await LoadTaskDtoByIdAsync(task.Id, ct);
    }

    public async Task DeleteTaskAsync(int id, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.Include(t => t.TaskAssignees).FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy công việc.");

        var canManageAll = CanManageAllTasks();
        if (task.CreatedBy != userId && !canManageAll)
            throw new ForbiddenException("Chỉ người tạo việc hoặc người có quyền quản lý công việc mới được xóa công việc này.");

        _db.WorkTasks.Remove(task);
        await _db.SaveChangesAsync(ct);
    }

    private void EnsureCanModify(WorkTask task, int userId)
    {
        if (CanManageAllTasks()) return;
        var followers = ParseFollowers(task.FollowerUserIdsJson);
        if (task.CreatedBy != userId
            && task.AssigneeId != userId
            && !followers.Contains(userId)
            && !task.TaskAssignees.Any(a => a.UserId == userId))
            throw new ForbiddenException("Bạn không có quyền thao tác trên công việc này.");
    }

    private bool CanManageAllTasks()
    {
        var role = _currentUser.Role ?? string.Empty;
        if (role.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase)) return true;
        var scope = _currentUser.DataScope;
        return _currentUser.Permissions.Contains(Permissions.TasksManage, StringComparer.OrdinalIgnoreCase)
            && (string.IsNullOrWhiteSpace(scope) || scope.Equals("All", StringComparison.OrdinalIgnoreCase));
    }

    private async Task<ChatTaskDto> LoadTaskDtoByIdAsync(int id, CancellationToken ct)
    {
        var task = await _db.WorkTasks
            .AsNoTracking()
            .Include(t => t.CreatedByUser).ThenInclude(u => u.Employee)
            .Include(t => t.Assignee).ThenInclude(u => u!.Employee)
            .Include(t => t.TaskAssignees)
            .FirstAsync(t => t.Id == id, ct);
        return MapDto(task, DateTime.UtcNow);
    }

    private async Task SendNotificationAsync(int targetUserId, string type, string title, string message, string refUrl, CancellationToken ct)
    {
        var notif = new Notification
        {
            UserId = targetUserId,
            Title = title,
            Message = message,
            Type = type,
            ActionUrl = refUrl,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };
        _db.Notifications.Add(notif);
        await _db.SaveChangesAsync(ct);

        if (_outbox is not null)
        {
            await _outbox.EnqueueNotificationAsync(targetUserId, new NotificationDto(
                notif.Id, notif.Title, notif.Message, notif.Type, notif.ReferenceId, notif.ActionUrl, notif.IsRead, notif.CreatedAt), ct);
            await _db.SaveChangesAsync(ct);
        }
        else if (_notifHub is not null)
        {
            await _notifHub.Clients.Group($"user_{targetUserId}").SendAsync("ReceiveNotification", new
            {
                id = notif.Id,
                title = notif.Title,
                message = notif.Message,
                type = notif.Type,
                actionUrl = notif.ActionUrl,
                isRead = false,
                createdAt = notif.CreatedAt
            }, ct);
        }
    }

    private static ChatTaskDto MapDto(WorkTask t, DateTime nowUtc)
    {
        var assigneeId = t.AssigneeId ?? t.CreatedBy;
        var creatorName = t.CreatedByUser?.Employee?.FullName ?? t.CreatedByUser?.Email ?? $"User #{t.CreatedBy}";
        var assigneeName = t.Assignee?.Employee?.FullName ?? t.Assignee?.Email ?? $"User #{assigneeId}";
        return new ChatTaskDto(
            t.Id,
            t.Title,
            t.Description,
            t.CreatedBy,
            creatorName,
            assigneeId,
            assigneeName,
            ParseFollowers(t.FollowerUserIdsJson),
            t.SourceRoomId,
            t.SourceMessageId,
            t.Priority,
            t.Status,
            t.DueDate,
            t.CompletedAt,
            t.ReminderSentAt,
            IsTaskOverdue(t, nowUtc),
            t.CreatedAt,
            t.UpdatedAt
        );
    }

    private static bool IsTaskOverdue(WorkTask t, DateTime nowUtc)
        => t.DueDate.HasValue
           && t.DueDate.Value < nowUtc
           && !t.Status.Equals("Done", StringComparison.OrdinalIgnoreCase)
           && !t.Status.Equals("Cancelled", StringComparison.OrdinalIgnoreCase);

    private static List<int> ParseFollowers(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<List<int>>(json, WebJson) ?? new(); }
        catch { return new(); }
    }

    private static string NormalizePriority(string p) => p.ToLowerInvariant() switch
    {
        "low" => "Low",
        "high" => "High",
        "urgent" => "Urgent",
        _ => "Medium"
    };

    private static string NormalizeStatus(string s) => s.ToLowerInvariant() switch
    {
        "inprogress" => "InProgress",
        "review" => "Review",
        "done" => "Done",
        "cancelled" => "Cancelled",
        "fixed" => "Fixed",
        "testing" => "Testing",
        "reopened" => "Reopened",
        _ => "Todo"
    };
}
