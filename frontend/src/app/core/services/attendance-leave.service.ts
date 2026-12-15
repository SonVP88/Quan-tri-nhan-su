import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  AttendanceLogItem,
  AttendanceSummaryResponse,
  LeaveBalanceItem,
  LeaveTypeItem,
  MyTimesheetResponse,
  ValidateLeaveBalanceResponse
} from '../models/attendance-leave.model';

@Injectable({ providedIn: 'root' })
export class AttendanceLeaveService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  checkIn(payload: { isWfh: boolean; latitude?: number; longitude?: number; notes?: string }): Observable<ApiResponse<AttendanceLogItem>> {
    return this.http.post<ApiResponse<AttendanceLogItem>>(`${this.baseUrl}/attendance/check-in`, payload);
  }

  checkOut(payload: { latitude?: number; longitude?: number; notes?: string }): Observable<ApiResponse<AttendanceLogItem>> {
    return this.http.post<ApiResponse<AttendanceLogItem>>(`${this.baseUrl}/attendance/check-out`, payload);
  }

  getMyTimesheet(month: number, year: number): Observable<ApiResponse<MyTimesheetResponse>> {
    const params = new HttpParams().set('month', String(month)).set('year', String(year));
    return this.http.get<ApiResponse<MyTimesheetResponse>>(`${this.baseUrl}/attendance/my-timesheet`, { params });
  }

  getAttendanceSummary(month: number, year: number, departmentId?: number | null): Observable<ApiResponse<AttendanceSummaryResponse>> {
    let params = new HttpParams().set('month', String(month)).set('year', String(year));
    if (departmentId) params = params.set('departmentId', String(departmentId));
    return this.http.get<ApiResponse<AttendanceSummaryResponse>>(`${this.baseUrl}/attendance/summary`, { params });
  }

  exportAttendanceExcel(month: number, year: number, departmentId?: number | null): Observable<Blob> {
    let params = new HttpParams().set('month', String(month)).set('year', String(year));
    if (departmentId) params = params.set('departmentId', String(departmentId));
    return this.http.get(`${this.baseUrl}/attendance/export`, { params, responseType: 'blob' });
  }

  upsertManualLog(payload: {
    employeeId: number;
    workDate: string;
    checkInTime?: string;
    checkOutTime?: string;
    status: string;
    notes?: string;
  }): Observable<ApiResponse<AttendanceLogItem>> {
    return this.http.put<ApiResponse<AttendanceLogItem>>(`${this.baseUrl}/attendance/manual-log`, payload);
  }

  getWorkShifts(): Observable<ApiResponse<{
    id: number; shiftCode: string; shiftName: string; startTime: string; endTime: string;
    breakStartTime?: string; breakEndTime?: string; workingHours: number; graceMinutes: number; isFlexible: boolean; isActive: boolean;
  }[]>> {
    return this.http.get<ApiResponse<{
      id: number; shiftCode: string; shiftName: string; startTime: string; endTime: string;
      breakStartTime?: string; breakEndTime?: string; workingHours: number; graceMinutes: number; isFlexible: boolean; isActive: boolean;
    }[]>>(`${this.baseUrl}/workshifts`);
  }

  createWorkShift(payload: Record<string, unknown>): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/workshifts`, payload);
  }

  updateWorkShift(id: number, payload: Record<string, unknown>): Observable<ApiResponse<unknown>> {
    return this.http.put<ApiResponse<unknown>>(`${this.baseUrl}/workshifts/${id}`, payload);
  }

  getAllLeaveBalances(year?: number): Observable<ApiResponse<LeaveBalanceItem[]>> {
    let params = new HttpParams().set('all', 'true');
    if (year) params = params.set('year', String(year));
    return this.http.get<ApiResponse<LeaveBalanceItem[]>>(`${this.baseUrl}/leaves/balances`, { params });
  }

  adjustLeaveBalance(payload: { employeeId: number; leaveTypeId: number; year: number; totalDays: number }): Observable<ApiResponse<LeaveBalanceItem>> {
    return this.http.put<ApiResponse<LeaveBalanceItem>>(`${this.baseUrl}/leaves/balances`, payload);
  }

  getLeaveTypes(): Observable<ApiResponse<LeaveTypeItem[]>> {
    return this.http.get<ApiResponse<LeaveTypeItem[]>>(`${this.baseUrl}/leaves/types`);
  }

  getLeaveBalances(year?: number, employeeId?: number): Observable<ApiResponse<LeaveBalanceItem[]>> {
    let params = new HttpParams();
    if (year) params = params.set('year', String(year));
    if (employeeId) params = params.set('employeeId', String(employeeId));
    return this.http.get<ApiResponse<LeaveBalanceItem[]>>(`${this.baseUrl}/leaves/balances`, { params });
  }

  validateLeaveBalance(leaveTypeId: number, requestedDays: number, year?: number): Observable<ApiResponse<ValidateLeaveBalanceResponse>> {
    return this.http.post<ApiResponse<ValidateLeaveBalanceResponse>>(`${this.baseUrl}/leaves/validate-balance`, {
      leaveTypeId,
      requestedDays,
      year
    });
  }
}

