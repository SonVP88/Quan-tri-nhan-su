import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../models/auth.model';
import { environment } from '../../../environments/environment';

export interface CompanyAnnouncement {
  id: number;
  title: string;
  content: string;
  attachmentUrl?: string | null;
  isPinned: boolean;
  targetDepartmentId?: number | null;
  targetDepartmentName?: string | null;
  createdBy: number;
  createdByName: string;
  createdAt: string;
  expiresAt?: string | null;
}

export interface UpsertAnnouncementRequest {
  title: string;
  content: string;
  attachmentUrl?: string | null;
  isPinned: boolean;
  targetDepartmentId?: number | null;
  expiresAt?: string | null;
}

@Injectable({ providedIn: 'root' })
export class AnnouncementService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/announcements`;

  getAll(includeExpired = false): Observable<ApiResponse<CompanyAnnouncement[]>> {
    return this.http.get<ApiResponse<CompanyAnnouncement[]>>(this.baseUrl, {
      params: { includeExpired }
    });
  }

  create(payload: UpsertAnnouncementRequest): Observable<ApiResponse<CompanyAnnouncement>> {
    return this.http.post<ApiResponse<CompanyAnnouncement>>(this.baseUrl, payload);
  }

  update(id: number, payload: UpsertAnnouncementRequest): Observable<ApiResponse<CompanyAnnouncement>> {
    return this.http.put<ApiResponse<CompanyAnnouncement>>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/${id}`);
  }

  uploadAttachment(file: File): Observable<ApiResponse<{ fileUrl: string; fileName: string }>> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<ApiResponse<{ fileUrl: string; fileName: string }>>(`${this.baseUrl}/upload`, form);
  }
}

