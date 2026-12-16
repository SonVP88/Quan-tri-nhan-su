import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  ContractItem,
  Department,
  DepartmentTree,
  Employee360,
  EmployeeAssetItem,
  EmployeeListItem,
  FaceRegistrationStatus,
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
  }): Observable<ApiResponse<PagedResult<EmployeeListItem>>> {
    let params = new HttpParams()
      .set('page', String(query.page ?? 1))
      .set('pageSize', String(query.pageSize ?? 10));

    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.departmentId) params = params.set('departmentId', String(query.departmentId));
    if (query.status) params = params.set('status', query.status);

    return this.http.get<ApiResponse<PagedResult<EmployeeListItem>>>(`${this.baseUrl}/employees`, { params });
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

  registerFace(id: number, photoBase64: string, faceDescriptor: number[]): Observable<ApiResponse<Employee360>> {
    return this.http.post<ApiResponse<Employee360>>(`${this.baseUrl}/employees/${id}/register-face`, {
      photoBase64,
      faceDescriptor
    });
  }

  updateChecklist(id: number, onboardingChecklistJson: string): Observable<ApiResponse<Employee360>> {
    return this.http.put<ApiResponse<Employee360>>(`${this.baseUrl}/employees/${id}/checklist`, {
      onboardingChecklistJson
    });
  }

  getEmployeeAssets(employeeId: number): Observable<ApiResponse<EmployeeAssetItem[]>> {
    return this.http.get<ApiResponse<EmployeeAssetItem[]>>(`${this.baseUrl}/employees/${employeeId}/assets`);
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

  createContract(payload: Record<string, unknown>): Observable<ApiResponse<ContractItem>> {
    return this.http.post<ApiResponse<ContractItem>>(`${this.baseUrl}/contracts`, payload);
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
