import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards/auth.guard';
import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { LoginComponent } from './features/auth/login/login.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { OrgChartComponent } from './features/org-chart/org-chart.component';
import { EmployeeListComponent } from './features/employees/employee-list.component';
import { EmployeeDetailComponent } from './features/employees/employee-detail.component';
import { ContractsComponent } from './features/contracts/contracts.component';
import { AttendanceComponent } from './features/attendance/attendance.component';
import { MyTimesheetComponent } from './features/attendance/my-timesheet.component';
import { AttendanceSummaryComponent } from './features/attendance/attendance-summary.component';
import { AttendanceSettingsComponent } from './features/attendance/attendance-settings.component';
import { LeavesComponent } from './features/leaves/leaves.component';
import { ApprovalsComponent } from './features/approvals/approvals.component';
import { PayrollComponent } from './features/payroll/payroll.component';
import { PayrollPeriodsComponent } from './features/payroll/payroll-periods.component';
import { PayrollDetailComponent } from './features/payroll/payroll-detail.component';
import { MyPayslipsComponent } from './features/payroll/my-payslips.component';
import { AnalyticsComponent } from './features/analytics/analytics.component';
import { SystemSettingsComponent } from './features/system/system-settings.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: DashboardComponent },
      { path: 'employees', component: EmployeeListComponent },
      { path: 'employees/:id', component: EmployeeDetailComponent },
      { path: 'org-chart', component: OrgChartComponent },
      { path: 'hr/employees', component: EmployeeListComponent },
      { path: 'hr/employees/:id', component: EmployeeDetailComponent },
      { path: 'hr/org-chart', component: OrgChartComponent },
      { path: 'contracts', component: ContractsComponent },
      { path: 'attendance', component: AttendanceComponent },
      { path: 'attendance/my-timesheet', component: MyTimesheetComponent },
      { path: 'attendance/summary', component: AttendanceSummaryComponent },
      { path: 'attendance/settings', component: AttendanceSettingsComponent },
      { path: 'leaves', component: LeavesComponent },
      { path: 'approvals', component: ApprovalsComponent },
      { path: 'my-payslips', component: MyPayslipsComponent },
      { path: 'payroll', component: PayrollComponent },
      { path: 'payroll/periods', component: PayrollPeriodsComponent },
      { path: 'payroll/periods/:id', component: PayrollDetailComponent },
      { path: 'payroll/my-payslips', component: MyPayslipsComponent },
      { path: 'analytics', component: AnalyticsComponent },
      { path: 'admin/settings', component: SystemSettingsComponent },
      { path: 'settings', component: SystemSettingsComponent },
      { path: 'audit-logs', component: SystemSettingsComponent },
      { path: 'roles', component: SystemSettingsComponent }
    ]
  },
  { path: '**', redirectTo: 'dashboard' }
];
