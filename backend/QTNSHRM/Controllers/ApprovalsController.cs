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

    public ApprovalsController(IApprovalService approvalService)
    {
        _approvalService = approvalService;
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
        var updated = await _approvalService.ApproveAsync(id, request?.Comment, cancellationToken);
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

    [HttpPost("{id:int}/cancel")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> Cancel(
        int id,
        [FromBody] ApprovalActionRequest? request,
        CancellationToken cancellationToken)
    {
        var updated = await _approvalService.CancelAsync(id, request?.Comment, cancellationToken);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(updated, "Đã thu hồi/hủy đơn thành công."));
    }
}

