using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/analytics")]
[Authorize]
public class AnalyticsController : ControllerBase
{
    private readonly IAnalyticsService _analyticsService;
    private readonly IExcelPdfService _excelPdfService;

    public AnalyticsController(IAnalyticsService analyticsService, IExcelPdfService excelPdfService)
    {
        _analyticsService = analyticsService;
        _excelPdfService = excelPdfService;
    }

    [HttpGet("dashboard")]
    [RequirePermission(Permissions.AnalyticsView)]
    public async Task<ActionResult<ApiResponse<HrAnalyticsDashboardDto>>> GetDashboard(
        [FromQuery] int? year = null,
        [FromQuery] int? month = null,
        [FromQuery] int? departmentId = null,
        [FromQuery] DateOnly? fromDate = null,
        [FromQuery] DateOnly? toDate = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _analyticsService.GetDashboardAsync(year, month, departmentId, fromDate, toDate, cancellationToken);
        return Ok(ApiResponse<HrAnalyticsDashboardDto>.Ok(data));
    }

    [HttpGet("dashboard/export")]
    [RequirePermission(Permissions.AnalyticsView)]
    public async Task<IActionResult> ExportDashboard(
        [FromQuery] string format = "excel",
        [FromQuery] int? year = null,
        [FromQuery] int? month = null,
        [FromQuery] int? departmentId = null,
        [FromQuery] DateOnly? fromDate = null,
        [FromQuery] DateOnly? toDate = null,
        CancellationToken cancellationToken = default)
    {
        var isPdf = string.Equals(format, "pdf", StringComparison.OrdinalIgnoreCase);
        var bytes = isPdf
            ? await _excelPdfService.ExportHrAnalyticsPdfAsync(year, month, departmentId, fromDate, toDate, cancellationToken)
            : await _excelPdfService.ExportHrAnalyticsExcelAsync(year, month, departmentId, fromDate, toDate, cancellationToken);
        var suffix = $"{DateTime.UtcNow:yyyyMMddHHmm}";
        return isPdf
            ? File(bytes, "application/pdf", $"HR_Analytics_{suffix}.pdf")
            : File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"HR_Analytics_{suffix}.xlsx");
    }
}
