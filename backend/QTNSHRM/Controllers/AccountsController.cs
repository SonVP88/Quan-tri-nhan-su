using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/admin/accounts")]
[Authorize]
public class AccountsController : ControllerBase
{
    private readonly IAccountRoleService _service;

    public AccountsController(IAccountRoleService service) => _service = service;

    [HttpGet]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<AccountListDto>>> GetAll(CancellationToken ct) =>
        Ok(ApiResponse<AccountListDto>.Ok(await _service.GetAccountsAsync(ct)));

    [HttpPut("{userId:int}/roles")]
    [RequirePermission(Permissions.SystemRolesManage)]
    public async Task<ActionResult<ApiResponse<AccountDto>>> UpdateRoles(int userId, [FromBody] UpdateAccountRolesRequest request, CancellationToken ct) =>
        Ok(ApiResponse<AccountDto>.Ok(await _service.UpdateRolesAsync(userId, request, ct), "Đã đổi vai trò. Quyền mới có hiệu lực ngay."));
}
