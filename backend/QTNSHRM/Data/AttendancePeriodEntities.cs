namespace QTNSHRM.Data;

public class AttendancePeriod
{
    public int Id { get; set; }
    public int Month { get; set; }
    public int Year { get; set; }
    public string Status { get; set; } = "Open"; // Open, Confirming, Locked
    public DateTime? ConfirmDeadline { get; set; }
    public DateTime? LockedAt { get; set; }
    public int? LockedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public User? LockedByUser { get; set; }
    public ICollection<EmployeeAttendanceConfirmation> Confirmations { get; set; } = new List<EmployeeAttendanceConfirmation>();
}

public class EmployeeAttendanceConfirmation
{
    public int Id { get; set; }
    public int AttendancePeriodId { get; set; }
    public int EmployeeId { get; set; }
    public string Status { get; set; } = "Pending"; // Pending, Confirmed, Disputed
    public string? DisputeNote { get; set; }
    public DateTime? ConfirmedAt { get; set; }

    public AttendancePeriod AttendancePeriod { get; set; } = null!;
    public Employee Employee { get; set; } = null!;
}

public class EmployeeSalaryHistory
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public DateOnly EffectiveDate { get; set; }
    public string EmploymentStatus { get; set; } = "Probation"; // Probation, Official, PartTime
    public decimal BaseSalary { get; set; }
    public decimal InsuranceSalary { get; set; }
    public decimal? ProbationRate { get; set; } // % lương được hưởng khi EmploymentStatus = Probation
    public string? Reason { get; set; }
    public int? SourceProbationReviewId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Employee Employee { get; set; } = null!;
}

