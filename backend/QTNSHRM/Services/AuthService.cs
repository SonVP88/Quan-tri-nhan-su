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
}

public class AuthService : IAuthService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly IJwtProvider _jwtProvider;
    private readonly JwtSettings _jwtSettings;

    public AuthService(
        QTNSHRMDbContext dbContext,
        IJwtProvider jwtProvider,
        IOptions<JwtSettings> jwtSettings)
    {
        _dbContext = dbContext;
        _jwtProvider = jwtProvider;
        _jwtSettings = jwtSettings.Value;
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
            throw new UnauthorizedException("Email hoặc mật khẩu không chính xác.");

        if (!user.IsActive)
            throw new ForbiddenException("Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ HR/Admin.");

        var permissions = Permissions.GetByRole(user.Role.RoleCode);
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

        if (!user.IsActive)
            throw new ForbiddenException("Tài khoản đã bị vô hiệu hóa.");

        var permissions = Permissions.GetByRole(user.Role.RoleCode);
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

        var permissions = Permissions.GetByRole(user.Role.RoleCode);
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
        user.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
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
        Permissions: permissions
    );
}

