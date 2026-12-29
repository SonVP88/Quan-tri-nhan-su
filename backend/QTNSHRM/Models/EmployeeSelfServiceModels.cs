namespace QTNSHRM.Models;

public record EmployeeSelfProfileDto(
    int EmployeeId,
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
    string? TaxCode,
    string? SocialInsuranceNo,
    int DependentCount,
    string? Address,
    string? BankAccountNo,
    string? BankName,
    string DepartmentName,
    string PositionName,
    DateOnly HireDate,
    IReadOnlyList<EmployeeSelfContractDto> Contracts
);

public record EmployeeSelfContractDto(
    int Id,
    string ContractNumber,
    string ContractType,
    DateOnly StartDate,
    DateOnly? EndDate,
    string Status,
    bool HasFile
);

public record EmployeeProfileChangeRequest(
    string? PhoneNumber = null,
    DateOnly? DateOfBirth = null,
    string? Gender = null,
    string? IdentityCardNumber = null,
    string? IdentityNumber = null,
    DateOnly? IdentityIssueDate = null,
    string? IdentityIssuePlace = null,
    string? EmergencyContactJson = null,
    string? DependentsJson = null,
    string? TaxCode = null,
    string? SocialInsuranceNo = null,
    string? Address = null,
    string? BankAccountNo = null,
    string? BankName = null,
    string? Reason = null
);

public record EmployeeDocumentDto(
    int Id,
    int EmployeeId,
    string DocumentType,
    string FileName,
    string ContentType,
    long FileSize,
    DateOnly? ExpiryDate,
    string Status,
    string? ReviewNote,
    DateTime UploadedAt,
    DateTime? ReviewedAt,
    string? ReviewedByName = null,
    string? EmployeeName = null,
    string? EmployeeCode = null,
    string? DepartmentName = null,
    string? EmployeeAvatarUrl = null
);

public record EmployeeDocumentReviewRequest(string Status, string? Note = null);
