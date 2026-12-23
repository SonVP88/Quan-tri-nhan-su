namespace QTNSHRM.Models;

public record KpiSummaryDto(
    int TotalEmployees,
    int NewHiresThisMonth,
    decimal HeadcountChangePercent,
    decimal TurnoverRate,
    int PendingApprovals,
    int ExpiringContractsCount,
    int HeadcountAtPeriodStart = 0,
    int ResignationsInPeriod = 0
);

public record DepartmentHeadcountDto(
    string DepartmentName,
    int EmployeeCount
);

public record HeadcountTrendPointDto(
    string MonthLabel,
    int NewHires,
    int Resignations
);

public record AttendanceBreakdownDto(
    int OnTimeCount,
    int LateCount,
    int OnLeaveCount,
    int AbsentCount,
    decimal TotalLateMinutes = 0m,
    decimal AbsenceRatePercent = 0m,
    int EarlyLeaveCount = 0
);

public record MonthlyPayrollPointDto(
    string MonthLabel,
    decimal TotalGrossSalary,
    decimal TotalNetSalary,
    decimal TotalEmployerCost = 0m
);

public record LeaveAnalyticsDto(
    decimal PaidLeaveDays,
    decimal UnpaidLeaveDays,
    int PendingLeaveRequests,
    decimal LeaveBalanceRemaining
);

public record OvertimeAnalyticsDto(
    decimal TotalOvertimeHours,
    decimal PendingApprovalHours,
    int PendingApprovalRequests
);

public record AnalyticsDepartmentReportDto(
    int DepartmentId,
    string DepartmentName,
    int Headcount,
    int NewHires,
    int Resignations,
    int PresentDays,
    decimal PaidLeaveDays,
    decimal UnpaidLeaveDays,
    decimal OvertimeHours,
    decimal? PayrollGross,
    decimal? PayrollNet,
    decimal? EmployerCost
);

public record HrAnalyticsDashboardDto(
    KpiSummaryDto Kpis,
    IReadOnlyList<DepartmentHeadcountDto> DepartmentDistribution,
    IReadOnlyList<HeadcountTrendPointDto> HeadcountTrend,
    AttendanceBreakdownDto AttendanceBreakdown,
    IReadOnlyList<MonthlyPayrollPointDto>? MonthlyPayrollTrend,
    DateOnly PeriodStartDate = default,
    DateOnly PeriodEndDate = default,
    LeaveAnalyticsDto? LeaveSummary = null,
    OvertimeAnalyticsDto? OvertimeSummary = null,
    IReadOnlyList<AnalyticsDepartmentReportDto>? DepartmentDetails = null
);
