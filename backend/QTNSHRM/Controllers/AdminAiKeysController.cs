using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/admin/ai-keys")]
[RequirePermission(Permissions.SystemRolesManage)]
public class AdminAiKeysController : ControllerBase
{
    private readonly ILlmClientFactory _llmClientFactory;

    public AdminAiKeysController(ILlmClientFactory llmClientFactory)
    {
        _llmClientFactory = llmClientFactory;
    }

    [HttpGet]
    public async Task<ActionResult<ApiResponse<AiGeneralSettingsDto>>> GetAll(CancellationToken cancellationToken)
    {
        var data = await _llmClientFactory.GetAdminOverviewAsync(cancellationToken);
        return Ok(ApiResponse<AiGeneralSettingsDto>.Ok(data));
    }

    [HttpPost]
    public async Task<ActionResult<ApiResponse<AiProviderDto>>> Create(
        [FromBody] UpsertAiProviderRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _llmClientFactory.AddProviderAsync(request, cancellationToken);
        return Ok(ApiResponse<AiProviderDto>.Ok(created, "Đã thêm khóa API AI mới."));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<ApiResponse<AiProviderDto>>> Update(
        Guid id,
        [FromBody] UpsertAiProviderRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _llmClientFactory.UpdateProviderAsync(id, request, cancellationToken);
        return Ok(ApiResponse<AiProviderDto>.Ok(updated, "Đã cập nhật cấu hình khóa API AI."));
    }

    [HttpDelete("{id:guid}")]
    public async Task<ActionResult<ApiResponse<object>>> Delete(Guid id, CancellationToken cancellationToken)
    {
        await _llmClientFactory.DeleteProviderAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã xóa khóa API AI."));
    }

    [HttpPost("{id:guid}/test")]
    public async Task<ActionResult<ApiResponse<TestAiProviderResultDto>>> Test(Guid id, CancellationToken cancellationToken)
    {
        var result = await _llmClientFactory.TestProviderAsync(id, cancellationToken);
        return Ok(ApiResponse<TestAiProviderResultDto>.Ok(result, result.Message));
    }

    [HttpPut("settings")]
    public async Task<ActionResult<ApiResponse<AiGeneralSettingsDto>>> UpdateGeneralSettings(
        [FromBody] UpdateAiGeneralSettingsRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _llmClientFactory.UpdateGeneralSettingsAsync(request, cancellationToken);
        return Ok(ApiResponse<AiGeneralSettingsDto>.Ok(updated, "Đã cập nhật cài đặt Trợ lý AI."));
    }
}

