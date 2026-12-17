using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/departments")]
[Authorize]
public class DepartmentsController : ControllerBase
{
    private readonly IDepartmentService _departmentService;
    private readonly QTNSHRMDbContext _dbContext;

    public DepartmentsController(IDepartmentService departmentService, QTNSHRMDbContext dbContext)
    {
        _departmentService = departmentService;
        _dbContext = dbContext;
    }

    [HttpGet]
    [RequirePermission(Permissions.OrgChartView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<DepartmentDto>>>> GetAll(CancellationToken cancellationToken)
    {
        var data = await _departmentService.GetAllAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<DepartmentDto>>.Ok(data));
    }

    [HttpGet("tree")]
    [RequirePermission(Permissions.OrgChartView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<DepartmentTreeDto>>>> GetTree(CancellationToken cancellationToken)
    {
        var data = await _departmentService.GetTreeAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<DepartmentTreeDto>>.Ok(data));
    }

    [HttpGet("{id:int}")]
    [RequirePermission(Permissions.OrgChartView)]
    public async Task<ActionResult<ApiResponse<DepartmentDto>>> GetById(int id, CancellationToken cancellationToken)
    {
        var data = await _departmentService.GetByIdAsync(id, cancellationToken);
        return Ok(ApiResponse<DepartmentDto>.Ok(data));
    }

    [HttpGet("{id:int}/members")]
    [RequirePermission(Permissions.OrgChartView)]
    public async Task<ActionResult<ApiResponse<object>>> GetMembers(int id, CancellationToken cancellationToken)
    {
        var items = await _dbContext.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .Include(e => e.Position)
            .Include(e => e.User)
            .Where(e => e.DepartmentId == id && e.Status != "Resigned")
            .OrderBy(e => e.EmployeeCode)
            .Select(e => new
            {
                e.Id,
                UserId = e.User != null ? (int?)e.User.Id : null,
                e.EmployeeCode,
                e.FullName,
                e.Email,
                e.PhoneNumber,
                e.AvatarUrl,
                e.DepartmentId,
                DepartmentName = e.Department.DepartmentName,
                e.PositionId,
                PositionName = e.Position.PositionName,
                e.Status
            })
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<object>.Ok(items));
    }

    [HttpPost]
    [RequirePermission(Permissions.OrgChartManage)]
    public async Task<ActionResult<ApiResponse<DepartmentDto>>> Create(
        [FromBody] CreateDepartmentRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _departmentService.CreateAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, ApiResponse<DepartmentDto>.Ok(created, "Tạo phòng ban thành công."));
    }

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.OrgChartManage)]
    public async Task<ActionResult<ApiResponse<DepartmentDto>>> Update(
        int id,
        [FromBody] UpdateDepartmentRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _departmentService.UpdateAsync(id, request, cancellationToken);
        return Ok(ApiResponse<DepartmentDto>.Ok(updated, "Cập nhật phòng ban thành công."));
    }

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.OrgChartManage)]
    public async Task<ActionResult<ApiResponse<object>>> Delete(int id, CancellationToken cancellationToken)
    {
        await _departmentService.DeleteAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Xóa phòng ban thành công."));
    }
}

