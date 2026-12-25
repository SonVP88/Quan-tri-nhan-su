using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Authorize]
public class TaxPoliciesController : ControllerBase
{
    private readonly ITaxPolicyService _taxService;

    public TaxPoliciesController(ITaxPolicyService taxService)
    {
        _taxService = taxService;
    }

    [HttpGet("api/admin/tax-policies")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> GetPolicies(CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.GetPoliciesAsync(ct)));

    [HttpPost("api/admin/tax-policies")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<IActionResult> CreatePolicy([FromBody] CreateTaxPolicyRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.CreatePolicyAsync(req, ct), "Tạo phiên bản chính sách Thuế & BHXH thành công."));

    [HttpPut("api/admin/tax-policies/{id:int}")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<IActionResult> UpdatePolicy(int id, [FromBody] CreateTaxPolicyRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.UpdatePolicyAsync(id, req, ct)));

    [HttpDelete("api/admin/tax-policies/{id:int}")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<IActionResult> DeletePolicy(int id, CancellationToken ct)
    {
        await _taxService.DeletePolicyAsync(id, ct);
        return Ok(ApiResponse<object>.Ok(new { deleted = true }));
    }

    [HttpGet("api/employees/{employeeId:int}/tax-profile")]
    public async Task<IActionResult> GetTaxProfile(int employeeId, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.GetTaxProfileAsync(employeeId, ct)));

    [HttpPut("api/employees/{employeeId:int}/tax-profile")]
    public async Task<IActionResult> UpsertTaxProfile(int employeeId, [FromBody] UpsertTaxProfileRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.UpsertTaxProfileAsync(employeeId, req, ct)));

    [HttpPatch("api/tax-profiles/{employeeId:int}/verify")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> VerifyTaxProfile(int employeeId, [FromBody] VerifyTaxRecordRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.VerifyTaxProfileAsync(employeeId, req.Status, ct)));

    [HttpGet("api/employees/{employeeId:int}/dependents")]
    public async Task<IActionResult> GetDependents(int employeeId, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.GetDependentsAsync(employeeId, ct)));

    [HttpPost("api/employees/{employeeId:int}/dependents")]
    public async Task<IActionResult> CreateDependent(int employeeId, [FromBody] UpsertDependentRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.CreateDependentAsync(employeeId, req, ct)));

    [HttpPut("api/dependents/{id:int}")]
    public async Task<IActionResult> UpdateDependent(int id, [FromBody] UpsertDependentRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.UpdateDependentAsync(id, req, ct)));

    [HttpPatch("api/dependents/{id:int}/verify")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> VerifyDependent(int id, [FromBody] VerifyTaxRecordRequest req, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _taxService.VerifyDependentAsync(id, req.Status, ct)));
}

