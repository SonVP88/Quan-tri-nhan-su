using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/attendance-periods")]
[Authorize]
public class AttendancePeriodsController : ControllerBase
{
    private readonly IAttendancePeriodService _service;

    public AttendancePeriodsController(IAttendancePeriodService service)
    {
        _service = service;
    }

    [HttpGet("{year:int}/{month:int}")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<AttendancePeriodSummaryDto>>> GetPeriod(int year, int month, CancellationToken ct)
        => Ok(ApiResponse<AttendancePeriodSummaryDto>.Ok(await _service.GetPeriodAsync(year, month, ct)));

    [HttpPost("{year:int}/{month:int}/open-confirm")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<AttendancePeriodSummaryDto>>> OpenConfirm(
        int year,
        int month,
        [FromBody] OpenAttendanceConfirmRequest? request,
        CancellationToken ct)
        => Ok(ApiResponse<AttendancePeriodSummaryDto>.Ok(
            await _service.OpenConfirmAsync(year, month, request, ct),
            "Đã mở đối soát bảng công cho toàn bộ nhân viên."));

    [HttpPost("{year:int}/{month:int}/my-confirm")]
    [RequirePermission(Permissions.AttendanceView)]
    public async Task<ActionResult<ApiResponse<AttendancePeriodSummaryDto>>> SubmitMyConfirm(
        int year,
        int month,
        [FromBody] MyAttendanceConfirmRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<AttendancePeriodSummaryDto>.Ok(
            await _service.SubmitMyConfirmAsync(year, month, request, ct),
            request.Confirmed ? "Đã xác nhận bảng công." : "Đã gửi báo cáo sai lệch bảng công."));

    [HttpPost("{year:int}/{month:int}/lock")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<AttendancePeriodSummaryDto>>> LockPeriod(int year, int month, CancellationToken ct)
        => Ok(ApiResponse<AttendancePeriodSummaryDto>.Ok(
            await _service.LockPeriodAsync(year, month, ct),
            $"Đã chốt khóa bảng công tháng {month:00}/{year}."));

    [HttpPost("{year:int}/{month:int}/unlock")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<AttendancePeriodSummaryDto>>> UnlockPeriod(
        int year,
        int month,
        [FromBody] UnlockAttendancePeriodRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<AttendancePeriodSummaryDto>.Ok(
            await _service.UnlockPeriodAsync(year, month, request, ct),
            $"Đã mở khóa bảng công tháng {month:00}/{year}."));
}
