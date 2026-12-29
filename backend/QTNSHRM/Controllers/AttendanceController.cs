using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/attendance")]
[Authorize]
public class AttendanceController : ControllerBase
{
    private readonly IAttendanceService _attendanceService;
    private readonly IExcelPdfService _excelPdfService;

    public AttendanceController(IAttendanceService attendanceService, IExcelPdfService excelPdfService)
    {
        _attendanceService = attendanceService;
        _excelPdfService = excelPdfService;
    }

    [HttpPost("check-in")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<AttendanceLogDto>>> CheckIn(
        [FromBody] CheckInRequest? request,
        CancellationToken cancellationToken)
    {
        var data = await _attendanceService.CheckInAsync(request ?? new CheckInRequest(), cancellationToken);
        return Ok(ApiResponse<AttendanceLogDto>.Ok(data, "Chấm công vào thành công."));
    }

    [HttpPost("check-out")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<AttendanceLogDto>>> CheckOut(
        [FromBody] CheckOutRequest? request,
        CancellationToken cancellationToken)
    {
        var data = await _attendanceService.CheckOutAsync(request ?? new CheckOutRequest(), cancellationToken);
        return Ok(ApiResponse<AttendanceLogDto>.Ok(data, "Chấm công ra thành công."));
    }

    [HttpGet("my-timesheet")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<MyTimesheetResponse>>> GetMyTimesheet(
        [FromQuery] int month = 0,
        [FromQuery] int year = 0,
        CancellationToken cancellationToken = default)
    {
        var data = await _attendanceService.GetMyTimesheetAsync(month, year, cancellationToken);
        return Ok(ApiResponse<MyTimesheetResponse>.Ok(data));
    }

    [HttpGet("summary")]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<ActionResult<ApiResponse<AttendanceSummaryResponse>>> GetSummary(
        [FromQuery] int month = 0,
        [FromQuery] int year = 0,
        [FromQuery] int? departmentId = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _attendanceService.GetSummaryAsync(month, year, departmentId, cancellationToken);
        return Ok(ApiResponse<AttendanceSummaryResponse>.Ok(data));
    }

    [HttpGet("day-detail")]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<ActionResult<ApiResponse<AttendanceDayDetailDto>>> GetDayDetail(
        [FromQuery] int employeeId,
        [FromQuery] DateOnly workDate,
        CancellationToken cancellationToken)
    {
        var data = await _attendanceService.GetDayDetailAsync(employeeId, workDate, cancellationToken);
        return Ok(ApiResponse<AttendanceDayDetailDto>.Ok(data));
    }

    [HttpGet("export")]
    [RequirePermission(Permissions.EmployeesView)]
    public async Task<IActionResult> ExportExcel(
        [FromQuery] int month = 0,
        [FromQuery] int year = 0,
        [FromQuery] int? departmentId = null,
        CancellationToken cancellationToken = default)
    {
        var bytes = await _excelPdfService.ExportAttendanceMatrixAsync(month, year, departmentId, cancellationToken);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"BangChamCong_{month:00}_{year}.xlsx");
    }

    [HttpPut("manual-log")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<AttendanceLogDto>>> UpsertManualLog(
        [FromBody] ManualAttendanceLogRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _attendanceService.UpsertManualLogAsync(request, cancellationToken);
        return Ok(ApiResponse<AttendanceLogDto>.Ok(updated, "Cập nhật bản ghi chấm công thành công."));
    }

    [HttpGet("current-ip")]
    public ActionResult<ApiResponse<object>> GetCurrentIp([FromServices] QTNSHRM.Provider.ICurrentUserProvider currentUser)
    {
        return Ok(ApiResponse<object>.Ok(new { ip = currentUser.IpAddress ?? "127.0.0.1" }));
    }

    [HttpGet("network-status")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<NetworkCheckDto>>> GetNetworkStatus(CancellationToken cancellationToken)
    {
        var data = await _attendanceService.GetNetworkStatusAsync(cancellationToken);
        return Ok(ApiResponse<NetworkCheckDto>.Ok(data));
    }

    [HttpGet("office-locations")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<OfficeLocationDto>>>> GetOfficeLocations(CancellationToken cancellationToken)
    {
        var data = await _attendanceService.GetOfficeLocationsAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<OfficeLocationDto>>.Ok(data));
    }

    [HttpPost("office-locations")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<OfficeLocationDto>>> CreateOfficeLocation(
        [FromBody] UpsertOfficeLocationRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _attendanceService.CreateOfficeLocationAsync(request, cancellationToken);
        return Ok(ApiResponse<OfficeLocationDto>.Ok(created, "Thêm cấu hình văn phòng / Wi-Fi thành công."));
    }

    [HttpPut("office-locations/{id:int}")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<OfficeLocationDto>>> UpdateOfficeLocation(
        int id,
        [FromBody] UpsertOfficeLocationRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _attendanceService.UpdateOfficeLocationAsync(id, request, cancellationToken);
        return Ok(ApiResponse<OfficeLocationDto>.Ok(updated, "Cập nhật cấu hình văn phòng / Wi-Fi thành công."));
    }

    [HttpDelete("office-locations/{id:int}")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<object>>> DeleteOfficeLocation(int id, CancellationToken cancellationToken)
    {
        await _attendanceService.DeleteOfficeLocationAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã xóa cấu hình văn phòng."));
    }

    [HttpGet("leave-balances/rollover-preview")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<LeaveRolloverPreviewDto>>> PreviewRollover(
        [FromQuery] int fromYear,
        [FromQuery] int toYear,
        [FromServices] ILeaveService leaveService,
        CancellationToken cancellationToken)
        => Ok(ApiResponse<LeaveRolloverPreviewDto>.Ok(await leaveService.PreviewRolloverAsync(fromYear, toYear, cancellationToken)));

    [HttpPost("leave-balances/rollover")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<LeaveRolloverResultDto>>> RolloverLeaveBalances(
        [FromQuery] int fromYear,
        [FromQuery] int toYear,
        [FromServices] ILeaveService leaveService,
        CancellationToken cancellationToken)
    {
        var result = await leaveService.RolloverLeaveBalancesAsync(fromYear, toYear, cancellationToken);
        return Ok(ApiResponse<LeaveRolloverResultDto>.Ok(result, $"Đã mở quỹ phép {toYear} cho {result.ProcessedEmployees} nhân viên và chuyển {result.TotalDaysCarriedOver:0.##} ngày phép tồn từ {fromYear}."));
    }

    [HttpGet("groups")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AttendanceGroupDto>>>> GetGroups(CancellationToken cancellationToken)
    {
        var data = await _attendanceService.GetAttendanceGroupsAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<AttendanceGroupDto>>.Ok(data));
    }

    [HttpGet("groups/{id:int}")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<AttendanceGroupDto>>> GetGroup(int id, CancellationToken cancellationToken)
    {
        var data = await _attendanceService.GetAttendanceGroupAsync(id, cancellationToken);
        return Ok(ApiResponse<AttendanceGroupDto>.Ok(data));
    }

    [HttpGet("groups/employee-candidates")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<object>>> GetGroupEmployeeCandidates(
        [FromServices] QTNSHRMDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var data = await dbContext.Employees
            .AsNoTracking()
            .Where(e => e.Status != "Resigned")
            .OrderBy(e => e.EmployeeCode)
            .Select(e => new
            {
                id = e.Id,
                employeeCode = e.EmployeeCode,
                fullName = e.FullName,
                departmentName = e.Department.DepartmentName
            })
            .ToListAsync(cancellationToken);
        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("my-group")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<AttendanceGroupDto?>>> GetMyGroup(CancellationToken cancellationToken)
    {
        var data = await _attendanceService.GetMyAttendanceGroupAsync(cancellationToken);
        return Ok(ApiResponse<AttendanceGroupDto?>.Ok(data));
    }

    [HttpPost("groups")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<AttendanceGroupDto>>> CreateGroup(
        [FromBody] UpsertAttendanceGroupRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _attendanceService.CreateAttendanceGroupAsync(request, cancellationToken);
        return Ok(ApiResponse<AttendanceGroupDto>.Ok(created, "Đã tạo nhóm chấm công."));
    }

    [HttpPut("groups/{id:int}")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<AttendanceGroupDto>>> UpdateGroup(
        int id,
        [FromBody] UpsertAttendanceGroupRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _attendanceService.UpdateAttendanceGroupAsync(id, request, cancellationToken);
        return Ok(ApiResponse<AttendanceGroupDto>.Ok(updated, "Đã cập nhật nhóm chấm công."));
    }

    [HttpDelete("groups/{id:int}")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<object>>> DeleteGroup(int id, CancellationToken cancellationToken)
    {
        await _attendanceService.DeleteAttendanceGroupAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã xóa nhóm chấm công."));
    }

    [HttpGet("anomalies")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AttendanceAnomalyDto>>>> GetAnomalies(
        [FromQuery] int month = 0,
        [FromQuery] int year = 0,
        [FromQuery] int? groupId = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _attendanceService.GetAttendanceAnomaliesAsync(month, year, groupId, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<AttendanceAnomalyDto>>.Ok(data));
    }
}
