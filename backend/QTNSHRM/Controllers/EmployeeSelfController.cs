using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/self-service")]
[Authorize]
public class EmployeeSelfController : ControllerBase
{
    private readonly IEmployeeSelfService _service;
    private readonly IApprovalService _approvalService;
    public EmployeeSelfController(IEmployeeSelfService service, IApprovalService approvalService)
    {
        _service = service;
        _approvalService = approvalService;
    }

    [HttpGet("profile")]
    public async Task<ActionResult<ApiResponse<EmployeeSelfProfileDto>>> GetProfile(CancellationToken ct)
        => Ok(ApiResponse<EmployeeSelfProfileDto>.Ok(await _service.GetMyProfileAsync(ct)));

    [HttpPost("profile-change-requests")]
    [RequirePermission(Permissions.ApprovalsSubmit)]
    public async Task<ActionResult<ApiResponse<ApprovalRequestDto>>> CreateProfileChangeRequest(
        [FromBody] EmployeeProfileChangeRequest request, CancellationToken ct)
    {
        var fields = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase)
        {
            ["phoneNumber"] = request.PhoneNumber,
            ["dateOfBirth"] = request.DateOfBirth?.ToString("yyyy-MM-dd"),
            ["gender"] = request.Gender,
            ["identityCardNumber"] = request.IdentityCardNumber,
            ["identityNumber"] = request.IdentityNumber,
            ["identityIssueDate"] = request.IdentityIssueDate?.ToString("yyyy-MM-dd"),
            ["identityIssuePlace"] = request.IdentityIssuePlace,
            ["emergencyContactJson"] = request.EmergencyContactJson,
            ["dependentsJson"] = request.DependentsJson,
            ["taxCode"] = request.TaxCode,
            ["socialInsuranceNo"] = request.SocialInsuranceNo,
            ["address"] = request.Address,
            ["bankAccountNo"] = request.BankAccountNo,
            ["bankName"] = request.BankName
        };
        var created = await _approvalService.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "ProfileUpdate",
            Title: "Đề nghị cập nhật hồ sơ cá nhân",
            Reason: request.Reason,
            ExtraFields: fields,
            ConfirmProfilePayload: true), ct);
        return Ok(ApiResponse<ApprovalRequestDto>.Ok(created, "Đã gửi yêu cầu cập nhật hồ sơ cho Nhân sự."));
    }

    [HttpGet("documents")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<EmployeeDocumentDto>>>> GetDocuments(CancellationToken ct)
        => Ok(ApiResponse<IReadOnlyList<EmployeeDocumentDto>>.Ok(await _service.GetMyDocumentsAsync(ct)));

    [HttpGet("documents/pending")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<EmployeeDocumentDto>>>> GetPendingDocuments(CancellationToken ct)
        => Ok(ApiResponse<IReadOnlyList<EmployeeDocumentDto>>.Ok(await _service.GetPendingDocumentsAsync(ct)));

    [HttpGet("documents/review-queue")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<EmployeeDocumentDto>>>> GetReviewQueue(CancellationToken ct)
        => Ok(ApiResponse<IReadOnlyList<EmployeeDocumentDto>>.Ok(await _service.GetReviewQueueAsync(ct)));

    [HttpPost("documents")]
    [RequestSizeLimit(11 * 1024 * 1024)]
    public async Task<ActionResult<ApiResponse<EmployeeDocumentDto>>> UploadDocument(
        IFormFile file, [FromForm] string? documentType, [FromForm] DateOnly? expiryDate, CancellationToken ct)
    {
        var created = await _service.UploadMyDocumentAsync(file, documentType ?? "Other", expiryDate, ct);
        return Ok(ApiResponse<EmployeeDocumentDto>.Ok(created, "Đã tải tài liệu lên và gửi Nhân sự duyệt."));
    }

    [HttpPost("employees/{employeeId:int}/documents")]
    [RequirePermission(Permissions.EmployeesManage)]
    [RequestSizeLimit(11 * 1024 * 1024)]
    public async Task<ActionResult<ApiResponse<EmployeeDocumentDto>>> UploadEmployeeDocument(
        int employeeId, IFormFile file, [FromForm] string? documentType, [FromForm] DateOnly? expiryDate, CancellationToken ct)
    {
        var created = await _service.UploadEmployeeDocumentAsync(employeeId, file, documentType ?? "Other", expiryDate, ct);
        return Ok(ApiResponse<EmployeeDocumentDto>.Ok(created, "Đã tải tài liệu nhân viên lên."));
    }

    [HttpGet("documents/{id:int}/download")]
    public async Task<IActionResult> DownloadDocument(int id, CancellationToken ct)
    {
        var (document, path) = await _service.GetDocumentForDownloadAsync(id, ct);
        return PhysicalFile(path, document.ContentType, document.FileName);
    }

    [HttpDelete("documents/{id:int}")]
    public async Task<ActionResult<ApiResponse<object>>> WithdrawDocument(int id, CancellationToken ct)
    {
        await _service.WithdrawMyDocumentAsync(id, ct);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã rút tài liệu đang chờ duyệt."));
    }

    [HttpPut("documents/{id:int}/review")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<EmployeeDocumentDto>>> ReviewDocument(
        int id, [FromBody] EmployeeDocumentReviewRequest request, CancellationToken ct)
        => Ok(ApiResponse<EmployeeDocumentDto>.Ok(await _service.ReviewDocumentAsync(id, request, ct), "Đã cập nhật trạng thái tài liệu."));
}
