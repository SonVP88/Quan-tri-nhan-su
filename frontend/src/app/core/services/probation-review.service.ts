import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  CreateProbationReviewPayload,
  HrFinalizeProbationPayload,
  ProbationReview,
  SubmitManagerEvaluationPayload,
  SubmitSelfReviewPayload
} from '../models/probation-review.model';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class ProbationReviewService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly baseUrl = `${environment.apiUrl}/probation-reviews`;

  readonly pendingMyActionCount = signal<number>(0);

  getAll(filters?: {
    status?: string;
    result?: string;
    departmentId?: number;
    keyword?: string;
  }): Observable<ApiResponse<ProbationReview[]>> {
    let params = new HttpParams();
    if (filters?.status) params = params.set('status', filters.status);
    if (filters?.result) params = params.set('result', filters.result);
    if (filters?.departmentId) params = params.set('departmentId', String(filters.departmentId));
    if (filters?.keyword) params = params.set('keyword', filters.keyword);

    return this.http.get<ApiResponse<ProbationReview[]>>(this.baseUrl, { params }).pipe(
      tap((res) => {
        if (res.success && res.data && !filters?.status && !filters?.keyword) {
          this.updateBadgeCount(res.data);
        }
      })
    );
  }

  refreshPendingCount(): void {
    this.getAll().subscribe();
  }

  getById(id: number): Observable<ApiResponse<ProbationReview>> {
    return this.http.get<ApiResponse<ProbationReview>>(`${this.baseUrl}/${id}`);
  }

  createManual(payload: CreateProbationReviewPayload): Observable<ApiResponse<ProbationReview>> {
    return this.http.post<ApiResponse<ProbationReview>>(this.baseUrl, payload).pipe(
      tap(() => this.refreshPendingCount())
    );
  }

  submitSelfReview(id: number, payload: SubmitSelfReviewPayload): Observable<ApiResponse<ProbationReview>> {
    return this.http.post<ApiResponse<ProbationReview>>(`${this.baseUrl}/${id}/self-review`, payload).pipe(
      tap(() => this.refreshPendingCount())
    );
  }

  submitManagerEvaluation(id: number, payload: SubmitManagerEvaluationPayload): Observable<ApiResponse<ProbationReview>> {
    return this.http.post<ApiResponse<ProbationReview>>(`${this.baseUrl}/${id}/manager-evaluate`, payload).pipe(
      tap(() => this.refreshPendingCount())
    );
  }

  hrFinalize(id: number, payload: HrFinalizeProbationPayload): Observable<ApiResponse<ProbationReview>> {
    return this.http.post<ApiResponse<ProbationReview>>(`${this.baseUrl}/${id}/hr-finalize`, payload).pipe(
      tap(() => this.refreshPendingCount())
    );
  }

  isPendingForCurrentUser(r: ProbationReview): boolean {
    const user = this.authService.currentUser();
    if (!user) return false;
    const role = this.authService.userRole() || '';
    if (r.status === 'PendingSelfReview' && r.employeeId === user.employeeId) return true;
    if (r.status === 'PendingManager' && (r.reviewerUserId === user.userId || role === 'SuperAdmin')) return true;
    if (r.status === 'PendingHRApproval' && (role === 'HR' || role === 'SuperAdmin')) return true;
    return false;
  }

  private updateBadgeCount(list: ProbationReview[]): void {
    const count = list.filter((r) => this.isPendingForCurrentUser(r)).length;
    this.pendingMyActionCount.set(count);
  }
}

