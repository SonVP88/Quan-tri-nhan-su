export interface KpiSummary {
  totalEmployees: number;
  newHiresThisMonth: number;
  headcountChangePercent: number;
  turnoverRate: number;
  pendingApprovals: number;
  expiringContractsCount: number;
}

export interface DepartmentHeadcount {
  departmentName: string;
  employeeCount: number;
}

export interface HeadcountTrendPoint {
  monthLabel: string;
  newHires: number;
  resignations: number;
}

export interface AttendanceBreakdown {
  onTimeCount: number;
  lateCount: number;
  onLeaveCount: number;
  absentCount: number;
}

export interface MonthlyPayrollPoint {
  monthLabel: string;
  totalGrossSalary: number;
  totalNetSalary: number;
}

export interface HrAnalyticsDashboard {
  kpis: KpiSummary;
  departmentDistribution: DepartmentHeadcount[];
  headcountTrend: HeadcountTrendPoint[];
  attendanceBreakdown: AttendanceBreakdown;
  monthlyPayrollTrend?: MonthlyPayrollPoint[] | null;
}

