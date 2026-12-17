namespace QTNSHRM.Data;

public class LeavePolicy
{
    public int Id { get; set; }
    public string PolicyName { get; set; } = string.Empty;
    public string? TargetEmploymentType { get; set; } // Official | Probation | PartTime | null (All)
    public int? TargetDepartmentId { get; set; }
    public int LeaveTypeId { get; set; }
    public decimal AnnualQuotaDays { get; set; } = 12m;
    public decimal MonthlyAccrualDays { get; set; } = 1m;
    public int SeniorityBonusEveryYears { get; set; } = 5;
    public decimal SeniorityBonusDays { get; set; } = 1m;
    public bool AllowProbationUse { get; set; } = false;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Department? TargetDepartment { get; set; }
    public LeaveType LeaveType { get; set; } = null!;
}

public class LeaveLedger
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public int LeaveTypeId { get; set; }
    public int Year { get; set; }
    public string TransactionType { get; set; } = string.Empty; // InitialAccrual | Used | Restored | CarryOver | Adjustment | CompOffEarned
    public decimal DeltaDays { get; set; }
    public decimal BalanceAfter { get; set; }
    public string? ReferenceType { get; set; }
    public int? ReferenceId { get; set; }
    public string? Note { get; set; }
    public int? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Employee Employee { get; set; } = null!;
    public LeaveType LeaveType { get; set; } = null!;
}

