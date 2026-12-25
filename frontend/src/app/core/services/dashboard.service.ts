import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';

export interface DashboardPerson { employeeId: number; employeeCode: string; fullName: string; detail: string; }
export interface DashboardTeam {
  total: number;
  isWorkingDay: boolean;
  checkedIn: number;
  late: number;
  onLeave: DashboardPerson[];
  remote: DashboardPerson[];
  notCheckedIn: DashboardPerson[];
}
export interface DashboardHr {
  contracts: DashboardPerson[];
  probations: DashboardPerson[];
  leaving: DashboardPerson[];
  overdueChecklistItems: number;
}
export interface DashboardExecutive {
  headcount: number;
  hiredThisMonth: number;
  leftThisMonth: number;
  pendingRequests: number;
  payrollWaitingApproval: number;
}
export interface DashboardOverview { team?: DashboardTeam | null; hr?: DashboardHr | null; executive?: DashboardExecutive | null; }

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);

  getOverview(): Observable<ApiResponse<DashboardOverview>> {
    return this.http.get<ApiResponse<DashboardOverview>>(`${environment.apiUrl}/dashboard/overview`);
  }
}
