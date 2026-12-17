using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/ai")]
[Authorize]
public class AiKnowledgeController : ControllerBase
{
    private readonly IAiKnowledgeService _service;

    public AiKnowledgeController(IAiKnowledgeService service)
    {
        _service = service;
    }

    [HttpGet("knowledge")]
    public async Task<ActionResult<ApiResponse<List<KnowledgeDocDto>>>> GetKnowledge(CancellationToken ct)
        => Ok(ApiResponse<List<KnowledgeDocDto>>.Ok(await _service.GetAccessibleKnowledgeAsync(ct)));

    [HttpPost("knowledge")]
    public async Task<ActionResult<ApiResponse<KnowledgeDocDto>>> CreateKnowledge([FromBody] CreateKnowledgeDocRequest request, CancellationToken ct)
        => Ok(ApiResponse<KnowledgeDocDto>.Ok(await _service.CreateKnowledgeAsync(request, ct), "Đã thêm tài liệu tri thức."));

    [HttpDelete("knowledge/{id:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteKnowledge(int id, CancellationToken ct)
    {
        await _service.DeleteKnowledgeAsync(id, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã xóa tài liệu tri thức."));
    }

    [HttpPost("knowledge/search")]
    public async Task<ActionResult<ApiResponse<List<KnowledgeDocDto>>>> SearchKnowledge([FromBody] KnowledgeSearchRequest request, CancellationToken ct)
        => Ok(ApiResponse<List<KnowledgeDocDto>>.Ok(await _service.SearchAccessibleKnowledgeAsync(request.Query, ct)));

    [HttpGet("memory")]
    public async Task<ActionResult<ApiResponse<object>>> GetMemories(CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.GetMyMemoriesAsync(ct)));

    [HttpPut("memory")]
    public async Task<ActionResult<ApiResponse<object>>> UpsertMemory([FromBody] UpsertAiMemoryRequest request, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.UpsertMyMemoryAsync(request, ct), "Đã lưu bộ nhớ AI."));

    [HttpDelete("memory/{key}")]
    public async Task<ActionResult<ApiResponse<object>>> DeleteMemory(string key, CancellationToken ct)
    {
        await _service.DeleteMyMemoryAsync(key, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }));
    }

    [HttpGet("mcp/context")]
    public async Task<ActionResult<ApiResponse<object>>> GetMcpContext(CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.GetMcpContextAsync(ct)));

    [HttpGet("quota")]
    public async Task<ActionResult<ApiResponse<AiQuotaDto>>> GetQuota(CancellationToken ct)
        => Ok(ApiResponse<AiQuotaDto>.Ok(await _service.GetMyQuotaAsync(ct)));

    [HttpGet("audit")]
    public async Task<ActionResult<ApiResponse<object>>> GetAudit(CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _service.GetAuditLogsAsync(ct)));

    [HttpPost("workflow-node/evaluate")]
    public async Task<ActionResult<ApiResponse<WorkflowAiEvaluateResponse>>> EvaluateWorkflowNode(
        [FromBody] WorkflowAiEvaluateRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<WorkflowAiEvaluateResponse>.Ok(await _service.EvaluateWorkflowNodeAsync(request, ct)));
}

