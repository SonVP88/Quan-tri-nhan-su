namespace QTNSHRM.Data;

public class ProbationReview
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public int ReviewerUserId { get; set; }
    public DateOnly ProbationStartDate { get; set; }
    public DateOnly ProbationEndDate { get; set; }
    public string? SelfReviewJson { get; set; }
    public string? ManagerEvaluationJson { get; set; }
    public decimal? OverallScore { get; set; }
    public string? Result { get; set; } // Pass, Extend, Fail
    public decimal? ProposedBaseSalary { get; set; }
    public decimal? ProposedInsuranceSalary { get; set; }
    public int? ExtendDays { get; set; }
    public string Status { get; set; } = "PendingSelfReview"; // PendingSelfReview, PendingManager, PendingHRApproval, Approved, Rejected
    public int? ApprovedByUserId { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public string? HrNote { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public Employee Employee { get; set; } = null!;
    public User ReviewerUser { get; set; } = null!;
    public User? ApprovedByUser { get; set; }
}

