import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface LifecycleChecklistTaskItem {
  id: number;
  employeeId: number;
  employeeName: string;
  employeeCode: string;
  workflowType: 'Onboarding' | 'Offboarding';
  title: string;
  category: string;
  assigneeUserId?: number | null;
  assigneeName?: string | null;
  workTaskId?: number | null;
  isCompleted: boolean;
  completedAt?: string | null;
  dueDate?: string | null;
  createdAt: string;
}

export interface OkrKeyResultItem {
  id: number;
  objectiveId: number;
  title: string;
  targetValue: number;
  currentValue: number;
  unit: string;
  linkedTaskId?: number | null;
  linkedTaskTitle?: string | null;
  linkedTaskStatus?: string | null;
  updatedAt: string;
}

export interface OkrObjectiveItem {
  id: number;
  title: string;
  description?: string | null;
  ownerUserId: number;
  ownerName: string;
  departmentId?: number | null;
  cycle: string;
  progress: number;
  status: string;
  probationReviewId?: number | null;
  createdAt: string;
  updatedAt: string;
  keyResults: OkrKeyResultItem[];
}

export interface ProbationLinkedSummary {
  probationReviewId: number;
  employeeId: number;
  employeeName: string;
  probationStatus: string;
  overallScore?: number | null;
  lifecycleTasks: { id: number; workflowType: string; title: string; category: string; isCompleted: boolean; workTaskId?: number | null; dueDate?: string | null }[];
  workTasks: { id: number; title: string; status: string; priority: string; dueDate?: string | null; source: string }[];
  okrs: { id: number; title: string; cycle: string; progress: number; status: string; probationReviewId?: number | null; keyResults: any[] }[];
}

@Injectable({ providedIn: 'root' })
export class OnboardingOkrService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/lifecycle-okr`;

  getLifecycleTasks(employeeId?: number, workflowType?: string): Observable<LifecycleChecklistTaskItem[]> {
    let params = new HttpParams();
    if (employeeId) params = params.set('employeeId', String(employeeId));
    if (workflowType) params = params.set('workflowType', workflowType);
    return this.http.get<LifecycleChecklistTaskItem[]>(`${this.baseUrl}/lifecycle-tasks`, { params });
  }

  triggerLifecycle(employeeId: number, workflowType: 'Onboarding' | 'Offboarding'): Observable<any> {
    return this.http.post(`${this.baseUrl}/lifecycle-tasks/trigger`, { employeeId, workflowType });
  }

  toggleLifecycleTask(id: number, isCompleted: boolean): Observable<any> {
    return this.http.patch(`${this.baseUrl}/lifecycle-tasks/${id}/toggle`, { isCompleted });
  }

  getOkrs(cycle?: string, ownerUserId?: number, probationReviewId?: number): Observable<OkrObjectiveItem[]> {
    let params = new HttpParams();
    if (cycle) params = params.set('cycle', cycle);
    if (ownerUserId) params = params.set('ownerUserId', String(ownerUserId));
    if (probationReviewId) params = params.set('probationReviewId', String(probationReviewId));
    return this.http.get<OkrObjectiveItem[]>(`${this.baseUrl}/okrs`, { params });
  }

  createOkr(payload: {
    title: string;
    description?: string | null;
    cycle?: string;
    probationReviewId?: number | null;
    keyResults: { title: string; targetValue: number; currentValue: number; unit: string; linkedTaskId?: number | null }[];
  }): Observable<any> {
    return this.http.post(`${this.baseUrl}/okrs`, payload);
  }

  updateKeyResultProgress(id: number, currentValue: number): Observable<any> {
    return this.http.patch(`${this.baseUrl}/okrs/key-results/${id}`, { currentValue });
  }

  deleteOkr(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/okrs/${id}`);
  }

  getProbationLinkedSummary(probationReviewId: number): Observable<ProbationLinkedSummary> {
    return this.http.get<ProbationLinkedSummary>(`${this.baseUrl}/probation/${probationReviewId}/summary`);
  }
}
