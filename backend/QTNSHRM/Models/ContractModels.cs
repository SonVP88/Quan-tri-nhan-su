namespace QTNSHRM.Models;

public record ContractDto(
    int Id,
    string ContractNumber,
    int EmployeeId,
    string EmployeeCode,
    string EmployeeName,
    string DepartmentName,
    string ContractType,
    DateOnly StartDate,
    DateOnly? EndDate,
    decimal BaseSalary,
    decimal AllowanceAmount,
    DateOnly? SignedDate,
    string Status,
    string? FileUrl,
    string? Notes,
    int? DaysRemaining,
    bool HasSuccessor = false,
    string? EmployeeAvatarUrl = null
);

public record CreateContractRequest(
    string ContractNumber,
    int EmployeeId,
    string ContractType,
    DateOnly StartDate,
    DateOnly? EndDate,
    decimal BaseSalary,
    decimal AllowanceAmount,
    DateOnly? SignedDate,
    string Status,
    string? Notes
);

public record UpdateContractRequest(
    string ContractType,
    DateOnly StartDate,
    DateOnly? EndDate,
    decimal BaseSalary,
    decimal AllowanceAmount,
    DateOnly? SignedDate,
    string Status,
    string? Notes
);

public record RenewContractRequest(
    string ContractNumber,
    string ContractType,
    DateOnly StartDate,
    DateOnly? EndDate,
    decimal BaseSalary,
    decimal AllowanceAmount,
    DateOnly? SignedDate,
    string? Notes
);
