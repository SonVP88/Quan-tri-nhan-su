export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface Department {
  id: number;
  departmentCode: string;
  departmentName: string;
  parentId?: number;
  parentName?: string;
  managerId?: number;
  managerName?: string;
  managerCode?: string;
  level: number;
  sortOrder: number;
  isActive: boolean;
  employeeCount: number;
}

export interface DepartmentTree {
  id: number;
  departmentCode: string;
  departmentName: string;
  parentId?: number;
  managerId?: number;
  managerName?: string;
  managerCode?: string;
  level: number;
  sortOrder: number;
  directEmployeeCount: number;
  totalEmployeeCount: number;
  children: DepartmentTree[];
}

export interface EmployeeListItem {
  id: number;
  employeeCode: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  avatarUrl?: string;
  departmentId: number;
  departmentName: string;
  positionId: number;
  positionName: string;
  managerId?: number;
  managerName?: string;
  hireDate: string;
  status: 'Probation' | 'Official' | 'Resigned' | 'OnLeave' | string;
  baseSalary?: number | null;
}

export interface EmployeeContractSummary {
  id: number;
  contractNumber: string;
  contractType: string;
  startDate: string;
  endDate?: string;
  baseSalary?: number | null;
  allowanceAmount?: number | null;
  status: string;
  fileUrl?: string;
}

export interface EmployeeLeaveBalance {
  id: number;
  leaveTypeCode: string;
  leaveTypeName: string;
  year: number;
  totalDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
}

export interface EmployeeDirectReport {
  id: number;
  employeeCode: string;
  fullName: string;
  positionName: string;
  status: string;
}

export interface Employee360 {
  id: number;
  employeeCode: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  dateOfBirth?: string;
  gender?: string;
  identityCardNumber?: string;
  taxCode?: string;
  socialInsuranceNo?: string;
  dependentCount: number;
  address?: string;
  avatarUrl?: string;
  departmentId: number;
  departmentName: string;
  positionId: number;
  positionName: string;
  managerId?: number;
  managerName?: string;
  defaultShiftId?: number;
  defaultShiftName?: string;
  hireDate: string;
  officialDate?: string;
  terminationDate?: string;
  status: string;
  baseSalary?: number | null;
  bankAccountNo?: string;
  bankName?: string;
  directReports: EmployeeDirectReport[];
  contracts: EmployeeContractSummary[];
  leaveBalances: EmployeeLeaveBalance[];
}

export interface ContractItem {
  id: number;
  contractNumber: string;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  contractType: string;
  startDate: string;
  endDate?: string;
  baseSalary: number;
  allowanceAmount: number;
  signedDate?: string;
  status: string;
  fileUrl?: string;
  notes?: string;
  daysRemaining?: number | null;
}

export interface PositionLookup {
  id: number;
  positionCode: string;
  positionName: string;
  departmentId?: number;
  jobLevel: number;
}

export interface WorkShiftLookup {
  id: number;
  shiftCode: string;
  shiftName: string;
  workingHours: number;
}

