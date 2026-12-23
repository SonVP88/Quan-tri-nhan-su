import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  EmployeeDocumentItem,
  ProfileChangePayload,
  SelfProfileItem
} from '../models/self-service.model';

@Injectable({ providedIn: 'root' })
export class SelfServiceService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}`;

  getMyProfile(): Observable<ApiResponse<SelfProfileItem>> {
    return this.http.get<ApiResponse<SelfProfileItem>>(`${this.baseUrl}/self-service/profile`);
  }

  createProfileChangeRequest(payload: ProfileChangePayload): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/self-service/profile-change-requests`, payload);
  }

  getMyDocuments(): Observable<ApiResponse<EmployeeDocumentItem[]>> {
    return this.http.get<ApiResponse<EmployeeDocumentItem[]>>(`${this.baseUrl}/self-service/documents`);
  }

  uploadDocument(file: File, documentType: string, expiryDate?: string | null): Observable<ApiResponse<EmployeeDocumentItem>> {
    const form = new FormData();
    form.append('file', file);
    form.append('documentType', documentType);
    if (expiryDate) form.append('expiryDate', expiryDate);
    return this.http.post<ApiResponse<EmployeeDocumentItem>>(`${this.baseUrl}/self-service/documents`, form);
  }

  downloadDocument(documentId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/self-service/documents/${documentId}/download`, { responseType: 'blob' });
  }

  withdrawDocument(documentId: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/self-service/documents/${documentId}`);
  }

  getPendingDocuments(): Observable<ApiResponse<EmployeeDocumentItem[]>> {
    return this.http.get<ApiResponse<EmployeeDocumentItem[]>>(`${this.baseUrl}/self-service/documents/pending`);
  }

  getReviewQueue(): Observable<ApiResponse<EmployeeDocumentItem[]>> {
    return this.http.get<ApiResponse<EmployeeDocumentItem[]>>(`${this.baseUrl}/self-service/documents/review-queue`);
  }

  reviewDocument(documentId: number, status: 'Approved' | 'Rejected', note?: string): Observable<ApiResponse<EmployeeDocumentItem>> {
    return this.http.put<ApiResponse<EmployeeDocumentItem>>(
      `${this.baseUrl}/self-service/documents/${documentId}/review`, { status, note });
  }

  uploadEmployeeDocument(employeeId: number, file: File, documentType: string): Observable<ApiResponse<EmployeeDocumentItem>> {
    const form = new FormData();
    form.append('file', file);
    form.append('documentType', documentType);
    return this.http.post<ApiResponse<EmployeeDocumentItem>>(`${this.baseUrl}/self-service/employees/${employeeId}/documents`, form);
  }

  getEmployeeDocuments(employeeId: number): Observable<ApiResponse<EmployeeDocumentItem[]>> {
    return this.http.get<ApiResponse<EmployeeDocumentItem[]>>(`${this.baseUrl}/employees/${employeeId}/documents`);
  }

  downloadEmployeeDocument(documentId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/employees/documents/${documentId}/download`, { responseType: 'blob' });
  }

  downloadContract(contractId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/contracts/${contractId}/download`, { responseType: 'blob' });
  }
}
