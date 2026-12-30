using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

/// <summary>Duyệt, từ chối, chuyển, trả lại, thêm và bớt người duyệt trên đơn đang chạy.</summary>
public partial class ApprovalService
{
    /// <summary>Sau các thao tác này, người đã duyệt phải xem lại đơn nên không tự qua bước nữa.</summary>
    private static readonly string[] EventsThatNeedFreshReview = { "Return", "Transfer", "AddApprover", "Edit" };

    private void LogEvent(ApprovalRequest request, string kind, string? content = null, int? employeeId = null, bool bySystem = false)
    {
        var text = content?.Trim();
        request.Events.Add(new ApprovalEvent
        {
            EmployeeId = bySystem ? null : employeeId ?? _currentUser.EmployeeId,
            Kind = kind,
            Content = string.IsNullOrEmpty(text) ? null : text.Length > 2000 ? text[..2000] : text,
            CreatedAt = DateTime.UtcNow
        });
    }

    private static string RequireReason(string? reason, string action)
    {
        if (string.IsNullOrWhiteSpace(reason)) throw new BusinessValidationException("comment", $"Vui lòng nhập lý do {action}.");
        return reason.Trim();
    }

    private Task NotifyAsync(int employeeId, ApprovalRequest request, string title, string message, CancellationToken ct) =>
        CreateNotificationForEmployeeAsync(employeeId, title, message, "Approval", request.Id, $"/approvals?requestId={request.Id}", ct);

    private async Task<string> EmployeeNamesAsync(IEnumerable<int> ids, CancellationToken ct)
    {
        var wanted = ids.ToList();
        return string.Join(", ", await _dbContext.Employees.AsNoTracking().Where(e => wanted.Contains(e.Id)).Select(e => e.FullName).ToListAsync(ct));
    }

    public async Task<ApprovalRequestDto> ApproveAsync(int id, string? comment, CancellationToken cancellationToken = default,
        ApprovedAttendanceTimes? approvedAttendance = null, ApprovalDecisionInput? decision = null)
    {
        await using var tx = await BeginAsync(cancellationToken);
        var (request, step) = await LoadForDecisionAsync(id, cancellationToken);
        await ApproveStepAsync(request, step, comment, approvedAttendance, decision, cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    private async Task ApproveStepAsync(ApprovalRequest request, ApprovalStep step, string? comment,
        ApprovedAttendanceTimes? approvedAttendance, ApprovalDecisionInput? decision, CancellationToken ct)
    {
        await EnsureRequestDatesNotInLockedPayrollAsync(request, ct);
        var options = ApprovalStepOptions.Parse(step.OptionsJson);
        if (options.RequireComment && string.IsNullOrWhiteSpace(comment))
            throw new BusinessValidationException("comment", "Bước duyệt này bắt buộc nhập ý kiến.");
        if (options.RequireSignature)
        {
            if (string.IsNullOrWhiteSpace(decision?.SignatureBase64))
                throw new BusinessValidationException("signature", "Bước duyệt này cần chữ ký. Vui lòng mở đơn và ký trước khi duyệt.");
            var signature = FacePhotos.Decode(decision.SignatureBase64, "Chữ ký không hợp lệ. Vui lòng ký lại.");
            if (_env is not null)
                step.SignatureUrl = await FacePhotos.SaveAsync(signature, _env, $"signatures/{VietnamTimeHelper.Now():yyyyMM}", $"sign_{request.Id}_{step.ApproverId}", ct);
        }
        if (decision?.ExtraFields is { Count: > 0 }) await ApplyApproverEditsAsync(request, options, decision.ExtraFields, ct);

        var decisionNote = IsAttendanceFix(request) ? ApplyApprovedAttendanceTimes(request, approvedAttendance)
            : request.RequestType == LateEarlyPermits.RequestType ? ApplyApprovedMinutes(request, approvedAttendance?.Minutes)
            : null;

        step.Status = "Approved";
        step.Comment = JoinComment(decisionNote, comment);
        step.ActionAt = DateTime.UtcNow;
        LogEvent(request, "Approved", step.Comment);
        if (step.Mode == ApprovalFlow.Any) SkipRestOfGroup(request, step);
        await AdvanceAsync(request, ct);
    }

    private static void SkipRestOfGroup(ApprovalRequest request, ApprovalStep done)
    {
        foreach (var other in request.Steps.Where(s => s != done && s.StepOrder == done.StepOrder && s.Status == "Pending"))
            other.Status = "Skipped";
    }

    /// <summary>Bước hiện tại xong thì mở bước kế tiếp; hết bước thì hoàn tất đơn.</summary>
    private async Task AdvanceAsync(ApprovalRequest request, CancellationToken ct)
    {
        request.UpdatedAt = DateTime.UtcNow;
        if (request.Steps.Any(s => s.Status == "Pending"))
        {
            await _dbContext.SaveChangesAsync(ct);
            return;
        }

        string? dedup = null;
        while (request.Steps.Where(s => s.Status == "Waiting").Select(s => (int?)s.StepOrder).Min() is { } order)
        {
            var group = request.Steps.Where(s => s.StepOrder == order && s.Status == "Waiting").ToList();
            group.ForEach(s => s.Status = "Pending");
            request.CurrentStep = order;

            dedup ??= await CurrentDedupModeAsync(request, ct);
            if (dedup != "None")
            {
                var previousOrder = request.Steps.Where(s => s.StepOrder < order && s.Status == "Approved").Select(s => (int?)s.StepOrder).Max();
                var approved = request.Steps
                    .Where(s => s.Status == "Approved" && (dedup == "First" ? s.StepOrder < order : s.StepOrder == previousOrder))
                    .Select(s => s.ApproverId).ToHashSet();
                foreach (var step in group.Where(s => s.Status == "Pending" && approved.Contains(s.ApproverId)
                                                      && !ApprovalStepOptions.Parse(s.OptionsJson).RequireSignature))
                {
                    step.Status = "Approved";
                    step.Comment = "Tự qua vì đã duyệt ở bước trước.";
                    step.ActionAt = DateTime.UtcNow;
                    LogEvent(request, "Auto", $"Bước {order} tự qua vì {await EmployeeNamesAsync(new[] { step.ApproverId }, ct)} đã duyệt ở bước trước.", bySystem: true);
                    if (step.Mode != ApprovalFlow.Any) continue;
                    SkipRestOfGroup(request, step);
                    break;
                }
            }

            var waiting = group.Where(s => s.Status == "Pending").Select(s => s.ApproverId).Distinct().ToList();
            if (waiting.Count == 0) continue;
            await _dbContext.SaveChangesAsync(ct);
            foreach (var approverId in waiting)
                await NotifyAsync(approverId, request, "Đơn chờ duyệt bước tiếp theo", $"Đơn '{request.Title}' của {request.Requester.FullName} đang chờ bạn phê duyệt.", ct);
            return;
        }
        await CompleteAsync(request, ct);
    }

    private async Task<string> CurrentDedupModeAsync(ApprovalRequest request, CancellationToken ct)
    {
        if (request.Events.Any(e => EventsThatNeedFreshReview.Contains(e.Kind))) return "None";
        var since = request.SubmittedAt;
        if (await _dbContext.ApprovalEvents.AnyAsync(e => e.ApprovalRequestId == request.Id && e.CreatedAt >= since && EventsThatNeedFreshReview.Contains(e.Kind), ct)) return "None";
        return ApprovalFlow.DedupOf(await GetWorkflowRulesAsync(ct));
    }

    private async Task CompleteAsync(ApprovalRequest request, CancellationToken ct)
    {
        await EnsureRequestDatesNotInLockedPayrollAsync(request, ct);
        await ReplaceModifiedRequestAsync(request, ct);

        request.Status = "Approved";
        request.CompletedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;
        try
        {
            await ExecutePostApprovalHookAsync(request, ct);
        }
        catch (KeyNotFoundException)
        {
            throw new BusinessValidationException("payload",
                "Đơn này thiếu thông tin bắt buộc nên chưa duyệt được. Vui lòng từ chối và đề nghị người gửi tạo lại đơn.");
        }
        await _dbContext.SaveChangesAsync(ct);

        await NotifyAsync(request.RequesterId, request, "Đơn đã được phê duyệt",
            $"Đơn '{request.Title}' của bạn đã được phê duyệt hoàn tất.{DescribeApprovedAttendance(request)}", ct);
        await NotifyCcAsync(request, "Thông báo đơn đã duyệt", $"Đơn '{request.Title}' của {request.Requester.FullName} đã được phê duyệt hoàn tất.", ct);
        await ExecuteAutoTriggersAsync(request, "Approved", ct);
    }

    private async Task NotifyCcAsync(ApprovalRequest request, string title, string message, CancellationToken ct, IEnumerable<int>? userIds = null)
    {
        foreach (var userId in userIds ?? ParseCcUserIds(request.CcUserIdsJson))
            await CreateNotificationForUserIdAsync(userId, title, message, "Approval", request.Id, $"/approvals?requestId={request.Id}", ct);
    }

    public async Task<ApprovalRequestDto> RejectAsync(int id, string? comment, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(comment) || comment.Trim().Length < 5)
            throw new BusinessValidationException("comment", "Lý do từ chối đơn phải có tối thiểu 5 ký tự.");

        await using var tx = await BeginAsync(cancellationToken);
        var (request, step) = await LoadForDecisionAsync(id, cancellationToken);
        await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);

        step.Status = "Rejected";
        step.Comment = comment.Trim() is { Length: > 500 } text ? text[..500] : comment.Trim();
        step.ActionAt = DateTime.UtcNow;
        foreach (var remaining in request.Steps.Where(s => s != step && s.Status is "Pending" or "Waiting"))
            remaining.Status = "Skipped";
        request.Status = "Rejected";
        request.CompletedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;
        LogEvent(request, "Rejected", comment);
        await ReleaseLeaveHoldAsync(request, cancellationToken);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await NotifyAsync(request.RequesterId, request, "Đơn bị từ chối", $"Đơn '{request.Title}' của bạn đã bị từ chối. Lý do: {comment.Trim()}", cancellationToken);
        await NotifyCcAsync(request, "Thông báo đơn bị từ chối", $"Đơn '{request.Title}' của {request.Requester.FullName} đã bị từ chối.", cancellationToken);
        await ExecuteAutoTriggersAsync(request, "Rejected", cancellationToken);

        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> WithdrawAsync(int id, string? reason, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");

        if (request.RequesterId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn chỉ có thể thu hồi đơn của chính mình.");
        if (request.Status is not ("Pending" or "Returned"))
            throw new AppException("Chỉ có thể thu hồi đơn đang ở trạng thái chờ duyệt.");
        if (request.Status == "Pending" && request.RequesterId == empId
            && TemplateOf(await GetWorkflowRulesAsync(cancellationToken), request.RequestType) is { AllowWithdraw: false })
            throw new AppException("Mẫu đơn này không cho thu hồi khi đang chờ duyệt. Hãy nhờ người duyệt trả lại hoặc từ chối.");

        if (request.Status == "Pending") await ReleaseLeaveHoldAsync(request, cancellationToken);
        request.Status = "Withdrawn";
        request.CompletedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(reason))
            request.Reason = Clip($"{request.Reason} [Đã thu hồi: {reason.Trim()}]", 500);
        foreach (var step in request.Steps.Where(s => s.Status is "Pending" or "Waiting"))
            step.Status = "Skipped";
        LogEvent(request, "Withdrawn", reason);

        await _dbContext.SaveChangesAsync(cancellationToken);
        await ExecuteAutoTriggersAsync(request, "Withdrawn", cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    private static string Clip(string text, int max) => text.Length <= max ? text : text[..max];

    /// <summary>Trả lại số ngày phép đang giữ chỗ cho đơn nghỉ chưa duyệt xong.</summary>
    private async Task ReleaseLeaveHoldAsync(ApprovalRequest request, CancellationToken ct)
    {
        if (request.RequestType is not ("Leave" or "LEAVE")) return;
        var payload = JsonNode.Parse(request.PayloadJson);
        if (payload?["leaveTypeId"] is null || payload["totalDays"] is null || payload["startDate"] is null) return;
        var leaveTypeId = payload["leaveTypeId"]!.GetValue<int>();
        var year = DateOnly.Parse(payload["startDate"]!.ToString()).Year;
        var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
            lb.EmployeeId == request.RequesterId && lb.LeaveTypeId == leaveTypeId && lb.Year == year, ct);
        if (balance is null) return;
        balance.PendingDays = Math.Max(0m, balance.PendingDays - HeldDays(payload));
        balance.UpdatedAt = DateTime.UtcNow;
    }

    /// <summary>Đơn sửa một đơn đã duyệt chỉ giữ chỗ phần ngày tăng thêm.</summary>
    private static decimal HeldDays(JsonNode payload) => (payload["heldDays"] ?? payload["totalDays"])!.GetValue<decimal>();

    public async Task<ApprovalRequestDto> TransferStepAsync(int id, TransferApprovalStepRequest transferRequest, CancellationToken cancellationToken = default)
    {
        var (request, step) = await LoadForDecisionAsync(id, cancellationToken);
        if (!ApprovalStepOptions.Parse(step.OptionsJson).AllowTransfer) throw new AppException("Bước duyệt này không cho chuyển người khác duyệt.");
        var reason = RequireReason(transferRequest.Comment, "chuyển duyệt");
        var target = await RequireActiveApproverEmployeeAsync(transferRequest.TargetEmployeeId, cancellationToken);
        if (target.Id == request.RequesterId) throw new AppException("Không thể chuyển cho chính người tạo đơn.");
        if (request.Steps.Any(s => s.StepOrder == step.StepOrder && s.ApproverId == target.Id && s.Status is "Pending" or "Waiting" or "Approved"))
            throw new AppException("Người này đã có trong bước duyệt hiện tại.");

        step.ApproverId = target.Id;
        step.StepRole = "Forwarded";
        request.UpdatedAt = DateTime.UtcNow;
        LogEvent(request, "Transfer", $"Chuyển cho {target.FullName} duyệt. Lý do: {reason}");
        await _dbContext.SaveChangesAsync(cancellationToken);
        await NotifyAsync(target.Id, request, "Bạn được chuyển tiếp một bước phê duyệt", $"Đơn '{request.Title}' vừa được chuyển cho bạn phê duyệt. Lý do: {reason}", cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> ReturnStepAsync(int id, ReturnApprovalStepRequest returnRequest, CancellationToken cancellationToken = default)
    {
        var (request, step) = await LoadForDecisionAsync(id, cancellationToken);
        if (!ApprovalStepOptions.Parse(step.OptionsJson).AllowReturn) throw new AppException("Bước duyệt này không cho trả lại đơn. Bạn có thể duyệt hoặc từ chối.");
        var reason = RequireReason(returnRequest.Comment, "trả lại đơn");
        var currentOrder = step.StepOrder;
        var targetOrder = returnRequest.TargetStepOrder
            ?? request.Steps.Where(s => s.StepOrder < currentOrder).Select(s => (int?)s.StepOrder).Max()
            ?? 0;
        if (targetOrder >= currentOrder) throw new AppException("Chỉ có thể trả lại đến bước duyệt trước bước hiện tại.");

        if (targetOrder <= 0)
        {
            if (NormalizeType(request.RequestType) is FaceCheckType or "ProfileUpdate")
                throw new AppException("Đơn này không sửa lại được. Vui lòng từ chối và ghi lý do để người gửi tạo đơn mới.");
            foreach (var s in request.Steps.Where(s => s.Status is "Pending" or "Approved" or "Skipped")) s.Status = "Waiting";
            await ReleaseLeaveHoldAsync(request, cancellationToken);
            request.Status = "Returned";
            request.UpdatedAt = DateTime.UtcNow;
            LogEvent(request, "Return", $"Trả lại cho người gửi. Lý do: {reason}");
            await _dbContext.SaveChangesAsync(cancellationToken);
            await NotifyAsync(request.RequesterId, request, "Đơn được trả lại để bạn sửa", $"Đơn '{request.Title}' cần bạn sửa và gửi lại. Lý do: {reason}", cancellationToken);
            return await GetByIdAsync(request.Id, cancellationToken);
        }

        var targets = request.Steps.Where(s => s.StepOrder == targetOrder).ToList();
        if (targets.Count == 0) throw new AppException("Bước duyệt cần trả lại không tồn tại.");
        foreach (var s in request.Steps.Where(s => s.StepOrder == targetOrder || s.StepOrder == currentOrder
                                                   || (!returnRequest.ResumeHere && s.StepOrder > targetOrder && s.StepOrder < currentOrder)))
        {
            s.Comment = null;
            s.ActionAt = null;
            s.SignatureUrl = null;
            s.Status = s.StepOrder == targetOrder ? "Pending" : "Waiting";
        }
        request.CurrentStep = targetOrder;
        request.UpdatedAt = DateTime.UtcNow;
        var names = await EmployeeNamesAsync(targets.Select(s => s.ApproverId), cancellationToken);
        LogEvent(request, "Return", $"Trả lại bước của {names}{(returnRequest.ResumeHere ? ", duyệt xong thì quay thẳng về bước hiện tại" : "")}. Lý do: {reason}");
        await _dbContext.SaveChangesAsync(cancellationToken);
        foreach (var approverId in targets.Select(s => s.ApproverId).Distinct())
            await NotifyAsync(approverId, request, "Đơn phê duyệt được trả lại bước trước", $"Đơn '{request.Title}' đã được trả lại cho bạn xử lý. Lý do: {reason}", cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> AddApproverAsync(int id, AddApprovalApproverRequest addRequest, CancellationToken cancellationToken = default)
    {
        await using var tx = await BeginAsync(cancellationToken);
        var (request, step) = await LoadForDecisionAsync(id, cancellationToken);
        var options = ApprovalStepOptions.Parse(step.OptionsJson);
        if (!options.AllowAddApprover) throw new AppException("Bước duyệt này không cho thêm người duyệt.");
        if (addRequest.Position is not ("Before" or "With" or "After")) throw new AppException("Vui lòng chọn người được thêm duyệt trước, cùng lúc hay sau bạn.");
        if (addRequest.Mode is not (ApprovalFlow.All or ApprovalFlow.Any)) throw new AppException("Cách duyệt không hợp lệ.");
        if (addRequest.Position == "After" && options.RequireSignature)
            throw new AppException("Bước của bạn cần chữ ký nên chưa thể duyệt luôn. Hãy chọn thêm người duyệt trước hoặc cùng duyệt.");
        var ids = (addRequest.EmployeeIds ?? Array.Empty<int>()).Distinct().ToList();
        if (ids.Count is 0 or > 25) throw new AppException("Vui lòng chọn từ 1 đến 25 người duyệt.");
        var reason = RequireReason(addRequest.Comment, "thêm người duyệt");

        var current = step.StepOrder;
        var insertAt = addRequest.Position == "After" ? current + 1 : current;
        foreach (var employeeId in ids)
        {
            var target = await RequireActiveApproverEmployeeAsync(employeeId, cancellationToken);
            if (employeeId == request.RequesterId) throw new AppException("Không thể thêm chính người tạo đơn làm người duyệt.");
            if (request.Steps.Any(s => s.ApproverId == employeeId && s.StepOrder == current && s.Status != "Skipped"))
                throw new AppException($"{target.FullName} đã có trong bước duyệt hiện tại.");
        }

        var mode = addRequest.Mode;
        if (addRequest.Position == "With")
        {
            // Cùng duyệt thì theo cách duyệt của bước; bước đang có một người thì lấy cách vừa chọn
            if (request.Steps.Count(s => s.StepOrder == current && s.Status != "Skipped") > 1) mode = step.Mode;
            else step.Mode = mode;
        }
        else
        {
            foreach (var s in request.Steps.Where(s => s.StepOrder >= insertAt)) s.StepOrder++;
            if (addRequest.Position == "Before")
                foreach (var s in request.Steps.Where(s => s.Status == "Pending")) s.Status = "Waiting";
        }

        var active = addRequest.Position != "After";
        foreach (var employeeId in ids)
            request.Steps.Add(new ApprovalStep
            {
                StepOrder = insertAt,
                ApproverId = employeeId,
                StepRole = "AdditionalApprover",
                Status = active ? "Pending" : "Waiting",
                Mode = mode,
                AddedByEmployeeId = _currentUser.EmployeeId,
                CreatedAt = DateTime.UtcNow
            });
        request.CurrentStep = current;
        request.UpdatedAt = DateTime.UtcNow;
        var where = addRequest.Position switch { "Before" => "duyệt trước", "With" => "cùng duyệt", _ => "duyệt tiếp theo" };
        LogEvent(request, "AddApprover", $"Thêm {await EmployeeNamesAsync(ids, cancellationToken)} {where}. Lý do: {reason}");
        await _dbContext.SaveChangesAsync(cancellationToken);

        if (active)
            foreach (var employeeId in ids)
                await NotifyAsync(employeeId, request, "Bạn được thêm vào quy trình phê duyệt", $"Đơn '{request.Title}' đang chờ bạn phê duyệt. Lý do: {reason}", cancellationToken);
        else
            await ApproveStepAsync(request, step, reason, null, null, cancellationToken);

        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> RemoveApproverAsync(int id, RemoveApprovalApproverRequest removeRequest, CancellationToken cancellationToken = default)
    {
        await using var tx = await BeginAsync(cancellationToken);
        var empId = _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var request = await LoadRequestForStepActionAsync(id, cancellationToken);
        var target = request.Steps.FirstOrDefault(s => s.Id == removeRequest.StepId)
            ?? throw new NotFoundException("Không tìm thấy người duyệt cần bỏ.");
        if (target.AddedByEmployeeId is null) throw new AppException("Chỉ bỏ được người duyệt đã thêm trong lúc duyệt, không bỏ được người duyệt theo cấu hình.");
        if (target.AddedByEmployeeId != empId && FindActionableStep(request, empId) is null) throw new ForbiddenException("Chỉ người đã thêm hoặc người đang duyệt mới bỏ được người duyệt này.");
        if (target.Status is not ("Pending" or "Waiting")) throw new AppException("Chỉ có thể bỏ người duyệt chưa xử lý.");
        if (!request.Steps.Any(s => s != target && s.Status is "Pending" or "Waiting" or "Approved"))
            throw new AppException("Không thể bỏ người duyệt cuối cùng của đơn đang chờ.");
        var reason = RequireReason(removeRequest.Comment, "bỏ người duyệt");

        LogEvent(request, "RemoveApprover", $"Bỏ {await EmployeeNamesAsync(new[] { target.ApproverId }, cancellationToken)} khỏi quy trình duyệt. Lý do: {reason}");
        _dbContext.ApprovalSteps.Remove(target);
        request.Steps.Remove(target);
        await AdvanceAsync(request, cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<HandoverApprovalResponse> HandoverAsync(HandoverApprovalRequest handoverRequest, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.Permissions.Contains(Permissions.EmployeesManage, StringComparer.OrdinalIgnoreCase)
            && !_currentUser.Permissions.Contains(Permissions.SystemRolesManage, StringComparer.OrdinalIgnoreCase)
            && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Chỉ Nhân sự/Quản trị hệ thống mới có quyền bàn giao đơn phê duyệt.");
        if (handoverRequest.FromEmployeeId == handoverRequest.ToEmployeeId)
            throw new AppException("Người nhận bàn giao phải khác người bàn giao.");

        var target = await RequireActiveApproverEmployeeAsync(handoverRequest.ToEmployeeId, cancellationToken);
        var steps = await _dbContext.ApprovalSteps
            .Include(s => s.ApprovalRequest).ThenInclude(r => r.Steps)
            // Người nhận không thể tự duyệt đơn của chính mình nên các đơn đó giữ nguyên
            .Where(s => s.ApproverId == handoverRequest.FromEmployeeId
                        && (s.Status == "Pending" || s.Status == "Waiting")
                        && s.ApprovalRequest.Status == "Pending" && s.ApprovalRequest.RequesterId != target.Id)
            .ToListAsync(cancellationToken);

        var affected = new Dictionary<int, ApprovalRequest>();
        var transferred = 0;
        foreach (var step in steps)
        {
            if (step.ApprovalRequest.Steps.Any(s => s.StepOrder == step.StepOrder && s != step && s.ApproverId == target.Id && s.Status == step.Status))
            {
                step.Status = "Skipped";
                continue;
            }
            step.ApproverId = target.Id;
            step.StepRole = string.IsNullOrWhiteSpace(step.StepRole) || step.StepRole.Length > 39 ? "Handover" : $"{step.StepRole} (Handover)";
            transferred++;
            if (affected.TryAdd(step.ApprovalRequestId, step.ApprovalRequest))
                LogEvent(step.ApprovalRequest, "Transfer", $"Bàn giao bước duyệt cho {target.FullName}.");
        }
        await _dbContext.SaveChangesAsync(cancellationToken);
        foreach (var request in affected.Values)
            await NotifyAsync(target.Id, request, "Bạn nhận bàn giao đơn phê duyệt", $"Bạn được bàn giao xử lý đơn '{request.Title}'.", cancellationToken);
        return new HandoverApprovalResponse(transferred, affected.Count);
    }

    private async Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction?> BeginAsync(CancellationToken ct) =>
        _dbContext.Database.IsRelational() && _dbContext.Database.CurrentTransaction is null
            ? await _dbContext.Database.BeginTransactionAsync(ct) : null;

    /// <summary>Đơn đang chờ và bước mà người đang đăng nhập được xử lý.</summary>
    private async Task<(ApprovalRequest Request, ApprovalStep Step)> LoadForDecisionAsync(int id, CancellationToken ct)
    {
        var empId = _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var request = await LoadRequestForStepActionAsync(id, ct);
        if (request.RequesterId == empId) throw new ForbiddenException("Bạn không thể tự phê duyệt đơn của chính mình.");
        return (request, FindActionableStep(request, empId) ?? throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại."));
    }

    private async Task<ApprovalRequest> LoadRequestForStepActionAsync(int id, CancellationToken cancellationToken)
    {
        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");
        if (request.Status != "Pending")
            throw new AppException(request.Status == "Returned" ? "Đơn đang chờ người gửi sửa lại." : "Đơn này đã được xử lý trước đó.");
        return request;
    }

    private ApprovalStep? FindActionableStep(ApprovalRequest request, int empId)
    {
        var pending = request.Steps.Where(s => s.Status == "Pending").OrderBy(s => s.StepOrder).ToList();
        return pending.FirstOrDefault(s => s.ApproverId == empId)
            ?? (string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase) ? pending.FirstOrDefault() : null);
    }

    private async Task<Employee> RequireActiveApproverEmployeeAsync(int employeeId, CancellationToken cancellationToken)
    {
        var employee = await _dbContext.Employees
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.Id == employeeId && e.Status != "Resigned", cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy nhân viên được chọn.");
        var hasActiveUser = await _dbContext.Users
            .AsNoTracking()
            .AnyAsync(u => u.EmployeeId == employeeId && u.IsActive, cancellationToken);
        if (!hasActiveUser)
            throw new AppException("Nhân viên được chọn chưa có tài khoản đang hoạt động để phê duyệt.");
        return employee;
    }

    /// <summary>Người duyệt sửa các trường bổ sung mà bước của họ được phép sửa.</summary>
    private async Task ApplyApproverEditsAsync(ApprovalRequest request, ApprovalStepOptions options, Dictionary<string, string?> edits, CancellationToken ct)
    {
        var payload = JsonNode.Parse(request.PayloadJson)!.AsObject();
        var fields = payload["extraFields"] as JsonObject ?? new JsonObject();
        var template = TemplateOf(await GetWorkflowRulesAsync(ct), request.RequestType);
        var changes = new List<string>();
        foreach (var (key, raw) in edits)
        {
            var value = raw?.Trim() ?? "";
            var old = fields[key]?.ToString() ?? "";
            if (value == old) continue;
            if (options.EditableFields?.Contains($"extra:{key}") != true) throw new ForbiddenException("Bước duyệt của bạn không được sửa trường này.");
            var rule = template?.FormFields?.FirstOrDefault(f => f.Key == key);
            if (rule is not null) ValidateFormSchema(new ApprovalTemplateRuleItem { FormFields = new() { rule } }, new() { [key] = value });
            fields[key] = value;
            changes.Add($"{rule?.Label ?? payload["extraFieldLabels"]?[key]?.ToString() ?? key}: {(old == "" ? "để trống" : old)} → {(value == "" ? "để trống" : value)}");
        }
        if (changes.Count == 0) return;
        payload["extraFields"] = fields.Parent is null ? fields : fields.DeepClone();
        request.PayloadJson = payload.ToJsonString(new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        LogEvent(request, "Edit", $"Sửa nội dung đơn. {string.Join("; ", changes)}");
    }
}
