using System.Security.Claims;

namespace QTNSHRM.Provider;

public interface ICurrentUserProvider
{
    int? UserId { get; }
    int? EmployeeId { get; }
    string? Email { get; }
    /// <summary>Vai trò chính.</summary>
    string? Role { get; }
    /// <summary>Mọi vai trò đang có hiệu lực, gồm vai trò gán thêm và Quản lý theo sơ đồ tổ chức.</summary>
    IReadOnlyList<string> Roles => Role is null ? [] : [Role];
    string? DataScope { get; }
    string? IpAddress { get; }
    string? UserAgent { get; }
    IReadOnlyList<string> Permissions { get; }
    void SetScopeOverride(int userId, int? employeeId, string role, IReadOnlyList<string> permissions, string? dataScope = null, IReadOnlyList<string>? roles = null);
}

public class CurrentUserProvider : ICurrentUserProvider
{
    private readonly IHttpContextAccessor _httpContextAccessor;
    private (int UserId, int? EmployeeId, string Role, IReadOnlyList<string> Permissions, string? DataScope, IReadOnlyList<string> Roles)? _override;

    public CurrentUserProvider(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    public void SetScopeOverride(int userId, int? employeeId, string role, IReadOnlyList<string> permissions, string? dataScope = null, IReadOnlyList<string>? roles = null)
    {
        _override = (userId, employeeId, role, permissions, dataScope, roles ?? [role]);
    }

    public int? UserId
    {
        get
        {
            if (_override.HasValue) return _override.Value.UserId;
            var val = _httpContextAccessor.HttpContext?.User?.FindFirstValue("UserId");
            return int.TryParse(val, out var id) ? id : null;
        }
    }

    public int? EmployeeId
    {
        get
        {
            if (_override.HasValue) return _override.Value.EmployeeId;
            var val = _httpContextAccessor.HttpContext?.User?.FindFirstValue("EmployeeId");
            return int.TryParse(val, out var id) ? id : null;
        }
    }

    public string? Email => _httpContextAccessor.HttpContext?.User?.FindFirstValue(ClaimTypes.Email)
        ?? _httpContextAccessor.HttpContext?.User?.FindFirstValue("email");

    public string? Role => _override?.Role
        ?? _httpContextAccessor.HttpContext?.User?.FindFirstValue("Role")
        ?? _httpContextAccessor.HttpContext?.User?.FindFirstValue(ClaimTypes.Role);

    public IReadOnlyList<string> Roles
    {
        get
        {
            if (_override.HasValue) return _override.Value.Roles;
            var roles = _httpContextAccessor.HttpContext?.User?.FindAll("Roles").Select(c => c.Value).ToList() ?? [];
            return roles.Count > 0 ? roles : Role is null ? [] : [Role];
        }
    }

    public string? DataScope => _override?.DataScope
        ?? _httpContextAccessor.HttpContext?.User?.FindFirstValue("DataScope");

    public string? IpAddress
    {
        get
        {
            var ctx = _httpContextAccessor.HttpContext;
            if (ctx is null) return null;
            var forwarded = ctx.Request.Headers["X-Forwarded-For"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(forwarded))
                return forwarded.Split(',')[0].Trim();
            var realIp = ctx.Request.Headers["X-Real-IP"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(realIp))
                return realIp.Trim();
            var remote = ctx.Connection.RemoteIpAddress;
            if (remote is null) return null;
            return remote.IsIPv4MappedToIPv6 ? remote.MapToIPv4().ToString() : remote.ToString();
        }
    }

    public string? UserAgent => _httpContextAccessor.HttpContext?.Request?.Headers.UserAgent.ToString();

    public IReadOnlyList<string> Permissions =>
        _override?.Permissions
        ?? _httpContextAccessor.HttpContext?.User?.FindAll("Permissions")
            .Select(c => c.Value)
            .ToList() ?? [];
}
