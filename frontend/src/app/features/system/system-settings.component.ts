import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  GitBranch,
  Save,
  Shield,
  Sparkles,
  Wallet,
  Wifi,
  Zap,
  LucideAngularModule,
  Users
} from 'lucide-angular';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { TaxInsurancePolicyItem, TaxPolicyService } from '../../core/services/tax-policy.service';
import { LeaveTypeConfigItem, OfficeLocationItem } from '../../core/models/attendance-leave.model';
import { AiAgentService, AiGeneralSettings } from '../../core/services/ai-agent.service';
import {
  AdminRoleItem,
  AdminSettingsService,
  ApprovalWorkflowRulesSettings,
  AttendanceRulesSettings,
  AutomationRulesSettings,
  CompanyProfileSettings,
  CompanySmtpSettings,
  PayrollRulesSettings
} from '../../core/services/admin-settings.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent, LarkSkeletonComponent, LarkPageHeaderComponent } from '../../shared/lark-ui';
import { CoreHrService } from '../../core/services/core-hr.service';
import { PositionLookup } from '../../core/models/core-hr.model';
import { AccountRolesComponent } from './account-roles.component';
import { SettingsLeaveTypesComponent } from './settings-leave-types.component';
import { SettingsTaxPoliciesComponent } from './settings-tax-policies.component';
import { SettingsCompanyComponent } from './settings-company.component';
import { SettingsRolesComponent } from './settings-roles.component';
import { SettingsAttendanceComponent } from './settings-attendance.component';
import { SettingsApprovalFlowComponent } from './settings-approval-flow.component';
import { SettingsPayrollComponent } from './settings-payroll.component';
import { SettingsAutomationComponent } from './settings-automation.component';
import { SettingsAiComponent } from './settings-ai.component';
import { AdminTab, AuditLogItem } from './system-settings.shared';

@Component({
  selector: 'app-system-settings',
  standalone: true,
  imports: [
    LarkPageHeaderComponent,
    AccountRolesComponent,
    CommonModule,
    FormsModule,
    LucideAngularModule,
    LarkButtonComponent,
    LarkSkeletonComponent,
    SettingsLeaveTypesComponent,
    SettingsTaxPoliciesComponent,
    SettingsCompanyComponent,
    SettingsRolesComponent,
    SettingsAttendanceComponent,
    SettingsApprovalFlowComponent,
    SettingsPayrollComponent,
    SettingsAutomationComponent,
    SettingsAiComponent
  ],
  template: `
    <div class="space-y-5">
      <!-- Header + Save Bar -->
      <lark-page-header [heading]="auditOnly() ? 'Nhật ký hệ thống' : 'Cài đặt hệ thống'" [description]="auditOnly() ? 'Tra cứu ai đã thao tác gì, vào lúc nào' : 'Thông tin doanh nghiệp, phân quyền, chấm công, luồng duyệt, lương và tự động hóa'">
      @if (!auditOnly() && activeTab() !== 'accounts' && activeTab() !== 'rbac' && activeTab() !== 'leaveTypes' && activeTab() !== 'taxPolicies') {
        <div class="flex items-center gap-3">
          @if (hasUnsavedChanges()) {
            <span class="inline-flex items-center gap-1.5 text-[12px] font-medium text-lark-warning">
              <lucide-icon [img]="AlertIcon" class="w-4 h-4"></lucide-icon>
              Có thay đổi chưa lưu
            </span>
          }
          <lark-button variant="primary" [loading]="saving()" (click)="saveCurrentTab()">
            <lucide-icon [img]="SaveIcon" class="w-4 h-4"></lucide-icon>
            Lưu thay đổi
          </lark-button>
        </div>
      }
      </lark-page-header>

      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden flex flex-col lg:flex-row min-h-[640px]">
        <!-- Danh mục cài đặt: máy tính là cột bên trái, điện thoại là một ô chọn -->
        @if (!auditOnly()) {
          <label class="lg:hidden p-3.5 border-b border-lark-border bg-lark-canvas/40">
            <span class="block text-[12px] text-lark-subtext mb-1">Mục cài đặt</span>
            <select [ngModel]="activeTab()" (ngModelChange)="switchTab($event)" data-testid="settings-section" class="w-full h-[40px] px-3 rounded-[6px] border border-lark-border bg-lark-surface text-[14px] font-medium text-lark-text">
              @for (item of visibleNavTabs(); track item.key) {
                <option [value]="item.key">{{ item.label }}</option>
              }
            </select>
          </label>
          <aside class="hidden lg:block lg:w-[250px] shrink-0 lg:border-r border-lark-border bg-lark-canvas/40 p-3 space-y-1">
            @for (item of visibleNavTabs(); track item.key) {
              <button
                type="button"
                (click)="switchTab(item.key)"
                class="w-full px-3 h-[40px] rounded-[6px] text-left text-[13px] font-medium flex items-center gap-2.5 transition-colors"
                [ngClass]="activeTab() === item.key ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text'"
              >
                <lucide-icon [img]="item.icon" class="w-4 h-4 shrink-0"></lucide-icon>
                <span class="truncate">{{ item.label }}</span>
              </button>
            }
          </aside>
        }

        <!-- Right Content -->
        <div class="flex-1 p-4 sm:p-6 overflow-x-auto">
          @if (loading()) {
            <lark-skeleton [rows]="6"></lark-skeleton>
          } @else {
            <app-settings-leave-types [host]="this" />
            <app-settings-tax-policies [host]="this" />
            <app-settings-company [host]="this" />
            <!-- TAB 2: Phân quyền & Vai trò (RBAC) -->
            @if (activeTab() === 'accounts') {
              <app-account-roles />
            }
            <app-settings-roles [host]="this" />
            <app-settings-attendance [host]="this" />
            <app-settings-approval-flow [host]="this" />
            <app-settings-payroll [host]="this" />
            <app-settings-automation [host]="this" />
            <app-settings-ai [host]="this" />
          }
        </div>
      </div>

    </div>
  `
})
export class SystemSettingsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);
  private readonly taxPolicyService = inject(TaxPolicyService);
  private readonly adminSettingsService = inject(AdminSettingsService);
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly aiAgentService = inject(AiAgentService);
  private readonly toastService = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly coreHr = inject(CoreHrService);

  readonly SaveIcon = Save;
  readonly AlertIcon = AlertTriangle;

  readonly navTabs: { key: AdminTab; label: string; icon: typeof Building2 }[] = [
    { key: 'company', label: 'Doanh nghiệp & Email', icon: Building2 },
    { key: 'accounts', label: 'Tài khoản & Vai trò', icon: Users },
    { key: 'rbac', label: 'Quyền của từng vai trò', icon: Shield },
    { key: 'attendance', label: 'Chấm công, Lễ & Wi-Fi', icon: Wifi },
    { key: 'leaveTypes', label: 'Loại nghỉ phép', icon: CalendarClock },
    { key: 'approval', label: 'Luồng Phê duyệt', icon: GitBranch },
    { key: 'payroll', label: 'Quy tắc tính lương', icon: Wallet },
    { key: 'taxPolicies', label: 'Chính sách Thuế & BHXH', icon: Shield },
    { key: 'automation', label: 'Tự động hóa', icon: Zap },
    { key: 'ai', label: 'Cấu hình Trợ lý AI', icon: Sparkles }
  ];

  readonly canEditTaxPolicy = computed(() => this.authService.hasPermission('payroll.manage'));
  readonly canOpenTaxPolicy = computed(() => this.canEditTaxPolicy() || this.authService.hasPermission('payroll.pay'));
  readonly visibleNavTabs = computed(() => {
    const isAdmin = this.authService.hasPermission('system.roles_manage');
    const isHr = this.authService.hasPermission('employees.manage');
    return this.navTabs.filter((t) =>
      t.key === 'taxPolicies' ? this.canOpenTaxPolicy() : t.key === 'leaveTypes' ? isHr : isAdmin);
  });

  readonly taxPolicies = signal<TaxInsurancePolicyItem[]>([]);

  readonly adminLeaveTypes = signal<LeaveTypeConfigItem[]>([]);
  readonly loadingLeaveTypes = signal(false);

  readonly activeTab = signal<AdminTab>('company');
  readonly auditOnly = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly hasUnsavedChanges = signal(false);

  company: CompanyProfileSettings = { companyName: '', taxCode: '', address: '', logoUrl: '', hotline: '' };
  smtp: CompanySmtpSettings = {
    host: 'smtp.gmail.com', port: 587, enableSsl: true, username: '', password: '',
    fromEmail: '', fromName: '', enableEmail: false, notifyOnPayslip: true, notifyOnContractExpiry: true, notifyOnApproval: true
  };
  attendance: AttendanceRulesSettings = {
    requireFaceMatch: true, requireLivenessCheck: true, faceMatchThreshold: 80, requireOfficeWifi: true, allowWfhBypassWifi: true,
    standardHoursPerDay: 8, annualLeaveSeniorityYears: 5, leaveCarryOverMode: 'All', maxLeaveCarryOverDays: 5,
    carryOverExpiry: 'Never', carryOverExpireMonthDay: '03-31', holidays: []
  };
  approval: ApprovalWorkflowRulesSettings = {
    templates: [], leaveManagerMaxDays: 2, otManagerMaxHours: 4, escalateAfterDays: 3, businessTripAmountThreshold: 5000000,
    businessTripDaysThreshold: 3, financeTiers: [], allowDelegation: true, autoMergeDuplicateApprover: true, autoTriggers: []
  };
  payroll: PayrollRulesSettings = {
    socialInsuranceRate: 8, healthInsuranceRate: 1.5, unemploymentInsuranceRate: 1,
    socialInsuranceEmployerRate: 17.5, healthInsuranceEmployerRate: 3, unemploymentInsuranceEmployerRate: 1,
    socialInsuranceCap: 46800000, unemploymentInsuranceCap: 99200000,
    personalDeduction: 11000000, dependentDeduction: 4400000, probationDefaultRate: 85, insuranceMinWorkDays: 14, netVarianceWarningPercent: 25,
    flatTaxThreshold: 2000000, flatTaxRate: 10, otWeekdayRate: 150, otWeekendRate: 200, otHolidayRate: 300,
    requireMultiLevelApproval: true, taxBrackets: [], allowanceTemplates: []
  };
  automation: AutomationRulesSettings = {
    contractExpiryAlertDays: [30, 15, 7], probationReviewAlertDaysBefore: 7, dailyJobHour: 8,
    autoDisableAccountOnResign: true, forceChangePasswordFirstLogin: true,
    autoOnboardingChecklist: true, autoOffboardingOnResign: true, autoExpireContracts: true,
    probationDays: 60, probationDaysByPosition: [], lifecycleTemplates: []
  };
  readonly positions = signal<PositionLookup[]>([]);

  private loadPositions(): void {
    if (this.positions().length > 0) return;
    this.coreHr.getPositions().subscribe({ next: (res) => { if (res.success) this.positions.set(res.data); }, error: () => {} });
  }
  contractAlertDaysText = '30, 15, 7';

  readonly roles = signal<AdminRoleItem[]>([]);
  readonly selectedRole = signal<AdminRoleItem | null>(null);
  roleDraft: { permissions: string[]; dataScope: string } = { permissions: [], dataScope: 'Self' };

  readonly offices = signal<OfficeLocationItem[]>([]);
  readonly auditLogs = signal<AuditLogItem[]>([]);
  readonly auditPage = signal(1);
  readonly auditPageSize = signal(10);
  readonly auditTotalCount = signal(0);
  auditFilter = { userEmail: '', entityName: '', fromDate: '', toDate: '' };

  readonly aiSettings = signal<AiGeneralSettings>({
    executionMode: 'AskBeforeWrite',
    enableAutoFailover: true,
    enabledSkills: ['nghi-phep', 'hoan-ung', 'tra-luong', 'duyet-don', 'soat-luong', 'nhac-viec', 'hoi-quy-che'],
    dailyLimitPerUser: 50,
    botName: 'Trợ lý AI',
    providers: []
  });
  aiGeneralDraft = {
    executionMode: 'AskBeforeWrite',
    enableAutoFailover: true,
    enabledSkills: ['nghi-phep', 'hoan-ung', 'tra-luong', 'duyet-don', 'soat-luong', 'nhac-viec', 'hoi-quy-che'],
    dailyLimitPerUser: 50,
    botName: 'Trợ lý AI'
  };

  ngOnInit(): void {
    const auditOnly = this.route.snapshot.data['auditOnly'] === true;
    this.auditOnly.set(auditOnly);
    if (auditOnly) {
      this.activeTab.set('automation');
      this.loading.set(false);
      this.loadAuditLogs(true);
      return;
    }
    if (!this.authService.hasPermission('system.roles_manage')) {
      this.loading.set(false);
      const first = this.visibleNavTabs()[0];
      if (first) this.switchTab(first.key);
      return;
    }
    this.loadAllSettings();
    this.loadAiSettings();
  }

  markDirty(): void {
    this.hasUnsavedChanges.set(true);
  }

  switchTab(tab: AdminTab): void {
    this.activeTab.set(tab);
    if (tab === 'rbac' && this.roles().length === 0) this.loadRoles();
    if (tab === 'attendance' && this.offices().length === 0) this.loadOffices();
    if (tab === 'leaveTypes') this.loadAdminLeaveTypes();
    if (tab === 'taxPolicies') this.loadTaxPolicies();
  }

  loadAdminLeaveTypes(): void {
    this.loadingLeaveTypes.set(true);
    this.attendanceService.getAdminLeaveTypes().subscribe({
      next: (res) => {
        this.loadingLeaveTypes.set(false);
        if (res.success && res.data) this.adminLeaveTypes.set(res.data);
      },
      error: () => this.loadingLeaveTypes.set(false)
    });
  }

  loadTaxPolicies(): void {
    this.taxPolicyService.getPolicies().subscribe({
      next: (res) => {
        if (res.success && res.data) this.taxPolicies.set(res.data);
      }
    });
  }

  loadAllSettings(): void {
    this.loading.set(true);
    this.adminSettingsService.getAllSettings().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success && res.data) {
          for (const item of res.data) {
            if (item.settingKey === 'Company.Profile') this.company = { ...this.company, ...(item.value as object) };
            if (item.settingKey === 'Company.Smtp') this.smtp = { ...this.smtp, ...(item.value as object) };
            if (item.settingKey === 'Attendance.Rules') this.attendance = { ...this.attendance, ...(item.value as object) };
            if (item.settingKey === 'Approval.WorkflowRules') {
              this.approval = { ...this.approval, ...(item.value as object) };
              this.hydrateApprovalTemplates();
            }
            if (item.settingKey === 'Payroll.Rules') this.payroll = { ...this.payroll, ...(item.value as object) };
            if (item.settingKey === 'Automation.Rules') {
              this.automation = { ...this.automation, ...(item.value as object) };
              this.loadPositions();
              this.contractAlertDaysText = (this.automation.contractExpiryAlertDays || []).join(', ');
            }
          }
          this.hasUnsavedChanges.set(false);
        }
      },
      error: () => this.loading.set(false)
    });
  }

  saveCurrentTab(): void {
    const tab = this.activeTab();
    if (tab === 'ai') {
      this.saving.set(true);
      this.aiAgentService.updateGeneralSettings(this.aiGeneralDraft).subscribe({
        next: (res) => {
          this.saving.set(false);
          this.hasUnsavedChanges.set(false);
          if (res.success && res.data) this.aiSettings.set(res.data);
          this.toastService.show('Thành công', res.message, 'success');
        },
        error: () => this.saving.set(false)
      });
      return;
    }

    if (tab === 'company') {
      this.saving.set(true);
      this.adminSettingsService.updateSetting('Company.Profile', this.company).subscribe({
        next: () => {
          this.adminSettingsService.updateSetting('Company.Smtp', this.smtp).subscribe({
            next: (res) => {
              this.saving.set(false);
              this.hasUnsavedChanges.set(false);
              this.toastService.show('Thành công', res.message, 'success');
            },
            error: () => this.saving.set(false)
          });
        },
        error: () => this.saving.set(false)
      });
      return;
    }

    let key = 'Attendance.Rules';
    let payload: unknown = this.attendance;
    if (tab === 'approval') { key = 'Approval.WorkflowRules'; payload = this.approval; }
    else if (tab === 'payroll') { key = 'Payroll.Rules'; payload = this.payroll; }
    else if (tab === 'automation') {
      key = 'Automation.Rules';
      this.automation.contractExpiryAlertDays = this.contractAlertDaysText
        .split(',').map((x) => Number(x.trim())).filter((n) => !Number.isNaN(n) && n > 0);
      payload = this.automation;
    }

    this.saving.set(true);
    this.adminSettingsService.updateSetting(key, payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.hasUnsavedChanges.set(false);
        this.toastService.show('Thành công', res.message, 'success');
      },
      error: () => this.saving.set(false)
    });
  }

  // RBAC
  loadRoles(): void {
    this.adminSettingsService.getRoles().subscribe((res) => {
      if (res.success && res.data.length > 0) {
        this.roles.set(res.data);
        if (!this.selectedRole()) this.selectRole(res.data[0]);
      }
    });
  }

  selectRole(r: AdminRoleItem): void {
    this.selectedRole.set(r);
    this.roleDraft = { permissions: [...r.permissions], dataScope: r.dataScope };
  }

  // Offices & Holidays
  loadOffices(): void {
    this.attendanceService.getOfficeLocations().subscribe((res) => {
      if (res.success) this.offices.set(res.data);
    });
  }

  // Approval Step-Chain Designer & Finance Tiers
  readonly selectedTemplateType = signal<string>('Leave');

  readonly defaultTemplateSteps: Record<string, { steps: string[]; autoCcRoles: string[] }> = {
    Leave: { steps: ['DirectManager', 'HR'], autoCcRoles: ['HR'] },
    OT: { steps: ['DirectManager', 'HR'], autoCcRoles: [] },
    LateEarly: { steps: ['DirectManager', 'HR'], autoCcRoles: [] },
    AttendanceFix: { steps: ['DirectManager', 'HR'], autoCcRoles: [] },
    WFH: { steps: ['DirectManager'], autoCcRoles: ['HR'] },
    BusinessTrip: { steps: ['DirectManager', 'HR', 'SuperAdmin'], autoCcRoles: ['CB'] },
    Payment: { steps: ['DirectManager', 'CB'], autoCcRoles: [] },
    Reimbursement: { steps: ['DirectManager', 'CB'], autoCcRoles: [] },
    CashAdvance: { steps: ['DirectManager', 'CB'], autoCcRoles: [] },
    Recruitment: { steps: ['DirectManager', 'HR', 'SuperAdmin'], autoCcRoles: [] },
    Resignation: { steps: ['DirectManager', 'HR', 'SuperAdmin'], autoCcRoles: [] },
    ProfileUpdate: { steps: ['HR'], autoCcRoles: [] },
    Purchase: { steps: ['DirectManager', 'CB'], autoCcRoles: [] },
    General: { steps: ['DirectManager'], autoCcRoles: [] }
  };

  private hydrateApprovalTemplates(): void {
    this.approval.templates = (this.approval.templates || []).map((tpl) => {
      const def = this.defaultTemplateSteps[tpl.requestType] ?? { steps: ['DirectManager'], autoCcRoles: [] };
      return {
        ...tpl,
        steps: tpl.steps && tpl.steps.length > 0 ? [...tpl.steps] : [...def.steps],
        autoCcRoles: tpl.autoCcRoles ? [...tpl.autoCcRoles] : [...def.autoCcRoles]
      };
    });
    if (!this.approval.templates.some((tpl) => tpl.requestType === 'ProfileUpdate')) {
      this.approval.templates.push({
        requestType: 'ProfileUpdate', isEnabled: true,
        steps: ['HR'], autoCcRoles: [], formFields: []
      } as typeof this.approval.templates[number]);
    }
    if (this.approval.templates.length > 0 && !this.approval.templates.some((t) => t.requestType === this.selectedTemplateType())) {
      this.selectedTemplateType.set(this.approval.templates[0].requestType);
    }
  }

  // Audit Logs
  loadAuditLogs(resetPage = false): void {
    if (resetPage) this.auditPage.set(1);

    let params = new HttpParams()
      .set('page', String(this.auditPage()))
      .set('pageSize', String(this.auditPageSize()));
    if (this.auditFilter.userEmail) params = params.set('userEmail', this.auditFilter.userEmail.trim());
    if (this.auditFilter.entityName) params = params.set('entityName', this.auditFilter.entityName);
    if (this.auditFilter.fromDate) params = params.set('fromDate', this.auditFilter.fromDate);
    if (this.auditFilter.toDate) params = params.set('toDate', this.auditFilter.toDate);

    this.http.get<ApiResponse<{ items: AuditLogItem[]; page: number; pageSize: number; totalCount: number }>>(`${environment.apiUrl}/system/audit-logs`, { params })
      .subscribe((res) => {
        if (res.success && res.data) {
          this.auditLogs.set(res.data.items);
          this.auditTotalCount.set(res.data.totalCount ?? res.data.items.length);
        }
      });
  }

  parseAuditValue(raw?: string): unknown {
    if (raw === undefined || raw === null) return undefined;
    const text = raw.trim();
    if (!text) return undefined;
    try {
      const parsed = JSON.parse(text);
      return parsed === null ? undefined : parsed;
    } catch {
      return text;
    }
  }

  auditProp(record: Record<string, unknown>, key: string): unknown {
    if (Object.prototype.hasOwnProperty.call(record, key)) return record[key];
    const lower = key.toLowerCase();
    const actualKey = Object.keys(record).find((candidate) => candidate.toLowerCase() === lower);
    return actualKey ? record[actualKey] : undefined;
  }

  formatJson(raw?: string): string {
    if (!raw) return '(Trống)';
    try { return JSON.stringify(JSON.parse(raw), null, 2); }
    catch { return raw; }
  }

  loadAiSettings(): void {
    this.aiAgentService.getAdminAiSettings().subscribe((res) => {
      if (res.success && res.data) {
        this.aiSettings.set(res.data);
        this.aiGeneralDraft = {
          executionMode: res.data.executionMode,
          enableAutoFailover: res.data.enableAutoFailover,
          enabledSkills: [...res.data.enabledSkills],
          dailyLimitPerUser: res.data.dailyLimitPerUser,
          botName: res.data.botName
        };
      }
    });
  }
}
