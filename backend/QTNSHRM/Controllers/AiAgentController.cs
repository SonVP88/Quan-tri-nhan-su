using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;
using QTNSHRM.Models;
using QTNSHRM.Provider;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/ai")]
[Authorize]
public class AiAgentController : ControllerBase
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly ILlmClientFactory _clientFactory;
    private readonly ILlmRouterService _llmRouter;
    private readonly IApprovalService _approvalService;
    private readonly IHubContext<NotificationHub>? _hubContext;
    private readonly IChatService? _chatService;
    private readonly IMessageLocalizer? _localizer;

    public AiAgentController(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        ILlmClientFactory clientFactory,
        ILlmRouterService llmRouter,
        IApprovalService approvalService,
        IHubContext<NotificationHub>? hubContext = null,
        IChatService? chatService = null,
        IMessageLocalizer? localizer = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _clientFactory = clientFactory;
        _llmRouter = llmRouter;
        _approvalService = approvalService;
        _hubContext = hubContext;
        _chatService = chatService;
        _localizer = localizer;
    }

    [HttpGet("active-model")]
    public async Task<ActionResult<ApiResponse<object>>> GetActiveModelInfo(CancellationToken cancellationToken)
    {
        var providers = await _clientFactory.GetActiveProvidersAsync(cancellationToken);
        var primary = providers.FirstOrDefault();
        if (primary is null)
        {
            return Ok(ApiResponse<object>.Ok(new
            {
                configured = false,
                providerName = "Chưa cấu hình",
                providerType = "",
                chatModel = "",
                agentModel = "",
                thinkingLevel = "",
                availableModels = Array.Empty<object>()
            }));
        }

        var availableModels = new List<object>();
        foreach (var p in providers)
        {
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            void AddOption(string? model, string tag)
            {
                if (string.IsNullOrWhiteSpace(model)) return;
                var trimmed = model.Trim();
                if (!seen.Add(trimmed)) return;
                availableModels.Add(new
                {
                    providerId = p.Id,
                    providerName = p.Name,
                    providerType = p.ProviderType,
                    modelName = trimmed,
                    tag,
                    thinkingLevel = p.ThinkingLevel
                });
            }

            AddOption(p.ChatModel, "Chat");
            AddOption(p.AgentModel, "Agent");
            AddOption(p.FallbackModel, "Dự phòng");
        }

        return Ok(ApiResponse<object>.Ok(new
        {
            configured = true,
            providerName = primary.Name,
            providerType = primary.ProviderType,
            chatModel = primary.ChatModel,
            agentModel = primary.AgentModel,
            thinkingLevel = primary.ThinkingLevel,
            availableModels
        }));
    }

    [HttpGet("conversations")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AiConversationDto>>>> GetConversations(CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var list = await _dbContext.AiConversations
            .AsNoTracking()
            .Where(c => c.UserId == userId)
            .OrderByDescending(c => c.UpdatedAt)
            .Take(50)
            .Select(c => new AiConversationDto(
                c.Id,
                c.Title,
                DateTime.SpecifyKind(c.CreatedAt, DateTimeKind.Utc),
                DateTime.SpecifyKind(c.UpdatedAt, DateTimeKind.Utc)))
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<IReadOnlyList<AiConversationDto>>.Ok(list));
    }

    [HttpGet("conversations/{id:int}/messages")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AiMessageDto>>>> GetMessages(int id, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var conv = await _dbContext.AiConversations.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy cuộc hội thoại.");

        if (conv.UserId != userId && !_currentUser.IsHr())
            throw new ForbiddenException("Bạn không có quyền xem hội thoại của người khác.");

        var msgs = await _dbContext.AiMessages
            .AsNoTracking()
            .Where(m => m.ConversationId == id)
            .OrderBy(m => m.Id)
            .Select(m => new AiMessageDto(
                m.Id, m.ConversationId, m.Role, m.Content,
                m.AttachmentsJson, m.ThinkingStepsJson, m.ActionCardJson, m.ActionStatus,
                m.DurationMs, DateTime.SpecifyKind(m.CreatedAt, DateTimeKind.Utc)))
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<IReadOnlyList<AiMessageDto>>.Ok(msgs));
    }

    [HttpDelete("conversations/{id:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteConversation(int id, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var conv = await _dbContext.AiConversations
            .FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy cuộc hội thoại.");

        if (conv.UserId != userId)
            throw new ForbiddenException("Bạn không có quyền xóa hội thoại của người khác.");

        _dbContext.AiConversations.Remove(conv);
        await _dbContext.SaveChangesAsync(cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã xóa cuộc hội thoại."));
    }

    [HttpGet("admin/conversations")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<object>>> GetAllConversationsByRole(
        [FromQuery] string? roleCode = null,
        [FromQuery] int? userId = null,
        [FromQuery] string? q = null,
        CancellationToken cancellationToken = default)
    {
        var query = _dbContext.AiConversations
            .AsNoTracking()
            .Include(c => c.User).ThenInclude(u => u.Role)
            .Include(c => c.User).ThenInclude(u => u.Employee)
            .Include(c => c.Messages)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(roleCode))
        {
            var rc = roleCode.Trim();
            query = query.Where(c => c.User.Role.RoleCode == rc);
        }

        if (userId.HasValue)
            query = query.Where(c => c.UserId == userId.Value);

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(c =>
                c.Title.ToLower().Contains(term) ||
                c.User.Email.ToLower().Contains(term) ||
                (c.User.Employee != null && c.User.Employee.FullName.ToLower().Contains(term)));
        }

        var items = await query
            .OrderByDescending(c => c.UpdatedAt)
            .Take(100)
            .Select(c => new
            {
                c.Id,
                c.Title,
                c.UserId,
                UserEmail = c.User.Email,
                FullName = c.User.Employee != null ? c.User.Employee.FullName : c.User.Email,
                EmployeeCode = c.User.Employee != null ? c.User.Employee.EmployeeCode : null,
                RoleCode = c.User.Role.RoleCode,
                RoleName = c.User.Role.RoleName,
                MessageCount = c.Messages.Count,
                c.CreatedAt,
                c.UpdatedAt
            })
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<object>.Ok(items));
    }

    [HttpPost("chat/stream")]
    [EnableRateLimiting("AiChat")]
    public async Task ChatStream([FromBody] AiChatStreamRequest request, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        if (string.IsNullOrWhiteSpace(request.Message))
            throw new AppException("Vui lòng nhập nội dung tin nhắn.");

        var settings = await _clientFactory.GetSettingsAsync(cancellationToken);

        if (!string.IsNullOrWhiteSpace(request.SkillCode) &&
            settings.EnabledSkills.Count > 0 &&
            !settings.EnabledSkills.Contains(request.SkillCode, StringComparer.OrdinalIgnoreCase))
        {
            throw new AppException($"Kỹ năng '/{request.SkillCode}' hiện đang bị tắt bởi quản trị viên.");
        }

        // Daily limit per user
        var todayUtc = DateTime.UtcNow.Date;
        var todayCount = await _dbContext.AiMessages
            .AsNoTracking()
            .CountAsync(m =>
                m.Conversation.UserId == userId &&
                m.Role == "user" &&
                m.CreatedAt >= todayUtc, cancellationToken);

        var lang = !string.IsNullOrWhiteSpace(request.Language)
            ? MessageLocalizer.NormalizeLanguage(request.Language)
            : (_localizer?.CurrentLanguage ?? "vi");

        if (todayCount >= settings.DailyLimitPerUser)
            throw new AppException(
                _localizer?.GetForCulture(lang, "Ai.DailyQuotaExceeded", settings.DailyLimitPerUser)
                    ?? $"Bạn đã đạt giới hạn {settings.DailyLimitPerUser} lượt hỏi AI trong ngày hôm nay.",
                429);

        AiConversation conv;
        if (request.ConversationId.HasValue)
        {
            conv = await _dbContext.AiConversations
                .FirstOrDefaultAsync(c => c.Id == request.ConversationId.Value, cancellationToken)
                ?? throw new NotFoundException("Không tìm thấy cuộc hội thoại.");
            if (conv.UserId != userId)
                throw new ForbiddenException("Bạn không có quyền truy cập cuộc hội thoại này.");
            conv.UpdatedAt = DateTime.UtcNow;
        }
        else
        {
            var title = request.Message.Trim();
            if (title.Length > 60) title = title[..60] + "...";
            conv = new AiConversation
            {
                UserId = userId,
                Title = title,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _dbContext.AiConversations.Add(conv);
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        var userAttachments = string.IsNullOrWhiteSpace(request.ImageBase64)
            ? null
            : JsonSerializer.Serialize(new[] { new { type = "image", hasData = true } }, WebJson);

        _dbContext.AiMessages.Add(new AiMessage
        {
            ConversationId = conv.Id,
            Role = "user",
            Content = request.Message.Trim(),
            AttachmentsJson = userAttachments,
            CreatedAt = DateTime.UtcNow
        });
        await _dbContext.SaveChangesAsync(cancellationToken);

        var recentMsgs = await _dbContext.AiMessages
            .AsNoTracking()
            .Where(m => m.ConversationId == conv.Id)
            .OrderByDescending(m => m.Id)
            .Take(8)
            .OrderBy(m => m.Id)
            .Select(m => new ValueTuple<string, string>(m.Role, m.Content))
            .ToListAsync(cancellationToken);

        var systemPrompt = await BuildSystemPromptAsync(request, lang, cancellationToken);

        Response.StatusCode = 200;
        Response.Headers.ContentType = "text/event-stream; charset=utf-8";
        Response.Headers.CacheControl = "no-cache";
        Response.Headers["X-Accel-Buffering"] = "no";

        await WriteSseEventAsync("status", new
        {
            state = "thinking",
            message = _localizer?.GetForCulture(lang, "Ai.Status.Thinking") ?? "Đang phân tích yêu cầu...",
            conversationId = conv.Id
        }, cancellationToken);

        var sw = Stopwatch.StartNew();
        try
        {
            var outcome = await _llmRouter.ExecuteTurnAsync(
                systemPrompt,
                recentMsgs,
                request.ImageBase64,
                request.SkillCode,
                request.Mode,
                async step => await WriteSseEventAsync("thinking_step", step, cancellationToken),
                async chunk => await WriteSseEventAsync("chunk", new { text = chunk }, cancellationToken),
                cancellationToken,
                isPublicGroup: false,
                preferredProviderId: request.ProviderId,
                preferredModel: request.ModelName);

            sw.Stop();
            var thinkingJson = outcome.ThinkingSteps.Count > 0
                ? JsonSerializer.Serialize(outcome.ThinkingSteps, WebJson)
                : null;
            var actionJson = outcome.ActionCard is not null
                ? JsonSerializer.Serialize(outcome.ActionCard, WebJson)
                : null;

            var assistantMsg = new AiMessage
            {
                ConversationId = conv.Id,
                Role = "assistant",
                Content = outcome.Content,
                ThinkingStepsJson = thinkingJson,
                ActionCardJson = actionJson,
                ActionStatus = outcome.ActionCard is not null ? "Pending" : null,
                DurationMs = (int)sw.ElapsedMilliseconds,
                CreatedAt = DateTime.UtcNow
            };
            _dbContext.AiMessages.Add(assistantMsg);
            await _dbContext.SaveChangesAsync(cancellationToken);

            if (outcome.ActionCard is not null)
                await WriteSseEventAsync("action_card", outcome.ActionCard, cancellationToken);

            await WriteSseEventAsync("done", new
            {
                messageId = assistantMsg.Id,
                durationMs = assistantMsg.DurationMs,
                conversationId = conv.Id,
                modelUsed = outcome.ModelUsed
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            sw.Stop();
            await WriteSseEventAsync("error", new { message = ex.Message }, cancellationToken);
        }
    }

    [HttpPost("actions/{messageId:int}/confirm")]
    public async Task<ActionResult<ApiResponse<object>>> ConfirmAction(int messageId, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();

        // Khóa dòng thẻ hành động trong transaction để tránh confirm 2 lần / thực thi trùng.
        await using var tx = await _dbContext.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable, cancellationToken);
        if (_dbContext.Database.IsSqlServer())
        {
            await _dbContext.Database.ExecuteSqlRawAsync(
                "SELECT 1 FROM dbo.AiMessages WITH (UPDLOCK, HOLDLOCK) WHERE Id = {0}",
                new object[] { messageId },
                cancellationToken);
        }

        var msg = await _dbContext.AiMessages
            .Include(m => m.Conversation)
            .FirstOrDefaultAsync(m => m.Id == messageId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy thẻ hành động.");

        if (msg.Conversation.UserId != userId)
            throw new ForbiddenException("Bạn không có quyền xác nhận hành động của người khác.");
        if (msg.ActionStatus != "Pending" || string.IsNullOrWhiteSpace(msg.ActionCardJson))
            throw new BusinessValidationException("actionStatus", "Thẻ hành động đã được xử lý hoặc không còn ở trạng thái chờ xác nhận.");

        using var doc = JsonDocument.Parse(msg.ActionCardJson);
        var root = doc.RootElement;
        var cardType = root.GetProperty("type").GetString();
        var payload = root.GetProperty("payload");

        object executionResult;
        switch (cardType)
        {
            case "CreateApproval":
            {
                var reqDto = payload.GetProperty("request").Deserialize<CreateApprovalRequestDto>(WebJson)
                    ?? throw new AppException("Dữ liệu tạo đơn không hợp lệ.");
                executionResult = await _approvalService.CreateAsync(reqDto, cancellationToken);
                break;
            }
            case "ApproveOrReject":
            {
                var reqId = payload.GetProperty("requestId").GetInt32();
                var action = payload.GetProperty("action").GetString() ?? "Approve";
                var comment = payload.TryGetProperty("comment", out var cEl) ? cEl.GetString() : null;
                executionResult = string.Equals(action, "Reject", StringComparison.OrdinalIgnoreCase)
                    ? await _approvalService.RejectAsync(reqId, comment, cancellationToken)
                    : await _approvalService.ApproveAsync(reqId, comment, cancellationToken);
                break;
            }
            case "SendNotification":
            {
                var title = payload.GetProperty("title").GetString() ?? "Thông báo";
                var message = payload.GetProperty("message").GetString() ?? "";
                var recipients = payload.GetProperty("recipients");
                var createdIds = new List<int>();
                foreach (var r in recipients.EnumerateArray())
                {
                    var targetUid = r.GetProperty("userId").GetInt32();
                    var n = new Notification
                    {
                        UserId = targetUid,
                        Title = title,
                        Message = message,
                        Type = "AiReminder",
                        ActionUrl = "/dashboard",
                        IsRead = false,
                        CreatedAt = DateTime.UtcNow
                    };
                    _dbContext.Notifications.Add(n);
                    await _dbContext.SaveChangesAsync(cancellationToken);
                    createdIds.Add(targetUid);
                    if (_hubContext is not null)
                    {
                        await _hubContext.Clients.Group($"user_{targetUid}").SendAsync("ReceiveNotification",
                            new NotificationDto(n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt),
                            cancellationToken);
                    }
                }
                executionResult = new { sentCount = createdIds.Count };
                break;
            }
            case "SendDirectMessage":
            {
                if (_chatService is null)
                    throw new AppException("Dịch vụ Tin nhắn nội bộ chưa được kích hoạt.");
                var targetUid = payload.GetProperty("targetUserId").GetInt32();
                var messageText = payload.GetProperty("message").GetString() ?? "";
                var (dmRoomId, dmMsg) = await _chatService.SendDirectMessageAsync(userId, targetUid, messageText, cancellationToken);
                executionResult = new { roomId = dmRoomId, messageId = dmMsg.Id };
                break;
            }
            case "CreateTask":
            {
                var taskSvc = HttpContext.RequestServices.GetRequiredService<IChatTaskService>();
                var title = payload.GetProperty("title").GetString() ?? "";
                var assigneeUid = payload.GetProperty("assigneeUserId").GetInt32();
                var priority = payload.TryGetProperty("priority", out var pEl) ? pEl.GetString() : "Medium";
                var desc = payload.TryGetProperty("description", out var dEl) ? dEl.GetString() : null;
                DateTime? dueDate = payload.TryGetProperty("dueDate", out var ddEl) && ddEl.ValueKind == JsonValueKind.String && DateTime.TryParse(ddEl.GetString(), out var dt) ? dt : null;
                var created = await taskSvc.CreateTaskAsUserAsync(userId, new CreateChatTaskRequest(title, desc, assigneeUid, null, null, null, priority, dueDate), cancellationToken);
                executionResult = new { taskId = created.Id, title = created.Title, status = created.Status };
                break;
            }
            default:
                throw new AppException($"Loại hành động '{cardType}' chưa được hỗ trợ.");
        }

        msg.ActionStatus = "Confirmed";
        _dbContext.AuditLogs.Add(new AuditLog
        {
            UserId = userId,
            Action = "AiActionConfirm",
            EntityName = "AiMessages",
            EntityId = messageId.ToString(),
            NewValues = JsonSerializer.Serialize(new { cardType, executionResult }, WebJson),
            CreatedAt = DateTime.UtcNow
        });
        await _dbContext.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        return Ok(ApiResponse<object>.Ok(new { messageId, actionStatus = "Confirmed", result = executionResult }, "Đã thực thi hành động thành công."));
    }

    [HttpPost("actions/{messageId:int}/cancel")]
    public async Task<ActionResult<ApiResponse<object>>> CancelAction(int messageId, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        await using var tx = await _dbContext.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable, cancellationToken);
        if (_dbContext.Database.IsSqlServer())
        {
            await _dbContext.Database.ExecuteSqlRawAsync(
                "SELECT 1 FROM dbo.AiMessages WITH (UPDLOCK, HOLDLOCK) WHERE Id = {0}",
                new object[] { messageId },
                cancellationToken);
        }

        var msg = await _dbContext.AiMessages
            .Include(m => m.Conversation)
            .FirstOrDefaultAsync(m => m.Id == messageId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy thẻ hành động.");

        if (msg.Conversation.UserId != userId)
            throw new ForbiddenException("Bạn không có quyền hủy hành động của người khác.");
        if (msg.ActionStatus != "Pending")
            throw new AppException("Thẻ hành động không ở trạng thái chờ xác nhận.");

        msg.ActionStatus = "Cancelled";
        _dbContext.AuditLogs.Add(new AuditLog
        {
            UserId = userId,
            Action = "AiActionCancel",
            EntityName = "AiMessages",
            EntityId = messageId.ToString(),
            CreatedAt = DateTime.UtcNow
        });
        await _dbContext.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { messageId, actionStatus = "Cancelled" }, "Đã hủy thẻ hành động."));
    }

    private async Task<string> BuildSystemPromptAsync(AiChatStreamRequest request, string lang, CancellationToken cancellationToken)
    {
        var nowVn = VietnamTimeHelper.Now();
        var sb = new StringBuilder();
        var uiLangLabel = lang == "en" ? "English" : "Tiếng Việt";
        sb.AppendLine("Bạn là Trợ lý AI Nhân sự (QTNSHRM AI Agent) chuyên nghiệp, trả lời ngắn gọn, chính xác.");
        sb.AppendLine($"Ngôn ngữ giao diện hiện tại của người dùng là {uiLangLabel}. Hãy trả lời, giải thích bảng lương/quy chế và trình bày tiêu đề/nhãn của ActionCard bằng ngôn ngữ đó (trừ khi người dùng chủ động viết bằng ngôn ngữ khác).");
        sb.AppendLine($"Thời gian hiện tại (UTC+7): {nowVn:yyyy-MM-dd HH:mm}.");
        sb.AppendLine($"Người dùng hiện tại: Role={_currentUser.Role}, EmployeeId={_currentUser.EmployeeId?.ToString() ?? "N/A"}.");
        sb.AppendLine("Nguyên tắc bắt buộc:");
        sb.AppendLine("- Chỉ sử dụng dữ liệu thật từ các Tool được cung cấp; tuyệt đối không bịa số liệu lương, phép hoặc nhân sự.");
        sb.AppendLine("- Với thao tác ghi dữ liệu (tạo đơn, duyệt/từ chối đơn, gửi nhắc việc), luôn gọi Draft* tool để trả về ActionCard cho người dùng xác nhận.");
        sb.AppendLine("- Khi trả lời về quy chế, hãy trích dẫn rõ tiêu đề văn bản/thông báo tìm được.");

        if (!string.IsNullOrWhiteSpace(request.SkillCode))
            sb.AppendLine($"Người dùng vừa kích hoạt kỹ năng: /{request.SkillCode}.");

        if (request.MentionedEmployeeIds is { Count: > 0 })
        {
            var mentioned = await _dbContext.Employees.AsNoTracking()
                .Include(e => e.Department)
                .Where(e => request.MentionedEmployeeIds.Contains(e.Id))
                .Select(e => new { e.Id, e.EmployeeCode, e.FullName, Department = e.Department.DepartmentName })
                .ToListAsync(cancellationToken);
            if (mentioned.Count > 0)
            {
                sb.AppendLine("Nhân sự được nhắc tới (@mention): " + JsonSerializer.Serialize(mentioned, WebJson));
            }
        }

        return sb.ToString();
    }

    private async Task WriteSseEventAsync(string eventName, object data, CancellationToken cancellationToken)
    {
        var json = JsonSerializer.Serialize(data, WebJson);
        var payload = $"event: {eventName}\ndata: {json}\n\n";
        await Response.WriteAsync(payload, cancellationToken);
        await Response.Body.FlushAsync(cancellationToken);
    }
}
