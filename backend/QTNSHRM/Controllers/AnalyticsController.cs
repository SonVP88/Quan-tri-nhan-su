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

    public AnalyticsController(IAnalyticsService analyticsService)
    {
        _analyticsService = analyticsService;
    }

    [HttpGet("dashboard")]
    [RequirePermission(Permissions.AnalyticsView)]
    public async Task<ActionResult<ApiResponse<HrAnalyticsDashboardDto>>> GetDashboard(
        [FromQuery] int? year = null,
        [FromQuery] int? month = null,
        [FromQuery] int? departmentId = null,
        CancellationToken cancellationToken = default)
    {
        var data = await _analyticsService.GetDashboardAsync(year, month, departmentId, cancellationToken);
        return Ok(ApiResponse<HrAnalyticsDashboardDto>.Ok(data));
    }
}
