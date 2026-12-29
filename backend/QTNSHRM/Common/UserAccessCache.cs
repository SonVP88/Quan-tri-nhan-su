using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using QTNSHRM.Context;

namespace QTNSHRM.Common;

public sealed record CachedUserAuth(
    int UserId,
    bool IsActive,
    int TokenVersion,
    string PrimaryRole,
    string DataScope,
    IReadOnlyList<string> Roles,
    IReadOnlyList<string> Permissions
);

public interface IUserAccessCache
{
    Task<CachedUserAuth?> GetOrLoadAsync(int userId, QTNSHRMDbContext db, CancellationToken cancellationToken = default);
    void Invalidate(int userId);
}

public sealed class UserAccessCache : IUserAccessCache
{
    private readonly IMemoryCache _cache;
    private static readonly TimeSpan CacheTtl = TimeSpan.FromSeconds(45);

    public UserAccessCache(IMemoryCache cache)
    {
        _cache = cache;
    }

    public async Task<CachedUserAuth?> GetOrLoadAsync(int userId, QTNSHRMDbContext db, CancellationToken cancellationToken = default)
    {
        var key = CacheKey(userId);
        if (_cache.TryGetValue(key, out CachedUserAuth? cached))
            return cached;

        var user = await db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user is null)
            return null;

        var isActive = user.IsActive && user.Role.IsActive;
        if (!isActive)
        {
            var inactive = new CachedUserAuth(userId, false, user.TokenVersion, user.Role.RoleCode, "Self", Array.Empty<string>(), Array.Empty<string>());
            _cache.Set(key, inactive, TimeSpan.FromSeconds(15));
            return inactive;
        }

        var access = await UserAccessResolver.ResolveAsync(db, user, cancellationToken);
        var entry = new CachedUserAuth(
            userId,
            true,
            user.TokenVersion,
            access.PrimaryRole,
            access.DataScope,
            access.Roles.ToList(),
            access.Permissions.ToList());
        _cache.Set(key, entry, CacheTtl);
        return entry;
    }

    public void Invalidate(int userId) => _cache.Remove(CacheKey(userId));

    private static string CacheKey(int userId) => $"JwtAuthUser:{userId}";
}
