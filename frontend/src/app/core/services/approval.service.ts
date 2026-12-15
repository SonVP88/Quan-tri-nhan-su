import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  ApprovalCenterResponse,
  ApprovalRequestItem,
  NotificationItem
} from '../models/approval.model';

@Injectable({ providedIn: 'root' })
export class ApprovalService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  getCenter(): Observable<ApiResponse<ApprovalCenterResponse>> {
    return this.http.get<ApiResponse<ApprovalCenterResponse>>(`${this.baseUrl}/approvals/center`);
  }

  createRequest(payload: Record<string, unknown>): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals`, payload);
  }

  approve(id: number, comment?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/approve`, { comment });
  }

  reject(id: number, comment?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/reject`, { comment });
  }

  cancel(id: number, comment?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/cancel`, { comment });
  }

  getNotifications(): Observable<ApiResponse<NotificationItem[]>> {
    return this.http.get<ApiResponse<NotificationItem[]>>(`${this.baseUrl}/notifications`);
  }

  markAllNotificationsRead(): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/notifications/mark-all-read`, {});
  }
}

