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
    DateOnly? CarriedOverExpireDate = null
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
    decimal MaxCarryOverDays,
    DateOnly ExpireDate,
    int ProcessedEmployees,
    decimal TotalDaysCarriedOver
);

