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
  userId?: number | null;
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

export interface EmployeeHistoryItem {
  id: number;
  employeeId: number;
  eventType: string;
  effectiveDate: string;
  oldValueJson?: string;
  newValueJson?: string;
  note?: string;
  createdAt: string;
}

export interface ProvisionedAccountItem {
  userId: number;
  email: string;
  temporaryPassword: string;
  mustChangePassword: boolean;
}

export interface EmployeeAssetItem {
  id: number;
  employeeId: number;
  assetCode: string;
  assetName: string;
  category: string;
  serialNumber?: string;
  assignedDate: string;
  returnedDate?: string;
  status: 'Assigned' | 'Returned' | 'Lost' | string;
  note?: string;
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
  identityNumber?: string;
  identityIssueDate?: string;
  identityIssuePlace?: string;
  emergencyContactJson?: string;
  dependentsJson?: string;
  onboardingChecklistJson?: string;
  facePhotoUrl?: string;
  hasRegisteredFace?: boolean;
  hasPendingFace?: boolean;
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
  employmentType?: string;
  salaryType?: string;
  insuranceSalary?: number | null;
  probationRate?: number;
  hourlyRate?: number | null;
  hasTaxCommitment08?: boolean;
  bankAccountNo?: string;
  bankName?: string;
  userId?: number;
  userIsActive?: boolean;
  directReports: EmployeeDirectReport[];
  contracts: EmployeeContractSummary[];
  leaveBalances: EmployeeLeaveBalance[];
  histories?: EmployeeHistoryItem[];
  provisionedAccount?: ProvisionedAccountItem | null;
  assets?: EmployeeAssetItem[];
  unreturnedAssetWarnings?: EmployeeAssetItem[];
}

export interface ContractItem {
  employeeAvatarUrl?: string | null;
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
  hasSuccessor?: boolean;
}

export interface RenewContractPayload {
  contractNumber: string;
  contractType: string;
  startDate: string;
  endDate: string | null;
  baseSalary: number;
  allowanceAmount: number;
  signedDate: string | null;
  notes: string | null;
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

export interface RoleLookup {
  id: number;
  roleCode: string;
  roleName: string;
}

export interface FaceRegistrationStatus {
  hasRegisteredFace: boolean;
  facePhotoUrl?: string | null;
  /** Ảnh mới gửi, đang chờ Nhân sự duyệt. */
  pendingPhotoUrl?: string | null;
  /** Lý do Nhân sự từ chối ảnh gần nhất. */
  reviewNote?: string | null;
}

export interface FaceReviewItem {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  departmentName?: string | null;
  avatarUrl?: string | null;
  photoUrl: string;
  currentPhotoUrl?: string | null;
}
