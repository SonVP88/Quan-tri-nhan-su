using System.Text.Json.Serialization;
using QTNSHRM.Common;

namespace QTNSHRM.Models;

public record EmployeeListDto(
    int Id,
    string EmployeeCode,
    string FullName,
    string Email,
    string? PhoneNumber,
    string? AvatarUrl,
    int DepartmentId,
    string DepartmentName,
    int PositionId,
    string PositionName,
    int? ManagerId,
    string? ManagerName,
    DateOnly HireDate,
    string Status,
    decimal? BaseSalary
);

public record EmployeeContractSummaryDto(
    int Id,
    string ContractNumber,
    string ContractType,
    DateOnly StartDate,
    DateOnly? EndDate,
    decimal? BaseSalary,
    decimal? AllowanceAmount,
    string Status,
    string? FileUrl
);

public record EmployeeLeaveBalanceDto(
    int Id,
    string LeaveTypeCode,
    string LeaveTypeName,
    int Year,
    decimal TotalDays,
    decimal UsedDays,
    decimal PendingDays,
    decimal RemainingDays
);

public record EmployeeDirectReportDto(
    int Id,
    string EmployeeCode,
    string FullName,
    string PositionName,
    string Status
);

public record EmployeeHistoryDto(
    int Id,
    int EmployeeId,
    string EventType,
    DateOnly EffectiveDate,
    string? OldValueJson,
    string? NewValueJson,
    string? Note,
    DateTime CreatedAt
);

public record ProvisionedAccountDto(
    int UserId,
    string Email,
    string TemporaryPassword,
    bool MustChangePassword
);

public record RegisterFaceRequest(
    /// <summary>Nhìn thẳng, quay trái, quay phải.</summary>
    FaceShot[] Shots
);

/// <summary>Ảnh chụp và khung khuôn mặt trong ảnh: x, y, rộng, cao.</summary>
public record FaceShot(string PhotoBase64, double[] Box);

public record FaceReviewItemDto(
    int EmployeeId,
    string EmployeeCode,
    string FullName,
    string? DepartmentName,
    string? AvatarUrl,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string PhotoUrl,
    /// <summary>Ảnh gốc đang dùng, để đối chiếu khi nhân viên chụp lại.</summary>
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? CurrentPhotoUrl
);

/// <summary>PhotoUrl là ảnh người duyệt đang xem, để không duyệt nhầm khi nhân viên vừa gửi ảnh khác.</summary>
public record ReviewFaceRequest(bool Approve, string PhotoUrl, string? Note = null);

public record FaceRegistrationStatusDto(
    bool HasRegisteredFace,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? FacePhotoUrl,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? PendingPhotoUrl = null,
    string? ReviewNote = null
);

public record UpdateChecklistRequest(
    string OnboardingChecklistJson
);

public record EmployeeAssetDto(
    int Id,
    int EmployeeId,
    string AssetCode,
    string AssetName,
    string Category,
    string? SerialNumber,
    DateOnly AssignedDate,
    DateOnly? ReturnedDate,
    string Status,
    string? Note
);

public record UpsertEmployeeAssetRequest(
    string AssetCode,
    string AssetName,
    string Category,
    string? SerialNumber,
    DateOnly AssignedDate,
    DateOnly? ReturnedDate,
    string Status = "Assigned",
    string? Note = null
);

public record Employee360Dto(
    int Id,
    string EmployeeCode,
    string FullName,
    string Email,
    string? PhoneNumber,
    DateOnly? DateOfBirth,
    string? Gender,
    string? IdentityCardNumber,
    string? IdentityNumber,
    DateOnly? IdentityIssueDate,
    string? IdentityIssuePlace,
    string? EmergencyContactJson,
    string? DependentsJson,
    string? OnboardingChecklistJson,
    [property: JsonConverter(typeof(SignedPhotoUrlConverter))] string? FacePhotoUrl,
    bool HasRegisteredFace,
    bool HasPendingFace,
    string? TaxCode,
    string? SocialInsuranceNo,
    int DependentCount,
    string? Address,
    string? AvatarUrl,
    int DepartmentId,
    string DepartmentName,
    int PositionId,
    string PositionName,
    int? ManagerId,
    string? ManagerName,
    int? DefaultShiftId,
    string? DefaultShiftName,
    DateOnly HireDate,
    DateOnly? OfficialDate,
    DateOnly? TerminationDate,
    string Status,
    decimal? BaseSalary,
    string EmploymentType,
    string SalaryType,
    decimal? InsuranceSalary,
    decimal ProbationRate,
    decimal? HourlyRate,
    bool HasTaxCommitment08,
    string? BankAccountNo,
    string? BankName,
    int? UserId,
    bool? UserIsActive,
    IReadOnlyList<EmployeeDirectReportDto> DirectReports,
    IReadOnlyList<EmployeeContractSummaryDto> Contracts,
    IReadOnlyList<EmployeeLeaveBalanceDto> LeaveBalances,
    IReadOnlyList<EmployeeHistoryDto> Histories,
    ProvisionedAccountDto? ProvisionedAccount = null,
    IReadOnlyList<EmployeeAssetDto>? Assets = null,
    IReadOnlyList<EmployeeAssetDto>? UnreturnedAssetWarnings = null
);

public record CreateEmployeeRequest(
    string EmployeeCode,
    string FullName,
    string Email,
    string? PhoneNumber,
    DateOnly? DateOfBirth,
    string? Gender,
    string? IdentityCardNumber,
    string? TaxCode,
    string? SocialInsuranceNo,
    int DependentCount,
    string? Address,
    int DepartmentId,
    int PositionId,
    int? ManagerId,
    int? DefaultShiftId,
    DateOnly HireDate,
    DateOnly? OfficialDate,
    string Status,
    decimal BaseSalary,
    string? BankAccountNo,
    string? BankName,
    bool AutoCreateAccount = false,
    int? RoleId = null,
    string? IdentityNumber = null,
    DateOnly? IdentityIssueDate = null,
    string? IdentityIssuePlace = null,
    string? EmergencyContactJson = null,
    string? DependentsJson = null,
    string? OnboardingChecklistJson = null,
    string EmploymentType = "Official",
    string SalaryType = "Gross",
    decimal? InsuranceSalary = null,
    decimal ProbationRate = 85.00m,
    decimal? HourlyRate = null,
    bool HasTaxCommitment08 = false
);

public record UpdateEmployeeRequest(
    string FullName,
    string? PhoneNumber,
    DateOnly? DateOfBirth,
    string? Gender,
    string? IdentityCardNumber,
    string? TaxCode,
    string? SocialInsuranceNo,
    int DependentCount,
    string? Address,
    int DepartmentId,
    int PositionId,
    int? ManagerId,
    int? DefaultShiftId,
    DateOnly? OfficialDate,
    DateOnly? TerminationDate,
    string Status,
    decimal BaseSalary,
    string? BankAccountNo,
    string? BankName,
    string? IdentityNumber = null,
    DateOnly? IdentityIssueDate = null,
    string? IdentityIssuePlace = null,
    string? EmergencyContactJson = null,
    string? DependentsJson = null,
    string? OnboardingChecklistJson = null,
    string EmploymentType = "Official",
    string SalaryType = "Gross",
    decimal? InsuranceSalary = null,
    decimal ProbationRate = 85.00m,
    decimal? HourlyRate = null,
    bool HasTaxCommitment08 = false
);
