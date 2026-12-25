using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Authorize]
public class LeaveTypesController : ControllerBase
{
    private readonly ILeaveConfigService _service;

    public LeaveTypesController(ILeaveConfigService service)
    {
        _service = service;
    }

    [HttpGet("api/admin/leave-types")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<IActionResult> GetAllAdmin(CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.GetAllConfigsAsync(ct)));

    [HttpPost("api/admin/leave-types")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<IActionResult> Create([FromBody] UpsertLeaveTypeConfigRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.CreateConfigAsync(req, ct)));

    [HttpPut("api/admin/leave-types/{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<IActionResult> Update(int id, [FromBody] UpsertLeaveTypeConfigRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.UpdateConfigAsync(id, req, ct)));

    [HttpPatch("api/admin/leave-types/{id:int}/toggle")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<IActionResult> Toggle(int id, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.ToggleConfigAsync(id, ct)));

    [HttpGet("api/leave-types/available")]
    public async Task<IActionResult> GetAvailable([FromQuery] DateOnly? date, CancellationToken ct)
    {
        var targetDate = date ?? DateOnly.FromDateTime(VietnamTimeHelper.Now());
        return Ok(ApiResponse<object>.Ok(await _service.GetAvailableForEmployeeAsync(targetDate, ct)));
    }

    [HttpPost("api/leave-types/calculate-duration")]
    public async Task<IActionResult> CalculateDuration([FromBody] CalculateLeaveDurationRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.CalculateDurationAsync(req, ct)));
}

