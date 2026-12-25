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
    private readonly ITaxPolicyService _taxPolicyService;

    public PayrollController(IPayrollService payrollService, IExcelPdfService excelPdfService, ITaxPolicyService taxPolicyService)
    {
        _payrollService = payrollService;
        _excelPdfService = excelPdfService;
        _taxPolicyService = taxPolicyService;
    }

    [HttpGet("periods")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollApprove, Permissions.PayrollPay)]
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
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollApprove, Permissions.PayrollPay)]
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
    [RequirePermission(Permissions.PayrollPay)]
    public async Task<ActionResult<ApiResponse<PayrollPeriodDto>>> Publish(
        int periodId,
        CancellationToken cancellationToken)
    {
        var period = await _payrollService.PublishPeriodAsync(periodId, cancellationToken);
        return Ok(ApiResponse<PayrollPeriodDto>.Ok(period, "Đã xác nhận chi trả và phát hành phiếu lương cho nhân viên."));
    }

    [HttpGet("my-payslips")]
    [RequirePermission(Permissions.PayrollViewSelf)]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PayslipDto>>>> GetMyPayslips(CancellationToken cancellationToken)
    {
        var data = await _payrollService.GetMyPayslipsAsync(cancellationToken);
        return Ok(ApiResponse<IReadOnlyList<PayslipDto>>.Ok(data));
    }

    [HttpGet("periods/{periodId:int}/export-excel")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollApprove, Permissions.PayrollPay)]
    public async Task<IActionResult> ExportExcel(int periodId, CancellationToken cancellationToken)
    {
        var bytes = await _excelPdfService.ExportPayrollExcelAsync(periodId, cancellationToken);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"BangLuong_Period_{periodId}.xlsx");
    }

    [HttpGet("{periodId:int}/export-bank-transfer")]
    [HttpGet("periods/{periodId:int}/export-bank-transfer")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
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

    [HttpGet("periods/{periodId:int}/precheck")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> PreFlightCheck(int periodId, CancellationToken cancellationToken)
        => Ok(ApiResponse<PreFlightCheckResult>.Ok(await _taxPolicyService.PreFlightCheckAsync(periodId, cancellationToken)));

    [HttpGet("periods/{periodId:int}/adjustments")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> GetAdjustments(int periodId, CancellationToken cancellationToken)
        => Ok(ApiResponse<object>.Ok(await _taxPolicyService.GetAdjustmentsAsync(periodId, cancellationToken)));

    [HttpPost("periods/{periodId:int}/adjustments")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<IActionResult> AddAdjustment(int periodId, [FromBody] CreatePayrollAdjustmentRequest req, CancellationToken cancellationToken)
        => Ok(ApiResponse<object>.Ok(await _taxPolicyService.AddAdjustmentAsync(periodId, req, cancellationToken)));

    [HttpDelete("adjustments/{id:int}")]
    [RequirePermission(Permissions.PayrollManage)]
    public async Task<IActionResult> DeleteAdjustment(int id, CancellationToken cancellationToken)
    {
        await _taxPolicyService.DeleteAdjustmentAsync(id, cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { deleted = true }));
    }

    [HttpPost("periods/{periodId:int}/emergency-unlock")]
    [RequirePermission(Permissions.PayrollApprove)]
    public async Task<IActionResult> EmergencyUnlock(int periodId, [FromBody] EmergencyUnlockRequest req, CancellationToken cancellationToken)
        => Ok(ApiResponse<object>.Ok(await _taxPolicyService.EmergencyUnlockAsync(periodId, req.Reason, cancellationToken), "Đã mở khóa khẩn cấp kỳ lương."));

    [HttpPost("periods/{periodId:int}/tax-filed")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> MarkTaxFiled(int periodId, [FromBody] MarkTaxFiledRequest? req, CancellationToken cancellationToken)
        => Ok(ApiResponse<object>.Ok(await _taxPolicyService.MarkTaxFiledAsync(periodId, req?.PaymentReference, cancellationToken), "Đã chốt kê khai thuế."));

    [HttpGet("periods/{periodId:int}/export/tax-declaration")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> ExportTaxDeclaration(int periodId, CancellationToken cancellationToken)
    {
        var bytes = await _taxPolicyService.ExportTaxDeclarationExcelAsync(periodId, cancellationToken);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"ToKhaiTNCN_{periodId}.xlsx");
    }

    [HttpGet("periods/{periodId:int}/export/insurance-summary")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> ExportInsuranceSummary(int periodId, CancellationToken cancellationToken)
    {
        var bytes = await _taxPolicyService.ExportInsuranceSummaryExcelAsync(periodId, cancellationToken);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"TongHopBHXH_{periodId}.xlsx");
    }

    [HttpGet("periods/{periodId:int}/export/bank-transfer")]
    [RequireAnyPermission(Permissions.PayrollManage, Permissions.PayrollPay)]
    public async Task<IActionResult> ExportAccountingBankTransfer(int periodId, CancellationToken cancellationToken)
    {
        var bytes = await _taxPolicyService.ExportBankTransferExcelAsync(periodId, cancellationToken);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"ChuyenKhoan_{periodId}.xlsx");
    }
}
