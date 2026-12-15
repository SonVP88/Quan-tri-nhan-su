import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { HrAnalyticsDashboard } from '../models/analytics.model';

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/analytics`;

  getDashboard(filters?: { year?: number; month?: number; departmentId?: number | null }): Observable<ApiResponse<HrAnalyticsDashboard>> {
    let params = new HttpParams();
    if (filters?.year) params = params.set('year', String(filters.year));
    if (filters?.month) params = params.set('month', String(filters.month));
    if (filters?.departmentId) params = params.set('departmentId', String(filters.departmentId));
    return this.http.get<ApiResponse<HrAnalyticsDashboard>>(`${this.baseUrl}/dashboard`, { params });
  }
}
