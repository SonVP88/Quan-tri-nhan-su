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

public class LeaveTypeConfig
{
    public int Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string NameVi { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public string MinUnit { get; set; } = "HalfDay"; // Day | HalfDay | Hour
    public string CountMethod { get; set; } = "WorkingDays"; // WorkingDays | CalendarDays
    public bool IsPaid { get; set; } = true;
    public bool DeductsLeaveBalance { get; set; } = false;
    public string BalanceType { get; set; } = "None"; // None | Annual | Compensatory
    public bool AllowProbation { get; set; } = true;
    public string GenderRestriction { get; set; } = "All"; // All | Male | Female
    public decimal? MaxDaysPerRequest { get; set; }
    public decimal? MaxDaysPerYear { get; set; }
    public decimal? RequireDocThresholdDays { get; set; }
    public int AllowRetroactiveDays { get; set; } = 7;
    public int DisplayOrder { get; set; } = 0;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

