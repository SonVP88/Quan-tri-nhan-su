using System.Security.Claims;

namespace QTNSHRM.Provider;

public interface ICurrentUserProvider
{
    int? UserId { get; }
    int? EmployeeId { get; }
    string? Email { get; }
    string? Role { get; }
    string? IpAddress { get; }
    string? UserAgent { get; }
    IReadOnlyList<string> Permissions { get; }
}

public class CurrentUserProvider : ICurrentUserProvider
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public CurrentUserProvider(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    public int? UserId
    {
        get
        {
            var val = _httpContextAccessor.HttpContext?.User?.FindFirstValue("UserId");
            return int.TryParse(val, out var id) ? id : null;
        }
    }

    public int? EmployeeId
    {
        get
        {
            var val = _httpContextAccessor.HttpContext?.User?.FindFirstValue("EmployeeId");
            return int.TryParse(val, out var id) ? id : null;
        }
    }

    public string? Email => _httpContextAccessor.HttpContext?.User?.FindFirstValue(ClaimTypes.Email)
        ?? _httpContextAccessor.HttpContext?.User?.FindFirstValue("email");

    public string? Role => _httpContextAccessor.HttpContext?.User?.FindFirstValue("Role")
        ?? _httpContextAccessor.HttpContext?.User?.FindFirstValue(ClaimTypes.Role);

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
        _httpContextAccessor.HttpContext?.User?.FindAll("Permissions")
            .Select(c => c.Value)
            .ToList() ?? [];
}

