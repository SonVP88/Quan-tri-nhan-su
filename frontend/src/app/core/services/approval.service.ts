import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { ApprovalWorkflowRulesSettings } from './admin-settings.service';
import {
  ApprovalCenterResponse,
  ApprovalDelegation,
  ApprovalEventItem,
  ApprovalRequestItem,
  ApprovalTemplateInfo,
  ApproverCandidateItem,
  AttachmentItem,
  NotificationItem,
  PreviewApprovalFlowResponse
} from '../models/approval.model';

@Injectable({ providedIn: 'root' })
export class ApprovalService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  /** Số đơn chờ tôi duyệt, hiện ở menu; cập nhật mỗi lần tải trung tâm phê duyệt. */
  readonly pendingCount = signal(0);

  getCenter(): Observable<ApiResponse<ApprovalCenterResponse>> {
    return this.http.get<ApiResponse<ApprovalCenterResponse>>(`${this.baseUrl}/approvals/center`)
      .pipe(tap((res) => { if (res.success) this.pendingCount.set(res.data.pendingApprovalCount); }));
  }

  createRequest(payload: Record<string, unknown>): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals`, payload);
  }

  approve(
    id: number,
    comment?: string,
    decision?: {
      approvedCheckIn?: string;
      approvedCheckOut?: string;
      approvedMinutes?: number;
      extraFields?: Record<string, string>;
      signatureBase64?: string;
    }
  ): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/approve`, { comment, ...decision });
  }

  reject(id: number, comment?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/reject`, { comment });
  }

  withdraw(id: number, comment?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/withdraw`, { comment });
  }

  requestRevoke(id: number, reason: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/request-revoke`, { reason });
  }

  processRevoke(id: number, approved: boolean, note?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/process-revoke`, { approved, note });
  }

  remind(id: number): Observable<ApiResponse<{ notified: number }>> {
    return this.http.post<ApiResponse<{ notified: number }>>(`${this.baseUrl}/approvals/${id}/remind`, {});
  }

  uploadAttachment(file: File): Observable<ApiResponse<AttachmentItem>> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ApiResponse<AttachmentItem>>(`${this.baseUrl}/approvals/upload`, formData);
  }

  previewFlow(payload: Record<string, unknown>): Observable<ApiResponse<PreviewApprovalFlowResponse>> {
    return this.http.post<ApiResponse<PreviewApprovalFlowResponse>>(`${this.baseUrl}/approvals/preview-flow`, payload);
  }

  /** Chạy thử luồng với cấu hình chưa lưu (màn Cài đặt). */
  simulateFlow(payload: Record<string, unknown>): Observable<ApiResponse<PreviewApprovalFlowResponse>> {
    return this.http.post<ApiResponse<PreviewApprovalFlowResponse>>(`${this.baseUrl}/approvals/simulate-flow`, payload);
  }

  /** Luồng duyệt gốc của mọi mẫu đơn, dùng khi bấm về mặc định. */
  getDefaultFlow(): Observable<ApiResponse<ApprovalWorkflowRulesSettings>> {
    return this.http.get<ApiResponse<ApprovalWorkflowRulesSettings>>(`${this.baseUrl}/approvals/default-flow`);
  }

  markPaid(id: number, paymentProofUrl?: string, note?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/mark-paid`, {
      paymentProofUrl,
      note
    });
  }

  exportPdf(id: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/approvals/${id}/export-pdf`, { responseType: 'blob' });
  }

  getNotifications(): Observable<ApiResponse<NotificationItem[]>> {
    return this.http.get<ApiResponse<NotificationItem[]>>(`${this.baseUrl}/notifications`);
  }

  markAllNotificationsRead(): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/notifications/mark-all-read`, {});
  }

  batchAction(requestIds: number[], action: 'Approve' | 'Reject', comment?: string): Observable<ApiResponse<{
    totalRequested: number;
    successCount: number;
    failedCount: number;
    results: { requestId: number; requestCode: string; success: boolean; message: string }[];
  }>> {
    return this.http.post<ApiResponse<{
      totalRequested: number;
      successCount: number;
      failedCount: number;
      results: { requestId: number; requestCode: string; success: boolean; message: string }[];
    }>>(`${this.baseUrl}/approvals/batch-action`, { requestIds, action, comment });
  }

  transferStep(id: number, targetEmployeeId: number, comment?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/transfer`, { targetEmployeeId, comment });
  }

  /** targetStepOrder 0 là trả về cho người gửi sửa. */
  returnStep(id: number, targetStepOrder: number, comment: string, resumeHere: boolean): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/return`, { targetStepOrder, comment, resumeHere });
  }

  addApprover(id: number, employeeIds: number[], position: 'Before' | 'With' | 'After', mode: 'All' | 'Any', comment: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/add-approver`, {
      employeeIds,
      position,
      mode,
      comment
    });
  }

  removeApprover(id: number, stepId: number, comment?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/remove-approver`, { stepId, comment });
  }

  getTemplates(): Observable<ApiResponse<ApprovalTemplateInfo[]>> {
    return this.http.get<ApiResponse<ApprovalTemplateInfo[]>>(`${this.baseUrl}/approvals/templates`);
  }

  getEvents(id: number): Observable<ApiResponse<ApprovalEventItem[]>> {
    return this.http.get<ApiResponse<ApprovalEventItem[]>>(`${this.baseUrl}/approvals/${id}/events`);
  }

  addComment(id: number, content: string, mentionEmployeeIds: number[]): Observable<ApiResponse<ApprovalEventItem[]>> {
    return this.http.post<ApiResponse<ApprovalEventItem[]>>(`${this.baseUrl}/approvals/${id}/comments`, { content, mentionEmployeeIds });
  }

  addCc(id: number, employeeIds: number[], comment?: string): Observable<ApiResponse<ApprovalRequestItem>> {
    return this.http.post<ApiResponse<ApprovalRequestItem>>(`${this.baseUrl}/approvals/${id}/cc`, { employeeIds, comment });
  }

  getApproverCandidates(): Observable<ApiResponse<ApproverCandidateItem[]>> {
    return this.http.get<ApiResponse<ApproverCandidateItem[]>>(`${this.baseUrl}/approvals/approver-candidates`);
  }

  getDelegations(): Observable<ApiResponse<ApprovalDelegation[]>> {
    return this.http.get<ApiResponse<ApprovalDelegation[]>>(`${this.baseUrl}/approvals/delegations`);
  }

  createDelegation(payload: { toUserId: number; startDate: string; endDate: string }): Observable<ApiResponse<ApprovalDelegation>> {
    return this.http.post<ApiResponse<ApprovalDelegation>>(`${this.baseUrl}/approvals/delegations`, payload);
  }

  deleteDelegation(id: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/approvals/delegations/${id}`);
  }

  handoverApprovals(fromEmployeeId: number, toEmployeeId: number): Observable<ApiResponse<{ transferredSteps: number; affectedRequests: number }>> {
    return this.http.post<ApiResponse<{ transferredSteps: number; affectedRequests: number }>>(`${this.baseUrl}/approvals/handover`, {
      fromEmployeeId,
      toEmployeeId
    });
  }
}
