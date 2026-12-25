import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/auth/login/login.component').then((m) => m.LoginComponent), canActivate: [guestGuard] },
  { path: '403', loadComponent: () => import('./shared/components/error-pages/forbidden.component').then((m) => m.ForbiddenComponent) },
  { path: '404', loadComponent: () => import('./shared/components/error-pages/not-found.component').then((m) => m.NotFoundComponent) },
  {
    path: '',
    loadComponent: () => import('./layout/main-layout/main-layout.component').then((m) => m.MainLayoutComponent),
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent) },
      { path: 'messages', loadComponent: () => import('./features/messages/messages.component').then((m) => m.MessagesComponent) },
      { path: 'tasks', loadComponent: () => import('./features/tasks/tasks.component').then((m) => m.TasksComponent) },
      { path: 'work-hub', loadComponent: () => import('./features/work-hub/work-hub.component').then((m) => m.WorkHubComponent) },
      { path: 'ai-assistant', loadComponent: () => import('./features/ai-assistant/ai-assistant.component').then((m) => m.AiAssistantComponent) },
      { path: 'profile', loadComponent: () => import('./features/profile/profile.component').then((m) => m.ProfileComponent) },

      // Core HR
      {
        path: 'hr/employees',
        loadComponent: () => import('./features/employees/employee-list.component').then((m) => m.EmployeeListComponent),
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      {
        path: 'hr/employees/:id',
        loadComponent: () => import('./features/employees/employee-detail.component').then((m) => m.EmployeeDetailComponent),
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      { path: 'hr/org-chart', loadComponent: () => import('./features/org-chart/org-chart.component').then((m) => m.OrgChartComponent) },
      {
        path: 'hr/probation',
        loadComponent: () => import('./features/probation/probation-reviews.component').then((m) => m.ProbationReviewsComponent),
        canActivate: [roleGuard],
        data: { roles: ['Manager'], permissions: ['employees.manage'] }
      },
      {
        path: 'hr/probation-reviews/:id',
        loadComponent: () => import('./features/probation/probation-reviews.component').then((m) => m.ProbationReviewsComponent)
      },
      {
        path: 'hr/contracts',
        loadComponent: () => import('./features/contracts/contracts.component').then((m) => m.ContractsComponent),
        canActivate: [roleGuard],
        data: { permissions: ['contracts.view'] }
      },
      {
        path: 'hr/documents',
        loadComponent: () => import('./features/employees/document-review.component').then((m) => m.DocumentReviewComponent),
        canActivate: [roleGuard],
        data: { permissions: ['employees.manage'] }
      },

      // Legacy aliases
      {
        path: 'employees',
        loadComponent: () => import('./features/employees/employee-list.component').then((m) => m.EmployeeListComponent),
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      {
        path: 'employees/:id',
        loadComponent: () => import('./features/employees/employee-detail.component').then((m) => m.EmployeeDetailComponent),
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      { path: 'org-chart', loadComponent: () => import('./features/org-chart/org-chart.component').then((m) => m.OrgChartComponent) },
      {
        path: 'contracts',
        loadComponent: () => import('./features/contracts/contracts.component').then((m) => m.ContractsComponent),
        canActivate: [roleGuard],
        data: { permissions: ['contracts.view'] }
      },

      // Attendance & Leave
      { path: 'attendance', loadComponent: () => import('./features/attendance/attendance.component').then((m) => m.AttendanceComponent) },
      { path: 'attendance/my-timesheet', loadComponent: () => import('./features/attendance/my-timesheet.component').then((m) => m.MyTimesheetComponent) },
      {
        path: 'attendance/summary',
        loadComponent: () => import('./features/attendance/attendance-summary.component').then((m) => m.AttendanceSummaryComponent),
        canActivate: [roleGuard],
        data: { permissions: ['employees.view'] }
      },
      { path: 'attendance/settings', loadComponent: () => import('./features/attendance/attendance-settings.component').then((m) => m.AttendanceSettingsComponent) },
      { path: 'leaves', loadComponent: () => import('./features/leaves/leaves.component').then((m) => m.LeavesComponent) },

      // Approvals
      { path: 'approvals', loadComponent: () => import('./features/approvals/approvals.component').then((m) => m.ApprovalsComponent) },

      // Payroll
      { path: 'my-payslips', loadComponent: () => import('./features/payroll/my-payslips.component').then((m) => m.MyPayslipsComponent) },
      { path: 'payroll/my-payslips', loadComponent: () => import('./features/payroll/my-payslips.component').then((m) => m.MyPayslipsComponent) },
      { path: 'payroll', redirectTo: 'payroll/periods', pathMatch: 'full' },
      {
        path: 'payroll/periods',
        loadComponent: () => import('./features/payroll/payroll-periods.component').then((m) => m.PayrollPeriodsComponent),
        canActivate: [roleGuard],
        data: { permissions: ['payroll.manage', 'payroll.approve', 'payroll.pay'] }
      },
      {
        path: 'payroll/periods/:id',
        loadComponent: () => import('./features/payroll/payroll-detail.component').then((m) => m.PayrollDetailComponent),
        canActivate: [roleGuard],
        data: { permissions: ['payroll.manage', 'payroll.approve', 'payroll.pay'] }
      },

      // Analytics & Admin
      {
        path: 'analytics',
        loadComponent: () => import('./features/analytics/analytics.component').then((m) => m.AnalyticsComponent),
        canActivate: [roleGuard],
        data: { permissions: ['analytics.view'] }
      },
      {
        path: 'admin/settings',
        loadComponent: () => import('./features/system/system-settings.component').then((m) => m.SystemSettingsComponent),
        canActivate: [roleGuard],
        data: { permissions: ['system.roles_manage', 'employees.manage', 'payroll.manage', 'payroll.pay'] }
      },
      {
        path: 'settings',
        loadComponent: () => import('./features/system/system-settings.component').then((m) => m.SystemSettingsComponent),
        canActivate: [roleGuard],
        data: { permissions: ['system.roles_manage'] }
      },
      {
        path: 'audit-logs',
        loadComponent: () => import('./features/system/system-settings.component').then((m) => m.SystemSettingsComponent),
        canActivate: [roleGuard],
        data: { permissions: ['system.audit_view'], auditOnly: true }
      },
      {
        path: 'roles',
        loadComponent: () => import('./features/system/system-settings.component').then((m) => m.SystemSettingsComponent),
        canActivate: [roleGuard],
        data: { permissions: ['system.roles_manage'] }
      }
    ]
  },
  { path: '**', redirectTo: '404' }
];
