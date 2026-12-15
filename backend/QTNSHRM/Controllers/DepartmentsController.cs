using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/departments")]
[Authorize]
public class DepartmentsController : ControllerBase
{
    private readonly IDepartmentService _departmentService;

    public DepartmentsController(IDepartmentService departmentService)
    {
        _departmentService = departmentService;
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

