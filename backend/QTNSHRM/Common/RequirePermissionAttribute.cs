using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace QTNSHRM.Common;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public class RequirePermissionAttribute : AuthorizeAttribute, IAuthorizationFilter
{
    private readonly string _permission;
    public string Permission => _permission;

    public RequirePermissionAttribute(string permission)
    {
        _permission = permission;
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

        var hasPermission = user.FindAll("Permissions")
            .Any(c => string.Equals(c.Value, _permission, StringComparison.OrdinalIgnoreCase));

        if (!hasPermission)
        {
            context.Result = new ObjectResult(
                ApiResponse<object>.Fail($"Bạn không có quyền truy cập chức năng này ({_permission})."))
            {
                StatusCode = StatusCodes.Status403Forbidden
            };
        }
    }
}

