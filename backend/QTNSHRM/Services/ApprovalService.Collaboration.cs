using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

/// <summary>Bình luận, bản sao, lịch sử, ẩn ô theo bước và sửa đơn đã duyệt.</summary>
public partial class ApprovalService
{
    public async Task<IReadOnlyList<ApprovalEventDto>> GetEventsAsync(int id, CancellationToken cancellationToken = default)
    {
        var request = await GetByIdAsync(id, cancellationToken);
        var events = await _dbContext.ApprovalEvents.AsNoTracking()
            .Where(e => e.ApprovalRequestId == id).OrderBy(e => e.Id)
            .Select(e => new ApprovalEventDto(e.Id, e.Kind, e.EmployeeId, e.Employee != null ? e.Employee.FullName : "Hệ thống",
                e.Employee != null ? e.Employee.AvatarUrl : null, e.Content, e.CreatedAt))
            .ToListAsync(cancellationToken);
        if (!events.Any(e => e.Kind == "Submit"))
        {
            // Đơn gửi trước khi có lịch sử thao tác: dựng lại từ các bước duyệt
            var firstLogged = events.FirstOrDefault()?.CreatedAt ?? DateTime.MaxValue;
            events = request.Steps.Where(s => s.ActionAt < firstLogged && s.Status is "Approved" or "Rejected")
                .Select(s => new ApprovalEventDto(0, s.Status, s.ApproverId, s.ApproverName, s.ApproverAvatarUrl, s.Comment, s.ActionAt!.Value))
                .Prepend(new ApprovalEventDto(0, "Submit", request.RequesterId, request.RequesterName, request.RequesterAvatarUrl, null, request.SubmittedAt))
                .Concat(events).ToList();
        }
        return request.HiddenFields?.Any(h => h.StartsWith("extra:")) == true
            ? events.Select(e => e.Kind == "Edit" ? e with { Content = "Sửa nội dung đơn." } : e).ToList()
            : events;
    }

    public async Task<IReadOnlyList<ApprovalEventDto>> AddCommentAsync(int id, ApprovalCommentRequest comment, CancellationToken cancellationToken = default)
    {
        var text = comment.Content?.Trim() ?? "";
        if (text.Length == 0) throw new BusinessValidationException("content", "Vui lòng nhập nội dung bình luận.");
        if (text.Length > 1000) throw new BusinessValidationException("content", "Bình luận tối đa 1.000 ký tự.");
        var view = await GetByIdAsync(id, cancellationToken);
        var request = await _dbContext.ApprovalRequests.Include(r => r.Steps).FirstAsync(r => r.Id == id, cancellationToken);
        LogEvent(request, "Comment", text);
        await _dbContext.SaveChangesAsync(cancellationToken);

        // Chỉ nhắc được người đang tham gia đơn, người ngoài không mở được đơn để đọc
        var ccUserIds = ParseCcUserIds(request.CcUserIdsJson);
        var ccEmployees = await _dbContext.Users.AsNoTracking().Where(u => ccUserIds.Contains(u.Id) && u.EmployeeId != null).Select(u => u.EmployeeId!.Value).ToListAsync(cancellationToken);
        var participants = request.Steps.Select(s => s.ApproverId).Append(request.RequesterId).Concat(ccEmployees).ToHashSet();
        var mentioned = (comment.MentionEmployeeIds ?? Array.Empty<int>()).Where(participants.Contains).ToHashSet();
        var author = await EmployeeNamesAsync(new[] { _currentUser.EmployeeId ?? 0 }, cancellationToken);
        var excerpt = text.Length > 150 ? text[..150] + "..." : text;
        foreach (var target in request.Steps.Where(s => s.Status == "Pending").Select(s => s.ApproverId).Append(request.RequesterId).Concat(mentioned)
                     .Distinct().Where(e => e != _currentUser.EmployeeId))
            await NotifyAsync(target, request, mentioned.Contains(target) ? $"{author} nhắc đến bạn trong đơn" : $"{author} bình luận trong đơn",
                $"{view.Title}: {excerpt}", cancellationToken);
        return await GetEventsAsync(id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> AddCcAsync(int id, AddApprovalCcRequest ccRequest, CancellationToken cancellationToken = default)
    {
        await GetByIdAsync(id, cancellationToken);
        var empId = _currentUser.EmployeeId;
        var request = await _dbContext.ApprovalRequests.Include(r => r.Requester).Include(r => r.Steps).FirstAsync(r => r.Id == id, cancellationToken);
        if (request.RequesterId != empId && request.Steps.All(s => s.ApproverId != empId) && !_currentUser.IsHr())
            throw new ForbiddenException("Chỉ người gửi và người duyệt mới gửi thêm bản sao được.");
        if (request.Status is not ("Pending" or "Approved")) throw new AppException("Đơn đã dừng nên không gửi thêm bản sao được.");
        var ids = (ccRequest.EmployeeIds ?? Array.Empty<int>()).Distinct().ToList();
        if (ids.Count is 0 or > 50) throw new AppException("Vui lòng chọn từ 1 đến 50 người nhận bản sao.");
        var existing = ParseCcUserIds(request.CcUserIdsJson);
        var users = await _dbContext.Users.AsNoTracking()
            .Where(u => u.IsActive && u.EmployeeId != null && ids.Contains(u.EmployeeId.Value) && !existing.Contains(u.Id) && u.EmployeeId != request.RequesterId)
            .Select(u => new { u.Id, Name = u.Employee!.FullName }).ToListAsync(cancellationToken);
        if (users.Count == 0) throw new AppException("Những người này đã nhận bản sao hoặc chưa có tài khoản.");

        request.CcUserIdsJson = JsonSerializer.Serialize(existing.Concat(users.Select(u => u.Id)));
        request.UpdatedAt = DateTime.UtcNow;
        var note = string.IsNullOrWhiteSpace(ccRequest.Comment) ? "" : $" Lời nhắn: {ccRequest.Comment.Trim()}";
        LogEvent(request, "Cc", $"Gửi bản sao cho {string.Join(", ", users.Select(u => u.Name))}.{note}");
        await _dbContext.SaveChangesAsync(cancellationToken);
        await NotifyCcAsync(request, "Bạn nhận bản sao một đơn", $"Đơn '{request.Title}' của {request.Requester.FullName}.{note}", cancellationToken, users.Select(u => u.Id));
        return await GetByIdAsync(id, cancellationToken);
    }

    private static readonly string[] MoneyKeys = { "items", "netAmount", "estimatedBudget", "advanceAmount", "unsettledAdvanceAmount" };
    private static readonly string[] BankKeys = { "bankName", "bankAccountNo", "accountHolder" };

    /// <summary>Bỏ các ô mà cấu hình không cho người đang xem nhìn thấy.</summary>
    private ApprovalRequestDto HideFields(ApprovalRequestDto dto, ApprovalWorkflowRulesSettings rules)
    {
        var empId = _currentUser.EmployeeId;
        if (dto.RequesterId == empId) return dto;
        var mine = dto.Steps.Where(s => s.ApproverId == empId).ToList();
        IEnumerable<string> hidden = Array.Empty<string>();
        if (mine.Count > 0)
            // Một người duyệt nhiều bước thì thấy mọi ô mà ít nhất một bước cho thấy
            hidden = mine.Select(s => (IEnumerable<string>)(s.Options?.HiddenFields ?? Array.Empty<string>())).Aggregate((a, b) => a.Intersect(b));
        else if (dto.CcUsers.Any(c => c.UserId == _currentUser.UserId) && !_currentUser.IsHr())
            hidden = TemplateOf(rules, dto.RequestType)?.CcHiddenFields ?? hidden;
        var fields = hidden.ToHashSet();
        if (fields.Count == 0) return dto;

        var payload = JsonNode.Parse(dto.PayloadJson)!.AsObject();
        void Drop(IEnumerable<string> keys) { foreach (var key in keys) payload.Remove(key); }
        if (fields.Contains("totalAmount")) Drop(MoneyKeys);
        if (fields.Contains("bank")) Drop(BankKeys);
        if (fields.Contains("reason")) Drop(new[] { "details", "handoverNote" });
        if (payload["extraFields"] is JsonObject extra)
            foreach (var key in fields.Where(f => f.StartsWith("extra:"))) extra.Remove(key[6..]);
        var noFiles = fields.Contains("attachments");
        return dto with
        {
            PayloadJson = payload.ToJsonString(),
            TotalAmount = fields.Contains("totalAmount") ? null : dto.TotalAmount,
            Advance = fields.Contains("totalAmount") ? null : dto.Advance,
            Reason = fields.Contains("reason") ? null : dto.Reason,
            Attachments = noFiles ? Array.Empty<AttachmentItemDto>() : dto.Attachments,
            AttachmentsJson = noFiles ? null : dto.AttachmentsJson,
            HiddenFields = fields.ToList()
        };
    }

    /// <summary>Người gửi còn làm được gì với đơn, theo trạng thái và cấu hình của mẫu đơn.</summary>
    private static ApprovalRequestActionsDto DescribeActions(ApprovalRequest r, ApprovalWorkflowRulesSettings rules, bool hasModification)
    {
        var template = TemplateOf(rules, r.RequestType) ?? new ApprovalTemplateRuleItem();
        var settled = r.Status == "Approved" && r.RevokeStatus != "PendingRevoke" && r.PaymentStatus != "Paid"
            && !hasModification && NormalizeType(r.RequestType) is not ("ProfileUpdate" or FaceCheckType);
        return new ApprovalRequestActionsDto(
            CanWithdraw: r.Status == "Returned" || (r.Status == "Pending" && template.AllowWithdraw),
            CanRevoke: settled && r.RevokeStatus != "Revoked" && template.AllowRevoke && WithinDays(r, template.RevokeWithinDays),
            CanModify: settled && r.ModifyOfRequestId is null && template.AllowModify && WithinDays(r, template.ModifyWithinDays)
                && ApprovalFlow.ModifiableTypes.Contains(r.RequestType),
            CanResubmit: r.Status == "Returned");
    }

    private static bool WithinDays(ApprovalRequest r, int days) => days <= 0 || r.CompletedAt is null || r.CompletedAt.Value.AddDays(days) >= DateTime.UtcNow;

    /// <summary>Đơn đang sửa một đơn khác và chưa bị bỏ: đơn gốc không hủy hay sửa thêm được.</summary>
    private static bool IsLiveModification(ApprovalRequest r) => r.ModifyOfRequestId is not null && r.Status is "Pending" or "Approved" or "Returned";

    /// <summary>Đơn đã duyệt mà người gửi muốn sửa. Kiểm tra đủ điều kiện trước khi tạo đơn mới thay thế.</summary>
    private async Task<ApprovalRequest> LoadModifiableAsync(int originalId, CreateApprovalRequestDto request, ApprovalWorkflowRulesSettings rules, CancellationToken ct)
    {
        var original = await _dbContext.ApprovalRequests.FirstOrDefaultAsync(r => r.Id == originalId, ct) ?? throw new NotFoundException("Không tìm thấy đơn cần sửa.");
        if (original.RequesterId != _currentUser.EmployeeId) throw new ForbiddenException("Bạn chỉ sửa được đơn của chính mình.");
        if (NormalizeType(original.RequestType) != NormalizeType(request.RequestType)) throw new AppException("Không thể đổi sang loại đơn khác khi sửa.");
        if (original.Status != "Approved" || original.RevokeStatus == "PendingRevoke") throw new AppException("Chỉ sửa được đơn đã duyệt và không đang xin hủy.");
        if (original.ModifyOfRequestId is not null || await HasModificationAsync(originalId, ct)) throw new AppException("Mỗi đơn chỉ được sửa một lần sau khi duyệt.");
        if (!DescribeActions(original, rules, false).CanModify) throw new AppException("Đơn này không sửa được hoặc đã quá hạn cho phép sửa.");
        await EnsureRequestDatesNotInLockedPayrollAsync(original, ct);
        return original;
    }

    private Task<bool> HasModificationAsync(int requestId, CancellationToken ct) => _dbContext.ApprovalRequests.AnyAsync(r =>
        r.ModifyOfRequestId == requestId && (r.Status == "Pending" || r.Status == "Approved" || r.Status == "Returned"), ct);

    /// <summary>Đơn sửa được duyệt: hoàn lại những gì đơn gốc đã ghi nhận rồi mới áp dụng đơn mới.</summary>
    private async Task ReplaceModifiedRequestAsync(ApprovalRequest request, CancellationToken ct)
    {
        if (request.ModifyOfRequestId is not { } originalId) return;
        var original = await _dbContext.ApprovalRequests.FirstAsync(r => r.Id == originalId, ct);
        if (original.Status != "Approved") throw new AppException($"Đơn gốc {original.RequestCode} không còn hiệu lực nên không sửa được nữa. Vui lòng từ chối đơn này.");
        EnsureCanUndo(original);
        await EnsureRequestDatesNotInLockedPayrollAsync(original, ct);
        await UndoApprovedEffectsAsync(original, ct);
        original.Status = "Replaced";
        original.UpdatedAt = DateTime.UtcNow;
        LogEvent(original, "Replaced", $"Đơn được thay bằng {request.RequestCode}.", bySystem: true);
        await _dbContext.SaveChangesAsync(ct);
    }
}
