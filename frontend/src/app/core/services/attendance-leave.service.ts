import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import {
  AttendanceDayDetail,
  AttendanceAnomalyItem,
  AttendanceGroupItem,
  AttendanceLogItem,
  AttendanceSummaryResponse,
  AvailableLeaveTypesResponse,
  CalculateLeaveDurationPayload,
  CalculateLeaveDurationResponse,
  LeaveBalanceItem,
  LeaveCalendarItem,
  LeaveRolloverPreview,
  LeaveTypeConfigItem,
  LeaveTypeItem,
  MyTimesheetResponse,
  NetworkCheckItem,
  OfficeLocationItem,
  UpsertLeaveTypeConfigPayload,
  ValidateLeaveBalanceResponse
} from '../models/attendance-leave.model';

@Injectable({ providedIn: 'root' })
export class AttendanceLeaveService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  checkIn(payload: {
    isWfh: boolean;
    latitude?: number;
    longitude?: number;
    notes?: string;
    photoBase64?: string;
    faceDescriptor?: number[];
    wifiBssid?: string;
  }): Observable<ApiResponse<AttendanceLogItem>> {
    return this.http.post<ApiResponse<AttendanceLogItem>>(`${this.baseUrl}/attendance/check-in`, payload);
  }

  checkOut(payload: {
    latitude?: number;
    longitude?: number;
    notes?: string;
    photoBase64?: string;
    faceDescriptor?: number[];
    wifiBssid?: string;
  }): Observable<ApiResponse<AttendanceLogItem>> {
    return this.http.post<ApiResponse<AttendanceLogItem>>(`${this.baseUrl}/attendance/check-out`, payload);
  }

  getNetworkStatus(): Observable<ApiResponse<NetworkCheckItem>> {
    return this.http.get<ApiResponse<NetworkCheckItem>>(`${this.baseUrl}/attendance/network-status`);
  }

  getCurrentIp(): Observable<ApiResponse<{ ip: string }>> {
    return this.http.get<ApiResponse<{ ip: string }>>(`${this.baseUrl}/attendance/current-ip`);
  }

  getOfficeLocations(): Observable<ApiResponse<OfficeLocationItem[]>> {
    return this.http.get<ApiResponse<OfficeLocationItem[]>>(`${this.baseUrl}/attendance/office-locations`);
  }

  createOfficeLocation(payload: Record<string, unknown>): Observable<ApiResponse<OfficeLocationItem>> {
    return this.http.post<ApiResponse<OfficeLocationItem>>(`${this.baseUrl}/attendance/office-locations`, payload);
  }

  updateOfficeLocation(id: number, payload: Record<string, unknown>): Observable<ApiResponse<OfficeLocationItem>> {
    return this.http.put<ApiResponse<OfficeLocationItem>>(`${this.baseUrl}/attendance/office-locations/${id}`, payload);
  }

  deleteOfficeLocation(id: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/attendance/office-locations/${id}`);
  }

  getAttendanceGroups(): Observable<ApiResponse<AttendanceGroupItem[]>> {
    return this.http.get<ApiResponse<AttendanceGroupItem[]>>(`${this.baseUrl}/attendance/groups`);
  }

  createAttendanceGroup(payload: Record<string, unknown>): Observable<ApiResponse<AttendanceGroupItem>> {
    return this.http.post<ApiResponse<AttendanceGroupItem>>(`${this.baseUrl}/attendance/groups`, payload);
  }

  updateAttendanceGroup(id: number, payload: Record<string, unknown>): Observable<ApiResponse<AttendanceGroupItem>> {
    return this.http.put<ApiResponse<AttendanceGroupItem>>(`${this.baseUrl}/attendance/groups/${id}`, payload);
  }

  deleteAttendanceGroup(id: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/attendance/groups/${id}`);
  }

  getGroupEmployeeCandidates(): Observable<ApiResponse<{ id: number; employeeCode: string; fullName: string; departmentName: string }[]>> {
    return this.http.get<ApiResponse<{ id: number; employeeCode: string; fullName: string; departmentName: string }[]>>(
      `${this.baseUrl}/attendance/groups/employee-candidates`);
  }

  getAttendanceAnomalies(month: number, year: number, groupId?: number | null): Observable<ApiResponse<AttendanceAnomalyItem[]>> {
    let params = new HttpParams().set('month', String(month)).set('year', String(year));
    if (groupId) params = params.set('groupId', String(groupId));
    return this.http.get<ApiResponse<AttendanceAnomalyItem[]>>(`${this.baseUrl}/attendance/anomalies`, { params });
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

  getAttendanceDayDetail(employeeId: number, workDate: string): Observable<ApiResponse<AttendanceDayDetail>> {
    return this.http.get<ApiResponse<AttendanceDayDetail>>(`${this.baseUrl}/attendance/day-detail`, {
      params: { employeeId, workDate }
    });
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

  previewLeaveRollover(fromYear: number, toYear: number): Observable<ApiResponse<LeaveRolloverPreview>> {
    return this.http.get<ApiResponse<LeaveRolloverPreview>>(`${this.baseUrl}/attendance/leave-balances/rollover-preview`, { params: { fromYear, toYear } });
  }

  runLeaveRollover(fromYear: number, toYear: number): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/attendance/leave-balances/rollover`, null, { params: { fromYear, toYear } });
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

  getLeavePolicies(): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${this.baseUrl}/leaves/policies`);
  }

  createLeavePolicy(payload: Record<string, unknown>): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(`${this.baseUrl}/leaves/policies`, payload);
  }

  deleteLeavePolicy(id: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/leaves/policies/${id}`);
  }

  getLeaveLedger(employeeId?: number | null, year?: number | null): Observable<ApiResponse<any[]>> {
    let params = new HttpParams();
    if (employeeId) params = params.set('employeeId', String(employeeId));
    if (year) params = params.set('year', String(year));
    return this.http.get<ApiResponse<any[]>>(`${this.baseUrl}/leaves/ledger`, { params });
  }

  getLeaveCalendar(month: number, year: number): Observable<ApiResponse<LeaveCalendarItem[]>> {
    return this.http.get<ApiResponse<LeaveCalendarItem[]>>(`${this.baseUrl}/leaves/calendar`, { params: { month, year } });
  }

  getHolidays(year?: number | null): Observable<ApiResponse<{ date: string; name: string }[]>> {
    let params = new HttpParams();
    if (year) params = params.set('year', String(year));
    return this.http.get<ApiResponse<{ date: string; name: string }[]>>(`${this.baseUrl}/leaves/holidays`, { params });
  }

  upsertHoliday(payload: { date: string; name: string }): Observable<ApiResponse<{ date: string; name: string }[]>> {
    return this.http.post<ApiResponse<{ date: string; name: string }[]>>(`${this.baseUrl}/leaves/holidays`, payload);
  }

  deleteHoliday(date: string): Observable<ApiResponse<{ date: string; name: string }[]>> {
    return this.http.delete<ApiResponse<{ date: string; name: string }[]>>(`${this.baseUrl}/leaves/holidays/${encodeURIComponent(date)}`);
  }

  getAdminLeaveTypes(): Observable<ApiResponse<LeaveTypeConfigItem[]>> {
    return this.http.get<ApiResponse<LeaveTypeConfigItem[]>>(`${this.baseUrl}/admin/leave-types`);
  }

  createAdminLeaveType(payload: UpsertLeaveTypeConfigPayload): Observable<ApiResponse<LeaveTypeConfigItem>> {
    return this.http.post<ApiResponse<LeaveTypeConfigItem>>(`${this.baseUrl}/admin/leave-types`, payload);
  }

  updateAdminLeaveType(id: number, payload: UpsertLeaveTypeConfigPayload): Observable<ApiResponse<LeaveTypeConfigItem>> {
    return this.http.put<ApiResponse<LeaveTypeConfigItem>>(`${this.baseUrl}/admin/leave-types/${id}`, payload);
  }

  toggleAdminLeaveType(id: number): Observable<ApiResponse<LeaveTypeConfigItem>> {
    return this.http.patch<ApiResponse<LeaveTypeConfigItem>>(`${this.baseUrl}/admin/leave-types/${id}/toggle`, {});
  }

  getAvailableLeaveTypes(date?: string): Observable<ApiResponse<AvailableLeaveTypesResponse>> {
    let params = new HttpParams();
    if (date) params = params.set('date', date);
    return this.http.get<ApiResponse<AvailableLeaveTypesResponse>>(`${this.baseUrl}/leave-types/available`, { params });
  }

  calculateLeaveDuration(payload: CalculateLeaveDurationPayload): Observable<ApiResponse<CalculateLeaveDurationResponse>> {
    return this.http.post<ApiResponse<CalculateLeaveDurationResponse>>(`${this.baseUrl}/leave-types/calculate-duration`, payload);
  }
}
