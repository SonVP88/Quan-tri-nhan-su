import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  ContractItem,
  RenewContractPayload,
  Department,
  DepartmentTree,
  Employee360,
  EmployeeAssetItem,
  EmployeeListItem,
  FaceRegistrationStatus,
  FaceReviewItem,
  PagedResult,
  PositionLookup,
  RoleLookup,
  WorkShiftLookup
} from '../models/core-hr.model';

@Injectable({ providedIn: 'root' })
export class CoreHrService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  // Departments
  getDepartments(): Observable<ApiResponse<Department[]>> {
    return this.http.get<ApiResponse<Department[]>>(`${this.baseUrl}/departments`);
  }

  getDepartmentTree(): Observable<ApiResponse<DepartmentTree[]>> {
    return this.http.get<ApiResponse<DepartmentTree[]>>(`${this.baseUrl}/departments/tree`);
  }

  getDepartmentMembers(departmentId: number): Observable<ApiResponse<EmployeeListItem[]>> {
    return this.http.get<ApiResponse<EmployeeListItem[]>>(`${this.baseUrl}/departments/${departmentId}/members`);
  }

  createDepartment(payload: { departmentCode: string; departmentName: string; parentId?: number | null; managerId?: number | null }): Observable<ApiResponse<Department>> {
    return this.http.post<ApiResponse<Department>>(`${this.baseUrl}/departments`, payload);
  }

  updateDepartment(id: number, payload: { departmentName: string; parentId?: number | null; managerId?: number | null; sortOrder: number; isActive: boolean }): Observable<ApiResponse<Department>> {
    return this.http.put<ApiResponse<Department>>(`${this.baseUrl}/departments/${id}`, payload);
  }

  // Employees
  getEmployees(query: {
    page?: number;
    pageSize?: number;
    search?: string;
    departmentId?: number | null;
    status?: string;
    sortBy?: string;
    sortDesc?: boolean;
  }): Observable<ApiResponse<PagedResult<EmployeeListItem>>> {
    const params = this.employeeFilter(query)
      .set('page', String(query.page ?? 1))
      .set('pageSize', String(query.pageSize ?? 10));

    return this.http.get<ApiResponse<PagedResult<EmployeeListItem>>>(`${this.baseUrl}/employees`, { params });
  }

  exportEmployees(query: { search?: string; departmentId?: number | null; status?: string; sortBy?: string; sortDesc?: boolean }): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/employees/export`, { params: this.employeeFilter(query), responseType: 'blob' });
  }

  private employeeFilter(q: { search?: string; departmentId?: number | null; status?: string; sortBy?: string; sortDesc?: boolean }): HttpParams {
    let params = new HttpParams();
    if (q.search?.trim()) params = params.set('search', q.search.trim());
    if (q.departmentId) params = params.set('departmentId', String(q.departmentId));
    if (q.status) params = params.set('status', q.status);
    if (q.sortBy) params = params.set('sortBy', q.sortBy).set('sortDesc', String(!!q.sortDesc));
    return params;
  }

  getEmployee360(id: number): Observable<ApiResponse<Employee360>> {
    return this.http.get<ApiResponse<Employee360>>(`${this.baseUrl}/employees/${id}`);
  }

  getRoleLookups(): Observable<ApiResponse<RoleLookup[]>> {
    return this.http.get<ApiResponse<RoleLookup[]>>(`${this.baseUrl}/lookups/roles`);
  }

  getMyFaceStatus(): Observable<ApiResponse<FaceRegistrationStatus>> {
    return this.http.get<ApiResponse<FaceRegistrationStatus>>(`${this.baseUrl}/employees/me/face-status`);
  }

  createEmployee(payload: Record<string, unknown>): Observable<ApiResponse<Employee360>> {
    return this.http.post<ApiResponse<Employee360>>(`${this.baseUrl}/employees`, payload);
  }

  updateEmployee(id: number, payload: Record<string, unknown>): Observable<ApiResponse<Employee360>> {
    return this.http.put<ApiResponse<Employee360>>(`${this.baseUrl}/employees/${id}`, payload);
  }

  deleteEmployee(id: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/employees/${id}`);
  }

  /** Thứ tự ảnh: nhìn thẳng, quay trái, quay phải. */
  registerFace(id: number, shots: { photoBase64: string; box: number[] }[]): Observable<ApiResponse<Employee360>> {
    return this.http.post<ApiResponse<Employee360>>(`${this.baseUrl}/employees/${id}/register-face`, { shots });
  }

  getFaceReviews(): Observable<ApiResponse<FaceReviewItem[]>> {
    return this.http.get<ApiResponse<FaceReviewItem[]>>(`${this.baseUrl}/employees/face-reviews`);
  }

  reviewFace(item: FaceReviewItem, approve: boolean, note?: string): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/employees/${item.employeeId}/face-review`, { approve, photoUrl: item.photoUrl, note });
  }

  updateChecklist(id: number, onboardingChecklistJson: string): Observable<ApiResponse<Employee360>> {
    return this.http.put<ApiResponse<Employee360>>(`${this.baseUrl}/employees/${id}/checklist`, {
      onboardingChecklistJson
    });
  }

  createEmployeeAsset(employeeId: number, payload: Record<string, unknown>): Observable<ApiResponse<EmployeeAssetItem>> {
    return this.http.post<ApiResponse<EmployeeAssetItem>>(`${this.baseUrl}/employees/${employeeId}/assets`, payload);
  }

  updateEmployeeAsset(employeeId: number, assetId: number, payload: Record<string, unknown>): Observable<ApiResponse<EmployeeAssetItem>> {
    return this.http.put<ApiResponse<EmployeeAssetItem>>(`${this.baseUrl}/employees/${employeeId}/assets/${assetId}`, payload);
  }

  deleteEmployeeAsset(employeeId: number, assetId: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/employees/${employeeId}/assets/${assetId}`);
  }

  downloadEmployeeTemplate(): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/employees/import-template`, { responseType: 'blob' });
  }

  importEmployeesExcel(file: File): Observable<ApiResponse<{ importedCount: number; failedCount: number; errors: { row: number; message: string }[] }>> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ApiResponse<{ importedCount: number; failedCount: number; errors: { row: number; message: string }[] }>>(
      `${this.baseUrl}/employees/import`,
      formData
    );
  }

  // Contracts
  getContracts(employeeId?: number, status?: string): Observable<ApiResponse<ContractItem[]>> {
    let params = new HttpParams();
    if (employeeId) params = params.set('employeeId', String(employeeId));
    if (status) params = params.set('status', status);
    return this.http.get<ApiResponse<ContractItem[]>>(`${this.baseUrl}/contracts`, { params });
  }

  getExpiringContracts(days = 30): Observable<ApiResponse<ContractItem[]>> {
    return this.http.get<ApiResponse<ContractItem[]>>(`${this.baseUrl}/contracts/expiring`, {
      params: new HttpParams().set('days', String(days))
    });
  }

  exportContracts(query: { search?: string; status?: string; expiringDays?: number }): Observable<Blob> {
    let params = new HttpParams();
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.status) params = params.set('status', query.status);
    if (query.expiringDays) params = params.set('expiringDays', String(query.expiringDays));
    return this.http.get(`${this.baseUrl}/contracts/export`, { params, responseType: 'blob' });
  }

  createContract(payload: Record<string, unknown>): Observable<ApiResponse<ContractItem>> {
    return this.http.post<ApiResponse<ContractItem>>(`${this.baseUrl}/contracts`, payload);
  }

  renewContract(contractId: number, payload: RenewContractPayload): Observable<ApiResponse<ContractItem>> {
    return this.http.post<ApiResponse<ContractItem>>(`${this.baseUrl}/contracts/${contractId}/renew`, payload);
  }

  uploadContractPdf(contractId: number, file: File): Observable<ApiResponse<ContractItem>> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ApiResponse<ContractItem>>(`${this.baseUrl}/contracts/${contractId}/upload`, formData);
  }

  // Lookups
  getPositions(): Observable<ApiResponse<PositionLookup[]>> {
    return this.http.get<ApiResponse<PositionLookup[]>>(`${this.baseUrl}/lookups/positions`);
  }

  getWorkShifts(): Observable<ApiResponse<WorkShiftLookup[]>> {
    return this.http.get<ApiResponse<WorkShiftLookup[]>>(`${this.baseUrl}/lookups/workshifts`);
  }
}
