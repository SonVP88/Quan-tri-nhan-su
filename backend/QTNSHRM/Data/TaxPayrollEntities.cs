using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace QTNSHRM.Data;

[Table("TaxInsurancePolicies")]
public class TaxInsurancePolicy
{
    [Key]
    public int Id { get; set; }
    [MaxLength(100)]
    public string VersionName { get; set; } = string.Empty;
    public DateOnly EffectiveFrom { get; set; }
    public bool IsActive { get; set; } = true;
    [Column(TypeName = "decimal(18,2)")]
    public decimal PersonalDeduction { get; set; } = 11_000_000m;
    [Column(TypeName = "decimal(18,2)")]
    public decimal DependentDeduction { get; set; } = 4_400_000m;
    public string TaxBracketsJson { get; set; } = "[]";
    [Column(TypeName = "decimal(18,2)")]
    public decimal FlatTaxThreshold { get; set; } = 2_000_000m;
    [Column(TypeName = "decimal(5,2)")]
    public decimal FlatTaxRate { get; set; } = 10.00m;
    [Column(TypeName = "decimal(18,2)")]
    public decimal LunchAllowanceTaxFreeCap { get; set; } = 730_000m;
    [Column(TypeName = "decimal(18,2)")]
    public decimal PhoneAllowanceTaxFreeCap { get; set; } = 500_000m;
    public bool OvertimeFullyExempt { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SocialInsuranceCap { get; set; } = 46_800_000m;
    [Column(TypeName = "decimal(18,2)")]
    public decimal UnemploymentInsuranceCap { get; set; } = 99_200_000m;
    public string EmployeeRatesJson { get; set; } = "{\"bhxh\":0.08,\"bhyt\":0.015,\"bhtn\":0.01}";
    public string EmployerRatesJson { get; set; } = "{\"bhxh\":0.175,\"bhyt\":0.03,\"bhtn\":0.01,\"unionFee\":0.02}";
    public int? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[Table("EmployeeTaxProfiles")]
public class EmployeeTaxProfile
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.None)]
    public int EmployeeId { get; set; }
    [MaxLength(30)]
    public string? TaxCode { get; set; }
    public bool HasCommitment08 { get; set; }
    public int? Commitment08Year { get; set; }
    [MaxLength(500)]
    public string? Commitment08DocUrl { get; set; }
    [MaxLength(20)]
    public string VerificationStatus { get; set; } = "Pending"; // Pending | Verified | Rejected
    public int? VerifiedByUserId { get; set; }
    public DateTime? VerifiedAt { get; set; }

    [ForeignKey(nameof(EmployeeId))]
    public Employee? Employee { get; set; }
}

[Table("EmployeeDependents")]
public class EmployeeDependent
{
    [Key]
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    [MaxLength(150)]
    public string FullName { get; set; } = string.Empty;
    [MaxLength(50)]
    public string Relationship { get; set; } = string.Empty;
    [MaxLength(30)]
    public string? IdentityNumber { get; set; }
    [MaxLength(30)]
    public string? TaxCode { get; set; }
    public DateOnly EffectiveFrom { get; set; }
    public DateOnly? EffectiveTo { get; set; }
    [MaxLength(500)]
    public string? ProofDocUrl { get; set; }
    [MaxLength(20)]
    public string VerificationStatus { get; set; } = "Pending"; // Pending | Verified | Rejected
    public int? VerifiedByUserId { get; set; }
    public DateTime? VerifiedAt { get; set; }

    [ForeignKey(nameof(EmployeeId))]
    public Employee? Employee { get; set; }
}

[Table("PayrollAdjustments")]
public class PayrollAdjustment
{
    [Key]
    public int Id { get; set; }
    public int PayrollPeriodId { get; set; }
    public int EmployeeId { get; set; }
    [MaxLength(20)]
    public string AdjustmentType { get; set; } = "Bonus"; // Bonus | Allowance | Deduction | RetroPay
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;
    [Column(TypeName = "decimal(18,2)")]
    public decimal Amount { get; set; }
    public bool IsTaxable { get; set; } = true;
    [MaxLength(500)]
    public string Reason { get; set; } = string.Empty;
    public int CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    /// <summary>Phiếu lương có sai lệch; có giá trị khi đây là khoản bù/thu hồi chuyển sang kỳ lương sau.</summary>
    public int? SourcePayslipId { get; set; }
    /// <summary>Kỳ lương đã nhận khoản bù/thu hồi; null là đang chờ.</summary>
    public int? AppliedPeriodId { get; set; }

    [ForeignKey(nameof(PayrollPeriodId))]
    public PayrollPeriod? PayrollPeriod { get; set; }
    [ForeignKey(nameof(EmployeeId))]
    public Employee? Employee { get; set; }
}

