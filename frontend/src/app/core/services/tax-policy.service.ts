import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';

export interface TaxInsurancePolicyItem {
  id: number;
  versionName: string;
  effectiveFrom: string;
  isActive: boolean;
  personalDeduction: number;
  dependentDeduction: number;
  taxBracketsJson: string;
  flatTaxThreshold: number;
  flatTaxRate: number;
  lunchAllowanceTaxFreeCap: number;
  phoneAllowanceTaxFreeCap: number;
  socialInsuranceCap: number;
  unemploymentInsuranceCap: number;
  employeeRatesJson: string;
  employerRatesJson: string;
  createdAt: string;
}

export interface EmployeeTaxProfileItem {
  employeeId: number;
  taxCode?: string | null;
  hasCommitment08: boolean;
  commitment08Year?: number | null;
  commitment08DocUrl?: string | null;
  verificationStatus: 'Pending' | 'Verified' | 'Rejected';
  verifiedAt?: string | null;
}

export interface EmployeeDependentItem {
  id: number;
  employeeId: number;
  fullName: string;
  relationship: string;
  identityNumber?: string | null;
  taxCode?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  proofDocUrl?: string | null;
  verificationStatus: 'Pending' | 'Verified' | 'Rejected';
}

export interface PayrollAdjustmentItem {
  id: number;
  payrollPeriodId: number;
  employeeId: number;
  adjustmentType: 'Bonus' | 'Allowance' | 'Deduction' | 'RetroPay';
  title: string;
  amount: number;
  isTaxable: boolean;
  reason: string;
  createdAt: string;
}

export interface PreFlightCheckResult {
  blockingErrors: string[];
  warnings: string[];
  canSubmit: boolean;
}

@Injectable({ providedIn: 'root' })
export class TaxPolicyService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  getPolicies(): Observable<ApiResponse<TaxInsurancePolicyItem[]>> {
    return this.http.get<ApiResponse<TaxInsurancePolicyItem[]>>(`${this.apiUrl}/admin/tax-policies`);
  }

  createPolicy(payload: any): Observable<ApiResponse<TaxInsurancePolicyItem>> {
    return this.http.post<ApiResponse<TaxInsurancePolicyItem>>(`${this.apiUrl}/admin/tax-policies`, payload);
  }

  getTaxProfile(employeeId: number): Observable<ApiResponse<EmployeeTaxProfileItem>> {
    return this.http.get<ApiResponse<EmployeeTaxProfileItem>>(`${this.apiUrl}/employees/${employeeId}/tax-profile`);
  }

  upsertTaxProfile(employeeId: number, payload: any): Observable<ApiResponse<EmployeeTaxProfileItem>> {
    return this.http.put<ApiResponse<EmployeeTaxProfileItem>>(`${this.apiUrl}/employees/${employeeId}/tax-profile`, payload);
  }

  verifyTaxProfile(employeeId: number, status: 'Verified' | 'Rejected'): Observable<ApiResponse<EmployeeTaxProfileItem>> {
    return this.http.patch<ApiResponse<EmployeeTaxProfileItem>>(`${this.apiUrl}/tax-profiles/${employeeId}/verify`, { status });
  }

  getDependents(employeeId: number): Observable<ApiResponse<EmployeeDependentItem[]>> {
    return this.http.get<ApiResponse<EmployeeDependentItem[]>>(`${this.apiUrl}/employees/${employeeId}/dependents`);
  }

  createDependent(employeeId: number, payload: any): Observable<ApiResponse<EmployeeDependentItem>> {
    return this.http.post<ApiResponse<EmployeeDependentItem>>(`${this.apiUrl}/employees/${employeeId}/dependents`, payload);
  }

  verifyDependent(id: number, status: 'Verified' | 'Rejected'): Observable<ApiResponse<EmployeeDependentItem>> {
    return this.http.patch<ApiResponse<EmployeeDependentItem>>(`${this.apiUrl}/dependents/${id}/verify`, { status });
  }

  preFlightCheck(periodId: number): Observable<ApiResponse<PreFlightCheckResult>> {
    return this.http.get<ApiResponse<PreFlightCheckResult>>(`${this.apiUrl}/payroll/periods/${periodId}/precheck`);
  }

  getAdjustments(periodId: number): Observable<ApiResponse<PayrollAdjustmentItem[]>> {
    return this.http.get<ApiResponse<PayrollAdjustmentItem[]>>(`${this.apiUrl}/payroll/periods/${periodId}/adjustments`);
  }

  addAdjustment(periodId: number, payload: any): Observable<ApiResponse<PayrollAdjustmentItem>> {
    return this.http.post<ApiResponse<PayrollAdjustmentItem>>(`${this.apiUrl}/payroll/periods/${periodId}/adjustments`, payload);
  }

  deleteAdjustment(id: number): Observable<ApiResponse<any>> {
    return this.http.delete<ApiResponse<any>>(`${this.apiUrl}/payroll/adjustments/${id}`);
  }

  emergencyUnlock(periodId: number, reason: string): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(`${this.apiUrl}/payroll/periods/${periodId}/emergency-unlock`, { reason });
  }

  markTaxFiled(periodId: number, paymentReference?: string): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(`${this.apiUrl}/payroll/periods/${periodId}/tax-filed`, { paymentReference: paymentReference || null });
  }

  exportTaxDeclaration(periodId: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/payroll/periods/${periodId}/export/tax-declaration`, { responseType: 'blob' });
  }

  exportInsuranceSummary(periodId: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/payroll/periods/${periodId}/export/insurance-summary`, { responseType: 'blob' });
  }

  exportAccountingBankTransfer(periodId: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/payroll/periods/${periodId}/export/bank-transfer`, { responseType: 'blob' });
  }
}

