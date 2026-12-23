import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/guards/auth.guard';
import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { LoginComponent } from './features/auth/login/login.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { OrgChartComponent } from './features/org-chart/org-chart.component';
import { EmployeeListComponent } from './features/employees/employee-list.component';
import { EmployeeDetailComponent } from './features/employees/employee-detail.component';
import { ContractsComponent } from './features/contracts/contracts.component';
import { DocumentReviewComponent } from './features/employees/document-review.component';
import { AttendanceComponent } from './features/attendance/attendance.component';
import { MyTimesheetComponent } from './features/attendance/my-timesheet.component';
import { AttendanceSummaryComponent } from './features/attendance/attendance-summary.component';
import { AttendanceSettingsComponent } from './features/attendance/attendance-settings.component';
import { LeavesComponent } from './features/leaves/leaves.component';
import { ApprovalsComponent } from './features/approvals/approvals.component';
import { PayrollPeriodsComponent } from './features/payroll/payroll-periods.component';
import { PayrollDetailComponent } from './features/payroll/payroll-detail.component';
import { MyPayslipsComponent } from './features/payroll/my-payslips.component';
import { AnalyticsComponent } from './features/analytics/analytics.component';
import { SystemSettingsComponent } from './features/system/system-settings.component';
import { AiAssistantComponent } from './features/ai-assistant/ai-assistant.component';
import { MessagesComponent } from './features/messages/messages.component';
import { TasksComponent } from './features/tasks/tasks.component';
import { ProbationReviewsComponent } from './features/probation/probation-reviews.component';
import { WorkHubComponent } from './features/work-hub/work-hub.component';
import { ProfileComponent } from './features/profile/profile.component';
import { ForbiddenComponent } from './shared/components/error-pages/forbidden.component';
import { NotFoundComponent } from './shared/components/error-pages/not-found.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  { path: '403', component: ForbiddenComponent },
  { path: '404', component: NotFoundComponent },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: DashboardComponent },
      { path: 'messages', component: MessagesComponent },
      { path: 'tasks', component: TasksComponent },
      { path: 'work-hub', component: WorkHubComponent },
      { path: 'ai-assistant', component: AiAssistantComponent },
      { path: 'profile', component: ProfileComponent },

      // Core HR
      {
        path: 'hr/employees',
        component: EmployeeListComponent,
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      {
        path: 'hr/employees/:id',
        component: EmployeeDetailComponent,
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      { path: 'hr/org-chart', component: OrgChartComponent },
      {
        path: 'hr/probation',
        component: ProbationReviewsComponent,
        canActivate: [roleGuard],
        data: { roles: ['Manager', 'HR', 'SuperAdmin'] }
      },
      {
        path: 'hr/probation-reviews/:id',
        component: ProbationReviewsComponent
      },
      {
        path: 'hr/contracts',
        component: ContractsComponent,
        canActivate: [roleGuard],
        data: { permissions: ['contracts.view'] }
      },
      {
        path: 'hr/documents',
        component: DocumentReviewComponent,
        canActivate: [roleGuard],
        data: { permissions: ['employees.manage'] }
      },

      // Legacy aliases
      {
        path: 'employees',
        component: EmployeeListComponent,
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      {
        path: 'employees/:id',
        component: EmployeeDetailComponent,
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      { path: 'org-chart', component: OrgChartComponent },
      {
        path: 'contracts',
        component: ContractsComponent,
        canActivate: [roleGuard],
        data: { permissions: ['contracts.view'] }
      },

      // Attendance & Leave
      { path: 'attendance', component: AttendanceComponent },
      { path: 'attendance/my-timesheet', component: MyTimesheetComponent },
      {
        path: 'attendance/summary',
        component: AttendanceSummaryComponent,
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      { path: 'attendance/settings', component: AttendanceSettingsComponent },
      { path: 'leaves', component: LeavesComponent },

      // Approvals
      { path: 'approvals', component: ApprovalsComponent },

      // Payroll
      { path: 'my-payslips', component: MyPayslipsComponent },
      { path: 'payroll/my-payslips', component: MyPayslipsComponent },
      { path: 'payroll', redirectTo: 'payroll/periods', pathMatch: 'full' },
      {
        path: 'payroll/periods',
        component: PayrollPeriodsComponent,
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Accountant', 'Director'] }
      },
      {
        path: 'payroll/periods/:id',
        component: PayrollDetailComponent,
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'Accountant', 'Director'] }
      },

      // Analytics & Admin
      {
        path: 'analytics',
        component: AnalyticsComponent,
        canActivate: [roleGuard],
        data: { permissions: ['analytics.view'] }
      },
      {
        path: 'admin/settings',
        component: SystemSettingsComponent,
        canActivate: [roleGuard],
        data: { roles: ['SuperAdmin', 'HR', 'Accountant', 'CB'] }
      },
      {
        path: 'settings',
        component: SystemSettingsComponent,
        canActivate: [roleGuard],
        data: { permissions: ['system.roles_manage'] }
      },
      {
        path: 'audit-logs',
        component: SystemSettingsComponent,
        canActivate: [roleGuard],
        data: { permissions: ['system.audit_view'], auditOnly: true }
      },
      {
        path: 'roles',
        component: SystemSettingsComponent,
        canActivate: [roleGuard],
        data: { permissions: ['system.roles_manage'] }
      }
    ]
  },
  { path: '**', redirectTo: '404' }
];
