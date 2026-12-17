import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  WorkHubLookups,
  WorkPhase,
  WorkProject,
  WorkProjectRequest,
  WorkTask,
  WorkTaskChecklistItem,
  WorkTaskComment,
  WorkTaskDetail,
  WorkTaskRequest
} from '../models/work-task.model';

@Injectable({ providedIn: 'root' })
export class WorkTaskService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/work-hub`;

  getLookups(): Observable<ApiResponse<WorkHubLookups>> {
    return this.http.get<ApiResponse<WorkHubLookups>>(`${this.baseUrl}/lookups`);
  }

  // Projects & Phases
  getProjects(includeInactive = false): Observable<ApiResponse<WorkProject[]>> {
    const params = new HttpParams().set('includeInactive', String(includeInactive));
    return this.http.get<ApiResponse<WorkProject[]>>(`${this.baseUrl}/projects`, { params });
  }

  createProject(payload: WorkProjectRequest): Observable<ApiResponse<WorkProject>> {
    return this.http.post<ApiResponse<WorkProject>>(`${this.baseUrl}/projects`, payload);
  }

  updateProject(id: number, payload: WorkProjectRequest): Observable<ApiResponse<WorkProject>> {
    return this.http.put<ApiResponse<WorkProject>>(`${this.baseUrl}/projects/${id}`, payload);
  }

  deleteProject(id: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/projects/${id}`);
  }

  addPhase(
    projectId: number,
    payload: { name: string; sortOrder?: number; status?: string; startDate?: string | null; endDate?: string | null }
  ): Observable<ApiResponse<WorkPhase>> {
    return this.http.post<ApiResponse<WorkPhase>>(`${this.baseUrl}/projects/${projectId}/phases`, payload);
  }

  updatePhase(
    projectId: number,
    phaseId: number,
    payload: { name?: string; sortOrder?: number; status?: string; startDate?: string | null; endDate?: string | null }
  ): Observable<ApiResponse<WorkPhase>> {
    return this.http.put<ApiResponse<WorkPhase>>(`${this.baseUrl}/projects/${projectId}/phases/${phaseId}`, payload);
  }

  deletePhase(projectId: number, phaseId: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/projects/${projectId}/phases/${phaseId}`);
  }

  // Tasks
  getTasks(filter: {
    scope?: string;
    projectId?: number | null;
    phaseId?: number | null;
    assigneeId?: number | null;
    status?: string;
    taskType?: string;
    priority?: string;
    q?: string;
  } = {}): Observable<ApiResponse<WorkTask[]>> {
    let params = new HttpParams();
    if (filter.scope) params = params.set('scope', filter.scope);
    if (filter.projectId) params = params.set('projectId', String(filter.projectId));
    if (filter.phaseId) params = params.set('phaseId', String(filter.phaseId));
    if (filter.assigneeId) params = params.set('assigneeId', String(filter.assigneeId));
    if (filter.status) params = params.set('status', filter.status);
    if (filter.taskType) params = params.set('taskType', filter.taskType);
    if (filter.priority) params = params.set('priority', filter.priority);
    if (filter.q?.trim()) params = params.set('q', filter.q.trim());
    return this.http.get<ApiResponse<WorkTask[]>>(`${this.baseUrl}/tasks`, { params });
  }

  getTaskDetail(id: number): Observable<ApiResponse<WorkTaskDetail>> {
    return this.http.get<ApiResponse<WorkTaskDetail>>(`${this.baseUrl}/tasks/${id}`);
  }

  createTask(payload: WorkTaskRequest): Observable<ApiResponse<WorkTask>> {
    return this.http.post<ApiResponse<WorkTask>>(`${this.baseUrl}/tasks`, payload);
  }

  updateTask(id: number, payload: WorkTaskRequest): Observable<ApiResponse<WorkTask>> {
    return this.http.put<ApiResponse<WorkTask>>(`${this.baseUrl}/tasks/${id}`, payload);
  }

  changeStatus(id: number, status: string, actualHours?: number): Observable<ApiResponse<WorkTask>> {
    return this.http.post<ApiResponse<WorkTask>>(`${this.baseUrl}/tasks/${id}/status`, { status, actualHours });
  }

  deleteTask(id: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/tasks/${id}`);
  }

  // Comments & Checklist
  addComment(taskId: number, content: string, mentionedUserIds: number[] = []): Observable<ApiResponse<WorkTaskComment>> {
    return this.http.post<ApiResponse<WorkTaskComment>>(`${this.baseUrl}/tasks/${taskId}/comments`, { content, mentionedUserIds });
  }

  deleteComment(taskId: number, commentId: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/tasks/${taskId}/comments/${commentId}`);
  }

  addChecklistItem(taskId: number, title: string): Observable<ApiResponse<WorkTaskChecklistItem>> {
    return this.http.post<ApiResponse<WorkTaskChecklistItem>>(`${this.baseUrl}/tasks/${taskId}/checklist`, { title });
  }

  updateChecklistItem(
    taskId: number,
    itemId: number,
    payload: { title?: string; isDone?: boolean }
  ): Observable<ApiResponse<WorkTaskChecklistItem>> {
    return this.http.put<ApiResponse<WorkTaskChecklistItem>>(`${this.baseUrl}/tasks/${taskId}/checklist/${itemId}`, payload);
  }

  deleteChecklistItem(taskId: number, itemId: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/tasks/${taskId}/checklist/${itemId}`);
  }

  getDashboard(): Observable<ApiResponse<any>> {
    return this.http.get<ApiResponse<any>>(`${this.baseUrl}/dashboard`);
  }

  triggerRecurrence(taskId: number): Observable<ApiResponse<WorkTask>> {
    return this.http.post<ApiResponse<WorkTask>>(`${this.baseUrl}/tasks/${taskId}/trigger-recurrence`, {});
  }

  getAutomations(): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${this.baseUrl}/automations`);
  }

  createAutomation(payload: { name: string; triggerEvent: string; conditionStatus?: string | null; actionType: string }): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(`${this.baseUrl}/automations`, payload);
  }

  toggleAutomation(id: number): Observable<ApiResponse<any>> {
    return this.http.put<ApiResponse<any>>(`${this.baseUrl}/automations/${id}/toggle`, {});
  }

  deleteAutomation(id: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/automations/${id}`);
  }
}
