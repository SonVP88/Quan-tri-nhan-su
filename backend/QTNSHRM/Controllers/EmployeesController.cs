using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/employees")]
[Authorize]
public class EmployeesController : ControllerBase
{
    private readonly IEmployeeService _employeeService;
    private readonly IExcelPdfService _excelPdfService;

    public EmployeesController(IEmployeeService employeeService, IExcelPdfService excelPdfService)
    {
        _employeeService = employeeService;
        _excelPdfService = excelPdfService;
    }

    [HttpGet]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<ActionResult<ApiResponse<PagedResult<EmployeeListDto>>>> GetPaged(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null,
        [FromQuery] int? departmentId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? sortBy = null,
        [FromQuery] bool sortDesc = false,
        CancellationToken cancellationToken = default)
    {
        var data = await _employeeService.GetPagedAsync(page, pageSize, search, departmentId, status, cancellationToken, sortBy, sortDesc);
        return Ok(ApiResponse<PagedResult<EmployeeListDto>>.Ok(data));
    }

    [HttpGet("export")]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<IActionResult> Export(
        [FromQuery] string? search = null,
        [FromQuery] int? departmentId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? sortBy = null,
        [FromQuery] bool sortDesc = false,
        CancellationToken cancellationToken = default)
    {
        var rows = await _employeeService.GetAllForExportAsync(search, departmentId, status, sortBy, sortDesc, cancellationToken);
        var bytes = ExcelTable.Build("NhanVien", "DANH SÁCH NHÂN VIÊN",
            ["Mã NV", "Họ tên", "Email", "Điện thoại", "Phòng ban", "Chức danh", "Quản lý trực tiếp", "Ngày vào làm", "Trạng thái", "Lương cơ bản"],
            rows.Select(e => new object?[]
            {
                e.EmployeeCode, e.FullName, e.Email, e.PhoneNumber, e.DepartmentName, e.PositionName, e.ManagerName, e.HireDate,
                e.Status switch { "Official" => "Chính thức", "Probation" => "Thử việc", "Resigned" => "Đã nghỉ", _ => e.Status },
                e.BaseSalary
            }));
        return File(bytes, ExcelTable.ContentType, "DanhSachNhanVien.xlsx");
    }

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<ActionResult<ApiResponse<Employee360Dto>>> GetById(int id, CancellationToken cancellationToken)
    {
        var data = await _employeeService.GetByIdAsync(id, cancellationToken);
        return Ok(ApiResponse<Employee360Dto>.Ok(data));
    }

    [HttpGet("{id:int}/documents")]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<EmployeeDocumentDto>>>> GetDocuments(
        int id, [FromServices] IEmployeeSelfService selfService, CancellationToken cancellationToken)
        => Ok(ApiResponse<IReadOnlyList<EmployeeDocumentDto>>.Ok(await selfService.GetEmployeeDocumentsAsync(id, cancellationToken)));

    [HttpGet("documents/{documentId:int}/download")]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<IActionResult> DownloadDocument(
        int documentId, [FromServices] IEmployeeSelfService selfService, CancellationToken cancellationToken)
    {
        var (document, path) = await selfService.GetDocumentForDownloadAsync(documentId, cancellationToken);
        return PhysicalFile(path, document.ContentType, document.FileName);
    }

    [HttpGet("me/face-status")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<FaceRegistrationStatusDto>>> GetMyFaceStatus(CancellationToken cancellationToken)
    {
        var data = await _employeeService.GetMyFaceStatusAsync(cancellationToken);
        return Ok(ApiResponse<FaceRegistrationStatusDto>.Ok(data));
    }

    [HttpPost]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<Employee360Dto>>> Create(
        [FromBody] CreateEmployeeRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _employeeService.CreateAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, ApiResponse<Employee360Dto>.Ok(created, "Thêm nhân viên thành công."));
    }

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<Employee360Dto>>> Update(
        int id,
        [FromBody] UpdateEmployeeRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _employeeService.UpdateAsync(id, request, cancellationToken);
        var msg = updated.UnreturnedAssetWarnings is { Count: > 0 }
            ? $"Cập nhật hồ sơ thành công. CẢNH BÁO: Nhân viên còn {updated.UnreturnedAssetWarnings.Count} tài sản chưa thu hồi!"
            : "Cập nhật hồ sơ nhân viên thành công.";
        return Ok(ApiResponse<Employee360Dto>.Ok(updated, msg));
    }

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<object>>> Delete(int id, CancellationToken cancellationToken)
    {
        await _employeeService.DeleteAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã chuyển trạng thái nhân viên sang Nghỉ việc."));
    }

    [HttpPost("{id:int}/register-face")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<Employee360Dto>>> RegisterFace(
        int id,
        [FromBody] RegisterFaceRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _employeeService.RegisterFaceAsync(id, request, cancellationToken);
        return Ok(ApiResponse<Employee360Dto>.Ok(updated, updated.HasPendingFace
            ? "Đã gửi ảnh khuôn mặt. Ảnh dùng được sau khi Nhân sự duyệt."
            : "Đăng ký khuôn mặt chấm công thành công."));
    }

    [HttpGet("face-reviews")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<FaceReviewItemDto>>>> GetFaceReviews(CancellationToken cancellationToken)
        => Ok(ApiResponse<IReadOnlyList<FaceReviewItemDto>>.Ok(await _employeeService.GetFaceReviewsAsync(cancellationToken)));

    [HttpPost("{id:int}/face-review")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<object>>> ReviewFace(int id, [FromBody] ReviewFaceRequest request, CancellationToken cancellationToken)
    {
        await _employeeService.ReviewFaceAsync(id, request, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, request.Approve ? "Đã duyệt ảnh khuôn mặt." : "Đã từ chối ảnh khuôn mặt."));
    }

    /// <summary>Nhân viên tự đổi ảnh của mình; Nhân sự đổi được cho người khác (kiểm tra trong dịch vụ).</summary>
    [HttpPut("{id:int}/avatar")]
    [RequestSizeLimit(ImageFiles.MaxBytes + 64 * 1024)]
    public async Task<ActionResult<ApiResponse<string>>> SetAvatar(int id, IFormFile file, CancellationToken cancellationToken)
        => Ok(ApiResponse<string>.Ok((await _employeeService.SetAvatarAsync(id, file, cancellationToken))!, "Đã đổi ảnh đại diện."));

    [HttpDelete("{id:int}/avatar")]
    public async Task<ActionResult<ApiResponse<object>>> RemoveAvatar(int id, CancellationToken cancellationToken)
    {
        await _employeeService.SetAvatarAsync(id, null, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã gỡ ảnh đại diện."));
    }

    [HttpPut("{id:int}/checklist")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<Employee360Dto>>> UpdateChecklist(
        int id,
        [FromBody] UpdateChecklistRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _employeeService.UpdateChecklistAsync(id, request, cancellationToken);
        return Ok(ApiResponse<Employee360Dto>.Ok(updated, "Đã cập nhật danh sách việc cần làm."));
    }

    [HttpGet("import-template")]
    [RequirePermission(Permissions.EmployeesManage)]
    public IActionResult DownloadImportTemplate()
    {
        var bytes = _excelPdfService.GenerateEmployeeImportTemplate();
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Mau_Import_NhanVien.xlsx");
    }

    [HttpPost("import")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<EmployeeImportResultDto>>> ImportExcel(IFormFile file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            throw new AppException("Vui lòng chọn tệp Excel (.xlsx) để nhập.");

        await using var stream = file.OpenReadStream();
        var result = await _excelPdfService.ImportEmployeesAsync(stream, cancellationToken);
        return Ok(ApiResponse<EmployeeImportResultDto>.Ok(result, $"Đã nhập {result.ImportedCount} nhân viên, lỗi {result.FailedCount} dòng."));
    }

    [HttpGet("{id:int}/assets")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<EmployeeAssetDto>>>> GetAssets(int id, CancellationToken cancellationToken)
    {
        var data = await _employeeService.GetAssetsAsync(id, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<EmployeeAssetDto>>.Ok(data));
    }

    [HttpPost("{id:int}/assets")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<EmployeeAssetDto>>> CreateAsset(
        int id,
        [FromBody] UpsertEmployeeAssetRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _employeeService.CreateAssetAsync(id, request, cancellationToken);
        return Ok(ApiResponse<EmployeeAssetDto>.Ok(created, "Cấp phát tài sản thành công."));
    }

    [HttpPut("{id:int}/assets/{assetId:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<EmployeeAssetDto>>> UpdateAsset(
        int id,
        int assetId,
        [FromBody] UpsertEmployeeAssetRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _employeeService.UpdateAssetAsync(id, assetId, request, cancellationToken);
        return Ok(ApiResponse<EmployeeAssetDto>.Ok(updated, "Cập nhật trạng thái tài sản thành công."));
    }

    [HttpDelete("{id:int}/assets/{assetId:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<object>>> DeleteAsset(
        int id,
        int assetId,
        CancellationToken cancellationToken)
    {
        await _employeeService.DeleteAssetAsync(id, assetId, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã xóa bản ghi tài sản."));
    }
}
