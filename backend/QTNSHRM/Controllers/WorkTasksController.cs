using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/work-hub")]
[Authorize]
public class WorkTasksController : ControllerBase
{
    private readonly IWorkTaskService _service;

    public WorkTasksController(IWorkTaskService service)
    {
        _service = service;
    }

    [HttpGet("lookups")]
    public async Task<ActionResult<ApiResponse<WorkHubLookupsDto>>> GetLookups(CancellationToken ct)
        => Ok(ApiResponse<WorkHubLookupsDto>.Ok(await _service.GetLookupsAsync(ct)));

    // =========================================================================
    // Projects & Phases
    // =========================================================================

    [HttpGet("projects")]
    public async Task<ActionResult<ApiResponse<List<WorkProjectDto>>>> GetProjects([FromQuery] bool includeInactive = false, CancellationToken ct = default)
        => Ok(ApiResponse<List<WorkProjectDto>>.Ok(await _service.GetProjectsAsync(includeInactive, ct)));

    [HttpPost("projects")]
    public async Task<ActionResult<ApiResponse<WorkProjectDto>>> CreateProject([FromBody] WorkProjectRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkProjectDto>.Ok(await _service.CreateProjectAsync(r, ct), "Đã tạo dự án mới."));

    [HttpPut("projects/{id:int}")]
    public async Task<ActionResult<ApiResponse<WorkProjectDto>>> UpdateProject(int id, [FromBody] WorkProjectRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkProjectDto>.Ok(await _service.UpdateProjectAsync(id, r, ct), "Đã cập nhật dự án."));

    [HttpDelete("projects/{id:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteProject(int id, CancellationToken ct)
    {
        await _service.DeleteProjectAsync(id, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã xoá/ngừng sử dụng dự án."));
    }

    [HttpPost("projects/{projectId:int}/phases")]
    public async Task<ActionResult<ApiResponse<WorkPhaseDto>>> AddPhase(int projectId, [FromBody] WorkPhaseRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkPhaseDto>.Ok(await _service.AddPhaseAsync(projectId, r, ct), "Đã thêm giai đoạn."));

    [HttpPut("projects/{projectId:int}/phases/{phaseId:int}")]
    public async Task<ActionResult<ApiResponse<WorkPhaseDto>>> UpdatePhase(int projectId, int phaseId, [FromBody] WorkPhaseRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkPhaseDto>.Ok(await _service.UpdatePhaseAsync(projectId, phaseId, r, ct), "Đã cập nhật giai đoạn."));

    [HttpDelete("projects/{projectId:int}/phases/{phaseId:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeletePhase(int projectId, int phaseId, CancellationToken ct)
    {
        await _service.DeletePhaseAsync(projectId, phaseId, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã xoá giai đoạn."));
    }

    // =========================================================================
    // Tasks
    // =========================================================================

    [HttpGet("tasks")]
    public async Task<ActionResult<ApiResponse<List<WorkTaskDto>>>> GetTasks([FromQuery] WorkTaskFilter filter, CancellationToken ct)
        => Ok(ApiResponse<List<WorkTaskDto>>.Ok(await _service.GetTasksAsync(filter, ct)));

    [HttpGet("tasks/{id:int}")]
    public async Task<ActionResult<ApiResponse<WorkTaskDetailDto>>> GetTaskDetail(int id, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskDetailDto>.Ok(await _service.GetTaskDetailAsync(id, ct)));

    [HttpPost("tasks")]
    public async Task<ActionResult<ApiResponse<WorkTaskDto>>> CreateTask([FromBody] WorkTaskRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskDto>.Ok(await _service.CreateTaskAsync(r, ct), "Đã tạo công việc mới."));

    [HttpPut("tasks/{id:int}")]
    public async Task<ActionResult<ApiResponse<WorkTaskDto>>> UpdateTask(int id, [FromBody] WorkTaskRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskDto>.Ok(await _service.UpdateTaskAsync(id, r, ct), "Đã lưu thay đổi."));

    [HttpPost("tasks/{id:int}/status")]
    public async Task<ActionResult<ApiResponse<WorkTaskDto>>> ChangeStatus(int id, [FromBody] WorkTaskStatusRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskDto>.Ok(await _service.ChangeStatusAsync(id, r, ct), "Đã cập nhật trạng thái."));

    [HttpDelete("tasks/{id:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteTask(int id, CancellationToken ct)
    {
        await _service.DeleteTaskAsync(id, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã xoá công việc."));
    }

    // =========================================================================
    // Comments & Checklist
    // =========================================================================

    [HttpPost("tasks/{id:int}/comments")]
    public async Task<ActionResult<ApiResponse<WorkTaskCommentDto>>> AddComment(int id, [FromBody] WorkTaskCommentRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskCommentDto>.Ok(await _service.AddCommentAsync(id, r, ct)));

    [HttpDelete("tasks/{id:int}/comments/{commentId:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteComment(int id, int commentId, CancellationToken ct)
    {
        await _service.DeleteCommentAsync(id, commentId, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }));
    }

    [HttpPost("tasks/{id:int}/checklist")]
    public async Task<ActionResult<ApiResponse<WorkTaskChecklistItemDto>>> AddChecklistItem(int id, [FromBody] WorkTaskChecklistRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskChecklistItemDto>.Ok(await _service.AddChecklistItemAsync(id, r, ct)));

    [HttpPut("tasks/{id:int}/checklist/{itemId:int}")]
    public async Task<ActionResult<ApiResponse<WorkTaskChecklistItemDto>>> UpdateChecklistItem(int id, int itemId, [FromBody] WorkTaskChecklistRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskChecklistItemDto>.Ok(await _service.UpdateChecklistItemAsync(id, itemId, r, ct)));

    [HttpDelete("tasks/{id:int}/checklist/{itemId:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteChecklistItem(int id, int itemId, CancellationToken ct)
    {
        await _service.DeleteChecklistItemAsync(id, itemId, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }));
    }

    [HttpGet("dashboard")]
    public async Task<ActionResult<ApiResponse<WorkHubDashboardDto>>> GetDashboard(CancellationToken ct)
        => Ok(ApiResponse<WorkHubDashboardDto>.Ok(await _service.GetDashboardAsync(ct)));

    [HttpPost("tasks/{id:int}/trigger-recurrence")]
    public async Task<ActionResult<ApiResponse<WorkTaskDto>>> TriggerRecurrence(int id, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskDto>.Ok(await _service.TriggerRecurrenceAsync(id, ct), "Đã tạo kỳ lặp mới cho công việc."));

    [HttpGet("automations")]
    public async Task<ActionResult<ApiResponse<List<WorkTaskAutomationDto>>>> GetAutomations(CancellationToken ct)
        => Ok(ApiResponse<List<WorkTaskAutomationDto>>.Ok(await _service.GetAutomationsAsync(ct)));

    [HttpPost("automations")]
    public async Task<ActionResult<ApiResponse<WorkTaskAutomationDto>>> CreateAutomation([FromBody] CreateWorkTaskAutomationRequest r, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskAutomationDto>.Ok(await _service.CreateAutomationAsync(r, ct), "Đã tạo quy tắc tự động hóa."));

    [HttpPut("automations/{id:int}/toggle")]
    public async Task<ActionResult<ApiResponse<WorkTaskAutomationDto>>> ToggleAutomation(int id, CancellationToken ct)
        => Ok(ApiResponse<WorkTaskAutomationDto>.Ok(await _service.ToggleAutomationAsync(id, ct), "Đã cập nhật trạng thái quy tắc."));

    [HttpDelete("automations/{id:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteAutomation(int id, CancellationToken ct)
    {
        await _service.DeleteAutomationAsync(id, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã xóa quy tắc tự động hóa."));
    }
}

