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

    public AuthService(
        QTNSHRMDbContext dbContext,
        IJwtProvider jwtProvider,
        IOptions<JwtSettings> jwtSettings,
        IEmailService? emailService = null,
        IMessageLocalizer? localizer = null)
    {
        _dbContext = dbContext;
        _jwtProvider = jwtProvider;
        _jwtSettings = jwtSettings.Value;
        _emailService = emailService;
        _localizer = localizer;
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
            throw new ForbiddenException(_localizer?.Get("Auth.AccountLocked") ?? "Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ HR/Admin.");

        var permissions = Permissions.Resolve(user.Role.RoleCode, user.Role.PermissionsJson);
        var (accessToken, expiresAt) = _jwtProvider.GenerateAccessToken(user, permissions);
        var refreshToken = _jwtProvider.GenerateRefreshToken();

        user.RefreshToken = refreshToken;
        user.RefreshTokenExpiry = DateTime.UtcNow.AddDays(_jwtSettings.RefreshTokenExpirationDays);
        user.LastLoginAt = DateTime.UtcNow;
        user.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        return new AuthResponse(accessToken, refreshToken, expiresAt, MapProfile(user, permissions));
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
            throw new UnauthorizedException("Refresh token không hợp lệ hoặc đã hết hạn.");

        if (!user.IsActive || !user.Role.IsActive)
            throw new ForbiddenException("Tài khoản đã bị vô hiệu hóa.");

        var permissions = Permissions.Resolve(user.Role.RoleCode, user.Role.PermissionsJson);
        var (accessToken, expiresAt) = _jwtProvider.GenerateAccessToken(user, permissions);
        var newRefreshToken = _jwtProvider.GenerateRefreshToken();

        user.RefreshToken = newRefreshToken;
        user.RefreshTokenExpiry = DateTime.UtcNow.AddDays(_jwtSettings.RefreshTokenExpirationDays);
        user.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        return new AuthResponse(accessToken, newRefreshToken, expiresAt, MapProfile(user, permissions));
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

        var permissions = Permissions.Resolve(user.Role.RoleCode, user.Role.PermissionsJson);
        return MapProfile(user, permissions);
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
            .FirstOrDefaultAsync(u => u.Id == targetUserId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy tài khoản Id = {targetUserId}.");

        var tempPassword = $"Qtns@{Guid.NewGuid().ToString("N")[..6]}";
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(tempPassword, workFactor: 11);
        user.MustChangePassword = true;
        user.TokenVersion++;
        user.RefreshToken = null;
        user.RefreshTokenExpiry = null;
        user.UpdatedAt = DateTime.UtcNow;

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

    private static UserProfileDto MapProfile(User user, IReadOnlyList<string> permissions) => new(
        UserId: user.Id,
        EmployeeId: user.EmployeeId,
        Email: user.Email,
        FullName: user.Employee?.FullName ?? user.Email,
        EmployeeCode: user.Employee?.EmployeeCode,
        AvatarUrl: user.Employee?.AvatarUrl,
        Role: user.Role.RoleCode,
        RoleName: user.Role.RoleName,
        DepartmentName: user.Employee?.Department?.DepartmentName,
        PositionName: user.Employee?.Position?.PositionName,
        MustChangePassword: user.MustChangePassword,
        Permissions: permissions,
        PreferredLanguage: string.IsNullOrWhiteSpace(user.PreferredLanguage) ? "vi" : user.PreferredLanguage
    );
}
