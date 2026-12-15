import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { History, LucideAngularModule, Save, Settings, ShieldCheck } from 'lucide-angular';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

interface SystemSettingsDto {
  defaultShiftId: number;
  shiftStartTime: string;
  shiftEndTime: string;
  graceMinutes: number;
  bhxhEmployeeRate: number;
  bhytEmployeeRate: number;
  bhtnEmployeeRate: number;
  socialHealthInsuranceCap: number;
  unemploymentInsuranceCap: number;
  personalDeduction: number;
  dependentDeduction: number;
  otWeekdayMultiplier: number;
  otWeekendMultiplier: number;
  otHolidayMultiplier: number;
}

interface RolePermissionsDto {
  roleCode: string;
  roleName: string;
  permissions: string[];
}

interface AuditLogItem {
  id: number;
  userEmail: string;
  action: string;
  entityName: string;
  entityId?: string;
  oldValues?: string;
  newValues?: string;
  ipAddress?: string;
  createdAt: string;
}

interface PermissionModuleRow {
  moduleName: string;
  viewPerm?: string;
  managePerm?: string;
  approvePerm?: string;
}

@Component({
  selector: 'app-system-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-4">
      <div>
        <h1 class="text-[18px] font-semibold text-lark-text">Cài đặt Hệ thống &amp; Phân quyền (Lark Admin Console)</h1>
        <p class="text-[13px] text-lark-subtext mt-0.5">
          Quản trị ma trận phân quyền RBAC, cấu hình lương/thuế TNCN và kiểm tra nhật ký hệ thống
        </p>
      </div>

      <!-- Vertical Tabs Split Layout -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden flex flex-col lg:flex-row min-h-[560px]">
        <!-- Left Vertical Sidebar Tabs -->
        <aside class="w-full lg:w-[230px] border-b lg:border-b-0 lg:border-r border-lark-border bg-lark-canvas/40 p-3 space-y-1 shrink-0">
          <button
            type="button"
            (click)="switchTab('rbac')"
            class="w-full px-3 h-[38px] rounded-[6px] text-left text-[13px] font-medium flex items-center gap-2.5 transition-colors"
            [ngClass]="activeTab() === 'rbac' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text'"
          >
            <lucide-icon [img]="ShieldIcon" class="w-4 h-4"></lucide-icon>
            Phân quyền (RBAC Matrix)
          </button>

          <button
            type="button"
            (click)="switchTab('settings')"
            class="w-full px-3 h-[38px] rounded-[6px] text-left text-[13px] font-medium flex items-center gap-2.5 transition-colors"
            [ngClass]="activeTab() === 'settings' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text'"
          >
            <lucide-icon [img]="SettingsIcon" class="w-4 h-4"></lucide-icon>
            Cấu hình Lương &amp; Thuế
          </button>

          <button
            type="button"
            (click)="switchTab('audit')"
            class="w-full px-3 h-[38px] rounded-[6px] text-left text-[13px] font-medium flex items-center gap-2.5 transition-colors"
            [ngClass]="activeTab() === 'audit' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text'"
          >
            <lucide-icon [img]="HistoryIcon" class="w-4 h-4"></lucide-icon>
            Nhật ký hệ thống (Audit)
          </button>
        </aside>

        <!-- Right Content Panel -->
        <div class="flex-1 p-6 overflow-x-auto">
          <!-- TAB 1: RBAC Matrix -->
          @if (activeTab() === 'rbac') {
            <div class="space-y-4">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <span class="text-[13px] font-medium text-lark-text">Chọn vai trò (Role):</span>
                  <select [(ngModel)]="selectedRoleCode" (change)="onRoleSelect()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px] font-medium">
                    @for (r of roles(); track r.roleCode) {
                      <option [value]="r.roleCode">{{ r.roleCode }} — {{ r.roleName }}</option>
                    }
                  </select>
                </div>

                @if (isSuperAdmin()) {
                  <lark-button variant="primary" (click)="saveRolePermissions()">
                    <lucide-icon [img]="SaveIcon" class="w-4 h-4"></lucide-icon>
                    Lưu phân quyền
                  </lark-button>
                }
              </div>

              <div class="border border-lark-border rounded-[8px] overflow-hidden">
                <table class="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                      <th class="py-3 px-4">Phân hệ</th>
                      <th class="py-3 px-4 text-center">Xem (View)</th>
                      <th class="py-3 px-4 text-center">Tạo / Sửa / Xóa</th>
                      <th class="py-3 px-4 text-center">Phê duyệt</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-lark-border">
                    @for (row of permissionRows; track row.moduleName) {
                      <tr class="h-[46px] hover:bg-[#F7F8FA]">
                        <td class="py-2 px-4 font-medium text-lark-text">{{ row.moduleName }}</td>
                        <td class="py-2 px-4 text-center">
                          @if (row.viewPerm) {
                            <input type="checkbox" [checked]="hasRolePerm(row.viewPerm)" (change)="toggleRolePerm(row.viewPerm)" [disabled]="selectedRoleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                          } @else { — }
                        </td>
                        <td class="py-2 px-4 text-center">
                          @if (row.managePerm) {
                            <input type="checkbox" [checked]="hasRolePerm(row.managePerm)" (change)="toggleRolePerm(row.managePerm)" [disabled]="selectedRoleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                          } @else { — }
                        </td>
                        <td class="py-2 px-4 text-center">
                          @if (row.approvePerm) {
                            <input type="checkbox" [checked]="hasRolePerm(row.approvePerm)" (change)="toggleRolePerm(row.approvePerm)" [disabled]="selectedRoleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                          } @else { — }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          }

          <!-- TAB 2: Payroll & Tax Config -->
          @if (activeTab() === 'settings') {
            <div class="space-y-6 text-[13px] max-w-3xl">
              <div>
                <h3 class="text-[14px] font-semibold text-lark-text mb-3">1. Giờ làm việc chuẩn</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label class="block font-medium mb-1">Giờ bắt đầu ca</label>
                    <input type="time" [(ngModel)]="settings.shiftStartTime" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">Giờ kết thúc ca</label>
                    <input type="time" [(ngModel)]="settings.shiftEndTime" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">Phút ân hạn (Grace)</label>
                    <input type="number" [(ngModel)]="settings.graceMinutes" class="w-full px-3 border border-lark-border" />
                  </div>
                </div>
              </div>

              <div class="pt-4 border-t border-lark-border">
                <h3 class="text-[14px] font-semibold text-lark-text mb-3">2. Tỷ lệ Bảo hiểm &amp; Mức trần đóng</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label class="block font-medium mb-1">BHXH NLĐ (0.08 = 8%)</label>
                    <input type="number" step="0.005" [(ngModel)]="settings.bhxhEmployeeRate" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">BHYT NLĐ (0.015 = 1.5%)</label>
                    <input type="number" step="0.005" [(ngModel)]="settings.bhytEmployeeRate" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">BHTN NLĐ (0.01 = 1%)</label>
                    <input type="number" step="0.005" [(ngModel)]="settings.bhtnEmployeeRate" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">Trần BHXH/BHYT (VNĐ)</label>
                    <input type="number" [(ngModel)]="settings.socialHealthInsuranceCap" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">Trần BHTN (VNĐ)</label>
                    <input type="number" [(ngModel)]="settings.unemploymentInsuranceCap" class="w-full px-3 border border-lark-border" />
                  </div>
                </div>
              </div>

              <div class="pt-4 border-t border-lark-border">
                <h3 class="text-[14px] font-semibold text-lark-text mb-3">3. Giảm trừ gia cảnh &amp; Hệ số OT</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label class="block font-medium mb-1">Giảm trừ bản thân (VNĐ)</label>
                    <input type="number" [(ngModel)]="settings.personalDeduction" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">Giảm trừ người phụ thuộc (VNĐ)</label>
                    <input type="number" [(ngModel)]="settings.dependentDeduction" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">OT ngày thường (1.5 = 150%)</label>
                    <input type="number" step="0.1" [(ngModel)]="settings.otWeekdayMultiplier" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">OT cuối tuần (2.0 = 200%)</label>
                    <input type="number" step="0.1" [(ngModel)]="settings.otWeekendMultiplier" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">OT ngày lễ (3.0 = 300%)</label>
                    <input type="number" step="0.1" [(ngModel)]="settings.otHolidayMultiplier" class="w-full px-3 border border-lark-border" />
                  </div>
                </div>
              </div>

              @if (isSuperAdmin()) {
                <div class="pt-2">
                  <lark-button variant="primary" (click)="saveSettings()">
                    <lucide-icon [img]="SaveIcon" class="w-4 h-4"></lucide-icon>
                    Lưu cấu hình hệ thống
                  </lark-button>
                </div>
              }
            </div>
          }

          <!-- TAB 3: Audit Logs + 2-column Diff Drawer -->
          @if (activeTab() === 'audit') {
            <div class="space-y-4">
              <div class="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  [(ngModel)]="filterUser"
                  (keyup.enter)="loadAuditLogs()"
                  placeholder="Email người thực hiện..."
                  class="h-[36px] px-3 border border-lark-border bg-white text-[13px] w-48"
                />
                <select [(ngModel)]="filterEntity" (change)="loadAuditLogs()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
                  <option value="">Tất cả bảng dữ liệu</option>
                  <option value="Employee">Employee</option>
                  <option value="Contract">Contract</option>
                  <option value="AttendanceLog">AttendanceLog</option>
                  <option value="Payslip">Payslip</option>
                </select>
                <input type="date" [(ngModel)]="filterFromDate" (change)="loadAuditLogs()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]" />
                <input type="date" [(ngModel)]="filterToDate" (change)="loadAuditLogs()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]" />
              </div>

              <div class="border border-lark-border rounded-[8px] overflow-hidden">
                @if (loadingAudit()) {
                  <lark-skeleton [rows]="5"></lark-skeleton>
                } @else {
                  <table class="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                        <th class="py-2.5 px-4">Thời gian</th>
                        <th class="py-2.5 px-4">Người thực hiện</th>
                        <th class="py-2.5 px-4">Hành động</th>
                        <th class="py-2.5 px-4">Đối tượng</th>
                        <th class="py-2.5 px-4 text-right">Chi tiết Diff</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-lark-border">
                      @for (log of auditLogs(); track log.id) {
                        <tr (click)="selectedAuditLog.set(log)" class="h-[46px] hover:bg-[#F7F8FA] cursor-pointer">
                          <td class="py-2 px-4 text-lark-subtext whitespace-nowrap">{{ log.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}</td>
                          <td class="py-2 px-4 font-medium">{{ log.userEmail }}</td>
                          <td class="py-2 px-4">
                            <lark-badge [variant]="log.action === 'DELETE' ? 'danger' : log.action === 'CREATE' ? 'success' : 'info'">
                              {{ log.action }}
                            </lark-badge>
                          </td>
                          <td class="py-2 px-4">{{ log.entityName }} #{{ log.entityId }}</td>
                          <td class="py-2 px-4 text-right text-lark-primary font-medium text-[12px]">Xem Diff →</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                }
              </div>
            </div>
          }
        </div>
      </div>

      <!-- Audit Log 2-Column Diff Drawer (720px) -->
      <lark-drawer
        [open]="!!selectedAuditLog()"
        title="Chi tiết thay đổi dữ liệu (Audit Diff)"
        [subtitle]="selectedAuditLog() ? (selectedAuditLog()!.entityName + ' #' + selectedAuditLog()!.entityId + ' · ' + selectedAuditLog()!.userEmail) : ''"
        size="720px"
        (closed)="selectedAuditLog.set(null)"
      >
        @if (selectedAuditLog()) {
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px]">
            <div class="border border-lark-border rounded-[8px] overflow-hidden">
              <div class="px-3.5 py-2 bg-lark-dangerBg text-lark-danger font-semibold">Giá trị cũ (OldValues)</div>
              <pre class="p-3.5 bg-white overflow-auto max-h-[65vh] whitespace-pre-wrap text-lark-subtext">{{ formatJson(selectedAuditLog()!.oldValues) }}</pre>
            </div>
            <div class="border border-lark-border rounded-[8px] overflow-hidden">
              <div class="px-3.5 py-2 bg-lark-successBg text-lark-success font-semibold">Giá trị mới (NewValues)</div>
              <pre class="p-3.5 bg-white overflow-auto max-h-[65vh] whitespace-pre-wrap text-lark-text">{{ formatJson(selectedAuditLog()!.newValues) }}</pre>
            </div>
          </div>
        }
      </lark-drawer>
    </div>
  `
})
export class SystemSettingsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly baseUrl = `${environment.apiUrl}/system`;

  readonly SettingsIcon = Settings;
  readonly HistoryIcon = History;
  readonly ShieldIcon = ShieldCheck;
  readonly SaveIcon = Save;

  readonly activeTab = signal<'rbac' | 'settings' | 'audit'>('rbac');
  readonly roles = signal<RolePermissionsDto[]>([]);
  readonly auditLogs = signal<AuditLogItem[]>([]);
  readonly loadingAudit = signal(false);
  readonly selectedAuditLog = signal<AuditLogItem | null>(null);

  selectedRoleCode = 'HR';
  selectedRolePerms = new Set<string>();

  filterUser = '';
  filterEntity = '';
  filterFromDate = '';
  filterToDate = '';

  settings: SystemSettingsDto = {
    defaultShiftId: 1,
    shiftStartTime: '08:30',
    shiftEndTime: '17:30',
    graceMinutes: 15,
    bhxhEmployeeRate: 0.08,
    bhytEmployeeRate: 0.015,
    bhtnEmployeeRate: 0.01,
    socialHealthInsuranceCap: 46800000,
    unemploymentInsuranceCap: 99200000,
    personalDeduction: 11000000,
    dependentDeduction: 4400000,
    otWeekdayMultiplier: 1.5,
    otWeekendMultiplier: 2.0,
    otHolidayMultiplier: 3.0
  };

  readonly permissionRows: PermissionModuleRow[] = [
    { moduleName: 'Hồ sơ nhân viên', viewPerm: 'employees.view', managePerm: 'employees.manage' },
    { moduleName: 'Sơ đồ tổ chức', viewPerm: 'orgchart.view', managePerm: 'orgchart.manage' },
    { moduleName: 'Hợp đồng lao động', viewPerm: 'contracts.view', managePerm: 'contracts.manage' },
    { moduleName: 'Chấm công & Ca làm', viewPerm: 'attendance.view', managePerm: 'attendance.manage' },
    { moduleName: 'Trung tâm phê duyệt', viewPerm: 'approvals.view', managePerm: 'approvals.submit', approvePerm: 'approvals.approve' },
    { moduleName: 'Tiền lương (C&B)', viewPerm: 'payroll.view_self', managePerm: 'payroll.manage' },
    { moduleName: 'Hệ thống & Audit', viewPerm: 'system.audit_view', managePerm: 'system.roles_manage' }
  ];

  readonly isSuperAdmin = computed(() => this.authService.userRole() === 'SuperAdmin');

  ngOnInit(): void {
    this.loadRoles();
    this.loadSettings();
  }

  switchTab(tab: 'rbac' | 'settings' | 'audit'): void {
    this.activeTab.set(tab);
    if (tab === 'audit') this.loadAuditLogs();
  }

  private loadRoles(): void {
    this.http.get<ApiResponse<RolePermissionsDto[]>>(`${this.baseUrl}/roles`).subscribe({
      next: (res) => {
        if (res.success && res.data.length > 0) {
          this.roles.set(res.data);
          this.onRoleSelect();
        }
      }
    });
  }

  onRoleSelect(): void {
    const role = this.roles().find((r) => r.roleCode === this.selectedRoleCode);
    this.selectedRolePerms = new Set(role?.permissions ?? []);
  }

  hasRolePerm(perm: string): boolean {
    return this.selectedRolePerms.has(perm);
  }

  toggleRolePerm(perm: string): void {
    if (this.selectedRolePerms.has(perm)) this.selectedRolePerms.delete(perm);
    else this.selectedRolePerms.add(perm);
  }

  saveRolePermissions(): void {
    this.http.put<ApiResponse<RolePermissionsDto>>(`${this.baseUrl}/roles/${this.selectedRoleCode}/permissions`, {
      permissions: Array.from(this.selectedRolePerms)
    }).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Thành công', res.message, 'success');
          this.loadRoles();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể lưu phân quyền.', 'danger')
    });
  }

  private loadSettings(): void {
    this.http.get<ApiResponse<SystemSettingsDto>>(`${this.baseUrl}/settings`).subscribe({
      next: (res) => {
        if (res.success && res.data) this.settings = res.data;
      }
    });
  }

  saveSettings(): void {
    this.http.put<ApiResponse<SystemSettingsDto>>(`${this.baseUrl}/settings`, this.settings).subscribe({
      next: (res) => {
        if (res.success) this.toastService.show('Thành công', res.message, 'success');
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể lưu cấu hình.', 'danger')
    });
  }

  loadAuditLogs(): void {
    this.loadingAudit.set(true);
    let params = new HttpParams().set('page', '1').set('pageSize', '50');
    if (this.filterEntity) params = params.set('entityName', this.filterEntity);
    if (this.filterUser.trim()) params = params.set('userEmail', this.filterUser.trim());
    if (this.filterFromDate) params = params.set('fromDate', this.filterFromDate);
    if (this.filterToDate) params = params.set('toDate', this.filterToDate);

    this.http.get<ApiResponse<{ items: AuditLogItem[] }>>(`${this.baseUrl}/audit-logs`, { params }).subscribe({
      next: (res) => {
        this.loadingAudit.set(false);
        if (res.success) this.auditLogs.set(res.data.items);
      },
      error: () => this.loadingAudit.set(false)
    });
  }

  formatJson(raw?: string): string {
    if (!raw) return '(Trống)';
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }
}
