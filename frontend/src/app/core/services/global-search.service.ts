import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';

export interface GlobalSearchEmployeeItem {
  id: number;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  positionName: string;
  avatarUrl?: string | null;
}

export interface GlobalSearchApprovalItem {
  id: number;
  requestCode: string;
  title: string;
  category: string;
  status: string;
  requesterName: string;
}

export interface GlobalSearchTaskItem {
  id: number;
  title: string;
  status: string;
  priority: string;
  assigneeName: string;
  dueDate?: string | null;
}

export interface GlobalSearchChatRoomItem {
  id: number;
  roomType: string;
  name: string;
  avatarUrl?: string | null;
  memberCount: number;
}

export interface GlobalSearchResult {
  employees: GlobalSearchEmployeeItem[];
  approvals: GlobalSearchApprovalItem[];
  tasks: GlobalSearchTaskItem[];
  chatRooms: GlobalSearchChatRoomItem[];
}

@Injectable({ providedIn: 'root' })
export class GlobalSearchService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/search`;

  search(q: string): Observable<ApiResponse<GlobalSearchResult>> {
    const params = new HttpParams().set('q', q);
    return this.http.get<ApiResponse<GlobalSearchResult>>(`${this.baseUrl}/global`, { params });
  }
}

