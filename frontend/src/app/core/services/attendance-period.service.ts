import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AttendanceConfirmationItem, AttendancePeriodSummary } from '../models/attendance-leave.model';
import { ApiResponse } from '../models/auth.model';

type Result = Observable<ApiResponse<AttendancePeriodSummary>>;

/** Đối soát và chốt bảng công theo tháng. */
@Injectable({ providedIn: 'root' })
export class AttendancePeriodService {
  private readonly http = inject(HttpClient);

  private url(year: number, month: number, path = ''): string {
    return `${environment.apiUrl}/attendance-periods/${year}/${month}${path}`;
  }

  get(year: number, month: number): Result {
    return this.http.get<ApiResponse<AttendancePeriodSummary>>(this.url(year, month));
  }

  confirmations(year: number, month: number): Observable<ApiResponse<AttendanceConfirmationItem[]>> {
    return this.http.get<ApiResponse<AttendanceConfirmationItem[]>>(this.url(year, month, '/confirmations'));
  }

  open(year: number, month: number, confirmDeadline: string): Result {
    return this.http.post<ApiResponse<AttendancePeriodSummary>>(this.url(year, month, '/open-confirm'), { confirmDeadline });
  }

  myConfirm(year: number, month: number, confirmed: boolean, disputeNote?: string): Result {
    return this.http.post<ApiResponse<AttendancePeriodSummary>>(this.url(year, month, '/my-confirm'), { confirmed, disputeNote });
  }

  resolve(year: number, month: number, employeeId: number, reply: string): Result {
    return this.http.post<ApiResponse<AttendancePeriodSummary>>(this.url(year, month, `/confirmations/${employeeId}/resolve`), { reply });
  }

  lock(year: number, month: number, force: boolean): Result {
    return this.http.post<ApiResponse<AttendancePeriodSummary>>(this.url(year, month, `/lock?force=${force}`), {});
  }

  unlock(year: number, month: number, reason: string): Result {
    return this.http.post<ApiResponse<AttendancePeriodSummary>>(this.url(year, month, '/unlock'), { reason });
  }
}
