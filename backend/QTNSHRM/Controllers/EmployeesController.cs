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
        CancellationToken cancellationToken = default)
    {
        var data = await _employeeService.GetPagedAsync(page, pageSize, search, departmentId, status, cancellationToken);
        return Ok(ApiResponse<PagedResult<EmployeeListDto>>.Ok(data));
    }

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<ActionResult<ApiResponse<Employee360Dto>>> GetById(int id, CancellationToken cancellationToken)
    {
        var data = await _employeeService.GetByIdAsync(id, cancellationToken);
        return Ok(ApiResponse<Employee360Dto>.Ok(data));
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
        return Ok(ApiResponse<Employee360Dto>.Ok(updated, "Cập nhật hồ sơ nhân viên thành công."));
    }

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<object>>> Delete(int id, CancellationToken cancellationToken)
    {
        await _employeeService.DeleteAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã chuyển trạng thái nhân viên sang Nghỉ việc."));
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
            throw new AppException("Vui lòng chọn file Excel (.xlsx) để import.");

        await using var stream = file.OpenReadStream();
        var result = await _excelPdfService.ImportEmployeesAsync(stream, cancellationToken);
        return Ok(ApiResponse<EmployeeImportResultDto>.Ok(result, $"Đã import {result.ImportedCount} nhân viên, lỗi {result.FailedCount} dòng."));
    }
}

