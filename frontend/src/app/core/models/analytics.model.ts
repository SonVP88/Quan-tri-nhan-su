export interface KpiSummary {
  totalEmployees: number;
  newHiresThisMonth: number;
  headcountChangePercent: number;
  turnoverRate: number;
  pendingApprovals: number;
  expiringContractsCount: number;
  headcountAtPeriodStart: number;
  resignationsInPeriod: number;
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
  totalLateMinutes: number;
  absenceRatePercent: number;
  earlyLeaveCount: number;
}

export interface MonthlyPayrollPoint {
  monthLabel: string;
  totalGrossSalary: number;
  totalNetSalary: number;
  totalEmployerCost: number;
}

export interface LeaveAnalytics {
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  pendingLeaveRequests: number;
  leaveBalanceRemaining: number;
}

export interface OvertimeAnalytics {
  totalOvertimeHours: number;
  pendingApprovalHours: number;
  pendingApprovalRequests: number;
}

export interface AnalyticsDepartmentReport {
  departmentId: number;
  departmentName: string;
  headcount: number;
  newHires: number;
  resignations: number;
  presentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  overtimeHours: number;
  payrollGross?: number | null;
  payrollNet?: number | null;
  employerCost?: number | null;
}

export interface HrAnalyticsDashboard {
  kpis: KpiSummary;
  departmentDistribution: DepartmentHeadcount[];
  headcountTrend: HeadcountTrendPoint[];
  attendanceBreakdown: AttendanceBreakdown;
  monthlyPayrollTrend?: MonthlyPayrollPoint[] | null;
  periodStartDate: string;
  periodEndDate: string;
  leaveSummary?: LeaveAnalytics | null;
  overtimeSummary?: OvertimeAnalytics | null;
  departmentDetails?: AnalyticsDepartmentReport[] | null;
}
