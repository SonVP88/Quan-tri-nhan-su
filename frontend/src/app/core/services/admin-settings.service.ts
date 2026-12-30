import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';

export interface CompanyProfileSettings {
  companyName: string;
  taxCode: string;
  address: string;
  logoUrl: string;
  hotline: string;
}

export interface CompanySmtpSettings {
  host: string;
  port: number;
  enableSsl: boolean;
  username: string;
  password: string;
  fromEmail: string;
  fromName: string;
  enableEmail: boolean;
  notifyOnPayslip: boolean;
  notifyOnContractExpiry: boolean;
  notifyOnApproval: boolean;
}

export interface HolidayRuleItem {
  date: string;
  name: string;
}

export interface AttendanceRulesSettings {
  requireFaceMatch: boolean;
  requireLivenessCheck: boolean;
  faceMatchThreshold: number;
  requireOfficeWifi: boolean;
  allowWfhBypassWifi: boolean;
  standardHoursPerDay: number;
  annualLeaveSeniorityYears: number;
  leaveCarryOverMode: 'All' | 'Limited' | 'None';
  maxLeaveCarryOverDays: number;
  carryOverExpiry: 'Never' | 'Date';
  carryOverExpireMonthDay: string;
  holidays: HolidayRuleItem[];
}

/** Một bước trên luồng duyệt. Cách ghi người duyệt xem flow-config.ts. */
export interface ApprovalNodeRule {
  id: string;
  approvers: string[];
  mode: 'All' | 'Any' | 'Sequential';
  /** Các nhóm nối bằng "hoặc", trong một nhóm nối bằng "và". Trống là luôn cần bước này. */
  conditions: ApprovalConditionRule[][];
  whenEmpty: string;
  whenRequester: 'Skip' | 'DirectManager' | 'DepartmentHead';
  allowTransfer: boolean;
  allowAddApprover: boolean;
  allowReturn: boolean;
  requireComment: boolean;
  requireSignature: boolean;
  hiddenFields: string[];
  editableFields: string[];
}

export interface ApprovalConditionRule {
  field: string;
  op: string;
  value: string;
}

/** Ai được gửi mẫu đơn; cả ba danh sách trống là mọi nhân viên. */
export interface ApprovalSubmitScope {
  departmentIds: number[];
  roleCodes: string[];
  employeeIds: number[];
}

export interface ApprovalTemplateRuleItem {
  requestType: string;
  isEnabled: boolean;
  steps?: string[];
  autoCcRoles?: string[];
  formFields?: ApprovalFormFieldRule[];
  nodes?: ApprovalNodeRule[] | null;
  submitScope?: ApprovalSubmitScope | null;
  ccHiddenFields?: string[] | null;
  allowWithdraw?: boolean;
  allowRevoke?: boolean;
  /** Số ngày sau khi duyệt còn được xin hủy hoặc sửa; 0 là không giới hạn. */
  revokeWithinDays?: number;
  allowModify?: boolean;
  modifyWithinDays?: number;
}

export interface ApprovalFormFieldRule {
  key: string;
  label: string;
  fieldType: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox' | string;
  required: boolean;
  options?: string[];
}

export interface FinanceTierRule {
  maxAmount: number | null;
  roles: string[];
}

export interface ApprovalWorkflowRulesSettings {
  templates: ApprovalTemplateRuleItem[];
  leaveManagerMaxDays: number;
  otManagerMaxHours: number;
  escalateAfterDays: number;
  businessTripAmountThreshold: number;
  businessTripDaysThreshold: number;
  financeTiers: FinanceTierRule[];
  allowDelegation: boolean;
  autoMergeDuplicateApprover: boolean;
  dedupMode?: 'First' | 'Consecutive' | 'None' | null;
  autoTriggers?: ApprovalAutoTriggerRule[];
}

export interface ApprovalAutoTriggerRule {
  event: 'Approved' | 'Rejected' | 'Withdrawn' | string;
  action: string;
  roles: string[];
  message?: string;
}

export interface TaxBracketRule {
  from: number;
  to: number | null;
  rate: number;
}

export interface AllowanceTemplateRule {
  code: string;
  name: string;
  defaultAmount: number;
  isTaxExempt: boolean;
}

export interface PayrollRulesSettings {
  socialInsuranceRate: number;
  healthInsuranceRate: number;
  unemploymentInsuranceRate: number;
  socialInsuranceEmployerRate: number;
  healthInsuranceEmployerRate: number;
  unemploymentInsuranceEmployerRate: number;
  socialInsuranceCap: number;
  unemploymentInsuranceCap: number;
  personalDeduction: number;
  dependentDeduction: number;
  probationDefaultRate: number;
  insuranceMinWorkDays: number;
  netVarianceWarningPercent: number;
  flatTaxThreshold: number;
  flatTaxRate: number;
  otWeekdayRate: number;
  otWeekendRate: number;
  otHolidayRate: number;
  requireMultiLevelApproval: boolean;
  taxBrackets: TaxBracketRule[];
  allowanceTemplates: AllowanceTemplateRule[];
}

export interface AutomationRulesSettings {
  contractExpiryAlertDays: number[];
  probationReviewAlertDaysBefore: number;
  dailyJobHour: number;
  autoDisableAccountOnResign: boolean;
  forceChangePasswordFirstLogin: boolean;
  autoOnboardingChecklist: boolean;
  autoOffboardingOnResign: boolean;
  autoExpireContracts: boolean;
  probationDays: number;
  probationDaysByPosition: { positionId: number; days: number }[];
  lifecycleTemplates: LifecycleTemplateItem[];
}

export interface LifecycleTemplateItem {
  workflowType: 'Onboarding' | 'Offboarding';
  title: string;
  assigneeRole: 'Employee' | 'Manager' | 'HR' | 'IT' | 'CB';
  dueDays: number;
}

export interface SystemSettingItem {
  settingKey: string;
  category: string;
  value: unknown;
  description?: string;
  updatedAt: string;
}

export interface PublicSystemSettings {
  company: CompanyProfileSettings;
  requireFaceMatch: boolean;
  requireLivenessCheck: boolean;
  faceMatchThreshold: number;
  approvalTemplates: ApprovalTemplateRuleItem[];
  enabledAiSkills?: string[];
  botName?: string | null;
}

export interface AdminRoleItem {
  id: number;
  roleCode: string;
  roleName: string;
  description?: string;
  permissions: string[];
  dataScope: 'All' | 'DepartmentSubtree' | 'Self' | string;
  isActive: boolean;
}

export interface AccountItem {
  userId: number;
  email: string;
  fullName: string;
  employeeCode?: string | null;
  departmentName?: string | null;
  positionName?: string | null;
  isActive: boolean;
  roleIds: number[];
  roleNames: string[];
  isManager: boolean;
  isSuperAdmin: boolean;
  canEdit: boolean;
}
export interface AssignableRole { id: number; roleCode: string; roleName: string; description?: string | null; }

@Injectable({ providedIn: 'root' })
export class AdminSettingsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/admin/settings`;

  getAllSettings(): Observable<ApiResponse<SystemSettingItem[]>> {
    return this.http.get<ApiResponse<SystemSettingItem[]>>(this.baseUrl);
  }

  getPublicSettings(): Observable<ApiResponse<PublicSystemSettings>> {
    return this.http.get<ApiResponse<PublicSystemSettings>>(`${this.baseUrl}/public`);
  }

  updateSetting(key: string, value: unknown): Observable<ApiResponse<SystemSettingItem>> {
    return this.http.put<ApiResponse<SystemSettingItem>>(`${this.baseUrl}/${encodeURIComponent(key)}`, value);
  }

  testSmtp(toEmail: string): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/test-smtp`, { toEmail });
  }

  getAccounts(): Observable<ApiResponse<{ accounts: AccountItem[]; roles: AssignableRole[] }>> {
    return this.http.get<ApiResponse<{ accounts: AccountItem[]; roles: AssignableRole[] }>>(`${environment.apiUrl}/admin/accounts`);
  }

  updateAccountRoles(userId: number, roleIds: number[]): Observable<ApiResponse<AccountItem>> {
    return this.http.put<ApiResponse<AccountItem>>(`${environment.apiUrl}/admin/accounts/${userId}/roles`, { roleIds });
  }

  getRoles(): Observable<ApiResponse<AdminRoleItem[]>> {
    return this.http.get<ApiResponse<AdminRoleItem[]>>(`${this.baseUrl}/roles`);
  }

  createRole(payload: {
    roleCode: string;
    roleName: string;
    description?: string;
    permissions: string[];
    dataScope: string;
  }): Observable<ApiResponse<AdminRoleItem>> {
    return this.http.post<ApiResponse<AdminRoleItem>>(`${this.baseUrl}/roles`, payload);
  }

  updateRole(
    id: number,
    payload: {
      roleCode: string;
      roleName: string;
      description?: string;
      permissions: string[];
      dataScope: string;
    }
  ): Observable<ApiResponse<AdminRoleItem>> {
    return this.http.put<ApiResponse<AdminRoleItem>>(`${this.baseUrl}/roles/${id}`, payload);
  }
}
