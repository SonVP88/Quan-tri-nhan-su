using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace QTNSHRM.Data;

[Table("LifecycleChecklistTasks")]
public class LifecycleChecklistTask
{
    [Key]
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    [MaxLength(20)]
    public string WorkflowType { get; set; } = "Onboarding"; // Onboarding | Offboarding
    [MaxLength(300)]
    public string Title { get; set; } = string.Empty;
    [MaxLength(50)]
    public string Category { get; set; } = "HR"; // IT | HR | Admin | Manager
    public int? AssigneeUserId { get; set; }
    public int? WorkTaskId { get; set; }
    public bool IsCompleted { get; set; }
    public DateTime? CompletedAt { get; set; }
    public DateTime? DueDate { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[Table("OkrObjectives")]
public class OkrObjective
{
    [Key]
    public int Id { get; set; }
    [MaxLength(300)]
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int OwnerUserId { get; set; }
    public int? DepartmentId { get; set; }
    [MaxLength(50)]
    public string Cycle { get; set; } = "Q4-2026";
    [Column(TypeName = "decimal(5,2)")]
    public decimal Progress { get; set; }
    [MaxLength(30)]
    public string Status { get; set; } = "Active"; // Active | Completed | AtRisk
    public int? ProbationReviewId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<OkrKeyResult> KeyResults { get; set; } = new List<OkrKeyResult>();
}

[Table("OkrKeyResults")]
public class OkrKeyResult
{
    [Key]
    public int Id { get; set; }
    public int ObjectiveId { get; set; }
    [MaxLength(300)]
    public string Title { get; set; } = string.Empty;
    [Column(TypeName = "decimal(18,2)")]
    public decimal TargetValue { get; set; } = 100;
    [Column(TypeName = "decimal(18,2)")]
    public decimal CurrentValue { get; set; }
    [MaxLength(30)]
    public string Unit { get; set; } = "%";
    public int? LinkedTaskId { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(ObjectiveId))]
    public OkrObjective? Objective { get; set; }
}

