import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { PayrollPeriodItem, PayslipItem } from '../models/payroll.model';

@Injectable({ providedIn: 'root' })
export class PayrollService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/payroll`;

  getPeriods(): Observable<ApiResponse<PayrollPeriodItem[]>> {
    return this.http.get<ApiResponse<PayrollPeriodItem[]>>(`${this.baseUrl}/periods`);
  }

  createPeriod(year: number, month: number, standardWorkDays = 22, periodType: 'Monthly' | 'Bonus' = 'Monthly'): Observable<ApiResponse<PayrollPeriodItem>> {
    return this.http.post<ApiResponse<PayrollPeriodItem>>(`${this.baseUrl}/periods`, {
      year,
      month,
      standardWorkDays,
      periodType
    });
  }

  getPayslipsByPeriod(periodId: number): Observable<ApiResponse<PayslipItem[]>> {
    return this.http.get<ApiResponse<PayslipItem[]>>(`${this.baseUrl}/periods/${periodId}/payslips`);
  }

  calculatePeriod(periodId: number): Observable<ApiResponse<PayslipItem[]>> {
    return this.http.post<ApiResponse<PayslipItem[]>>(`${this.baseUrl}/${periodId}/calculate`, {});
  }

  updatePayslipAdjustment(
    payslipId: number,
    payload: {
      allowances: number;
      bonus: number;
      otherDeductions: number;
      notes?: string;
      netSalaryOverride?: number | null;
      netSalaryOverrideReason?: string | null;
    }
  ): Observable<ApiResponse<PayslipItem>> {
    return this.http.put<ApiResponse<PayslipItem>>(`${this.baseUrl}/payslips/${payslipId}`, payload);
  }

  submitPeriod(periodId: number): Observable<ApiResponse<PayrollPeriodItem>> {
    return this.http.post<ApiResponse<PayrollPeriodItem>>(`${this.baseUrl}/${periodId}/submit`, {});
  }

  approvePeriod(periodId: number, comment?: string): Observable<ApiResponse<PayrollPeriodItem>> {
    return this.http.post<ApiResponse<PayrollPeriodItem>>(`${this.baseUrl}/${periodId}/approve`, { comment });
  }

  rejectPeriod(periodId: number, comment: string): Observable<ApiResponse<PayrollPeriodItem>> {
    return this.http.post<ApiResponse<PayrollPeriodItem>>(`${this.baseUrl}/${periodId}/reject`, { comment });
  }

  lockPeriod(periodId: number): Observable<ApiResponse<PayrollPeriodItem>> {
    return this.http.post<ApiResponse<PayrollPeriodItem>>(`${this.baseUrl}/${periodId}/lock`, {});
  }

  publishPeriod(periodId: number): Observable<ApiResponse<PayrollPeriodItem>> {
    return this.http.post<ApiResponse<PayrollPeriodItem>>(`${this.baseUrl}/${periodId}/publish`, {});
  }

  getMyPayslips(): Observable<ApiResponse<PayslipItem[]>> {
    return this.http.get<ApiResponse<PayslipItem[]>>(`${this.baseUrl}/my-payslips`);
  }

  exportPayrollExcel(periodId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/periods/${periodId}/export-excel`, { responseType: 'blob' });
  }

  exportBankTransferExcel(periodId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${periodId}/export-bank-transfer`, { responseType: 'blob' });
  }

  submitPayslipFeedback(payslipId: number, message: string, resolve = false): Observable<ApiResponse<PayslipItem>> {
    return this.http.post<ApiResponse<PayslipItem>>(`${this.baseUrl}/payslips/${payslipId}/feedback`, {
      message,
      resolve
    });
  }

  exportPayslipPdf(payslipId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/payslips/${payslipId}/export-pdf`, { responseType: 'blob' });
  }
}
