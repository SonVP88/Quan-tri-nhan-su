namespace QTNSHRM.Models;

public record KpiSummaryDto(
    int TotalEmployees,
    int NewHiresThisMonth,
    decimal HeadcountChangePercent,
    decimal TurnoverRate,
    int PendingApprovals,
    int ExpiringContractsCount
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
    int AbsentCount
);

public record MonthlyPayrollPointDto(
    string MonthLabel,
    decimal TotalGrossSalary,
    decimal TotalNetSalary
);

public record HrAnalyticsDashboardDto(
    KpiSummaryDto Kpis,
    IReadOnlyList<DepartmentHeadcountDto> DepartmentDistribution,
    IReadOnlyList<HeadcountTrendPointDto> HeadcountTrend,
    AttendanceBreakdownDto AttendanceBreakdown,
    IReadOnlyList<MonthlyPayrollPointDto>? MonthlyPayrollTrend
);

