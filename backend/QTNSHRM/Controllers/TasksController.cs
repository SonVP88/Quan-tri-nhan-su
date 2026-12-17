using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/tasks")]
[Authorize]
public class TasksController : ControllerBase
{
    private readonly IChatTaskService _taskService;

    public TasksController(IChatTaskService taskService)
    {
        _taskService = taskService;
    }

    [HttpGet]
    public async Task<ActionResult<ApiResponse<ChatTaskListResponse>>> GetTasks(
        [FromQuery] string? scope = null,
        [FromQuery] string? status = null,
        [FromQuery] string? priority = null,
        [FromQuery] bool overdueOnly = false,
        [FromQuery] string? keyword = null,
        CancellationToken ct = default)
        => Ok(ApiResponse<ChatTaskListResponse>.Ok(
            await _taskService.GetTasksAsync(scope, status, priority, overdueOnly, keyword, ct)));

    [HttpPost]
    public async Task<ActionResult<ApiResponse<ChatTaskDto>>> CreateTask(
        [FromBody] CreateChatTaskRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<ChatTaskDto>.Ok(
            await _taskService.CreateTaskAsync(request, ct),
            "Đã tạo công việc mới."));

    [HttpPut("{id:int}")]
    public async Task<ActionResult<ApiResponse<ChatTaskDto>>> UpdateTask(
        int id,
        [FromBody] UpdateChatTaskRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<ChatTaskDto>.Ok(
            await _taskService.UpdateTaskAsync(id, request, ct),
            "Đã cập nhật công việc."));

    [HttpPatch("{id:int}/status")]
    public async Task<ActionResult<ApiResponse<ChatTaskDto>>> UpdateStatus(
        int id,
        [FromBody] UpdateChatTaskStatusRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<ChatTaskDto>.Ok(
            await _taskService.UpdateStatusAsync(id, request.Status, ct),
            "Đã cập nhật trạng thái công việc."));

    [HttpDelete("{id:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteTask(int id, CancellationToken ct)
    {
        await _taskService.DeleteTaskAsync(id, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã xóa công việc."));
    }
}

