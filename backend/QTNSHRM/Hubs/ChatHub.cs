using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Hubs;

[Authorize]
public class ChatHub : Hub
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly IChatService _chatService;
    private readonly ChatPresenceTracker _presence;
    private readonly IServiceScopeFactory _scopeFactory;

    public ChatHub(
        QTNSHRMDbContext dbContext,
        IChatService chatService,
        ChatPresenceTracker presence,
        IServiceScopeFactory scopeFactory)
    {
        _dbContext = dbContext;
        _chatService = chatService;
        _presence = presence;
        _scopeFactory = scopeFactory;
    }

    private int? GetUserId()
    {
        var val = Context.User?.FindFirstValue("UserId");
        return int.TryParse(val, out var id) ? id : null;
    }

    private int? GetEmployeeId()
    {
        var val = Context.User?.FindFirstValue("EmployeeId");
        return int.TryParse(val, out var id) ? id : null;
    }

    private string GetRole() =>
        Context.User?.FindFirstValue("Role")
        ?? Context.User?.FindFirstValue(ClaimTypes.Role)
        ?? "Employee";

    public override async Task OnConnectedAsync()
    {
        var userId = GetUserId();
        if (userId.HasValue)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, $"user_{userId.Value}");

            var roomIds = await _dbContext.ChatRoomMembers
                .AsNoTracking()
                .Where(m => m.UserId == userId.Value)
                .Select(m => m.RoomId)
                .ToListAsync();

            foreach (var rid in roomIds)
            {
                await Groups.AddToGroupAsync(Context.ConnectionId, $"room_{rid}");
            }

            if (_presence.UserConnected(userId.Value, Context.ConnectionId))
            {
                await Clients.All.SendAsync("UserPresenceChanged", userId.Value, true);
            }
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var userId = GetUserId();
        if (userId.HasValue && _presence.UserDisconnected(userId.Value, Context.ConnectionId))
        {
            await Clients.All.SendAsync("UserPresenceChanged", userId.Value, false);
        }

        await base.OnDisconnectedAsync(exception);
    }

    public async Task JoinRoom(int roomId)
    {
        var userId = GetUserId();
        if (!userId.HasValue) return;

        var isMember = await _dbContext.ChatRoomMembers
            .AsNoTracking()
            .AnyAsync(m => m.RoomId == roomId && m.UserId == userId.Value);

        if (isMember)
            await Groups.AddToGroupAsync(Context.ConnectionId, $"room_{roomId}");
    }

    /// <summary>Tin dành cho AI Agent: có nhắc tên bằng @, hoặc trả lời thẳng vào tin của AI Agent (trừ tin nhắc việc tự động).</summary>
    private async Task<bool> IsForBotAsync(int roomId, string content, int? replyToMessageId)
    {
        using var scope = _scopeFactory.CreateScope();
        var ai = await scope.ServiceProvider.GetRequiredService<ISystemSettingService>().GetAsync<AiSettingsData>(SettingKeys.AiSettings);
        if (AiBot.IsMentioned(content, ai.BotName)) return true;
        if (!replyToMessageId.HasValue) return false;
        var replied = await _dbContext.ChatMessages.AsNoTracking()
            .Where(m => m.Id == replyToMessageId && m.RoomId == roomId && m.IsBotMessage && !m.IsRecalled)
            .Select(m => m.Content).FirstOrDefaultAsync();
        // So sánh ở đây vì SQL Server bỏ qua biểu tượng khi so khớp chữ.
        return replied is not null && !replied.StartsWith("⏰", StringComparison.Ordinal);
    }

    public async Task SendMessage(
        int roomId,
        string content,
        string? attachmentsJson = null,
        List<int>? mentionedUserIds = null,
        int? replyToMessageId = null,
        bool mentionBot = false)
    {
        var userId = GetUserId();
        if (!userId.HasValue) return;

        var trimmed = content?.Trim() ?? string.Empty;
        var hasBotTag = mentionBot || await IsForBotAsync(roomId, trimmed, replyToMessageId);

        var msgType = !string.IsNullOrWhiteSpace(attachmentsJson) ? "File" : "Text";
        try
        {
            await _chatService.SendMessageAsUserAsync(
                userId.Value,
                roomId,
                new SendChatMessageRequest(trimmed, msgType, attachmentsJson, mentionedUserIds, replyToMessageId, hasBotTag));
        }
        catch (AppException ex)
        {
            throw new HubException(ex.Message);
        }

        if (hasBotTag)
        {
            var role = GetRole();
            var empId = GetEmployeeId();
            _ = Task.Run(async () =>
            {
                using var scope = _scopeFactory.CreateScope();
                var chatSvc = scope.ServiceProvider.GetRequiredService<IChatService>();
                await chatSvc.ProcessBotMentionAsync(roomId, userId.Value, empId, role, trimmed);
            });
        }
    }

    public async Task Typing(int roomId, bool isTyping)
    {
        var userId = GetUserId();
        if (!userId.HasValue) return;

        await Clients.OthersInGroup($"room_{roomId}").SendAsync("UserTyping", roomId, userId.Value, isTyping);
    }

    public async Task MarkAsRead(int roomId, int? lastMessageId = null)
    {
        var userId = GetUserId();
        if (!userId.HasValue) return;

        await _chatService.MarkAsReadAsync(userId.Value, roomId, lastMessageId);
    }
}

