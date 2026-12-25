using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/probation-reviews")]
[Authorize]
public class ProbationReviewsController : ControllerBase
{
    private readonly IProbationReviewService _service;

    public ProbationReviewsController(IProbationReviewService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<ActionResult<ApiResponse<List<ProbationReviewDto>>>> GetAll(
        [FromQuery] string? status = null,
        [FromQuery] string? result = null,
        [FromQuery] int? departmentId = null,
        [FromQuery] string? keyword = null,
        CancellationToken ct = default)
        => Ok(ApiResponse<List<ProbationReviewDto>>.Ok(
            await _service.GetReviewsAsync(status, result, departmentId, keyword, ct)));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<ApiResponse<ProbationReviewDto>>> GetById(int id, CancellationToken ct)
        => Ok(ApiResponse<ProbationReviewDto>.Ok(await _service.GetByIdAsync(id, ct)));

    [HttpPost]
    public async Task<ActionResult<ApiResponse<ProbationReviewDto>>> CreateManual(
        [FromBody] CreateProbationReviewRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<ProbationReviewDto>.Ok(
            await _service.CreateManualAsync(request, ct),
            "Đã khởi tạo phiếu đánh giá thử việc."));

    [HttpPost("{id:int}/self-review")]
    public async Task<ActionResult<ApiResponse<ProbationReviewDto>>> SubmitSelfReview(
        int id,
        [FromBody] SubmitSelfReviewRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<ProbationReviewDto>.Ok(
            await _service.SubmitSelfReviewAsync(id, request, ct),
            "Đã gửi tự đánh giá thử việc tới quản lý."));

    [HttpPost("{id:int}/manager-evaluate")]
    public async Task<ActionResult<ApiResponse<ProbationReviewDto>>> SubmitManagerEvaluation(
        int id,
        [FromBody] SubmitManagerEvaluationRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<ProbationReviewDto>.Ok(
            await _service.SubmitManagerEvaluationAsync(id, request, ct),
            "Đã gửi đánh giá thử việc lên bộ phận Nhân sự."));

    [HttpPost("{id:int}/hr-finalize")]
    public async Task<ActionResult<ApiResponse<ProbationReviewDto>>> HrFinalize(
        int id,
        [FromBody] HrFinalizeProbationRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<ProbationReviewDto>.Ok(
            await _service.HrFinalizeAsync(id, request, ct),
            request.Approved ? "Đã phê duyệt kết quả thử việc." : "Đã trả lại phiếu đánh giá cho quản lý."));
}

