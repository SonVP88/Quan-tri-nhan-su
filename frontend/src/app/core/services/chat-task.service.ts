import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  ChatTask,
  ChatTaskListResponse,
  ChatTaskStatus,
  ChatTaskSummary,
  CreateChatTaskPayload,
  UpdateChatTaskPayload
} from '../models/chat-task.model';

@Injectable({ providedIn: 'root' })
export class ChatTaskService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/tasks`;

  readonly summary = signal<ChatTaskSummary>({
    todoCount: 0,
    inProgressCount: 0,
    overdueCount: 0,
    doneCount: 0
  });
  readonly myPendingCount = signal<number>(0);

  getTasks(filters?: {
    scope?: string;
    status?: string;
    priority?: string;
    overdueOnly?: boolean;
    keyword?: string;
  }): Observable<ApiResponse<ChatTaskListResponse>> {
    let params = new HttpParams();
    if (filters?.scope) params = params.set('scope', filters.scope);
    if (filters?.status) params = params.set('status', filters.status);
    if (filters?.priority) params = params.set('priority', filters.priority);
    if (filters?.overdueOnly) params = params.set('overdueOnly', 'true');
    if (filters?.keyword) params = params.set('keyword', filters.keyword);

    return this.http.get<ApiResponse<ChatTaskListResponse>>(this.baseUrl, { params }).pipe(
      tap((res) => {
        if (res.success && res.data?.summary) {
          this.summary.set(res.data.summary);
          if (!filters?.scope || filters.scope === 'assigned_to_me') {
            this.myPendingCount.set(res.data.summary.todoCount + res.data.summary.inProgressCount);
          }
        }
      })
    );
  }

  refreshMyPendingCount(): void {
    this.getTasks({ scope: 'assigned_to_me' }).subscribe();
  }

  createTask(payload: CreateChatTaskPayload): Observable<ApiResponse<ChatTask>> {
    return this.http.post<ApiResponse<ChatTask>>(this.baseUrl, payload).pipe(
      tap(() => this.refreshMyPendingCount())
    );
  }

  updateTask(id: number, payload: UpdateChatTaskPayload): Observable<ApiResponse<ChatTask>> {
    return this.http.put<ApiResponse<ChatTask>>(`${this.baseUrl}/${id}`, payload).pipe(
      tap(() => this.refreshMyPendingCount())
    );
  }

  updateStatus(id: number, status: ChatTaskStatus): Observable<ApiResponse<ChatTask>> {
    return this.http.patch<ApiResponse<ChatTask>>(`${this.baseUrl}/${id}/status`, { status }).pipe(
      tap(() => this.refreshMyPendingCount())
    );
  }

  deleteTask(id: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/${id}`).pipe(
      tap(() => this.refreshMyPendingCount())
    );
  }
}

