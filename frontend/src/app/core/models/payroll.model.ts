export interface PayrollPeriodItem {
  id: number;
  periodCode: string;
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  standardWorkDays: number;
  status: 'Draft' | 'Calculated' | 'PendingApproval' | 'Approved' | 'Locked' | 'Paid' | string;
  submittedBy?: number;
  submittedAt?: string;
  approvedBy?: number;
  approvedAt?: string;
  approvalComment?: string;
  closedAt?: string;
  payslipCount: number;
  totalNetSalary: number;
  totalGrossSalary?: number;
  periodType?: 'Monthly' | 'Bonus' | string;
  openFeedbackCount?: number;
}

export interface PayslipItem {
  id: number;
  payrollPeriodId: number;
  periodCode: string;
  year: number;
  month: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  positionName: string;
  standardWorkDays: number;
  actualWorkDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  overtimeHours: number;
  baseSalary: number;
  allowances: number;
  overtimePay: number;
  bonus: number;
  grossSalary: number;
  bhxH_Employee: number;
  bhyT_Employee: number;
  bhtN_Employee: number;
  bhxH_Employer: number;
  bhyT_Employer: number;
  bhtN_Employer: number;
  taxableIncome: number;
  personalDeduction: number;
  dependentDeduction: number;
  piT_Tax: number;
  otherDeductions: number;
  netSalary: number;
  employmentTypeSnapshot?: string;
  salaryTypeSnapshot?: string;
  insuranceSalaryBase?: number;
  taxCalculationMethod?: string;
  calculationBreakdownJson?: string;
  status: 'Draft' | 'Confirmed' | 'Paid' | string;
  notes?: string;
  feedbackJson?: string;
  hasOpenFeedback?: boolean;
  autoNetSalary?: number | null;
  netSalaryOverride?: number | null;
  netSalaryOverrideReason?: string | null;
}

export interface PayslipFeedbackMessage {
  userId: number;
  senderName: string;
  senderRole: string;
  message: string;
  createdAt: string;
  kind?: 'Question' | 'Reply' | 'Resolved' | null;
  /** Khoản chuyển sang kỳ lương sau: dương là bù thêm, âm là trừ. */
  adjustmentAmount?: number | null;
}
