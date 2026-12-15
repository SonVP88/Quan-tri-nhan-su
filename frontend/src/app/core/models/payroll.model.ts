export interface PayrollPeriodItem {
  id: number;
  periodCode: string;
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  standardWorkDays: number;
  status: 'Open' | 'Processing' | 'Closed' | 'Paid' | string;
  closedAt?: string;
  payslipCount: number;
  totalNetSalary: number;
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
  status: 'Draft' | 'Confirmed' | 'Paid' | string;
  notes?: string;
}

