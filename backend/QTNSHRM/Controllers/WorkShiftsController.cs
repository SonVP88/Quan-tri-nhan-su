using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;

namespace QTNSHRM.Controllers;

public record WorkShiftDto(
    int Id,
    string ShiftCode,
    string ShiftName,
    string StartTime,
    string EndTime,
    string? BreakStartTime,
    string? BreakEndTime,
    decimal WorkingHours,
    int GraceMinutes,
    bool IsFlexible,
    bool IsActive
);

public record SaveWorkShiftRequest(
    string ShiftCode,
    string ShiftName,
    string StartTime,
    string EndTime,
    string? BreakStartTime,
    string? BreakEndTime,
    decimal WorkingHours,
    int GraceMinutes,
    bool IsFlexible,
    bool IsActive = true
);

[ApiController]
[Route("api/workshifts")]
[Authorize]
public class WorkShiftsController : ControllerBase
{
    private readonly QTNSHRMDbContext _dbContext;

    public WorkShiftsController(QTNSHRMDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    [HttpGet]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<WorkShiftDto>>>> GetAll(CancellationToken cancellationToken)
    {
        var list = await _dbContext.WorkShifts
            .AsNoTracking()
            .OrderBy(w => w.Id)
            .ToListAsync(cancellationToken);

        var dtos = list.Select(MapDto).ToList();
        return Ok(ApiResponse<IReadOnlyList<WorkShiftDto>>.Ok(dtos));
    }

    [HttpPost]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<WorkShiftDto>>> Create(
        [FromBody] SaveWorkShiftRequest request,
        CancellationToken cancellationToken)
    {
        var code = request.ShiftCode.Trim().ToUpperInvariant();
        if (await _dbContext.WorkShifts.AnyAsync(w => w.ShiftCode == code, cancellationToken))
            throw new AppException($"Mã ca '{code}' đã tồn tại.", 409);

        var entity = new WorkShift
        {
            ShiftCode = code,
            ShiftName = request.ShiftName.Trim(),
            StartTime = TimeOnly.Parse(request.StartTime),
            EndTime = TimeOnly.Parse(request.EndTime),
            BreakStartTime = string.IsNullOrWhiteSpace(request.BreakStartTime) ? null : TimeOnly.Parse(request.BreakStartTime),
            BreakEndTime = string.IsNullOrWhiteSpace(request.BreakEndTime) ? null : TimeOnly.Parse(request.BreakEndTime),
            WorkingHours = request.WorkingHours,
            GraceMinutes = request.GraceMinutes,
            IsFlexible = request.IsFlexible,
            IsActive = request.IsActive,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.WorkShifts.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        return Ok(ApiResponse<WorkShiftDto>.Ok(MapDto(entity), "Thêm ca làm việc thành công."));
    }

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.AttendanceManage)]
    public async Task<ActionResult<ApiResponse<WorkShiftDto>>> Update(
        int id,
        [FromBody] SaveWorkShiftRequest request,
        CancellationToken cancellationToken)
    {
        var entity = await _dbContext.WorkShifts.FirstOrDefaultAsync(w => w.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy ca làm việc Id = {id}.");

        entity.ShiftName = request.ShiftName.Trim();
        entity.StartTime = TimeOnly.Parse(request.StartTime);
        entity.EndTime = TimeOnly.Parse(request.EndTime);
        entity.BreakStartTime = string.IsNullOrWhiteSpace(request.BreakStartTime) ? null : TimeOnly.Parse(request.BreakStartTime);
        entity.BreakEndTime = string.IsNullOrWhiteSpace(request.BreakEndTime) ? null : TimeOnly.Parse(request.BreakEndTime);
        entity.WorkingHours = request.WorkingHours;
        entity.GraceMinutes = request.GraceMinutes;
        entity.IsFlexible = request.IsFlexible;
        entity.IsActive = request.IsActive;
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return Ok(ApiResponse<WorkShiftDto>.Ok(MapDto(entity), "Cập nhật ca làm việc thành công."));
    }

    private static WorkShiftDto MapDto(WorkShift w) => new(
        w.Id, w.ShiftCode, w.ShiftName,
        w.StartTime.ToString("HH:mm"), w.EndTime.ToString("HH:mm"),
        w.BreakStartTime?.ToString("HH:mm"), w.BreakEndTime?.ToString("HH:mm"),
        w.WorkingHours, w.GraceMinutes, w.IsFlexible, w.IsActive
    );
}

