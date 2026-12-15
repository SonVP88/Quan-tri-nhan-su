namespace QTNSHRM.Data;

public class ApprovalRequest
{
    public int Id { get; set; }
    public string RequestCode { get; set; } = string.Empty;
    public int RequesterId { get; set; }
    public string RequestType { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string? Reason { get; set; }
    public string PayloadJson { get; set; } = "{}";
    public int CurrentStep { get; set; } = 1;
    public string Status { get; set; } = "Pending";
    public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Employee Requester { get; set; } = null!;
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
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ApprovalRequest ApprovalRequest { get; set; } = null!;
    public Employee Approver { get; set; } = null!;
}

public class PayrollPeriod
{
    public int Id { get; set; }
    public string PeriodCode { get; set; } = string.Empty;
    public int Year { get; set; }
    public int Month { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public decimal StandardWorkDays { get; set; } = 22.00m;
    public string Status { get; set; } = "Open";
    public int? ClosedBy { get; set; }
    public DateTime? ClosedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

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
    public string Status { get; set; } = "Draft";
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public PayrollPeriod PayrollPeriod { get; set; } = null!;
    public Employee Employee { get; set; } = null!;
}

