using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/lifecycle-okr")]
[Authorize]
public class OnboardingOkrController : ControllerBase
{
    private readonly IOnboardingOkrService _service;

    public OnboardingOkrController(IOnboardingOkrService service)
    {
        _service = service;
    }

    private int GetCurrentUserId()
    {
        var raw = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        return int.TryParse(raw, out var id) ? id : 0;
    }

    [HttpGet("lifecycle-tasks")]
    public async Task<IActionResult> GetLifecycleTasks([FromQuery] int? employeeId, [FromQuery] string? workflowType)
    {
        return Ok(await _service.GetLifecycleTasksAsync(employeeId, workflowType));
    }

    [HttpPost("lifecycle-tasks/trigger")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<IActionResult> TriggerLifecycle([FromBody] TriggerLifecycleRequest req)
    {
        var res = await _service.TriggerLifecycleWorkflowAsync(req.EmployeeId, req.WorkflowType, GetCurrentUserId());
        return Ok(res);
    }

    [HttpPatch("lifecycle-tasks/{id:int}/toggle")]
    public async Task<IActionResult> ToggleLifecycleTask(int id, [FromBody] ToggleLifecycleTaskRequest req)
    {
        return Ok(await _service.ToggleLifecycleTaskAsync(id, req.IsCompleted));
    }

    [HttpGet("okrs")]
    public async Task<IActionResult> GetOkrs([FromQuery] string? cycle, [FromQuery] int? ownerUserId, [FromQuery] int? probationReviewId)
    {
        return Ok(await _service.GetOkrsAsync(cycle, ownerUserId, probationReviewId));
    }

    [HttpPost("okrs")]
    public async Task<IActionResult> CreateOkr([FromBody] CreateOkrRequest req)
    {
        return Ok(await _service.CreateOkrAsync(req, GetCurrentUserId()));
    }

    [HttpPatch("okrs/key-results/{id:int}")]
    public async Task<IActionResult> UpdateKeyResult(int id, [FromBody] UpdateKeyResultProgressRequest req)
    {
        return Ok(await _service.UpdateKeyResultProgressAsync(id, req.CurrentValue));
    }

    [HttpDelete("okrs/{id:int}")]
    public async Task<IActionResult> DeleteOkr(int id)
    {
        await _service.DeleteOkrAsync(id);
        return Ok(new { deleted = true });
    }

    [HttpGet("probation/{probationReviewId:int}/summary")]
    public async Task<IActionResult> GetProbationSummary(int probationReviewId)
    {
        return Ok(await _service.GetProbationLinkedSummaryAsync(probationReviewId));
    }
}

