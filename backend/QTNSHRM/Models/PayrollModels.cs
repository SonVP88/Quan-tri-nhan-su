namespace QTNSHRM.Models;

public class PayrollSettings
{
    public const string SectionName = "PayrollSettings";
    public decimal BhxhEmployeeRate { get; set; } = 0.08m;
    public decimal BhytEmployeeRate { get; set; } = 0.015m;
    public decimal BhtnEmployeeRate { get; set; } = 0.01m;
    public decimal BhxhEmployerRate { get; set; } = 0.175m;
    public decimal BhytEmployerRate { get; set; } = 0.03m;
    public decimal BhtnEmployerRate { get; set; } = 0.01m;
    public decimal SocialHealthInsuranceCap { get; set; } = 46800000m;
    public decimal UnemploymentInsuranceCap { get; set; } = 99200000m;
    public decimal PersonalDeduction { get; set; } = 11000000m;
    public decimal DependentDeduction { get; set; } = 4400000m;
    public decimal OtWeekdayMultiplier { get; set; } = 1.5m;
    public decimal OtWeekendMultiplier { get; set; } = 2.0m;
    public decimal OtHolidayMultiplier { get; set; } = 3.0m;
}

public record CreatePayrollPeriodRequest(
    int Year,
    int Month,
    decimal StandardWorkDays = 22.00m,
    string PeriodType = "Monthly"
);

public record PayrollActionRequest(string? Comment);
/// <param name="AdjustmentAmount">Khoản chuyển sang kỳ lương sau: dương là bù thêm, âm là thu hồi. Chỉ dùng khi Resolve = true.</param>
public record PayslipFeedbackRequest(string Message, bool Resolve = false, decimal? AdjustmentAmount = null);

public record PayslipFeedbackMessage(
    int UserId,
    string SenderName,
    string SenderRole,
    string Message,
    DateTime CreatedAt,
    string? Kind = null, // Question | Reply | Resolved
    decimal? AdjustmentAmount = null
);

public record PayrollPeriodDto(
    int Id,
    string PeriodCode,
    int Year,
    int Month,
    DateOnly StartDate,
    DateOnly EndDate,
    decimal StandardWorkDays,
    string Status,
    int? SubmittedBy,
    DateTime? SubmittedAt,
    int? ApprovedBy,
    DateTime? ApprovedAt,
    string? ApprovalComment,
    DateTime? ClosedAt,
    int PayslipCount,
    decimal TotalNetSalary,
    string PeriodType = "Monthly",
    decimal TotalGrossSalary = 0m,
    int OpenFeedbackCount = 0
);

public record UpdatePayslipAdjustmentRequest(
    decimal Allowances,
    decimal Bonus,
    decimal OtherDeductions,
    string? Notes,
    decimal? NetSalaryOverride = null,
    string? NetSalaryOverrideReason = null
);

public record PayslipDto(
    int Id,
    int PayrollPeriodId,
    string PeriodCode,
    int Year,
    int Month,
    int EmployeeId,
    string EmployeeCode,
    string EmployeeName,
    string DepartmentName,
    string PositionName,
    decimal StandardWorkDays,
    decimal ActualWorkDays,
    decimal PaidLeaveDays,
    decimal UnpaidLeaveDays,
    decimal OvertimeHours,
    decimal BaseSalary,
    decimal Allowances,
    decimal OvertimePay,
    decimal Bonus,
    decimal GrossSalary,
    decimal BHXH_Employee,
    decimal BHYT_Employee,
    decimal BHTN_Employee,
    decimal BHXH_Employer,
    decimal BHYT_Employer,
    decimal BHTN_Employer,
    decimal TaxableIncome,
    decimal PersonalDeduction,
    decimal DependentDeduction,
    decimal PIT_Tax,
    decimal OtherDeductions,
    decimal NetSalary,
    string? EmploymentTypeSnapshot,
    string? SalaryTypeSnapshot,
    decimal InsuranceSalaryBase,
    string? TaxCalculationMethod,
    string? CalculationBreakdownJson,
    string Status,
    string? Notes,
    string? FeedbackJson = null,
    bool HasOpenFeedback = false,
    decimal? AutoNetSalary = null,
    decimal? NetSalaryOverride = null,
    string? NetSalaryOverrideReason = null
);
