using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IAuthService
{
    Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default);
    Task<AuthResponse> RefreshTokenAsync(RefreshTokenRequest request, CancellationToken cancellationToken = default);
    Task<UserProfileDto> GetCurrentUserAsync(int userId, CancellationToken cancellationToken = default);
    Task ChangePasswordAsync(int userId, ChangePasswordRequest request, CancellationToken cancellationToken = default);
    Task<AdminResetPasswordResponse> AdminResetPasswordAsync(int targetUserId, CancellationToken cancellationToken = default);
}

public class AuthService : IAuthService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly IJwtProvider _jwtProvider;
    private readonly JwtSettings _jwtSettings;
    private readonly IEmailService? _emailService;
    private readonly IMessageLocalizer? _localizer;
    private readonly ICurrentUserProvider? _currentUser;

    public AuthService(
        QTNSHRMDbContext dbContext,
        IJwtProvider jwtProvider,
        IOptions<JwtSettings> jwtSettings,
        IEmailService? emailService = null,
        IMessageLocalizer? localizer = null,
        ICurrentUserProvider? currentUser = null)
    {
        _dbContext = dbContext;
        _jwtProvider = jwtProvider;
        _jwtSettings = jwtSettings.Value;
        _emailService = emailService;
        _localizer = localizer;
        _currentUser = currentUser;
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users
            .Include(u => u.Role)
            .Include(u => u.Employee!)
                .ThenInclude(e => e.Department)
            .Include(u => u.Employee!)
                .ThenInclude(e => e.Position)
            .FirstOrDefaultAsync(u => u.Email == request.Email.Trim(), cancellationToken);

        if (user is null || !BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
            throw new UnauthorizedException(_localizer?.Get("Auth.InvalidCredentials") ?? "Email hoặc mật khẩu không chính xác.");

        if (!user.IsActive || !user.Role.IsActive)
            throw new ForbiddenException(_localizer?.Get("Auth.AccountLocked") ?? "Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ bộ phận Nhân sự hoặc Quản trị hệ thống.");

        var access = await UserAccessResolver.ResolveAsync(_dbContext, user, cancellationToken);
        var (accessToken, expiresAt) = _jwtProvider.GenerateAccessToken(user, access.Permissions);
        var refreshToken = _jwtProvider.GenerateRefreshToken();

        user.RefreshToken = refreshToken;
        user.RefreshTokenExpiry = DateTime.UtcNow.AddDays(_jwtSettings.RefreshTokenExpirationDays);
        user.LastLoginAt = DateTime.UtcNow;
        user.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        return new AuthResponse(accessToken, refreshToken, expiresAt, MapProfile(user, access));
    }

    public async Task<AuthResponse> RefreshTokenAsync(RefreshTokenRequest request, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users
            .Include(u => u.Role)
            .Include(u => u.Employee!)
                .ThenInclude(e => e.Department)
            .Include(u => u.Employee!)
                .ThenInclude(e => e.Position)
            .FirstOrDefaultAsync(u => u.RefreshToken == request.RefreshToken, cancellationToken);

        if (user is null || user.RefreshTokenExpiry is null || user.RefreshTokenExpiry <= DateTime.UtcNow)
            throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");

        if (!user.IsActive || !user.Role.IsActive)
            throw new ForbiddenException("Tài khoản đã bị vô hiệu hóa.");

        var access = await UserAccessResolver.ResolveAsync(_dbContext, user, cancellationToken);
        var (accessToken, expiresAt) = _jwtProvider.GenerateAccessToken(user, access.Permissions);
        var newRefreshToken = _jwtProvider.GenerateRefreshToken();

        user.RefreshToken = newRefreshToken;
        user.RefreshTokenExpiry = DateTime.UtcNow.AddDays(_jwtSettings.RefreshTokenExpirationDays);
        user.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        return new AuthResponse(accessToken, newRefreshToken, expiresAt, MapProfile(user, access));
    }

    public async Task<UserProfileDto> GetCurrentUserAsync(int userId, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Include(u => u.Employee!)
                .ThenInclude(e => e.Department)
            .Include(u => u.Employee!)
                .ThenInclude(e => e.Position)
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy thông tin người dùng.");

        var access = await UserAccessResolver.ResolveAsync(_dbContext, user, cancellationToken);
        return MapProfile(user, access);
    }

    public async Task ChangePasswordAsync(int userId, ChangePasswordRequest request, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy tài khoản.");

        if (!BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
            throw new AppException("Mật khẩu hiện tại không chính xác.", 400);

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword, workFactor: 11);
        user.MustChangePassword = false;
        user.TokenVersion++;
        user.RefreshToken = null;
        user.RefreshTokenExpiry = null;
        user.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<AdminResetPasswordResponse> AdminResetPasswordAsync(int targetUserId, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users
            .Include(u => u.Employee)
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Id == targetUserId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy tài khoản mã {targetUserId}.");
        await EnsureCanResetPasswordAsync(user, cancellationToken);

        var tempPassword = $"Qtns@{Guid.NewGuid().ToString("N")[..6]}";
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(tempPassword, workFactor: 11);
        user.MustChangePassword = true;
        user.TokenVersion++;
        user.RefreshToken = null;
        user.RefreshTokenExpiry = null;
        user.UpdatedAt = DateTime.UtcNow;

        if (_currentUser is not null)
        {
            _dbContext.AuditLogs.Add(new AuditLog
            {
                UserId = _currentUser.UserId,
                Action = "AdminResetPassword",
                EntityName = "Users",
                EntityId = user.Id.ToString(),
                IpAddress = _currentUser.IpAddress,
                UserAgent = _currentUser.UserAgent,
                CreatedAt = DateTime.UtcNow
            });
        }
        await _dbContext.SaveChangesAsync(cancellationToken);

        if (_emailService is not null)
        {
            await _emailService.SendEmailAsync(
                user.Email,
                "[QTNSHRM] Cấp lại mật khẩu tạm thời",
                $"<p>Xin chào <b>{user.Employee?.FullName ?? user.Email}</b>,</p><p>Mật khẩu tạm thời mới của bạn là: <b>{tempPassword}</b></p><p>Vui lòng đăng nhập và đổi mật khẩu ngay.</p>",
                cancellationToken);
        }

        return new AdminResetPasswordResponse(user.Id, user.Email, tempPassword, true);
    }

    /// <summary>Cấp lại mật khẩu là vào được tài khoản đó, nên tài khoản có quyền lương hoặc quản trị cần người đủ thẩm quyền.</summary>
    private async Task EnsureCanResetPasswordAsync(User target, CancellationToken ct)
    {
        if (_currentUser is null || _currentUser.IsSuperAdmin()) return;
        if (target.Role.RoleCode == UserAccessResolver.SuperAdmin)
            throw new ForbiddenException("Chỉ Quản trị viên cao nhất mới được cấp lại mật khẩu cho tài khoản Quản trị viên cao nhất.");
        if (_currentUser.Has(Permissions.SystemRolesManage)) return;
        var access = await UserAccessResolver.ResolveAsync(_dbContext, target, ct);
        if (access.Permissions.Any(p => p is Permissions.SystemRolesManage or Permissions.PayrollManage or Permissions.PayrollApprove or Permissions.PayrollPay))
            throw new ForbiddenException("Tài khoản này có quyền lương hoặc quản trị, chỉ Quản trị hệ thống mới được cấp lại mật khẩu.");
    }

    private static UserProfileDto MapProfile(User user, UserAccess access) => new(
        UserId: user.Id,
        EmployeeId: user.EmployeeId,
        Email: user.Email,
        FullName: user.Employee?.FullName ?? user.Email,
        EmployeeCode: user.Employee?.EmployeeCode,
        AvatarUrl: user.Employee?.AvatarUrl,
        Role: access.PrimaryRole,
        RoleName: string.Join(", ", access.RoleNames),
        DepartmentName: user.Employee?.Department?.DepartmentName,
        PositionName: user.Employee?.Position?.PositionName,
        MustChangePassword: user.MustChangePassword,
        Permissions: access.Permissions,
        PreferredLanguage: string.IsNullOrWhiteSpace(user.PreferredLanguage) ? "vi" : user.PreferredLanguage,
        Roles: access.Roles,
        DataScope: access.DataScope,
        IsManager: access.IsManager
    );
}
