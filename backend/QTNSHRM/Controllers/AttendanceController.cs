using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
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
        return Ok(ApiResponse<AttendanceLogDto>.Ok(data, "Check-in thành công."));
    }

    [HttpPost("check-out")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<AttendanceLogDto>>> CheckOut(
        [FromBody] CheckOutRequest? request,
        CancellationToken cancellationToken)
    {
        var data = await _attendanceService.CheckOutAsync(request ?? new CheckOutRequest(), cancellationToken);
        return Ok(ApiResponse<AttendanceLogDto>.Ok(data, "Check-out thành công."));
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
        return Ok(ApiResponse<AttendanceLogDto>.Ok(updated, "Cập nhật log công thành công."));
    }
}

