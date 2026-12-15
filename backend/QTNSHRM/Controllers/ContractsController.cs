using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/contracts")]
[Authorize]
public class ContractsController : ControllerBase
{
    private readonly IContractService _contractService;
    private readonly IWebHostEnvironment _env;

    public ContractsController(IContractService contractService, IWebHostEnvironment env)
    {
        _contractService = contractService;
        _env = env;
    }

    [HttpGet]
    [RequirePermission(Permissions.ContractsView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ContractDto>>>> GetAll(
        [FromQuery] int? employeeId = null,
        [FromQuery] string? status = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _contractService.GetAllAsync(employeeId, status, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<ContractDto>>.Ok(data));
    }

    [HttpGet("expiring")]
    [RequirePermission(Permissions.ContractsView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ContractDto>>>> GetExpiring(
        [FromQuery] int days = 30,
        CancellationToken cancellationToken = default)
    {
        var data = await _contractService.GetExpiringAsync(days, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<ContractDto>>.Ok(data));
    }

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.ContractsView)]
    public async Task<ActionResult<ApiResponse<ContractDto>>> GetById(int id, CancellationToken cancellationToken)
    {
        var data = await _contractService.GetByIdAsync(id, cancellationToken);
        return Ok(ApiResponse<ContractDto>.Ok(data));
    }

    [HttpPost]
    [RequirePermission(Permissions.ContractsManage)]
    public async Task<ActionResult<ApiResponse<ContractDto>>> Create(
        [FromBody] CreateContractRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _contractService.CreateAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, ApiResponse<ContractDto>.Ok(created, "Tạo hợp đồng thành công."));
    }

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.ContractsManage)]
    public async Task<ActionResult<ApiResponse<ContractDto>>> Update(
        int id,
        [FromBody] UpdateContractRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _contractService.UpdateAsync(id, request, cancellationToken);
        return Ok(ApiResponse<ContractDto>.Ok(updated, "Cập nhật hợp đồng thành công."));
    }

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.ContractsManage)]
    public async Task<ActionResult<ApiResponse<object>>> Delete(int id, CancellationToken cancellationToken)
    {
        await _contractService.DeleteAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Xóa hợp đồng thành công."));
    }

    [HttpPost("{id:int}/upload")]
    [RequirePermission(Permissions.ContractsManage)]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<ActionResult<ApiResponse<ContractDto>>> UploadPdf(
        int id,
        IFormFile file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            throw new AppException("Vui lòng chọn file PDF để tải lên.");

        var ext = Path.GetExtension(file.FileName);
        if (!string.Equals(ext, ".pdf", StringComparison.OrdinalIgnoreCase))
            throw new AppException("Chỉ chấp nhận file định dạng PDF (.pdf).");

        var webRoot = _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot");
        var uploadDir = Path.Combine(webRoot, "uploads", "contracts");
        Directory.CreateDirectory(uploadDir);

        var fileName = $"contract_{id}_{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}.pdf";
        var filePath = Path.Combine(uploadDir, fileName);

        await using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream, cancellationToken);
        }

        var relativeUrl = $"/uploads/contracts/{fileName}";
        var updated = await _contractService.UpdateFileUrlAsync(id, relativeUrl, cancellationToken);
        return Ok(ApiResponse<ContractDto>.Ok(updated, "Tải lên file hợp đồng PDF thành công."));
    }
}

