using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace QTNSHRM.Common;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public class RequireAnyPermissionAttribute : AuthorizeAttribute, IAuthorizationFilter
{
    private readonly string[] _permissions;

    public RequireAnyPermissionAttribute(params string[] permissions)
    {
        _permissions = permissions;
    }

    public void OnAuthorization(AuthorizationFilterContext context)
    {
        var user = context.HttpContext.User;
        if (user.Identity is null || !user.Identity.IsAuthenticated)
        {
            context.Result = new UnauthorizedObjectResult(
                ApiResponse<object>.Fail("Chưa xác thực hoặc phiên đăng nhập đã hết hạn."));
            return;
        }

        var role = user.FindFirst("Role")?.Value;
        if (string.Equals(role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            return;

        var granted = user.FindAll("Permissions").Select(c => c.Value);
        if (_permissions.Any(p => granted.Contains(p, StringComparer.OrdinalIgnoreCase)))
            return;

        context.Result = new ObjectResult(
            ApiResponse<object>.Fail($"Bạn không có quyền truy cập chức năng này ({string.Join(" / ", _permissions)})."))
        {
            StatusCode = StatusCodes.Status403Forbidden
        };
    }
}
