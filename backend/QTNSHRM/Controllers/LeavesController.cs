using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Provider;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/leaves")]
[Authorize]
public class LeavesController : ControllerBase
{
    private readonly ILeaveService _leaveService;
    private readonly ICurrentUserProvider _currentUser;

    public LeavesController(ILeaveService leaveService, ICurrentUserProvider currentUser)
    {
        _leaveService = leaveService;
        _currentUser = currentUser;
    }

    [HttpGet("types")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<LeaveTypeDto>>>> GetTypes(CancellationToken cancellationToken)
    {
        var data = await _leaveService.GetLeaveTypesAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<LeaveTypeDto>>.Ok(data));
    }

    [HttpPost("types")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<LeaveTypeDto>>> CreateType(
        [FromBody] CreateLeaveTypeRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _leaveService.CreateLeaveTypeAsync(request, cancellationToken);
        return Ok(ApiResponse<LeaveTypeDto>.Ok(created, "Tạo loại phép thành công."));
    }

    [HttpPut("types/{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<LeaveTypeDto>>> UpdateType(
        int id,
        [FromBody] UpdateLeaveTypeRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _leaveService.UpdateLeaveTypeAsync(id, request, cancellationToken);
        return Ok(ApiResponse<LeaveTypeDto>.Ok(updated, "Cập nhật loại phép thành công."));
    }

    [HttpGet("balances")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<LeaveBalanceDto>>>> GetBalances(
        [FromQuery] int? employeeId = null,
        [FromQuery] int? year = null,
        [FromQuery] bool all = false,
        CancellationToken cancellationToken = default)
    {
        // Employees without EmployeesView can only query their own balance
        if ((all || (employeeId.HasValue && employeeId != _currentUser.EmployeeId)) &&
            !_currentUser.Permissions.Contains(Permissions.EmployeesView) &&
            _currentUser.Role != "SuperAdmin")
        {
            throw new ForbiddenException("Bạn chỉ có thể xem quỹ phép của chính mình.");
        }

        var data = await _leaveService.GetBalancesAsync(employeeId, year, all, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<LeaveBalanceDto>>.Ok(data));
    }

    [HttpPut("balances")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<LeaveBalanceDto>>> AdjustBalance(
        [FromBody] AdjustLeaveBalanceRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _leaveService.AdjustBalanceAsync(request, cancellationToken);
        return Ok(ApiResponse<LeaveBalanceDto>.Ok(updated, "Cập nhật quỹ phép thành công."));
    }

    [HttpPost("validate-balance")]
    public async Task<ActionResult<ApiResponse<ValidateLeaveBalanceResponse>>> ValidateBalance(
        [FromBody] ValidateLeaveBalanceRequest request,
        CancellationToken cancellationToken)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var result = await _leaveService.ValidateBalanceAsync(empId, request.LeaveTypeId, request.RequestedDays, request.Year, cancellationToken);
        if (!result.IsValid)
        {
            return BadRequest(ApiResponse<ValidateLeaveBalanceResponse>.Fail(result.Message, result));
        }

        return Ok(ApiResponse<ValidateLeaveBalanceResponse>.Ok(result, result.Message));
    }

    [HttpGet("policies")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<LeavePolicyDto>>>> GetPolicies(CancellationToken cancellationToken)
    {
        var data = await _leaveService.GetPoliciesAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<LeavePolicyDto>>.Ok(data));
    }

    [HttpPost("policies")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<LeavePolicyDto>>> CreatePolicy(
        [FromBody] UpsertLeavePolicyRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _leaveService.UpsertPolicyAsync(null, request, cancellationToken);
        return Ok(ApiResponse<LeavePolicyDto>.Ok(created, "Tạo chính sách phép thành công."));
    }

    [HttpPut("policies/{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<LeavePolicyDto>>> UpdatePolicy(
        int id,
        [FromBody] UpsertLeavePolicyRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _leaveService.UpsertPolicyAsync(id, request, cancellationToken);
        return Ok(ApiResponse<LeavePolicyDto>.Ok(updated, "Cập nhật chính sách phép thành công."));
    }

    [HttpDelete("policies/{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<object>>> DeletePolicy(int id, CancellationToken cancellationToken)
    {
        await _leaveService.DeletePolicyAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã xóa chính sách phép."));
    }

    [HttpGet("ledger")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<LeaveLedgerDto>>>> GetLedger(
        [FromQuery] int? employeeId = null,
        [FromQuery] int? year = null,
        [FromQuery] int? leaveTypeId = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _leaveService.GetLedgerAsync(employeeId, year, leaveTypeId, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<LeaveLedgerDto>>.Ok(data));
    }

    [HttpGet("calendar")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<LeaveCalendarItemDto>>>> GetCalendar(
        [FromQuery] int month, [FromQuery] int year, CancellationToken cancellationToken)
        => Ok(ApiResponse<IReadOnlyList<LeaveCalendarItemDto>>.Ok(await _leaveService.GetCalendarAsync(month, year, cancellationToken)));

    [HttpGet("holidays")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<HolidayCalendarItemDto>>>> GetHolidays(
        [FromQuery] int? year = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _leaveService.GetHolidaysAsync(year, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<HolidayCalendarItemDto>>.Ok(data));
    }

    [HttpPost("holidays")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<HolidayCalendarItemDto>>>> UpsertHoliday(
        [FromBody] HolidayCalendarItemDto request,
        CancellationToken cancellationToken)
    {
        var data = await _leaveService.UpsertHolidayAsync(request, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<HolidayCalendarItemDto>>.Ok(data, "Cập nhật lịch nghỉ lễ thành công."));
    }

    [HttpDelete("holidays/{date}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<HolidayCalendarItemDto>>>> DeleteHoliday(
        string date,
        CancellationToken cancellationToken)
    {
        var data = await _leaveService.DeleteHolidayAsync(date, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<HolidayCalendarItemDto>>.Ok(data, "Đã xóa ngày nghỉ lễ."));
    }
}

