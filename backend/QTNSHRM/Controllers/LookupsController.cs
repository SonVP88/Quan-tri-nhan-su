using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/lookups")]
[Authorize]
public class LookupsController : ControllerBase
{
    private readonly QTNSHRMDbContext _dbContext;

    public LookupsController(QTNSHRMDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    [HttpGet("positions")]
    public async Task<ActionResult<ApiResponse<object>>> GetPositions(CancellationToken cancellationToken)
    {
        var items = await _dbContext.Positions
            .AsNoTracking()
            .Where(p => p.IsActive)
            .OrderByDescending(p => p.JobLevel)
            .Select(p => new { p.Id, p.PositionCode, p.PositionName, p.DepartmentId, p.JobLevel })
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<object>.Ok(items));
    }

    [HttpGet("workshifts")]
    public async Task<ActionResult<ApiResponse<object>>> GetWorkShifts(CancellationToken cancellationToken)
    {
        var items = await _dbContext.WorkShifts
            .AsNoTracking()
            .Where(w => w.IsActive)
            .Select(w => new { w.Id, w.ShiftCode, w.ShiftName, w.StartTime, w.EndTime, w.WorkingHours })
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<object>.Ok(items));
    }

    [HttpGet("roles")]
    public async Task<ActionResult<ApiResponse<object>>> GetRoles(CancellationToken cancellationToken)
    {
        var items = await _dbContext.Roles
            .AsNoTracking()
            .Where(r => r.IsActive && (r.RoleCode == "Employee" || !UserAccessResolver.NotAssignable.Contains(r.RoleCode)))
            .OrderBy(r => r.Id)
            .Select(r => new { r.Id, r.RoleCode, r.RoleName })
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<object>.Ok(items));
    }
}
