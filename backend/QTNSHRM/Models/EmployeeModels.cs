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

public record Employee360Dto(
    int Id,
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
    string? BankAccountNo,
    string? BankName,
    IReadOnlyList<EmployeeDirectReportDto> DirectReports,
    IReadOnlyList<EmployeeContractSummaryDto> Contracts,
    IReadOnlyList<EmployeeLeaveBalanceDto> LeaveBalances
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
    string? BankName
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
    string? BankName
);

