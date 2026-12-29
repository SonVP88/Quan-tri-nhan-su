export interface SelfContractItem {
  id: number;
  contractNumber: string;
  contractType: string;
  startDate: string;
  endDate?: string;
  status: string;
  hasFile: boolean;
}

export interface SelfProfileItem {
  employeeId: number;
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
  taxCode?: string;
  socialInsuranceNo?: string;
  dependentCount: number;
  address?: string;
  bankAccountNo?: string;
  bankName?: string;
  departmentName: string;
  positionName: string;
  hireDate: string;
  contracts: SelfContractItem[];
}

export interface ProfileChangePayload {
  phoneNumber?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  identityCardNumber?: string | null;
  identityNumber?: string | null;
  identityIssueDate?: string | null;
  identityIssuePlace?: string | null;
  emergencyContactJson?: string | null;
  dependentsJson?: string | null;
  taxCode?: string | null;
  socialInsuranceNo?: string | null;
  address?: string | null;
  bankAccountNo?: string | null;
  bankName?: string | null;
  reason?: string | null;
}

export interface EmployeeDocumentItem {
  employeeAvatarUrl?: string | null;
  id: number;
  employeeId: number;
  documentType: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  expiryDate?: string;
  status: 'Pending' | 'Approved' | 'Rejected' | string;
  reviewNote?: string;
  uploadedAt: string;
  reviewedAt?: string;
  reviewedByName?: string;
  employeeName?: string;
  employeeCode?: string;
  departmentName?: string;
}
