using System.Net;
using System.Net.Mail;
using System.Text.Json;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/admin/settings")]
[Authorize]
public class AdminSettingsController : ControllerBase
{
    private readonly ISystemSettingService _settingService;
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IAccountRoleService _accountRoles;

    public AdminSettingsController(
        ISystemSettingService settingService,
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        IAccountRoleService accountRoles)
    {
        _settingService = settingService;
        _dbContext = dbContext;
        _currentUser = currentUser;
        _accountRoles = accountRoles;
    }

    [HttpGet]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<SystemSettingItemDto>>>> GetAll(CancellationToken cancellationToken)
    {
        var data = await _settingService.GetAllMaskedAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<SystemSettingItemDto>>.Ok(data));
    }

    [HttpGet("public")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<PublicSystemSettingsDto>>> GetPublic(CancellationToken cancellationToken)
    {
        var data = await _settingService.GetPublicAsync(cancellationToken);
        return Ok(ApiResponse<PublicSystemSettingsDto>.Ok(data));
    }

    [HttpPut("{key}")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<SystemSettingItemDto>>> Update(
        string key,
        [FromBody] JsonElement value,
        CancellationToken cancellationToken)
    {
        var updated = await _settingService.UpdateAsync(key, value, _currentUser.UserId, cancellationToken);
        return Ok(ApiResponse<SystemSettingItemDto>.Ok(updated, $"Đã cập nhật cấu hình '{key}' thành công."));
    }

    [HttpPost("test-smtp")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<object>>> TestSmtp(
        [FromBody] TestSmtpRequest request,
        [FromServices] IValidator<TestSmtpRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowAsync(request, cancellationToken);
        var smtp = await _settingService.GetSmtpDecryptedAsync(cancellationToken);

        if (string.IsNullOrWhiteSpace(smtp.Host) || string.IsNullOrWhiteSpace(smtp.FromEmail))
            throw new AppException("Vui lòng nhập đầy đủ máy chủ và email người gửi trước khi kiểm tra SMTP.");

        using var client = new SmtpClient(smtp.Host, smtp.Port)
        {
            EnableSsl = smtp.EnableSsl,
            Credentials = new NetworkCredential(smtp.Username, smtp.Password)
        };

        using var message = new MailMessage
        {
            From = new MailAddress(smtp.FromEmail, smtp.FromName),
            Subject = "[QTNSHRM] Email kiểm tra kết nối SMTP",
            Body = "<p>Cấu hình SMTP của hệ thống <b>QTNSHRM</b> hoạt động bình thường.</p>",
            IsBodyHtml = true
        };
        message.To.Add(request.ToEmail.Trim());

        await client.SendMailAsync(message, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, $"Đã gửi email kiểm tra tới {request.ToEmail}."));
    }

    [HttpGet("roles")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AdminRoleDto>>>> GetRoles(CancellationToken cancellationToken)
    {
        var roles = await _dbContext.Roles.AsNoTracking().OrderBy(r => r.Id).ToListAsync(cancellationToken);
        var result = roles.Select(MapRoleDto).ToList();
        return Ok(ApiResponse<IReadOnlyList<AdminRoleDto>>.Ok(result));
    }

    [HttpPost("roles")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<AdminRoleDto>>> CreateRole(
        [FromBody] UpsertRoleRequest request,
        [FromServices] IValidator<UpsertRoleRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowAsync(request, cancellationToken);
        var code = request.RoleCode.Trim();
        if (string.Equals(code, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Không thể tạo trùng vai trò Quản trị viên cao nhất.");

        if (await _dbContext.Roles.AnyAsync(r => r.RoleCode == code, cancellationToken))
            throw new AppException($"Mã vai trò '{code}' đã tồn tại.", 409);

        var entity = new Role
        {
            RoleCode = code,
            RoleName = request.RoleName.Trim(),
            Description = request.Description?.Trim(),
            PermissionsJson = JsonSerializer.Serialize(request.Permissions.Distinct()),
            DataScope = request.DataScope,
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };
        _dbContext.Roles.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
        Permissions.SetRolePermissions(entity.RoleCode, request.Permissions);

        return Ok(ApiResponse<AdminRoleDto>.Ok(MapRoleDto(entity), "Tạo vai trò mới thành công."));
    }

    [HttpPut("roles/{id:int}")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<AdminRoleDto>>> UpdateRole(
        int id,
        [FromBody] UpsertRoleRequest request,
        [FromServices] IValidator<UpsertRoleRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowAsync(request, cancellationToken);
        var entity = await _dbContext.Roles.FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy vai trò mã {id}.");

        if (string.Equals(entity.RoleCode, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Không được phép chỉnh sửa hoặc xóa vai trò Quản trị viên cao nhất.");

        entity.RoleName = request.RoleName.Trim();
        entity.Description = request.Description?.Trim();
        await _accountRoles.EnsureCanChangeRoleAsync(entity, request.Permissions, request.DataScope, cancellationToken);
        entity.PermissionsJson = JsonSerializer.Serialize(request.Permissions.Distinct());
        entity.DataScope = request.DataScope;
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        Permissions.SetRolePermissions(entity.RoleCode, request.Permissions);

        return Ok(ApiResponse<AdminRoleDto>.Ok(MapRoleDto(entity), $"Đã cập nhật vai trò '{entity.RoleCode}'."));
    }

    private static AdminRoleDto MapRoleDto(Role r)
    {
        var perms = Permissions.Resolve(r.RoleCode, r.PermissionsJson);

        return new AdminRoleDto(r.Id, r.RoleCode, r.RoleName, r.Description, perms, r.DataScope, r.IsActive);
    }
}
