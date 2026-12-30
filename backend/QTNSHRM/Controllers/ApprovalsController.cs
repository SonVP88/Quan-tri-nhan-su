using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/approvals")]
[Authorize]
public class ApprovalsController : ControllerBase
{
    private readonly IApprovalService _approvalService;
    private readonly IWebHostEnvironment _env;

    public ApprovalsController(IApprovalService approvalService, IWebHostEnvironment env)
    {
        _approvalService = approvalService;
        _env = env;
    }

    [HttpGet("center")]
    [RequirePermission(Permissions.ApprovalsView)]
    public async Task<ActionResult<ApiResponse<ApprovalCenterResponse>>> GetCenter(CancellationToken cancellationToken)
    {
        var data = await _approvalService.GetApprovalCenterAsync(cancellationToken);
        return Ok(ApiResponse<ApprovalCenterResponse>.Ok(data));
    }

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.ApprovalsView)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> GetById(int id, CancellationToken cancellationToken)
    {
        var data = await _approvalService.GetByIdAsync(id, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(data));
    }

    [HttpPost("preview-flow")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<PreviewApprovalFlowResponse>>> PreviewFlow(
        [FromBody] PreviewApprovalFlowRequest request,
        CancellationToken cancellationToken)
    {
        var data = await _approvalService.PreviewFlowAsync(request, cancellationToken);
        return Ok(ApiResponse<PreviewApprovalFlowResponse>.Ok(data));
    }

    /// <summary>Luồng duyệt gốc của mọi mẫu đơn, dùng cho nút về mặc định ở màn cài đặt.</summary>
    [HttpGet("default-flow")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public ActionResult<ApiResponse<ApprovalWorkflowRulesSettings>> DefaultFlow() =>
        Ok(ApiResponse<ApprovalWorkflowRulesSettings>.Ok(ApprovalFlow.Expand(new ApprovalWorkflowRulesSettings())));

    [HttpPost("simulate-flow")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<PreviewApprovalFlowResponse>>> SimulateFlow(
        [FromBody] SimulateApprovalFlowRequest request,
        CancellationToken cancellationToken)
        => Ok(ApiResponse<PreviewApprovalFlowResponse>.Ok(await _approvalService.SimulateFlowAsync(request, cancellationToken)));

    [HttpPost("upload")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<ActionResult<ApiResponse<AttachmentItemDto>>> UploadAttachment(
        IFormFile file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            throw new AppException("Vui lòng chọn tệp đính kèm.");

        if (file.Length > 10 * 1024 * 1024)
            throw new AppException("Dung lượng tệp không được vượt quá 10MB.");

        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".pdf", ".jpg", ".jpeg", ".png", ".xlsx", ".docx" };
        var ext = Path.GetExtension(file.FileName);
        if (!allowed.Contains(ext))
            throw new AppException("Chỉ chấp nhận tệp định dạng .pdf, .jpg, .jpeg, .png, .xlsx, .docx.");

        var monthFolder = VietnamTimeHelper.Now().ToString("yyyyMM");
        var webRoot = _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot");
        var uploadDir = Path.Combine(webRoot, "uploads", "approvals", monthFolder);
        Directory.CreateDirectory(uploadDir);

        var safeFileName = $"{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var filePath = Path.Combine(uploadDir, safeFileName);
        await using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream, cancellationToken);
        }

        var dto = new AttachmentItemDto(
            file.FileName,
            $"/uploads/approvals/{monthFolder}/{safeFileName}",
            file.Length,
            file.ContentType ?? "application/octet-stream"
        );
        return Ok(ApiResponse<AttachmentItemDto>.Ok(dto, "Tải tệp đính kèm thành công."));
    }

    [HttpPost("{id:int}/mark-paid")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> MarkPaid(
        int id,
        [FromBody] MarkPaidRequest? request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.MarkPaidAsync(id, request ?? new MarkPaidRequest(null, null), cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, updated.PayloadJson.Contains("\"netAmount\":-") ? "Đã xác nhận thu lại tiền tạm ứng thừa." : "Đã xác nhận chi tiền thành công."));
    }

    [HttpGet("finance-summary")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollApprove)]
    public async Task<ActionResult<ApiResponse<FinanceSummaryResponse>>> GetFinanceSummary(
        [FromQuery] int? month,
        [FromQuery] int? year,
        CancellationToken cancellationToken)
    {
        var data = await _approvalService.GetFinanceSummaryAsync(month, year, cancellationToken);
        return Ok(ApiResponse<FinanceSummaryResponse>.Ok(data));
    }

    [HttpGet("{id:int}/export-pdf")]
    [RequirePermission(Permissions.ApprovalsView)]
    public async Task<IActionResult> ExportPdf(
        int id,
        [FromServices] IExcelPdfService excelPdfService,
        CancellationToken cancellationToken)
    {
        // Kiểm tra quyền xem đơn và bỏ các ô người này không được xem
        var view = await _approvalService.GetByIdAsync(id, cancellationToken);
        var bytes = await excelPdfService.ExportApprovalPdfAsync(id, view.HiddenFields, cancellationToken);
        return File(bytes, "application/pdf", $"PhieuPheDuyet_{id}.pdf");
    }

    [HttpGet("delegations")]
    [RequirePermission(Permissions.ApprovalsView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ApprovalDelegationDto>>>> GetDelegations(CancellationToken cancellationToken)
    {
        var data = await _approvalService.GetMyDelegationsAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<ApprovalDelegationDto>>.Ok(data));
    }

    [HttpPost("delegations")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<ApprovalDelegationDto>>> CreateDelegation(
        [FromBody] UpsertDelegationRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _approvalService.CreateDelegationAsync(request, cancellationToken);
        return Ok(ApiResponse<ApprovalDelegationDto>.Ok(created, "Thiết lập ủy quyền duyệt thành công."));
    }

    [HttpDelete("delegations/{id:int}")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<object>>> DeleteDelegation(int id, CancellationToken cancellationToken)
    {
        await _approvalService.DeleteDelegationAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã hủy ủy quyền duyệt."));
    }

    [HttpPost]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> Create(
        [FromBody] CreateApprovalRequestDto request,
        CancellationToken cancellationToken)
    {
        var created = await _approvalService.CreateAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, ApiResponse<ApprovalRequestDto>.Ok(created, "Gửi đơn phê duyệt thành công."));
    }

    [HttpPost("{id:int}/approve")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> Approve(
        int id,
        [FromBody] ApprovalActionRequest? request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.ApproveAsync(id, request?.Comment, cancellationToken,
            new ApprovedAttendanceTimes(request?.ApprovedCheckIn, request?.ApprovedCheckOut, request?.ApprovedMinutes),
            new ApprovalDecisionInput(request?.ExtraFields, request?.SignatureBase64));
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, "Phê duyệt đơn thành công."));
    }

    [HttpPost("{id:int}/reject")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> Reject(
        int id,
        [FromBody] ApprovalActionRequest? request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.RejectAsync(id, request?.Comment, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, "Đã từ chối đơn."));
    }

    [HttpPost("{id:int}/withdraw")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> Withdraw(
        int id,
        [FromBody] ApprovalActionRequest? request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.WithdrawAsync(id, request?.Comment, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, "Đã thu hồi đơn thành công."));
    }

    [HttpPost("{id:int}/cancel")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> Cancel(
        int id,
        [FromBody] ApprovalActionRequest? request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.CancelAsync(id, request?.Comment, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated,
            updated.RevokeStatus == "PendingRevoke" ? "Đã gửi yêu cầu hủy đơn, vui lòng chờ người duyệt xác nhận." : "Đã hủy đơn thành công."));
    }

    [HttpPost("{id:int}/remind")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<object>>> Remind(int id, CancellationToken cancellationToken)
    {
        var notified = await _approvalService.RemindAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { notified }, "Đã gửi nhắc nhở đến người duyệt."));
    }

    [HttpPost("{id:int}/transfer")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> TransferStep(
        int id,
        [FromBody] TransferApprovalStepRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.TransferStepAsync(id, request, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, "Đã chuyển người duyệt bước hiện tại."));
    }

    [HttpPost("{id:int}/return")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> ReturnStep(
        int id,
        [FromBody] ReturnApprovalStepRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.ReturnStepAsync(id, request, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, updated.Status == "Returned" ? "Đã trả đơn cho người gửi sửa lại." : "Đã trả đơn về bước duyệt đã chọn."));
    }

    [HttpPost("{id:int}/add-approver")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> AddApprover(
        int id,
        [FromBody] AddApprovalApproverRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.AddApproverAsync(id, request, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, "Đã thêm người duyệt vào quy trình."));
    }

    [HttpPost("{id:int}/remove-approver")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> RemoveApprover(
        int id,
        [FromBody] RemoveApprovalApproverRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.RemoveApproverAsync(id, request, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, "Đã bỏ người duyệt khỏi quy trình."));
    }

    [HttpGet("templates")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ApprovalTemplateDto>>>> GetTemplates(CancellationToken cancellationToken) =>
        Ok(ApiResponse<IReadOnlyList<ApprovalTemplateDto>>.Ok(await _approvalService.GetTemplatesAsync(cancellationToken)));

    [HttpGet("{id:int}/events")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ApprovalEventDto>>>> GetEvents(int id, CancellationToken cancellationToken) =>
        Ok(ApiResponse<IReadOnlyList<ApprovalEventDto>>.Ok(await _approvalService.GetEventsAsync(id, cancellationToken)));

    [HttpPost("{id:int}/comments")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ApprovalEventDto>>>> AddComment(
        int id, [FromBody] ApprovalCommentRequest request, CancellationToken cancellationToken) =>
        Ok(ApiResponse<IReadOnlyList<ApprovalEventDto>>.Ok(await _approvalService.AddCommentAsync(id, request, cancellationToken), "Đã gửi bình luận."));

    [HttpPost("{id:int}/cc")]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> AddCc(
        int id, [FromBody] AddApprovalCcRequest request, CancellationToken cancellationToken) =>
        Ok(ApiResponse<ApprovalRequestDto>.Ok(await _approvalService.AddCcAsync(id, request, cancellationToken), "Đã gửi thêm bản sao."));

    [HttpPost("handover")]
    [RequireAnyPermission(Permissions.EmployeesManage, Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<HandoverApprovalResponse>>> Handover(
        [FromBody] HandoverApprovalRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _approvalService.HandoverAsync(request, cancellationToken);
        return Ok(ApiResponse<HandoverApprovalResponse>.Ok(result, $"Đã bàn giao {result.TransferredSteps} bước duyệt."));
    }

    [HttpGet("approver-candidates")]
    [RequireAnyPermission(Permissions.ApprovalsSubmit, Permissions.ApprovalsApprove, Permissions.EmployeesManage, Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ApproverCandidateDto>>>> GetApproverCandidates(CancellationToken cancellationToken)
    {
        var candidates = await _approvalService.GetApproverCandidatesAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<ApproverCandidateDto>>.Ok(candidates));
    }

    [HttpPost("batch-action")]
    [RequirePermission(Permissions.ApprovalsApprove)]
    public async Task<ActionResult<ApiResponse<BatchApprovalActionResponse>>> BatchAction(
        [FromBody] BatchApprovalActionRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _approvalService.BatchActionAsync(request, cancellationToken);
        return Ok(ApiResponse<BatchApprovalActionResponse>.Ok(result,
            $"Đã xử lý {result.SuccessCount}/{result.TotalRequested} đơn thành công."));
    }

    [HttpPost("{id:int}/request-revoke")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> RequestRevoke(
        int id,
        [FromBody] RequestRevokeDto request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.RequestRevokeAsync(id, request.Reason, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, "Đã gửi yêu cầu hủy đơn đã duyệt."));
    }

    [HttpPost("{id:int}/process-revoke")]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> ProcessRevoke(
        int id,
        [FromBody] ProcessRevokeDto request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.ProcessRevokeAsync(id, request.Approved, request.Note, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, request.Approved ? (updated.Status == "Revoked" ? "Đã duyệt hủy đơn." : "Đã ghi nhận bạn đồng ý hủy. Đơn được hủy khi mọi người đã duyệt cùng đồng ý.") : "Đã từ chối yêu cầu hủy đơn."));
    }
}
