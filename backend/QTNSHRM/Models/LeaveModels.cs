namespace QTNSHRM.Models;

public record LeaveTypeDto(
    int Id,
    string LeaveTypeCode,
    string LeaveTypeName,
    decimal DefaultDaysPerYear,
    bool IsPaid,
    bool RequiresAttachment,
    string? Description,
    bool IsActive
);

public record CreateLeaveTypeRequest(
    string LeaveTypeCode,
    string LeaveTypeName,
    decimal DefaultDaysPerYear,
    bool IsPaid,
    bool RequiresAttachment,
    string? Description
);

public record UpdateLeaveTypeRequest(
    string LeaveTypeName,
    decimal DefaultDaysPerYear,
    bool IsPaid,
    bool RequiresAttachment,
    string? Description,
    bool IsActive
);

public record LeaveBalanceDto(
    int Id,
    int EmployeeId,
    string EmployeeCode,
    string EmployeeName,
    int LeaveTypeId,
    string LeaveTypeCode,
    string LeaveTypeName,
    bool IsPaid,
    int Year,
    decimal TotalDays,
    decimal UsedDays,
    decimal PendingDays,
    decimal RemainingDays,
    decimal CarriedOverDays = 0m,
    DateOnly? CarriedOverExpireDate = null,
    decimal AnnualQuotaDays = 0m
);

public record AdjustLeaveBalanceRequest(
    int EmployeeId,
    int LeaveTypeId,
    int Year,
    decimal TotalDays
);

public record ValidateLeaveBalanceRequest(
    int LeaveTypeId,
    decimal RequestedDays,
    int? Year = null
);

public record ValidateLeaveBalanceResponse(
    bool IsValid,
    string Message,
    decimal RemainingDays
);

public record LeaveRolloverResultDto(
    int FromYear,
    int ToYear,
    string CarryMode,
    decimal? MaxCarryOverDays,
    DateOnly? ExpireDate,
    int ProcessedEmployees,
    decimal TotalDaysCarriedOver
);

public record LeaveRolloverRowDto(
    int EmployeeId,
    string EmployeeCode,
    string EmployeeName,
    string DepartmentName,
    decimal UnusedDays,
    decimal CarryDays,
    decimal LostDays,
    decimal NewQuotaDays,
    bool AlreadyOpened
);

public record LeaveRolloverPreviewDto(
    int FromYear,
    int ToYear,
    string CarryMode,
    decimal? MaxCarryOverDays,
    DateOnly? ExpireDate,
    IReadOnlyList<LeaveRolloverRowDto> Rows
);

public record LeavePolicyDto(
    int Id,
    string PolicyName,
    string? TargetEmploymentType,
    int? TargetDepartmentId,
    string? TargetDepartmentName,
    int LeaveTypeId,
    string LeaveTypeCode,
    string LeaveTypeName,
    decimal AnnualQuotaDays,
    decimal MonthlyAccrualDays,
    int SeniorityBonusEveryYears,
    decimal SeniorityBonusDays,
    bool AllowProbationUse,
    bool IsActive
);

public record UpsertLeavePolicyRequest(
    string PolicyName,
    string? TargetEmploymentType,
    int? TargetDepartmentId,
    int LeaveTypeId,
    decimal AnnualQuotaDays,
    decimal MonthlyAccrualDays,
    int SeniorityBonusEveryYears = 5,
    decimal SeniorityBonusDays = 1m,
    bool AllowProbationUse = false,
    bool IsActive = true
);

public record LeaveLedgerDto(
    int Id,
    int EmployeeId,
    string EmployeeCode,
    string EmployeeName,
    int LeaveTypeId,
    string LeaveTypeCode,
    string LeaveTypeName,
    int Year,
    string TransactionType,
    decimal DeltaDays,
    decimal BalanceAfter,
    string? ReferenceType,
    int? ReferenceId,
    string? Note,
    DateTime CreatedAt
);

public record HolidayCalendarItemDto(string Date, string Name);

public record LeaveCalendarItemDto(
    int EmployeeId,
    string EmployeeName,
    string DepartmentName,
    DateOnly StartDate,
    DateOnly EndDate,
    string Session,
    string? LeaveTypeName,
    bool IsPending
);
