using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;
using QTNSHRM.Provider;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/contracts")]
[Authorize]
public class ContractsController : ControllerBase
{
    private readonly IContractService _contractService;
    private readonly IWebHostEnvironment _env;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IEmployeeService _employeeService;

    public ContractsController(IContractService contractService, IWebHostEnvironment env, ICurrentUserProvider currentUser, IEmployeeService employeeService)
    {
        _contractService = contractService;
        _env = env;
        _currentUser = currentUser;
        _employeeService = employeeService;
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

    [HttpGet("export")]
    [RequirePermission(Permissions.ContractsView)]
    public async Task<IActionResult> Export(
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        [FromQuery] int? expiringDays = null,
        CancellationToken cancellationToken = default)
    {
        var data = expiringDays.HasValue
            ? await _contractService.GetExpiringAsync(expiringDays.Value, cancellationToken)
            : await _contractService.GetAllAsync(null, status, cancellationToken);
        var term = TextSearch.Normalize(search);
        var rows = data.Where(c => term.Length == 0
            || TextSearch.Normalize($"{c.ContractNumber} {c.EmployeeName} {c.EmployeeCode} {c.DepartmentName}").Contains(term));
        var bytes = ExcelTable.Build("HopDong", "DANH SÁCH HỢP ĐỒNG LAO ĐỘNG",
            ["Số hợp đồng", "Mã NV", "Họ tên", "Phòng ban", "Loại hợp đồng", "Ngày bắt đầu", "Ngày kết thúc", "Lương cơ bản", "Phụ cấp", "Trạng thái"],
            rows.Select(c => new object?[]
            {
                c.ContractNumber, c.EmployeeCode, c.EmployeeName, c.DepartmentName,
                c.ContractType switch { "Probation" => "Thử việc", "FixedTerm" => "Xác định thời hạn", "Indefinite" => "Không xác định thời hạn", _ => c.ContractType },
                c.StartDate, c.EndDate is null ? "Không xác định" : (object)c.EndDate.Value, c.BaseSalary, c.AllowanceAmount,
                c.Status switch
                {
                    "Expired" when c.HasSuccessor => "Đã gia hạn",
                    "Active" => "Đang hiệu lực", "Expired" => "Hết hạn", "Terminated" => "Đã chấm dứt", "Draft" => "Nháp", _ => c.Status
                }
            }));
        return File(bytes, ExcelTable.ContentType, "DanhSachHopDong.xlsx");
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

    [HttpGet("{id:int}/download")]
    public async Task<IActionResult> DownloadMyContract(int id, CancellationToken cancellationToken)
    {
        var contract = await _contractService.GetByIdAsync(id, cancellationToken);
        if (string.IsNullOrWhiteSpace(contract.FileUrl)) throw new NotFoundException("Hợp đồng chưa có tệp đính kèm.");
        if (contract.EmployeeId != _currentUser.EmployeeId)
        {
            if (!_currentUser.Permissions.Contains(Permissions.ContractsView, StringComparer.OrdinalIgnoreCase))
                throw new ForbiddenException("Bạn không có quyền tải hợp đồng này.");
            _ = await _employeeService.GetByIdAsync(contract.EmployeeId, cancellationToken); // enforce DataScope
        }
        string path;
        if (contract.FileUrl.StartsWith("/private/contracts/", StringComparison.OrdinalIgnoreCase))
        {
            var safeName = Path.GetFileName(contract.FileUrl);
            path = Path.GetFullPath(Path.Combine(_env.ContentRootPath, "App_Data", "contracts", contract.EmployeeId.ToString(), safeName));
            var privateRoot = Path.GetFullPath(Path.Combine(_env.ContentRootPath, "App_Data", "contracts")) + Path.DirectorySeparatorChar;
            if (!path.StartsWith(privateRoot, StringComparison.OrdinalIgnoreCase)) throw new ForbiddenException("Đường dẫn tệp không hợp lệ.");
        }
        else
        {
            var root = _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot");
            var relative = contract.FileUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
            path = Path.GetFullPath(Path.Combine(root, relative));
            var fullRoot = Path.GetFullPath(root) + Path.DirectorySeparatorChar;
            if (!path.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase)) throw new ForbiddenException("Đường dẫn tệp không hợp lệ.");
        }
        if (!System.IO.File.Exists(path))
            throw new NotFoundException("Không tìm thấy tệp hợp đồng.");
        return PhysicalFile(path, "application/pdf", Path.GetFileName(path));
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

    [HttpPost("{id:int}/renew")]
    [RequirePermission(Permissions.ContractsManage)]
    public async Task<ActionResult<ApiResponse<ContractDto>>> Renew(
        int id,
        [FromBody] RenewContractRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _contractService.RenewAsync(id, request, cancellationToken);
        return Ok(ApiResponse<ContractDto>.Ok(created, "Đã gia hạn hợp đồng."));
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
            throw new AppException("Vui lòng chọn tệp PDF để tải lên.");

        var ext = Path.GetExtension(file.FileName);
        if (!string.Equals(ext, ".pdf", StringComparison.OrdinalIgnoreCase))
            throw new AppException("Chỉ chấp nhận tệp định dạng PDF (.pdf).");

        var contract = await _contractService.GetByIdAsync(id, cancellationToken);
        var uploadDir = Path.Combine(_env.ContentRootPath, "App_Data", "contracts", contract.EmployeeId.ToString());
        Directory.CreateDirectory(uploadDir);

        var fileName = $"contract_{id}_{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}.pdf";
        var filePath = Path.Combine(uploadDir, fileName);

        await using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream, cancellationToken);
        }

        var relativeUrl = $"/private/contracts/{contract.EmployeeId}/{fileName}";
        var updated = await _contractService.UpdateFileUrlAsync(id, relativeUrl, cancellationToken);
        return Ok(ApiResponse<ContractDto>.Ok(updated, "Tải lên tệp hợp đồng PDF thành công."));
    }
}
