namespace QTNSHRM.Data;

public class ApprovalRequest
{
    public int Id { get; set; }
    public string RequestCode { get; set; } = string.Empty;
    public int RequesterId { get; set; }
    public string RequestType { get; set; } = string.Empty;
    public string Category { get; set; } = "Attendance";
    public string Title { get; set; } = string.Empty;
    public string? Reason { get; set; }
    public string PayloadJson { get; set; } = "{}";
    public decimal? TotalAmount { get; set; }
    public string? AttachmentsJson { get; set; }
    public string? CcUserIdsJson { get; set; }
    public int CurrentStep { get; set; } = 1;
    public string Status { get; set; } = "Pending";
    public string PaymentStatus { get; set; } = "None";
    public int? PaidBy { get; set; }
    public DateTime? PaidAt { get; set; }
    public string? PaymentProofUrl { get; set; }
    public string RevokeStatus { get; set; } = "None"; // None, PendingRevoke, Revoked, RevokeRejected
    public string? RevokeReason { get; set; }
    public DateTime? RevokeRequestedAt { get; set; }
    public int? RevokeProcessedByUserId { get; set; }
    public DateTime? RevokeProcessedAt { get; set; }
    public string? RevokeProcessorNote { get; set; }
    public string? LeaveTypeCode { get; set; }
    public string? LeaveSession { get; set; } // FullDay | Morning | Afternoon | Hourly
    public TimeOnly? LeaveStartTime { get; set; }
    public TimeOnly? LeaveEndTime { get; set; }
    public decimal? LeaveDurationHours { get; set; }
    public decimal? LeaveDurationDays { get; set; }
    public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Employee Requester { get; set; } = null!;
    /// <summary>Đơn này sửa lại một đơn đã duyệt; duyệt xong thì thay cho đơn đó.</summary>
    public int? ModifyOfRequestId { get; set; }

    public User? PaidByUser { get; set; }
    public ICollection<ApprovalEvent> Events { get; set; } = new List<ApprovalEvent>();
    public ICollection<ApprovalStep> Steps { get; set; } = new List<ApprovalStep>();
}

public class ApprovalStep
{
    public int Id { get; set; }
    public int ApprovalRequestId { get; set; }
    public int StepOrder { get; set; }
    public int ApproverId { get; set; }
    public string? StepRole { get; set; }
    public string Status { get; set; } = "Pending";
    public string? Comment { get; set; }
    public DateTime? ActionAt { get; set; }
    /// <summary>All: cả nhóm cùng bước phải đồng ý; Any: một người là đủ.</summary>
    public string Mode { get; set; } = "All";
    public string? OptionsJson { get; set; }
    /// <summary>Người đã thêm người duyệt này khi đơn đang chạy; trống là người duyệt theo cấu hình.</summary>
    public int? AddedByEmployeeId { get; set; }
    public string? SignatureUrl { get; set; }
    /// <summary>Lúc người duyệt này đồng ý hủy đơn đã duyệt.</summary>
    public DateTime? RevokeAgreedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ApprovalRequest ApprovalRequest { get; set; } = null!;
    public Employee Approver { get; set; } = null!;
}

/// <summary>Bình luận và mọi thao tác trên đơn, để không mất lịch sử khi đơn bị trả lại hay đổi người duyệt.</summary>
public class ApprovalEvent
{
    public int Id { get; set; }
    public int ApprovalRequestId { get; set; }
    /// <summary>Trống là hệ thống tự làm.</summary>
    public int? EmployeeId { get; set; }
    public string Kind { get; set; } = "Comment";
    public string? Content { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ApprovalRequest ApprovalRequest { get; set; } = null!;
    public Employee? Employee { get; set; }
}

public class ApprovalDelegation
{
    public int Id { get; set; }
    public int FromUserId { get; set; }
    public int ToUserId { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public User FromUser { get; set; } = null!;
    public User ToUser { get; set; } = null!;
}

public class PayrollPeriod
{
    public int Id { get; set; }
    public string PeriodCode { get; set; } = string.Empty;
    public string PeriodType { get; set; } = "Monthly"; // Monthly, Bonus
    public int Year { get; set; }
    public int Month { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public decimal StandardWorkDays { get; set; } = 22.00m;
    public string Status { get; set; } = "Draft";
    public int? SubmittedBy { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public int? ApprovedBy { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public string? ApprovalComment { get; set; }
    public int? ClosedBy { get; set; }
    public DateTime? ClosedAt { get; set; }
    public int? PolicyId { get; set; }
    public string? PolicySnapshotJson { get; set; }
    public int? CalculatedByUserId { get; set; }
    public DateTime? CalculatedAt { get; set; }
    public int? ApprovedByUserId { get; set; }
    public bool IsTaxFiled { get; set; } = false;
    public DateTime? TaxFiledAt { get; set; }
    public int? TaxFiledByUserId { get; set; }
    public string? PaymentReference { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public User? SubmittedByUser { get; set; }
    public User? ApprovedByUser { get; set; }
    public User? ClosedByUser { get; set; }
    public ICollection<Payslip> Payslips { get; set; } = new List<Payslip>();
}

public class Payslip
{
    public int Id { get; set; }
    public int PayrollPeriodId { get; set; }
    public int EmployeeId { get; set; }
    public decimal StandardWorkDays { get; set; } = 22.00m;
    public decimal ActualWorkDays { get; set; } = 0.00m;
    public decimal PaidLeaveDays { get; set; } = 0.00m;
    public decimal UnpaidLeaveDays { get; set; } = 0.00m;
    public decimal OvertimeHours { get; set; } = 0.00m;

    public decimal BaseSalary { get; set; } = 0.00m;
    public decimal Allowances { get; set; } = 0.00m;
    public decimal OvertimePay { get; set; } = 0.00m;
    public decimal Bonus { get; set; } = 0.00m;
    public decimal GrossSalary { get; set; } = 0.00m;

    public decimal BHXH_Employee { get; set; } = 0.00m;
    public decimal BHYT_Employee { get; set; } = 0.00m;
    public decimal BHTN_Employee { get; set; } = 0.00m;

    public decimal BHXH_Employer { get; set; } = 0.00m;
    public decimal BHYT_Employer { get; set; } = 0.00m;
    public decimal BHTN_Employer { get; set; } = 0.00m;

    public decimal TaxableIncome { get; set; } = 0.00m;
    public decimal PersonalDeduction { get; set; } = 11000000.00m;
    public decimal DependentDeduction { get; set; } = 0.00m;
    public decimal PIT_Tax { get; set; } = 0.00m;
    public decimal OtherDeductions { get; set; } = 0.00m;

    public decimal NetSalary { get; set; } = 0.00m;
    public decimal? NetSalaryOverride { get; set; }
    public string? NetSalaryOverrideReason { get; set; }
    public int? NetSalaryOverrideByUserId { get; set; }
    public DateTime? NetSalaryOverrideAt { get; set; }
    public string? EmploymentTypeSnapshot { get; set; }
    public string? SalaryTypeSnapshot { get; set; }
    public decimal InsuranceSalaryBase { get; set; } = 0.00m;
    public string? TaxCalculationMethod { get; set; }
    public string? TaxMethod { get; set; } // Progressive | Flat10Percent | Commitment08Exempt
    public decimal TaxExemptIncome { get; set; } = 0.00m;
    public decimal OtTaxExemptAmount { get; set; } = 0.00m;
    public int DependentsAppliedCount { get; set; } = 0;
    public decimal TotalDeductionsForTax { get; set; } = 0.00m;
    public decimal AssessableIncome { get; set; } = 0.00m;
    public decimal EmployerBhxh { get; set; } = 0.00m;
    public decimal EmployerBhyt { get; set; } = 0.00m;
    public decimal EmployerBhtn { get; set; } = 0.00m;
    public decimal EmployerUnionFee { get; set; } = 0.00m;
    public decimal TotalEmployerCost { get; set; } = 0.00m;
    public string? CalculationBreakdownJson { get; set; }
    public string? FeedbackJson { get; set; }
    public bool HasOpenFeedback { get; set; }
    public string Status { get; set; } = "Draft";
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public PayrollPeriod PayrollPeriod { get; set; } = null!;
    public Employee Employee { get; set; } = null!;
}
