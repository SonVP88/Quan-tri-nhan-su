using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using System.Text.Json;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

public record SystemSettingsDto(
    int DefaultShiftId,
    string ShiftStartTime,
    string ShiftEndTime,
    int GraceMinutes,
    decimal BhxhEmployeeRate,
    decimal BhytEmployeeRate,
    decimal BhtnEmployeeRate,
    decimal SocialHealthInsuranceCap,
    decimal UnemploymentInsuranceCap,
    decimal PersonalDeduction,
    decimal DependentDeduction,
    decimal OtWeekdayMultiplier,
    decimal OtWeekendMultiplier,
    decimal OtHolidayMultiplier,
    int LeaveTwoTierDaysThreshold = 2,
    decimal Tier1AmountLimit = 5000000m,
    decimal Tier2AmountLimit = 20000000m,
    decimal BusinessTripAmountThreshold = 5000000m,
    int BusinessTripDaysThreshold = 3
);

public record RolePermissionsDto(
    string RoleCode,
    string RoleName,
    IReadOnlyList<string> Permissions
);

public record UpdateRolePermissionsRequest(IReadOnlyList<string> Permissions);

[ApiController]
[Route("api/system")]
[Authorize]
public class SystemController : ControllerBase
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly PayrollSettings _payrollSettings;
    private readonly ApprovalSettings _approvalSettings;
    private readonly IAccountRoleService _accountRoles;

    public SystemController(
        QTNSHRMDbContext dbContext,
        IOptions<PayrollSettings> payrollSettings,
        IOptions<ApprovalSettings> approvalSettings,
        IAccountRoleService accountRoles)
    {
        _dbContext = dbContext;
        _payrollSettings = payrollSettings.Value;
        _approvalSettings = approvalSettings.Value;
        _accountRoles = accountRoles;
    }

    [HttpGet("roles")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<RolePermissionsDto>>>> GetRoles(CancellationToken cancellationToken)
    {
        var roles = await _dbContext.Roles.AsNoTracking().OrderBy(r => r.Id).ToListAsync(cancellationToken);
        var result = roles.Select(r => new RolePermissionsDto(
            r.RoleCode,
            r.RoleName,
            Permissions.Resolve(r.RoleCode, r.PermissionsJson)
        )).ToList();

        return Ok(ApiResponse<IReadOnlyList<RolePermissionsDto>>.Ok(result));
    }

    [HttpPut("roles/{roleCode}/permissions")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<RolePermissionsDto>>> UpdateRolePermissions(
        string roleCode,
        [FromBody] UpdateRolePermissionsRequest request,
        CancellationToken cancellationToken = default)
    {
        var role = await _dbContext.Roles.FirstOrDefaultAsync(r => r.RoleCode == roleCode, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy vai trò '{roleCode}'.");
        if (string.Equals(role.RoleCode, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Không được phép chỉnh sửa vai trò Quản trị viên cao nhất.");

        await _accountRoles.EnsureCanChangeRoleAsync(role, request.Permissions, null, cancellationToken);
        role.PermissionsJson = JsonSerializer.Serialize(request.Permissions.Distinct());
        role.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);
        Permissions.SetRolePermissions(role.RoleCode, request.Permissions);

        return Ok(ApiResponse<RolePermissionsDto>.Ok(
            new RolePermissionsDto(role.RoleCode, role.RoleName, Permissions.Resolve(role.RoleCode, role.PermissionsJson)),
            $"Đã cập nhật ma trận phân quyền cho vai trò {role.RoleCode}."));
    }

    [HttpGet("settings")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<SystemSettingsDto>>> GetSettings(CancellationToken cancellationToken)
    {
        var shift = await _dbContext.WorkShifts.FirstOrDefaultAsync(w => w.IsActive, cancellationToken);
        var dto = new SystemSettingsDto(
            DefaultShiftId: shift?.Id ?? 1,
            ShiftStartTime: shift?.StartTime.ToString("HH:mm") ?? "08:30",
            ShiftEndTime: shift?.EndTime.ToString("HH:mm") ?? "17:30",
            GraceMinutes: shift?.GraceMinutes ?? 15,
            BhxhEmployeeRate: _payrollSettings.BhxhEmployeeRate,
            BhytEmployeeRate: _payrollSettings.BhytEmployeeRate,
            BhtnEmployeeRate: _payrollSettings.BhtnEmployeeRate,
            SocialHealthInsuranceCap: _payrollSettings.SocialHealthInsuranceCap,
            UnemploymentInsuranceCap: _payrollSettings.UnemploymentInsuranceCap,
            PersonalDeduction: _payrollSettings.PersonalDeduction,
            DependentDeduction: _payrollSettings.DependentDeduction,
            OtWeekdayMultiplier: _payrollSettings.OtWeekdayMultiplier,
            OtWeekendMultiplier: _payrollSettings.OtWeekendMultiplier,
            OtHolidayMultiplier: _payrollSettings.OtHolidayMultiplier,
            LeaveTwoTierDaysThreshold: _approvalSettings.LeaveTwoTierDaysThreshold,
            Tier1AmountLimit: _approvalSettings.Tier1AmountLimit,
            Tier2AmountLimit: _approvalSettings.Tier2AmountLimit,
            BusinessTripAmountThreshold: _approvalSettings.BusinessTripAmountThreshold,
            BusinessTripDaysThreshold: _approvalSettings.BusinessTripDaysThreshold
        );

        return Ok(ApiResponse<SystemSettingsDto>.Ok(dto));
    }

    [HttpPut("settings")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<SystemSettingsDto>>> UpdateSettings(
        [FromBody] SystemSettingsDto request,
        CancellationToken cancellationToken)
    {
        var shift = await _dbContext.WorkShifts.FirstOrDefaultAsync(w => w.Id == request.DefaultShiftId, cancellationToken);
        if (shift is not null)
        {
            if (TimeOnly.TryParse(request.ShiftStartTime, out var start)) shift.StartTime = start;
            if (TimeOnly.TryParse(request.ShiftEndTime, out var end)) shift.EndTime = end;
            shift.GraceMinutes = Math.Clamp(request.GraceMinutes, 0, 120);
            shift.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        _payrollSettings.BhxhEmployeeRate = request.BhxhEmployeeRate;
        _payrollSettings.BhytEmployeeRate = request.BhytEmployeeRate;
        _payrollSettings.BhtnEmployeeRate = request.BhtnEmployeeRate;
        _payrollSettings.SocialHealthInsuranceCap = request.SocialHealthInsuranceCap;
        _payrollSettings.UnemploymentInsuranceCap = request.UnemploymentInsuranceCap;
        _payrollSettings.PersonalDeduction = request.PersonalDeduction;
        _payrollSettings.DependentDeduction = request.DependentDeduction;
        _payrollSettings.OtWeekdayMultiplier = request.OtWeekdayMultiplier;
        _payrollSettings.OtWeekendMultiplier = request.OtWeekendMultiplier;
        _payrollSettings.OtHolidayMultiplier = request.OtHolidayMultiplier;

        _approvalSettings.LeaveTwoTierDaysThreshold = Math.Max(1, request.LeaveTwoTierDaysThreshold);
        _approvalSettings.Tier1AmountLimit = Math.Max(0m, request.Tier1AmountLimit);
        _approvalSettings.Tier2AmountLimit = Math.Max(_approvalSettings.Tier1AmountLimit, request.Tier2AmountLimit);
        _approvalSettings.BusinessTripAmountThreshold = Math.Max(0m, request.BusinessTripAmountThreshold);
        _approvalSettings.BusinessTripDaysThreshold = Math.Max(1, request.BusinessTripDaysThreshold);

        return Ok(ApiResponse<SystemSettingsDto>.Ok(request, "Cập nhật cấu hình hệ thống thành công."));
    }

    [HttpGet("audit-logs")]
    [RequirePermission(Permissions.SystemAuditView)]
    public async Task<ActionResult<ApiResponse<object>>> GetAuditLogs(
        [FromQuery] string? entityName = null,
        [FromQuery] string? action = null,
        [FromQuery] string? userEmail = null,
        [FromQuery] DateOnly? fromDate = null,
        [FromQuery] DateOnly? toDate = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _dbContext.AuditLogs
            .AsNoTracking()
            .Include(a => a.User)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(entityName))
            query = query.Where(a => a.EntityName == entityName.Trim());

        if (!string.IsNullOrWhiteSpace(action))
            query = query.Where(a => a.Action == action.Trim());

        if (!string.IsNullOrWhiteSpace(userEmail))
        {
            var term = userEmail.Trim().ToLower();
            query = query.Where(a => a.User != null && a.User.Email.ToLower().Contains(term));
        }

        if (fromDate.HasValue)
        {
            var fromDt = fromDate.Value.ToDateTime(TimeOnly.MinValue);
            query = query.Where(a => a.CreatedAt >= fromDt);
        }

        if (toDate.HasValue)
        {
            var toDt = toDate.Value.ToDateTime(TimeOnly.MaxValue);
            query = query.Where(a => a.CreatedAt <= toDt);
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(a => a.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new
            {
                a.Id,
                UserEmail = a.User != null ? a.User.Email : "Hệ thống",
                a.Action,
                a.EntityName,
                a.EntityId,
                a.OldValues,
                a.NewValues,
                a.IpAddress,
                a.CreatedAt
            })
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<object>.Ok(new { items, page, pageSize, totalCount }));
    }
}
