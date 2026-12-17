using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/payroll")]
[Authorize]
public class PayrollController : ControllerBase
{
    private readonly IPayrollService _payrollService;
    private readonly IExcelPdfService _excelPdfService;

    public PayrollController(IPayrollService payrollService, IExcelPdfService excelPdfService)
    {
        _payrollService = payrollService;
        _excelPdfService = excelPdfService;
    }

    [HttpGet("periods")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollApprove)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PayrollPeriodDto>>>> GetPeriods(CancellationToken cancellationToken)
    {
        var data = await _payrollService.GetPeriodsAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<PayrollPeriodDto>>.Ok(data));
    }

    [HttpPost("periods")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<ActionResult<ApiResponse<PayrollPeriodDto>>> CreatePeriod(
        [FromBody] CreatePayrollPeriodRequest request,
        CancellationToken cancellationToken)
    {
        var created = await _payrollService.CreatePeriodAsync(request, cancellationToken);
        return Ok(ApiResponse<PayrollPeriodDto>.Ok(created, "Tạo kỳ lương thành công."));
    }

    [HttpGet("periods/{periodId:int}/payslips")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollApprove)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PayslipDto>>>> GetPayslipsByPeriod(
        int periodId,
        CancellationToken cancellationToken)
    {
        var data = await _payrollService.GetPayslipsByPeriodAsync(periodId, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<PayslipDto>>.Ok(data));
    }

    [HttpPost("{periodId:int}/calculate")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PayslipDto>>>> Calculate(
        int periodId,
        CancellationToken cancellationToken)
    {
        var data = await _payrollService.CalculatePeriodAsync(periodId, cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<PayslipDto>>.Ok(data, "Tính bảng lương tự động thành công."));
    }

    [HttpGet("payslips/{payslipId:int}")]
    [RequirePermission(Permissions.PayrollViewSelf)]
    public async Task<ActionResult<ApiResponse<PayslipDto>>> GetPayslipById(
        int payslipId,
        CancellationToken cancellationToken)
    {
        var data = await _payrollService.GetPayslipByIdAsync(payslipId, cancellationToken);
        return Ok(ApiResponse<PayslipDto>.Ok(data));
    }

    [HttpPut("payslips/{payslipId:int}")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<ActionResult<ApiResponse<PayslipDto>>> UpdatePayslip(
        int payslipId,
        [FromBody] UpdatePayslipAdjustmentRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _payrollService.UpdatePayslipAdjustmentAsync(payslipId, request, cancellationToken);
        return Ok(ApiResponse<PayslipDto>.Ok(updated, "Cập nhật và tính lại phiếu lương thành công."));
    }

    [HttpPost("{periodId:int}/submit")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<ActionResult<ApiResponse<PayrollPeriodDto>>> Submit(
        int periodId,
        CancellationToken cancellationToken)
    {
        var period = await _payrollService.SubmitPeriodAsync(periodId, cancellationToken);
        return Ok(ApiResponse<PayrollPeriodDto>.Ok(period, "Đã trình duyệt bảng lương thành công."));
    }

    [HttpPost("{periodId:int}/approve")]
    [RequirePermission(Permissions.PayrollApprove)]
    public async Task<ActionResult<ApiResponse<PayrollPeriodDto>>> Approve(
        int periodId,
        [FromBody] PayrollActionRequest? request,
        CancellationToken cancellationToken)
    {
        var period = await _payrollService.ApprovePeriodAsync(periodId, request?.Comment, cancellationToken);
        return Ok(ApiResponse<PayrollPeriodDto>.Ok(period, "Đã phê duyệt bảng lương."));
    }

    [HttpPost("{periodId:int}/reject")]
    [RequirePermission(Permissions.PayrollApprove)]
    public async Task<ActionResult<ApiResponse<PayrollPeriodDto>>> Reject(
        int periodId,
        [FromBody] PayrollActionRequest? request,
        CancellationToken cancellationToken)
    {
        var period = await _payrollService.RejectPeriodAsync(periodId, request?.Comment, cancellationToken);
        return Ok(ApiResponse<PayrollPeriodDto>.Ok(period, "Đã trả lại bảng lương để chỉnh sửa."));
    }

    [HttpPost("{periodId:int}/lock")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<ActionResult<ApiResponse<PayrollPeriodDto>>> Lock(
        int periodId,
        CancellationToken cancellationToken)
    {
        var period = await _payrollService.LockPeriodAsync(periodId, cancellationToken);
        return Ok(ApiResponse<PayrollPeriodDto>.Ok(period, "Đã chốt kỳ lương."));
    }

    [HttpPost("{periodId:int}/publish")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<ActionResult<ApiResponse<PayrollPeriodDto>>> Publish(
        int periodId,
        CancellationToken cancellationToken)
    {
        var period = await _payrollService.PublishPeriodAsync(periodId, cancellationToken);
        return Ok(ApiResponse<PayrollPeriodDto>.Ok(period, "Đã phát hành phiếu lương và gửi thông báo cho nhân viên."));
    }

    [HttpGet("my-payslips")]
    [RequirePermission(Permissions.PayrollViewSelf)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PayslipDto>>>> GetMyPayslips(CancellationToken cancellationToken)
    {
        var data = await _payrollService.GetMyPayslipsAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<PayslipDto>>.Ok(data));
    }

    [HttpGet("periods/{periodId:int}/export-excel")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<IActionResult> ExportExcel(int periodId, CancellationToken cancellationToken)
    {
        var bytes = await _excelPdfService.ExportPayrollExcelAsync(periodId, cancellationToken);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"BangLuong_Period_{periodId}.xlsx");
    }

    [HttpGet("{periodId:int}/export-bank-transfer")]
    [HttpGet("periods/{periodId:int}/export-bank-transfer")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<IActionResult> ExportBankTransfer(int periodId, CancellationToken cancellationToken)
    {
        var bytes = await _excelPdfService.ExportBankTransferExcelAsync(periodId, cancellationToken);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"ChuyenKhoan_NH_Ky_{periodId}.xlsx");
    }

    [HttpPost("payslips/{payslipId:int}/feedback")]
    [RequirePermission(Permissions.PayrollViewSelf)]
    public async Task<ActionResult<ApiResponse<PayslipDto>>> SubmitPayslipFeedback(
        int payslipId,
        [FromBody] PayslipFeedbackRequest request,
        CancellationToken cancellationToken)
    {
        var updated = await _payrollService.SubmitPayslipFeedbackAsync(payslipId, request, cancellationToken);
        return Ok(ApiResponse<PayslipDto>.Ok(updated, "Đã gửi phản hồi phiếu lương."));
    }

    [HttpGet("payslips/{payslipId:int}/export-pdf")]
    [HttpGet("payslips/{payslipId:int}/pdf")]
    [RequirePermission(Permissions.PayrollViewSelf)]
    public async Task<IActionResult> ExportPayslipPdf(int payslipId, CancellationToken cancellationToken)
    {
        var bytes = await _excelPdfService.ExportPayslipPdfAsync(payslipId, cancellationToken);
        return File(bytes, "application/pdf", $"PhieuLuong_{payslipId}.pdf");
    }
}
