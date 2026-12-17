import { CommonModule } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  CalendarClock,
  Check,
  Clock,
  Eye,
  EyeOff,
  GitBranch,
  History,
  Mail,
  Plus,
  Save,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  Wifi,
  Zap,
  LucideAngularModule
} from 'lucide-angular';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/auth.model';
import { OfficeLocationItem } from '../../core/models/attendance-leave.model';
import {
  AiAgentService,
  AiGeneralSettings,
  AiProviderItem,
  UpsertAiProviderRequest
} from '../../core/services/ai-agent.service';
import {
  AdminRoleItem,
  AdminSettingsService,
  ApprovalAutoTriggerRule,
  ApprovalFormFieldRule,
  ApprovalWorkflowRulesSettings,
  AttendanceRulesSettings,
  AutomationRulesSettings,
  CompanyProfileSettings,
  CompanySmtpSettings,
  PayrollRulesSettings
} from '../../core/services/admin-settings.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkModalComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';

type AdminTab = 'company' | 'rbac' | 'attendance' | 'approval' | 'payroll' | 'automation' | 'ai';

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

@Component({
  selector: 'app-system-settings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkModalComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-5">
      <!-- Header + Save Bar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Quản trị &amp; Cấu hình hệ thống (Admin Console)</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Thiết lập thông số doanh nghiệp, phân quyền RBAC, quy tắc chấm công, luồng duyệt, bảng lương và tự động hóa
          </p>
        </div>

        @if (activeTab() !== 'rbac') {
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
      </div>

      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden flex flex-col lg:flex-row min-h-[640px]">
        <!-- Vertical Sidebar (6 items) -->
        <aside class="lg:w-[250px] shrink-0 border-b lg:border-b-0 lg:border-r border-lark-border bg-lark-canvas/40 p-3 space-y-1">
          @for (item of navTabs; track item.key) {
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

        <!-- Right Content -->
        <div class="flex-1 p-6 overflow-x-auto">
          @if (loading()) {
            <lark-skeleton [rows]="6"></lark-skeleton>
          } @else {
            <!-- TAB 1: Doanh nghiệp & Email -->
            @if (activeTab() === 'company') {
              <div class="space-y-6 max-w-4xl text-[13px]">
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <!-- Company Profile Form -->
                  <div class="p-5 rounded-[8px] border border-lark-border space-y-3.5">
                    <h3 class="text-[14px] font-semibold text-lark-text flex items-center gap-2 pb-2 border-b border-lark-border">
                      <lucide-icon [img]="BuildingIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                      Thông tin Doanh nghiệp
                    </h3>
                    <div>
                      <label class="block font-medium mb-1">Tên công ty *</label>
                      <input [(ngModel)]="company.companyName" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                      <div>
                        <label class="block font-medium mb-1">Mã số thuế (MST)</label>
                        <input [(ngModel)]="company.taxCode" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                      </div>
                      <div>
                        <label class="block font-medium mb-1">Hotline</label>
                        <input [(ngModel)]="company.hotline" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                      </div>
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Địa chỉ trụ sở</label>
                      <input [(ngModel)]="company.address" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Logo (URL hoặc tải ảnh)</label>
                      <div class="flex items-center gap-2">
                        <input [(ngModel)]="company.logoUrl" (input)="markDirty()" placeholder="https://... hoặc data:image/..." class="flex-1 px-3 border border-lark-border" />
                        <label class="h-[36px] px-3 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0">
                          <lucide-icon [img]="UploadIcon" class="w-3.5 h-3.5"></lucide-icon>
                          Tải ảnh
                          <input type="file" accept=".png,.jpg,.jpeg" class="hidden" (change)="onLogoSelected($event)" />
                        </label>
                      </div>
                    </div>
                  </div>

                  <!-- Mini PDF Header Preview -->
                  <div class="p-5 rounded-[8px] border border-lark-border bg-lark-canvas/40 flex flex-col justify-between space-y-4">
                    <div>
                      <div class="text-[12px] font-semibold uppercase tracking-wider text-lark-muted mb-3">Xem trước Header Phiếu lương / Chứng từ PDF</div>
                      <div class="p-4 rounded-[8px] bg-white border border-lark-border shadow-sm space-y-1.5">
                        <div class="flex items-center gap-3">
                          @if (company.logoUrl) {
                            <img [src]="company.logoUrl" alt="Logo" class="w-10 h-10 object-contain rounded border border-lark-border" />
                          }
                          <div>
                            <div class="text-[13.5px] font-bold text-lark-primary">{{ company.companyName || 'TÊN CÔNG TY' }}</div>
                            <div class="text-[11px] text-lark-subtext">MST: {{ company.taxCode || '—' }} · Hotline: {{ company.hotline || '—' }}</div>
                          </div>
                        </div>
                        <div class="text-[11px] text-lark-muted">{{ company.address || 'Địa chỉ công ty' }}</div>
                        <div class="pt-2 border-t border-lark-border text-[13px] font-bold text-lark-text">PHIẾU LƯƠNG NHÂN VIÊN - THÁNG 12/2026</div>
                      </div>
                    </div>
                    <div class="text-[11.5px] text-lark-muted">
                      Mọi phiếu lương và phiếu phê duyệt PDF sẽ tự động sử dụng thông tin doanh nghiệp này.
                    </div>
                  </div>
                </div>

                <!-- SMTP Config -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
                  <div class="flex items-center justify-between pb-2 border-b border-lark-border">
                    <h3 class="text-[14px] font-semibold text-lark-text flex items-center gap-2">
                      <lucide-icon [img]="MailIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                      Cấu hình SMTP &amp; Thông báo Email
                    </h3>
                    <label class="inline-flex items-center gap-2 font-medium cursor-pointer">
                      <input type="checkbox" [(ngModel)]="smtp.enableEmail" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Bật gửi Email tự động
                    </label>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label class="block font-medium mb-1">SMTP Host</label>
                      <input [(ngModel)]="smtp.host" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Port</label>
                      <input type="number" [(ngModel)]="smtp.port" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div class="flex items-end pb-2">
                      <label class="inline-flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" [(ngModel)]="smtp.enableSsl" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                        Bật SSL/TLS
                      </label>
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Tài khoản SMTP (Username)</label>
                      <input [(ngModel)]="smtp.username" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Mật khẩu SMTP (Đã mã hóa)</label>
                      <input type="password" [(ngModel)]="smtp.password" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">From Email</label>
                      <input [(ngModel)]="smtp.fromEmail" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                  </div>

                  <div class="flex flex-wrap gap-5 pt-2 border-t border-lark-border">
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="smtp.notifyOnPayslip" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Gửi mail khi phát hành phiếu lương
                    </label>
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="smtp.notifyOnContractExpiry" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Gửi mail nhắc hết hạn hợp đồng
                    </label>
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="smtp.notifyOnApproval" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Gửi mail khi có đơn phê duyệt
                    </label>
                  </div>

                  <div class="pt-3 border-t border-lark-border flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input [(ngModel)]="testSmtpEmail" placeholder="Nhập email nhận thử (VD: admin@qtnshrm.vn)" class="sm:w-72 px-3 border border-lark-border" />
                    <lark-button variant="secondary" [loading]="testingSmtp()" (click)="sendTestSmtp()">
                      Gửi email test
                    </lark-button>
                  </div>
                </div>
              </div>
            }

            <!-- TAB 2: Phân quyền & Vai trò (RBAC) -->
            @if (activeTab() === 'rbac') {
              <div class="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 text-[13px]">
                <div class="border border-lark-border rounded-[8px] p-3 space-y-2 bg-lark-canvas/30">
                  <div class="flex items-center justify-between px-1 pb-2 border-b border-lark-border">
                    <span class="font-semibold text-lark-text">Danh sách Vai trò</span>
                    <button type="button" (click)="showNewRoleModal.set(true)" class="text-[12px] font-medium text-lark-primary hover:underline">
                      + Tạo mới
                    </button>
                  </div>
                  @for (r of roles(); track r.id) {
                    <button
                      type="button"
                      (click)="selectRole(r)"
                      class="w-full text-left px-3 py-2 rounded-[6px] transition-colors"
                      [ngClass]="selectedRole()?.id === r.id ? 'bg-lark-light text-lark-primary font-semibold' : 'hover:bg-lark-rowHover text-lark-text'"
                    >
                      <div>{{ r.roleCode }}</div>
                      <div class="text-[11px] text-lark-muted">{{ r.roleName }}</div>
                    </button>
                  }
                </div>

                @if (selectedRole()) {
                  <div class="space-y-4">
                    <div class="p-4 rounded-[8px] border border-lark-border bg-lark-canvas/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div class="flex flex-wrap items-center gap-4">
                        <div>
                          <label class="block text-[11.5px] text-lark-muted mb-1">Phạm vi dữ liệu (Data Scope)</label>
                          <select
                            [(ngModel)]="roleDraft.dataScope"
                            [disabled]="selectedRole()!.roleCode === 'SuperAdmin'"
                            class="h-[34px] px-3 border border-lark-border bg-white text-[13px]"
                          >
                            <option value="Self">Chỉ bản thân (Self)</option>
                            <option value="DepartmentSubtree">Phòng ban &amp; nhánh con</option>
                            <option value="All">Toàn công ty (All)</option>
                          </select>
                        </div>
                        <label class="inline-flex items-center gap-2 pt-4 cursor-pointer">
                          <input
                            type="checkbox"
                            [checked]="hasDraftPerm('employees.hide_salary')"
                            [disabled]="selectedRole()!.roleCode === 'SuperAdmin'"
                            (change)="toggleDraftPerm('employees.hide_salary')"
                            class="rounded border-lark-border text-lark-primary"
                          />
                          Ẩn thông tin lương
                        </label>
                      </div>

                      <lark-button
                        variant="primary"
                        [disabled]="selectedRole()!.roleCode === 'SuperAdmin'"
                        [loading]="saving()"
                        (click)="saveSelectedRole()"
                      >
                        <lucide-icon [img]="SaveIcon" class="w-4 h-4"></lucide-icon>
                        Lưu phân quyền vai trò
                      </lark-button>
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
                            <tr class="h-[44px] hover:bg-[#F7F8FA]">
                              <td class="py-2 px-4 font-medium text-lark-text">{{ row.moduleName }}</td>
                              <td class="py-2 px-4 text-center">
                                @if (row.viewPerm) {
                                  <input type="checkbox" [checked]="hasDraftPerm(row.viewPerm)" (change)="toggleDraftPerm(row.viewPerm)" [disabled]="selectedRole()!.roleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                                } @else { — }
                              </td>
                              <td class="py-2 px-4 text-center">
                                @if (row.managePerm) {
                                  <input type="checkbox" [checked]="hasDraftPerm(row.managePerm)" (change)="toggleDraftPerm(row.managePerm)" [disabled]="selectedRole()!.roleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                                } @else { — }
                              </td>
                              <td class="py-2 px-4 text-center">
                                @if (row.approvePerm) {
                                  <input type="checkbox" [checked]="hasDraftPerm(row.approvePerm)" (change)="toggleDraftPerm(row.approvePerm)" [disabled]="selectedRole()!.roleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                                } @else { — }
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  </div>
                }
              </div>
            }

            <!-- TAB 3: Chấm công, Ngày lễ & Wi-Fi/Face -->
            @if (activeTab() === 'attendance') {
              <div class="space-y-6 max-w-4xl text-[13px]">
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
                  <h3 class="text-[14px] font-semibold text-lark-text">1. Quy tắc Face Verification &amp; Wi-Fi Văn phòng</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div class="space-y-2.5">
                      <label class="inline-flex items-center gap-2 font-medium cursor-pointer">
                        <input type="checkbox" [(ngModel)]="attendance.requireFaceMatch" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                        Bắt buộc chấm công bằng khuôn mặt (áp dụng toàn công ty)
                      </label>
                      <label class="inline-flex items-center gap-2 font-medium cursor-pointer block">
                        <input type="checkbox" [(ngModel)]="attendance.requireLivenessCheck" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                        Bật kiểm tra người thật (Liveness - chớp mắt)
                      </label>
                      <div>
                        <div class="flex justify-between text-[12px] text-lark-subtext mb-1">
                          <span>Ngưỡng độ khớp khuôn mặt</span>
                          <strong class="text-lark-primary">{{ attendance.faceMatchThreshold }}%</strong>
                        </div>
                        <input type="range" min="60" max="95" step="1" [(ngModel)]="attendance.faceMatchThreshold" (input)="markDirty()" class="w-full accent-[#3370FF]" />
                      </div>
                      <p class="text-[11.5px] text-lark-muted">
                        Đây là cấu hình khuôn mặt duy nhất của hệ thống, áp dụng cho tất cả văn phòng và chấm công vào/ra.
                      </p>
                    </div>
                    <div class="space-y-2.5">
                      <label class="inline-flex items-center gap-2 font-medium cursor-pointer">
                        <input type="checkbox" [(ngModel)]="attendance.requireOfficeWifi" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                        Bắt buộc kết nối Wi-Fi văn phòng (Public IP)
                      </label>
                      <label class="inline-flex items-center gap-2 cursor-pointer block">
                        <input type="checkbox" [(ngModel)]="attendance.allowWfhBypassWifi" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                        Cho phép đơn WFH / Công tác bỏ qua kiểm tra IP
                      </label>
                      <div class="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <label class="block text-[12px] mb-1">Giờ làm chuẩn / ngày</label>
                          <input type="number" [(ngModel)]="attendance.standardHoursPerDay" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                        </div>
                        <div>
                          <label class="block text-[12px] mb-1">Thâm niên +1 phép (năm)</label>
                          <input type="number" [(ngModel)]="attendance.annualLeaveSeniorityYears" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                        </div>
                        <div>
                          <label class="block text-[12px] mb-1">Chuyển phép tối đa (ngày)</label>
                          <input type="number" [(ngModel)]="attendance.maxLeaveCarryOverDays" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                        </div>
                        <div>
                          <label class="block text-[12px] mb-1">Hạn dùng phép chuyển (MM-DD)</label>
                          <input [(ngModel)]="attendance.carryOverExpireMonthDay" placeholder="03-31" (input)="markDirty()" class="w-full px-3 border border-lark-border font-mono" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Office Locations Table -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-3">
                  <div class="flex items-center justify-between">
                    <h3 class="text-[14px] font-semibold text-lark-text">2. Danh sách Văn phòng &amp; Public IP</h3>
                    <button type="button" (click)="addQuickOffice()" class="text-[12.5px] font-medium text-lark-primary hover:underline">+ Thêm văn phòng</button>
                  </div>
                  <div class="space-y-2">
                    @for (o of offices(); track o.id) {
                      <div class="p-3 rounded-[6px] border border-lark-border bg-lark-canvas/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div class="font-semibold text-lark-text">{{ o.name }} · <span class="text-lark-primary">{{ o.wifiLabel || 'No SSID' }}</span></div>
                          <div class="text-[12px] font-mono text-lark-subtext">IPs: {{ o.allowedIps.join(', ') }}</div>
                        </div>
                        <div class="flex items-center gap-2">
                          <button type="button" (click)="appendMyIpToOffice(o)" class="h-[28px] px-2.5 rounded border border-lark-border bg-white hover:bg-lark-rowHover text-[11.5px] font-medium text-lark-primary">
                            Lấy IP hiện tại của tôi
                          </button>
                          <button type="button" (click)="deleteOffice(o.id)" class="p-1.5 text-lark-muted hover:text-lark-danger">
                            <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                          </button>
                        </div>
                      </div>
                    }
                  </div>
                </div>

                <!-- Holidays Table -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-3">
                  <div class="flex items-center justify-between">
                    <h3 class="text-[14px] font-semibold text-lark-text">3. Lịch nghỉ lễ trong năm (Tính OT 300%)</h3>
                    <button type="button" (click)="addHolidayRow()" class="text-[12.5px] font-medium text-lark-primary hover:underline">+ Thêm ngày lễ</button>
                  </div>
                  <div class="space-y-2">
                    @for (h of attendance.holidays; track $index) {
                      <div class="flex items-center gap-2.5">
                        <input type="date" [(ngModel)]="h.date" (change)="markDirty()" class="px-3 border border-lark-border" />
                        <input [(ngModel)]="h.name" (input)="markDirty()" placeholder="Tên ngày lễ" class="flex-1 px-3 border border-lark-border" />
                        <button type="button" (click)="removeHolidayRow($index)" class="p-1.5 text-lark-muted hover:text-lark-danger">
                          <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                        </button>
                      </div>
                    }
                  </div>
                </div>
              </div>
            }

            <!-- TAB 4: Luồng Phê duyệt (Lark Step-Chain Designer) -->
            @if (activeTab() === 'approval') {
              <div class="space-y-6 max-w-5xl text-[13px]">
                <!-- 1. Trình thiết kế chuỗi bước cho từng mẫu đơn -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 class="text-[14px] font-semibold text-lark-text">1. Thiết kế luồng duyệt theo mẫu đơn (Step 1 → Step 2 → Step 3 + Auto CC)</h3>
                      <p class="text-[12px] text-lark-muted mt-0.5">Chọn từng mẫu đơn bên dưới để bật/tắt, sắp xếp thứ tự người duyệt và cấu hình Auto CC chuẩn Lark.</p>
                    </div>
                  </div>

                  <!-- Danh sách 13 mẫu đơn -->
                  <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    @for (tpl of approval.templates; track tpl.requestType) {
                      <div
                        (click)="selectedTemplateType.set(tpl.requestType)"
                        [ngClass]="selectedTemplateType() === tpl.requestType
                          ? 'border-lark-primary bg-[#EBF2FF]/60 ring-1 ring-lark-primary/30'
                          : 'border-lark-border bg-lark-canvas/30 hover:bg-lark-rowHover'"
                        class="p-2.5 rounded-[6px] border cursor-pointer transition-colors flex items-center justify-between gap-2"
                      >
                        <div class="min-w-0">
                          <div class="font-medium text-lark-text truncate text-[12.5px]">{{ getTemplateLabel(tpl.requestType) }}</div>
                          <div class="text-[11px] text-lark-muted truncate">
                            {{ (tpl.steps?.length || 1) }} cấp
                            @if ((tpl.autoCcRoles?.length || 0) > 0) {
                              · CC: {{ tpl.autoCcRoles!.join(', ') }}
                            }
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          [(ngModel)]="tpl.isEnabled"
                          (click)="$event.stopPropagation()"
                          (change)="markDirty()"
                          title="Bật / Tắt mẫu đơn"
                          class="rounded border-lark-border text-lark-primary shrink-0"
                        />
                      </div>
                    }
                  </div>

                  <!-- Visual Step-Chain Canvas cho mẫu đơn đang chọn -->
                  @if (getSelectedTemplate(); as activeTpl) {
                    <div class="p-4 rounded-[8px] border border-[#DEE0E3] bg-[#F8F9FB] space-y-4">
                      <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-lark-border">
                        <div class="flex items-center gap-2">
                          <span class="px-2 py-0.5 rounded bg-lark-primary text-white text-[11px] font-semibold">{{ activeTpl.requestType }}</span>
                          <span class="font-semibold text-lark-text">{{ getTemplateLabel(activeTpl.requestType) }}</span>
                          <span
                            class="px-2 py-0.5 rounded-full text-[11px] font-medium"
                            [ngClass]="activeTpl.isEnabled ? 'bg-lark-successBg text-lark-success' : 'bg-lark-canvas text-lark-muted'"
                          >
                            {{ activeTpl.isEnabled ? 'Đang bật' : 'Đang tắt' }}
                          </span>
                        </div>
                        <button
                          type="button"
                          (click)="addTemplateStep(activeTpl)"
                          class="px-2.5 py-1 rounded-[6px] bg-white border border-lark-primary text-lark-primary hover:bg-[#EBF2FF] text-[12px] font-medium transition-colors"
                        >
                          + Thêm bước duyệt
                        </button>
                      </div>

                      @if (isFinanceTemplate(activeTpl.requestType)) {
                        <div class="px-3 py-2 rounded-[6px] bg-amber-50 border border-amber-200 text-[12px] text-amber-800">
                          Mẫu đơn Tài chính / Mua sắm ưu tiên áp dụng chuỗi duyệt theo <strong>Mốc hạn mức tiền (Mục 3)</strong> bên dưới; chuỗi bước tại đây dùng làm mặc định khi không khớp mốc tiền nào.
                        </div>
                      }

                      <!-- Horizontal Step Chain -->
                      <div class="flex flex-wrap items-center gap-2">
                        <!-- Start node -->
                        <div class="px-3 py-2 rounded-[8px] bg-white border border-lark-border text-[12px] font-medium text-lark-subtext shadow-2xs">
                          <div class="text-[10px] uppercase tracking-wider text-lark-muted">Bắt đầu</div>
                          <div class="text-lark-text font-semibold">Người gửi đơn</div>
                        </div>

                        @for (stepRole of (activeTpl.steps || []); track $index) {
                          <span class="text-lark-muted font-bold text-[15px] select-none">→</span>
                          <div class="p-2.5 rounded-[8px] bg-white border border-lark-primary/40 shadow-2xs min-w-[195px] space-y-1.5">
                            <div class="flex items-center justify-between gap-2">
                              <span class="text-[11px] font-semibold text-lark-primary">Bước {{ $index + 1 }}</span>
                              <div class="flex items-center gap-1">
                                <button
                                  type="button"
                                  [disabled]="$index === 0"
                                  (click)="moveTemplateStep(activeTpl, $index, -1)"
                                  class="w-5 h-5 rounded border border-lark-border text-[11px] text-lark-subtext hover:bg-lark-rowHover disabled:opacity-30"
                                  title="Đưa lên trước"
                                >←</button>
                                <button
                                  type="button"
                                  [disabled]="$index === (activeTpl.steps!.length - 1)"
                                  (click)="moveTemplateStep(activeTpl, $index, 1)"
                                  class="w-5 h-5 rounded border border-lark-border text-[11px] text-lark-subtext hover:bg-lark-rowHover disabled:opacity-30"
                                  title="Đưa xuống sau"
                                >→</button>
                                @if ((activeTpl.steps?.length || 0) > 1) {
                                  <button
                                    type="button"
                                    (click)="removeTemplateStep(activeTpl, $index)"
                                    class="w-5 h-5 rounded border border-lark-border text-[11px] text-lark-danger hover:bg-lark-dangerBg"
                                    title="Xóa bước"
                                  >×</button>
                                }
                              </div>
                            </div>
                            <input
                              [ngModel]="stepRole"
                              (ngModelChange)="updateTemplateStep(activeTpl, $index, $event)"
                              list="approverRoleOptionsDatalist"
                              placeholder="DirectManager|HR"
                              title="Chọn vai trò hoặc nhập nhiều vai trò cách nhau bằng dấu | để duyệt song song"
                              class="w-full h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white text-lark-text"
                            />
                          </div>
                        }

                        <span class="text-lark-muted font-bold text-[15px] select-none">→</span>
                        <div class="px-3 py-2 rounded-[8px] bg-lark-successBg/70 border border-lark-success/30 text-[12px]">
                          <div class="text-[10px] uppercase tracking-wider text-lark-success">Hoàn tất</div>
                          <div class="text-lark-success font-semibold">Đã phê duyệt</div>
                        </div>
                      </div>
                      <datalist id="approverRoleOptionsDatalist">
                        @for (opt of approverRoleOptions; track opt.value) {
                          <option [value]="opt.value">{{ opt.label }}</option>
                        }
                      </datalist>
                      <div class="text-[11px] text-lark-muted -mt-2">
                        Gợi ý: nhập <strong>DirectManager|HR</strong> để hai người duyệt song song ở cùng một bước; danh sách vai trò vẫn chọn được từ ô nhập.
                      </div>

                      <!-- Auto CC Row -->
                      <div class="pt-3 border-t border-lark-border flex flex-wrap items-center gap-3">
                        <span class="text-[12px] font-medium text-lark-subtext">Tự động gửi bản sao (Auto CC):</span>
                        @for (ccOpt of autoCcRoleOptions; track ccOpt.value) {
                          <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[12px] cursor-pointer transition-colors"
                            [ngClass]="(activeTpl.autoCcRoles || []).includes(ccOpt.value)
                              ? 'bg-[#EBF2FF] border-lark-primary text-lark-primary font-medium'
                              : 'bg-white border-lark-border text-lark-subtext hover:bg-lark-rowHover'"
                          >
                            <input
                              type="checkbox"
                              [checked]="(activeTpl.autoCcRoles || []).includes(ccOpt.value)"
                              (change)="toggleTemplateAutoCc(activeTpl, ccOpt.value)"
                              class="rounded border-lark-border text-lark-primary"
                            />
                            {{ ccOpt.label }}
                          </label>
                        }
                      </div>
                      <div class="pt-3 border-t border-lark-border space-y-2">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div class="text-[12.5px] font-semibold text-lark-text">Trường tùy chỉnh trên form (Form schema)</div>
                            <div class="text-[11px] text-lark-muted">Các trường này sẽ hiển thị thêm khi người dùng tạo đơn loại {{ activeTpl.requestType }}.</div>
                          </div>
                          <button
                            type="button"
                            (click)="addFormField(activeTpl)"
                            class="px-2.5 py-1 rounded-[6px] bg-white border border-lark-primary text-lark-primary hover:bg-[#EBF2FF] text-[12px] font-medium"
                          >
                            + Thêm trường
                          </button>
                        </div>
                        @for (field of (activeTpl.formFields || []); track $index) {
                          <div class="p-2.5 rounded-[6px] bg-white border border-lark-border flex flex-wrap items-center gap-2">
                            <input
                              [ngModel]="field.key"
                              (ngModelChange)="updateFormField(activeTpl, $index, 'key', $event)"
                              placeholder="key (vd: projectCode)"
                              class="w-[150px] h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border"
                            />
                            <input
                              [ngModel]="field.label"
                              (ngModelChange)="updateFormField(activeTpl, $index, 'label', $event)"
                              placeholder="Nhãn hiển thị"
                              class="flex-1 min-w-[150px] h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border"
                            />
                            <select
                              [ngModel]="field.fieldType"
                              (ngModelChange)="updateFormField(activeTpl, $index, 'fieldType', $event)"
                              class="h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white"
                            >
                              <option value="text">Text</option>
                              <option value="textarea">Đoạn văn</option>
                              <option value="number">Số</option>
                              <option value="date">Ngày</option>
                              <option value="select">Lựa chọn</option>
                              <option value="checkbox">Checkbox</option>
                            </select>
                            <label class="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
                              <input
                                type="checkbox"
                                [checked]="field.required"
                                (change)="toggleFormFieldRequired(activeTpl, $index)"
                                class="rounded border-lark-border text-lark-primary"
                              />
                              Bắt buộc
                            </label>
                            @if (field.fieldType === 'select') {
                              <input
                                [ngModel]="(field.options || []).join(', ')"
                                (ngModelChange)="updateFormFieldOptions(activeTpl, $index, $event)"
                                placeholder="Lựa chọn, cách nhau bằng dấu phẩy"
                                class="flex-1 min-w-[180px] h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border"
                              />
                            }
                            <button
                              type="button"
                              (click)="removeFormField(activeTpl, $index)"
                              class="w-6 h-6 rounded border border-lark-border text-lark-danger hover:bg-lark-dangerBg text-[13px]"
                              title="Xóa trường"
                            >×</button>
                          </div>
                        }
                      </div>
                    </div>
                  }
                </div>

                <!-- 2. Ngưỡng định tuyến & Quy tắc duyệt -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
                  <h3 class="text-[14px] font-semibold text-lark-text">2. Ngưỡng định tuyến &amp; Quy tắc duyệt</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div>
                      <label class="block font-medium mb-1">Nghỉ phép 1 cấp (≤ ngày)</label>
                      <input type="number" [(ngModel)]="approval.leaveManagerMaxDays" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">OT 1 cấp (≤ giờ)</label>
                      <input type="number" [(ngModel)]="approval.otManagerMaxHours" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Công tác cần GĐ (VNĐ)</label>
                      <input type="number" [(ngModel)]="approval.businessTripAmountThreshold" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Công tác cần GĐ (&gt; ngày)</label>
                      <input type="number" [(ngModel)]="approval.businessTripDaysThreshold" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                  </div>
                  <div class="flex flex-wrap gap-6 pt-2">
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="approval.allowDelegation" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Cho phép ủy quyền duyệt (Delegation)
                    </label>
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="approval.autoMergeDuplicateApprover" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Tự động gộp bước nếu trùng người duyệt
                    </label>
                  </div>
                  <div class="pt-3 border-t border-lark-border space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div class="text-[12.5px] font-semibold text-lark-text">Tự động kích hoạt khi đơn kết thúc (Auto-trigger)</div>
                        <div class="text-[11px] text-lark-muted">Gửi thông báo tự động khi đơn được duyệt xong, bị từ chối hoặc bị thu hồi.</div>
                      </div>
                      <button
                        type="button"
                        (click)="addAutoTrigger()"
                        class="px-2.5 py-1 rounded-[6px] bg-white border border-lark-primary text-lark-primary hover:bg-[#EBF2FF] text-[12px] font-medium"
                      >
                        + Thêm auto-trigger
                      </button>
                    </div>
                    @for (trigger of (approval.autoTriggers || []); track $index) {
                      <div class="p-2.5 rounded-[6px] bg-lark-canvas/40 border border-lark-border flex flex-wrap items-center gap-2">
                        <select
                          [ngModel]="trigger.event"
                          (ngModelChange)="updateAutoTriggerEvent(trigger, $event)"
                          class="h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white"
                        >
                          <option value="Approved">Khi duyệt xong</option>
                          <option value="Rejected">Khi bị từ chối</option>
                          <option value="Withdrawn">Khi bị thu hồi</option>
                        </select>
                        <span class="text-lark-muted">→</span>
                        <span class="text-[12px] text-lark-subtext">Thông báo cho:</span>
                        @for (opt of autoCcRoleOptions; track opt.value) {
                          <label class="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
                            <input
                              type="checkbox"
                              [checked]="(trigger.roles || []).includes(opt.value)"
                              (change)="toggleAutoTriggerRole(trigger, opt.value)"
                              class="rounded border-lark-border text-lark-primary"
                            />
                            {{ opt.label }}
                          </label>
                        }
                        <input
                          type="text"
                          [ngModel]="trigger.message"
                          (ngModelChange)="updateAutoTriggerMessage(trigger, $event)"
                          placeholder="Nội dung (tùy chọn, dùng {title})"
                          class="flex-1 min-w-[220px] h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white"
                        />
                        <button
                          type="button"
                          (click)="removeAutoTrigger($index)"
                          class="w-6 h-6 rounded border border-lark-border text-lark-danger hover:bg-lark-dangerBg text-[13px]"
                          title="Xóa auto-trigger"
                        >×</button>
                      </div>
                    }
                  </div>
                </div>

                <!-- 3. Dynamic Finance Tiers (Ordered Step-Chain) -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-3">
                  <div class="flex items-center justify-between">
                    <h3 class="text-[14px] font-semibold text-lark-text">3. Mốc hạn mức tiền duyệt Tài chính / Mua sắm (theo thứ tự bước)</h3>
                    <button type="button" (click)="addFinanceTier()" class="text-[12.5px] font-medium text-lark-primary hover:underline">+ Thêm mốc tiền</button>
                  </div>
                  <div class="space-y-2.5">
                    @for (tier of approval.financeTiers; track $index) {
                      <div class="p-3.5 rounded-[6px] border border-lark-border bg-lark-canvas/30 flex flex-col gap-3">
                        <div class="flex flex-wrap items-center justify-between gap-3">
                          <div class="w-56">
                            <label class="block text-[11px] text-lark-muted mb-1">Hạn mức tối đa (trống = Không giới hạn)</label>
                            <input type="number" [(ngModel)]="tier.maxAmount" (input)="markDirty()" placeholder="Không giới hạn" class="w-full px-2.5 border border-lark-border bg-white" />
                          </div>
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              (click)="addTierStep(tier)"
                              class="px-2.5 py-1 rounded-[5px] bg-white border border-lark-primary text-lark-primary hover:bg-[#EBF2FF] text-[12px] font-medium"
                            >
                              + Thêm bước
                            </button>
                            <button type="button" (click)="removeFinanceTier($index)" class="p-1.5 text-lark-muted hover:text-lark-danger" title="Xóa mốc tiền">
                              <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                            </button>
                          </div>
                        </div>
                        <div class="flex flex-wrap items-center gap-2">
                          @for (roleOpt of tier.roles; track $index) {
                            @if ($index > 0) {
                              <span class="text-lark-muted font-bold select-none">→</span>
                            }
                            <div class="inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] bg-white border border-lark-border">
                              <span class="text-[11px] font-semibold text-lark-primary">B{{ $index + 1 }}</span>
                              <select
                                [ngModel]="roleOpt"
                                (ngModelChange)="updateTierStep(tier, $index, $event)"
                                class="h-[26px] px-1.5 text-[12px] rounded border border-lark-border/70 bg-white text-lark-text"
                              >
                                @for (opt of approverRoleOptions; track opt.value) {
                                  <option [value]="opt.value">{{ opt.label }}</option>
                                }
                              </select>
                              <button
                                type="button"
                                [disabled]="$index === 0"
                                (click)="moveTierStep(tier, $index, -1)"
                                class="text-[11px] px-1 text-lark-subtext hover:text-lark-text disabled:opacity-30"
                                title="Đưa lên trước"
                              >←</button>
                              <button
                                type="button"
                                [disabled]="$index === tier.roles.length - 1"
                                (click)="moveTierStep(tier, $index, 1)"
                                class="text-[11px] px-1 text-lark-subtext hover:text-lark-text disabled:opacity-30"
                                title="Đưa xuống sau"
                              >→</button>
                              @if (tier.roles.length > 1) {
                                <button
                                  type="button"
                                  (click)="removeTierStep(tier, $index)"
                                  class="text-[12px] px-1 text-lark-danger hover:bg-lark-dangerBg rounded"
                                  title="Xóa bước"
                                >×</button>
                              }
                            </div>
                          }
                        </div>
                      </div>
                    }
                  </div>
                </div>
              </div>
            }

            <!-- TAB 5: Lương, Bảo hiểm & Thuế -->
            @if (activeTab() === 'payroll') {
              <div class="space-y-6 max-w-4xl text-[13px]">
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
                  <h3 class="text-[14px] font-semibold text-lark-text">1. Bảo hiểm &amp; Giảm trừ gia cảnh</h3>
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    <div>
                      <label class="block font-medium mb-1">BHXH NLĐ (%)</label>
                      <input type="number" step="0.1" [(ngModel)]="payroll.socialInsuranceRate" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">BHYT NLĐ (%)</label>
                      <input type="number" step="0.1" [(ngModel)]="payroll.healthInsuranceRate" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">BHTN NLĐ (%)</label>
                      <input type="number" step="0.1" [(ngModel)]="payroll.unemploymentInsuranceRate" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Trần BHXH/YT (VNĐ)</label>
                      <input type="number" [(ngModel)]="payroll.socialInsuranceCap" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Trần BHTN (VNĐ)</label>
                      <input type="number" [(ngModel)]="payroll.unemploymentInsuranceCap" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Giảm trừ bản thân</label>
                      <input type="number" [(ngModel)]="payroll.personalDeduction" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Giảm trừ phụ thuộc</label>
                      <input type="number" [(ngModel)]="payroll.dependentDeduction" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                  </div>
                </div>

                <!-- 7 Tax Brackets -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-3">
                  <h3 class="text-[14px] font-semibold text-lark-text">2. Biểu thuế TNCN lũy tiến 7 bậc</h3>
                  <table class="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr class="border-b border-lark-border bg-lark-canvas text-lark-subtext">
                        <th class="py-2 px-3">Bậc</th>
                        <th class="py-2 px-3">Từ (VNĐ)</th>
                        <th class="py-2 px-3">Đến (VNĐ - trống = Không giới hạn)</th>
                        <th class="py-2 px-3">Thuế suất (%)</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-lark-border">
                      @for (b of payroll.taxBrackets; track $index) {
                        <tr>
                          <td class="py-2 px-3 font-medium">Bậc {{ $index + 1 }}</td>
                          <td class="py-1.5 px-3"><input type="number" [(ngModel)]="b.from" (input)="markDirty()" class="w-full h-[32px] px-2 border border-lark-border" /></td>
                          <td class="py-1.5 px-3"><input type="number" [(ngModel)]="b.to" (input)="markDirty()" placeholder="∞" class="w-full h-[32px] px-2 border border-lark-border" /></td>
                          <td class="py-1.5 px-3"><input type="number" [(ngModel)]="b.rate" (input)="markDirty()" class="w-24 h-[32px] px-2 border border-lark-border" /></td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>

                <!-- Probation, OT & Allowance Templates -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
                  <h3 class="text-[14px] font-semibold text-lark-text">3. Chế độ Thử việc, OT &amp; Phụ cấp mẫu</h3>
                  <div class="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label class="block font-medium mb-1">Tỷ lệ thử việc (%)</label>
                      <input type="number" [(ngModel)]="payroll.probationDefaultRate" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Ngưỡng thuế 10% (VNĐ)</label>
                      <input type="number" [(ngModel)]="payroll.flatTaxThreshold" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Thuế vãng lai (%)</label>
                      <input type="number" [(ngModel)]="payroll.flatTaxRate" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">OT ngày thường (%)</label>
                      <input type="number" [(ngModel)]="payroll.otWeekdayRate" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">OT cuối tuần (%)</label>
                      <input type="number" [(ngModel)]="payroll.otWeekendRate" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">OT ngày lễ (%)</label>
                      <input type="number" [(ngModel)]="payroll.otHolidayRate" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                  </div>
                  <label class="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" [(ngModel)]="payroll.requireMultiLevelApproval" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                    Yêu cầu duyệt bảng lương đa cấp trước khi chốt khóa
                  </label>

                  <div class="pt-3 border-t border-lark-border space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="font-semibold text-lark-text">Danh mục Phụ cấp mẫu</span>
                      <button type="button" (click)="addAllowanceRow()" class="text-[12px] font-medium text-lark-primary hover:underline">+ Thêm phụ cấp</button>
                    </div>
                    @for (al of payroll.allowanceTemplates; track $index) {
                      <div class="flex items-center gap-2">
                        <input [(ngModel)]="al.code" (input)="markDirty()" placeholder="Mã" class="w-28 px-2 border border-lark-border" />
                        <input [(ngModel)]="al.name" (input)="markDirty()" placeholder="Tên phụ cấp" class="flex-1 px-2 border border-lark-border" />
                        <input type="number" [(ngModel)]="al.defaultAmount" (input)="markDirty()" class="w-32 px-2 border border-lark-border" />
                        <label class="inline-flex items-center gap-1 text-[12px] whitespace-nowrap">
                          <input type="checkbox" [(ngModel)]="al.isTaxExempt" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                          Miễn thuế
                        </label>
                        <button type="button" (click)="removeAllowanceRow($index)" class="p-1 text-lark-muted hover:text-lark-danger">
                          <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                        </button>
                      </div>
                    }
                  </div>
                </div>
              </div>
            }

            <!-- TAB 6: Tự động hóa & Audit Logs -->
            @if (activeTab() === 'automation') {
              <div class="space-y-6 text-[13px]">
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4 max-w-4xl">
                  <h3 class="text-[14px] font-semibold text-lark-text">1. Quy tắc Tự động hóa &amp; Nhắc việc</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label class="block font-medium mb-1">Mốc ngày nhắc hết hạn HĐ (VD: 30, 15, 7)</label>
                      <input [(ngModel)]="contractAlertDaysText" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Nhắc đánh giá thử việc trước (ngày)</label>
                      <input type="number" [(ngModel)]="automation.probationReviewAlertDaysBefore" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Giờ chạy Job sáng (0–23h)</label>
                      <input type="number" min="0" max="23" [(ngModel)]="automation.dailyJobHour" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                  </div>
                  <div class="flex flex-wrap gap-6 pt-1">
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="automation.autoDisableAccountOnResign" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Tự động khóa tài khoản khi nhân viên nghỉ việc (Resigned)
                    </label>
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="automation.forceChangePasswordFirstLogin" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Ép đổi mật khẩu ở lần đăng nhập đầu tiên
                    </label>
                  </div>
                </div>

                <!-- Audit Logs -->
                <div class="space-y-3">
                  <h3 class="text-[14px] font-semibold text-lark-text">2. Nhật ký hệ thống (Audit Logs)</h3>
                  <div class="flex flex-wrap items-center gap-2.5">
                    <input [(ngModel)]="auditFilter.userEmail" placeholder="Lọc theo email người sửa..." class="h-[34px] px-3 border border-lark-border w-52" />
                    <select [(ngModel)]="auditFilter.entityName" class="h-[34px] px-3 border border-lark-border bg-white">
                      <option value="">Tất cả bảng dữ liệu</option>
                      <option value="SystemSettings">SystemSettings</option>
                      <option value="Employees">Employees</option>
                      <option value="Contracts">Contracts</option>
                      <option value="ApprovalRequests">ApprovalRequests</option>
                      <option value="Payslips">Payslips</option>
                    </select>
                    <input type="date" [(ngModel)]="auditFilter.fromDate" class="h-[34px] px-3 border border-lark-border" />
                    <input type="date" [(ngModel)]="auditFilter.toDate" class="h-[34px] px-3 border border-lark-border" />
                    <lark-button variant="secondary" (click)="loadAuditLogs(true)">Lọc dữ liệu</lark-button>
                  </div>

                  <div class="border border-lark-border rounded-[8px] overflow-hidden">
                    <table class="w-full text-left border-collapse text-[12.5px]">
                      <thead>
                        <tr class="border-b border-lark-border bg-lark-canvas font-semibold text-lark-subtext">
                          <th class="py-2.5 px-4">Thời gian</th>
                          <th class="py-2.5 px-4">Người thực hiện</th>
                          <th class="py-2.5 px-4">Hành động</th>
                          <th class="py-2.5 px-4">Bảng / ID</th>
                          <th class="py-2.5 px-4 text-right">Diff</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-lark-border">
                        @for (log of auditLogs(); track log.id) {
                          <tr (click)="selectedAuditLog.set(log)" class="h-[44px] hover:bg-[#F7F8FA] cursor-pointer">
                            <td class="py-2 px-4 text-lark-subtext">{{ log.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}</td>
                            <td class="py-2 px-4 font-medium">{{ log.userEmail }}</td>
                            <td class="py-2 px-4">
                              <lark-badge [variant]="log.action === 'Insert' ? 'success' : log.action === 'Delete' ? 'danger' : 'info'">{{ log.action }}</lark-badge>
                            </td>
                            <td class="py-2 px-4">{{ log.entityName }} #{{ log.entityId }}</td>
                            <td class="py-2 px-4 text-right text-lark-primary font-medium">Xem Diff →</td>
                          </tr>
                        }
                        @if (auditLogs().length === 0) {
                          <tr>
                            <td colspan="5" class="py-8 text-center text-[12.5px] text-lark-muted">Không có nhật ký phù hợp.</td>
                          </tr>
                        }
                      </tbody>
                    </table>

                    <!-- Audit Logs Pagination -->
                    <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-lark-border bg-lark-canvas/60 text-[12px] text-lark-subtext">
                      <div class="flex items-center gap-2">
                        <span>Tổng <strong class="text-lark-text">{{ auditTotalCount() }}</strong> bản ghi</span>
                        <span>·</span>
                        <select
                          [ngModel]="auditPageSize()"
                          (ngModelChange)="onAuditPageSizeChange($event)"
                          class="h-[28px] px-2 rounded-[5px] border border-lark-border bg-white text-[12px] text-lark-text"
                        >
                          <option [ngValue]="10">10 / trang</option>
                          <option [ngValue]="20">20 / trang</option>
                          <option [ngValue]="50">50 / trang</option>
                          <option [ngValue]="100">100 / trang</option>
                        </select>
                      </div>
                      <div class="flex items-center gap-1.5">
                        <button
                          type="button"
                          [disabled]="auditPage() <= 1"
                          (click)="goToAuditPage(auditPage() - 1)"
                          class="h-[28px] px-2.5 rounded-[5px] border border-lark-border bg-white hover:bg-lark-rowHover disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Trước
                        </button>
                        <span class="px-2 font-medium text-lark-text">
                          Trang {{ auditPage() }} / {{ auditTotalPages() }}
                        </span>
                        <button
                          type="button"
                          [disabled]="auditPage() >= auditTotalPages()"
                          (click)="goToAuditPage(auditPage() + 1)"
                          class="h-[28px] px-2.5 rounded-[5px] border border-lark-border bg-white hover:bg-lark-rowHover disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Sau
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            }

            <!-- TAB 7: Cấu hình AI Agent & API Key Pool -->
            @if (activeTab() === 'ai') {
              <div class="space-y-6 text-[13px]">
                <!-- 1. Key Pool Table -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 class="text-[14px] font-semibold text-lark-text">1. Pool API Key Đa nhà cung cấp (Hot-Swap &amp; Failover)</h3>
                      <p class="text-[12px] text-lark-subtext mt-0.5">
                        Key được mã hóa AES/DataProtection trước khi lưu. Hệ thống tự chuyển sang Key dự phòng theo thứ tự Priority khi gặp 429 hoặc lỗi.
                      </p>
                    </div>
                    <lark-button variant="primary" size="sm" (click)="openAiKeyDrawer(null)">
                      <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
                      Thêm API Key
                    </lark-button>
                  </div>

                  @if (aiSettings().providers.length === 0) {
                    <div class="p-6 rounded-[8px] border border-dashed border-lark-border text-center text-lark-muted">
                      Chưa có API Key nào trong Pool. Bấm "+ Thêm API Key" để cấu hình Gemini hoặc OpenAI-Compatible.
                    </div>
                  } @else {
                    <div class="overflow-x-auto border border-lark-border rounded-[8px]">
                      <table class="w-full text-left border-collapse text-[12.5px]">
                        <thead class="bg-lark-canvas text-[11.5px] font-semibold text-lark-subtext border-b border-lark-border">
                          <tr>
                            <th class="py-2.5 px-3">Tên / Hãng</th>
                            <th class="py-2.5 px-3">API Key</th>
                            <th class="py-2.5 px-3">Model (Chat / Agent)</th>
                            <th class="py-2.5 px-3 text-center">Ưu tiên</th>
                            <th class="py-2.5 px-3">Trạng thái</th>
                            <th class="py-2.5 px-3 text-center">Bật</th>
                            <th class="py-2.5 px-3 text-right">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-lark-border">
                          @for (p of aiSettings().providers; track p.id) {
                            <tr class="hover:bg-lark-rowHover/50">
                              <td class="py-2.5 px-3">
                                <div class="font-semibold text-lark-text">{{ p.name }}</div>
                                <lark-badge variant="info">{{ p.providerType }}</lark-badge>
                              </td>
                              <td class="py-2.5 px-3 font-mono text-lark-subtext">{{ p.maskedApiKey }}</td>
                              <td class="py-2.5 px-3">
                                <div class="text-lark-text">{{ p.chatModel }}</div>
                                <div class="text-[11px] text-lark-muted">Agent: {{ p.agentModel }} · {{ p.thinkingLevel }}</div>
                              </td>
                              <td class="py-2.5 px-3 text-center">
                                <div class="inline-flex items-center gap-1">
                                  <button type="button" (click)="changeProviderPriority(p, -1)" class="p-1 rounded hover:bg-lark-canvas text-lark-subtext" title="Tăng ưu tiên">
                                    <lucide-icon [img]="ArrowUpIcon" class="w-3.5 h-3.5"></lucide-icon>
                                  </button>
                                  <span class="font-semibold w-5 text-center">{{ p.priority }}</span>
                                  <button type="button" (click)="changeProviderPriority(p, 1)" class="p-1 rounded hover:bg-lark-canvas text-lark-subtext" title="Giảm ưu tiên">
                                    <lucide-icon [img]="ArrowDownIcon" class="w-3.5 h-3.5"></lucide-icon>
                                  </button>
                                </div>
                              </td>
                              <td class="py-2.5 px-3">
                                <lark-badge [variant]="p.lastStatus === 'Healthy' ? 'success' : (p.lastStatus === 'RateLimited' ? 'warning' : (p.lastStatus === 'Invalid' ? 'danger' : 'neutral'))">
                                  {{ p.lastStatus === 'Healthy' ? 'Hoạt động' : (p.lastStatus === 'RateLimited' ? 'Hết quota' : (p.lastStatus === 'Invalid' ? 'Lỗi key' : 'Chưa test')) }}
                                </lark-badge>
                                @if (p.lastTestedAt) {
                                  <div class="text-[10.5px] text-lark-muted mt-0.5">{{ p.lastTestedAt | date:'dd/MM HH:mm' }}</div>
                                }
                              </td>
                              <td class="py-2.5 px-3 text-center">
                                <input type="checkbox" [checked]="p.isActive" (change)="toggleProviderActive(p)" class="rounded border-lark-border text-lark-primary" />
                              </td>
                              <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                                <button
                                  type="button"
                                  [disabled]="testingProviderId() === p.id"
                                  (click)="testAiProvider(p)"
                                  class="text-[12px] font-medium text-lark-primary hover:underline"
                                >
                                  {{ testingProviderId() === p.id ? 'Đang test...' : 'Test kết nối' }}
                                </button>
                                <button type="button" (click)="openAiKeyDrawer(p)" class="text-[12px] font-medium text-lark-text hover:underline">Sửa</button>
                                <button type="button" (click)="deleteAiProvider(p.id)" class="text-[12px] font-medium text-lark-danger hover:underline">Xóa</button>
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </div>

                <!-- 2. Cài đặt chung AI -->
                <div class="p-5 rounded-[8px] border border-lark-border space-y-4 max-w-4xl">
                  <h3 class="text-[14px] font-semibold text-lark-text">2. Cài đặt chung AI Agent</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label class="block font-medium mb-1">Chế độ thực thi mặc định</label>
                      <select [(ngModel)]="aiGeneralDraft.executionMode" (change)="markDirty()" class="w-full px-3 border border-lark-border">
                        <option value="AskBeforeWrite">Hỏi khi cần (AskBeforeWrite)</option>
                        <option value="ReadOnly">Chỉ tra cứu (ReadOnly)</option>
                      </select>
                    </div>
                    <div>
                      <label class="block font-medium mb-1">Giới hạn lượt chat / user / ngày</label>
                      <input type="number" min="1" [(ngModel)]="aiGeneralDraft.dailyLimitPerUser" (input)="markDirty()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div class="flex items-end pb-2">
                      <label class="inline-flex items-center gap-2 cursor-pointer font-medium">
                        <input type="checkbox" [(ngModel)]="aiGeneralDraft.enableAutoFailover" (change)="markDirty()" class="rounded border-lark-border text-lark-primary" />
                        Tự động Auto-Failover khi lỗi/429
                      </label>
                    </div>
                  </div>

                  <div class="pt-2 border-t border-lark-border space-y-2">
                    <div class="font-medium text-lark-text">Bật / Tắt kỹ năng (Slash Skills /)</div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      @for (sk of aiSkillOptions; track sk.code) {
                        <label class="flex items-center gap-2 p-2.5 rounded-[6px] border border-lark-border cursor-pointer hover:bg-lark-canvas/40">
                          <input
                            type="checkbox"
                            [checked]="isAiSkillEnabled(sk.code)"
                            (change)="toggleAiSkill(sk.code)"
                            class="rounded border-lark-border text-lark-primary"
                          />
                          <span class="font-mono text-[12px] text-lark-primary">/{{ sk.code }}</span>
                        </label>
                      }
                    </div>
                  </div>
                </div>
              </div>
            }
          }
        </div>
      </div>

      <!-- AI Key Drawer -->
      <lark-drawer
        [open]="showAiKeyDrawer()"
        [title]="editingAiProviderId() ? 'Cập nhật / Đổi API Key AI' : 'Thêm API Key AI mới'"
        size="520px"
        (closed)="showAiKeyDrawer.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          <div>
            <label class="block font-medium mb-1">Tên gợi nhớ *</label>
            <input [(ngModel)]="aiKeyForm.name" placeholder="VD: Gemini Free Pool #1" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Nhà cung cấp (Provider)</label>
            <select [(ngModel)]="aiKeyForm.providerType" class="w-full px-3 border border-lark-border">
              <option value="Gemini">Gemini (Google AI Studio)</option>
              <option value="OpenAICompatible">OpenAI-Compatible (BytePlus, Groq, DeepSeek...)</option>
            </select>
          </div>
          @if (aiKeyForm.providerType === 'OpenAICompatible') {
            <div>
              <label class="block font-medium mb-1">Base URL *</label>
              <input [(ngModel)]="aiKeyForm.baseUrl" placeholder="https://api.groq.com/openai/v1" class="w-full px-3 border border-lark-border font-mono" />
            </div>
          }
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-medium">
                API Key {{ editingAiProviderId() ? '(Để trống nếu giữ nguyên Key cũ)' : '*' }}
              </label>
              @if (aiKeyForm.providerType === 'Gemini') {
                <a href="https://aistudio.google.com/apikey" target="_blank" class="text-[11.5px] text-lark-primary hover:underline">
                  Lấy key tại aistudio.google.com/apikey ↗
                </a>
              }
            </div>
            <div class="relative">
              <input
                [type]="showAiApiKeyText() ? 'text' : 'password'"
                [(ngModel)]="aiKeyForm.apiKey"
                placeholder="AIzaSy... hoặc sk-..."
                class="w-full px-3 pr-9 border border-lark-border font-mono"
              />
              <button
                type="button"
                (click)="showAiApiKeyText.set(!showAiApiKeyText())"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 text-lark-muted hover:text-lark-text"
              >
                <lucide-icon [img]="showAiApiKeyText() ? EyeOffIcon : EyeIcon" class="w-4 h-4"></lucide-icon>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Chat Model (Free)</label>
              <input [(ngModel)]="aiKeyForm.chatModel" list="chatModelsList" class="w-full px-3 border border-lark-border font-mono" />
              <datalist id="chatModelsList">
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Free)</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash (Free)</option>
              </datalist>
            </div>
            <div>
              <label class="block font-medium mb-1">Agent Model (Suy luận)</label>
              <input [(ngModel)]="aiKeyForm.agentModel" list="agentModelsList" class="w-full px-3 border border-lark-border font-mono" />
              <datalist id="agentModelsList">
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Free)</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash (Free)</option>
                <option value="gemini-4-neon">gemini-4-neon (Paid)</option>
                <option value="gemini-4-carbon">gemini-4-carbon (Paid)</option>
              </datalist>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block font-medium mb-1">Fallback Model</label>
              <input [(ngModel)]="aiKeyForm.fallbackModel" class="w-full px-3 border border-lark-border font-mono" />
            </div>
            <div>
              <label class="block font-medium mb-1">Thinking Level</label>
              <select [(ngModel)]="aiKeyForm.thinkingLevel" class="w-full px-3 border border-lark-border">
                <option value="Minimal">Minimal</option>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Ưu tiên (Priority)</label>
              <input type="number" min="1" [(ngModel)]="aiKeyForm.priority" class="w-full px-3 border border-lark-border" />
            </div>
          </div>

          <div class="pt-3 flex justify-end gap-2 border-t border-lark-border">
            <lark-button variant="secondary" (click)="showAiKeyDrawer.set(false)">Hủy</lark-button>
            <lark-button variant="primary" [loading]="saving()" (click)="saveAiProvider()">Lưu cấu hình Key</lark-button>
          </div>
        </div>
      </lark-drawer>

      <!-- Create Role Modal -->
      <lark-modal [open]="showNewRoleModal()" title="Tạo vai trò mới (Role)" maxWidth="460px" (closed)="showNewRoleModal.set(false)">
        <div class="space-y-3 text-[13px]">
          <div>
            <label class="block font-medium mb-1">Mã vai trò (RoleCode) *</label>
            <input [(ngModel)]="newRoleForm.roleCode" placeholder="VD: Accountant" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Tên hiển thị *</label>
            <input [(ngModel)]="newRoleForm.roleName" placeholder="Kế toán trưởng" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Phạm vi dữ liệu</label>
            <select [(ngModel)]="newRoleForm.dataScope" class="w-full px-3 border border-lark-border">
              <option value="Self">Chỉ bản thân</option>
              <option value="DepartmentSubtree">Phòng ban &amp; nhánh con</option>
              <option value="All">Toàn công ty</option>
            </select>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <lark-button variant="secondary" (click)="showNewRoleModal.set(false)">Hủy</lark-button>
            <lark-button variant="primary" (click)="createNewRole()">Tạo vai trò</lark-button>
          </div>
        </div>
      </lark-modal>

      <!-- Audit Log Diff Drawer -->
      <lark-drawer
        [open]="!!selectedAuditLog()"
        title="So sánh thay đổi dữ liệu (Audit Diff)"
        [subtitle]="selectedAuditLog() ? (selectedAuditLog()!.entityName + ' #' + selectedAuditLog()!.entityId) : ''"
        size="720px"
        (closed)="selectedAuditLog.set(null)"
      >
        @if (selectedAuditLog()) {
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px]">
            <div class="border border-lark-danger/30 rounded-[8px] overflow-hidden">
              <div class="px-3.5 py-2 bg-lark-dangerBg text-lark-danger font-semibold">Giá trị cũ (Old Values)</div>
              <pre class="p-3.5 bg-white overflow-x-auto text-lark-text whitespace-pre-wrap break-all">{{ formatJson(selectedAuditLog()!.oldValues) }}</pre>
            </div>
            <div class="border border-lark-success/30 rounded-[8px] overflow-hidden">
              <div class="px-3.5 py-2 bg-lark-successBg text-lark-success font-semibold">Giá trị mới (New Values)</div>
              <pre class="p-3.5 bg-white overflow-x-auto text-lark-text whitespace-pre-wrap break-all">{{ formatJson(selectedAuditLog()!.newValues) }}</pre>
            </div>
          </div>
        }
      </lark-drawer>
    </div>
  `
})
export class SystemSettingsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly adminSettingsService = inject(AdminSettingsService);
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly aiAgentService = inject(AiAgentService);
  private readonly toastService = inject(ToastService);

  readonly SaveIcon = Save;
  readonly AlertIcon = AlertTriangle;
  readonly BuildingIcon = Building2;
  readonly MailIcon = Mail;
  readonly UploadIcon = Upload;
  readonly TrashIcon = Trash2;
  readonly PlusIcon = Plus;
  readonly ArrowUpIcon = ArrowUp;
  readonly ArrowDownIcon = ArrowDown;
  readonly EyeIcon = Eye;
  readonly EyeOffIcon = EyeOff;

  readonly navTabs: { key: AdminTab; label: string; icon: typeof Building2 }[] = [
    { key: 'company', label: 'Doanh nghiệp & Email', icon: Building2 },
    { key: 'rbac', label: 'Phân quyền & Vai trò', icon: Shield },
    { key: 'attendance', label: 'Chấm công, Lễ & Wi-Fi', icon: Wifi },
    { key: 'approval', label: 'Luồng Phê duyệt', icon: GitBranch },
    { key: 'payroll', label: 'Lương, Bảo hiểm & Thuế', icon: Wallet },
    { key: 'automation', label: 'Tự động hóa & Audit', icon: History },
    { key: 'ai', label: 'Cấu hình AI Agent', icon: Sparkles }
  ];

  readonly permissionRows = [
    { moduleName: 'Core HR (Nhân viên & Org)', viewPerm: 'employees.view', managePerm: 'employees.manage', approvePerm: null },
    { moduleName: 'Hợp đồng lao động', viewPerm: 'contracts.view', managePerm: 'contracts.manage', approvePerm: null },
    { moduleName: 'Chấm công & Ca làm việc', viewPerm: 'attendance.view', managePerm: 'attendance.manage', approvePerm: null },
    { moduleName: 'Phê duyệt (Approvals)', viewPerm: 'approvals.view', managePerm: 'approvals.submit', approvePerm: 'approvals.approve' },
    { moduleName: 'Tính lương & Thanh toán', viewPerm: 'payroll.view_self', managePerm: 'payroll.manage', approvePerm: 'payroll.approve' },
    { moduleName: 'HR Analytics', viewPerm: 'analytics.view', managePerm: null, approvePerm: null },
    { moduleName: 'Work Hub (Quản lý công việc)', viewPerm: null, managePerm: 'tasks.manage', approvePerm: null },
    { moduleName: 'Quản trị & Audit Log', viewPerm: 'system.audit_view', managePerm: 'system.roles_manage', approvePerm: null }
  ];

  readonly activeTab = signal<AdminTab>('company');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly testingSmtp = signal(false);
  readonly hasUnsavedChanges = signal(false);

  company: CompanyProfileSettings = { companyName: '', taxCode: '', address: '', logoUrl: '', hotline: '' };
  smtp: CompanySmtpSettings = {
    host: 'smtp.gmail.com', port: 587, enableSsl: true, username: '', password: '',
    fromEmail: '', fromName: '', enableEmail: false, notifyOnPayslip: true, notifyOnContractExpiry: true, notifyOnApproval: true
  };
  attendance: AttendanceRulesSettings = {
    requireFaceMatch: true, requireLivenessCheck: true, faceMatchThreshold: 80, requireOfficeWifi: true, allowWfhBypassWifi: true,
    standardHoursPerDay: 8, annualLeaveSeniorityYears: 5, maxLeaveCarryOverDays: 5, carryOverExpireMonthDay: '03-31', holidays: []
  };
  approval: ApprovalWorkflowRulesSettings = {
    templates: [], leaveManagerMaxDays: 2, otManagerMaxHours: 4, businessTripAmountThreshold: 5000000,
    businessTripDaysThreshold: 3, financeTiers: [], allowDelegation: true, autoMergeDuplicateApprover: true, autoTriggers: []
  };
  payroll: PayrollRulesSettings = {
    socialInsuranceRate: 8, healthInsuranceRate: 1.5, unemploymentInsuranceRate: 1,
    socialInsuranceEmployerRate: 17.5, healthInsuranceEmployerRate: 3, unemploymentInsuranceEmployerRate: 1,
    socialInsuranceCap: 46800000, unemploymentInsuranceCap: 99200000,
    personalDeduction: 11000000, dependentDeduction: 4400000, probationDefaultRate: 85,
    flatTaxThreshold: 2000000, flatTaxRate: 10, otWeekdayRate: 150, otWeekendRate: 200, otHolidayRate: 300,
    requireMultiLevelApproval: true, taxBrackets: [], allowanceTemplates: []
  };
  automation: AutomationRulesSettings = {
    contractExpiryAlertDays: [30, 15, 7], probationReviewAlertDaysBefore: 7, dailyJobHour: 8,
    autoDisableAccountOnResign: true, forceChangePasswordFirstLogin: true
  };
  contractAlertDaysText = '30, 15, 7';
  testSmtpEmail = '';

  readonly roles = signal<AdminRoleItem[]>([]);
  readonly selectedRole = signal<AdminRoleItem | null>(null);
  roleDraft: { permissions: string[]; dataScope: string } = { permissions: [], dataScope: 'Self' };
  readonly showNewRoleModal = signal(false);
  newRoleForm = { roleCode: '', roleName: '', dataScope: 'Self' };

  readonly offices = signal<OfficeLocationItem[]>([]);
  readonly auditLogs = signal<AuditLogItem[]>([]);
  readonly auditPage = signal(1);
  readonly auditPageSize = signal(10);
  readonly auditTotalCount = signal(0);
  readonly auditTotalPages = computed(() => Math.max(1, Math.ceil(this.auditTotalCount() / this.auditPageSize())));
  readonly selectedAuditLog = signal<AuditLogItem | null>(null);
  auditFilter = { userEmail: '', entityName: '', fromDate: '', toDate: '' };

  readonly aiSettings = signal<AiGeneralSettings>({
    executionMode: 'AskBeforeWrite',
    enableAutoFailover: true,
    enabledSkills: ['nghi-phep', 'hoan-ung', 'tra-luong', 'duyet-don', 'soat-luong', 'nhac-viec', 'hoi-quy-che'],
    dailyLimitPerUser: 50,
    providers: []
  });
  aiGeneralDraft = {
    executionMode: 'AskBeforeWrite',
    enableAutoFailover: true,
    enabledSkills: ['nghi-phep', 'hoan-ung', 'tra-luong', 'duyet-don', 'soat-luong', 'nhac-viec', 'hoi-quy-che'],
    dailyLimitPerUser: 50
  };
  readonly aiSkillOptions = [
    { code: 'nghi-phep' }, { code: 'hoan-ung' }, { code: 'tra-luong' },
    { code: 'duyet-don' }, { code: 'soat-luong' }, { code: 'nhac-viec' }, { code: 'hoi-quy-che' }
  ];
  readonly showAiKeyDrawer = signal(false);
  readonly showAiApiKeyText = signal(false);
  readonly editingAiProviderId = signal<string | null>(null);
  readonly testingProviderId = signal<string | null>(null);
  aiKeyForm: UpsertAiProviderRequest = {
    name: '', providerType: 'Gemini', baseUrl: '', apiKey: '',
    chatModel: 'gemini-3.5-flash-lite', agentModel: 'gemini-4-hydrogen', fallbackModel: 'gemini-3.8-flash',
    thinkingLevel: 'Low', priority: 1, isActive: true
  };

  ngOnInit(): void {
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
    if (tab === 'automation' && this.auditLogs().length === 0) this.loadAuditLogs();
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

  onLogoSelected(e: Event): void {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.company.logoUrl = String(reader.result || '');
      this.markDirty();
    };
    reader.readAsDataURL(file);
  }

  sendTestSmtp(): void {
    if (!this.testSmtpEmail.trim()) return;
    this.testingSmtp.set(true);
    this.adminSettingsService.testSmtp(this.testSmtpEmail.trim()).subscribe({
      next: (res) => {
        this.testingSmtp.set(false);
        this.toastService.show('Gửi email thành công', res.message, 'success');
      },
      error: () => this.testingSmtp.set(false)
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

  hasDraftPerm(perm: string): boolean {
    return this.roleDraft.permissions.includes(perm);
  }

  toggleDraftPerm(perm: string): void {
    if (this.hasDraftPerm(perm)) {
      this.roleDraft.permissions = this.roleDraft.permissions.filter((p) => p !== perm);
    } else {
      this.roleDraft.permissions = [...this.roleDraft.permissions, perm];
    }
  }

  saveSelectedRole(): void {
    const r = this.selectedRole();
    if (!r) return;
    this.saving.set(true);
    this.adminSettingsService.updateRole(r.id, {
      roleCode: r.roleCode,
      roleName: r.roleName,
      description: r.description,
      permissions: this.roleDraft.permissions,
      dataScope: this.roleDraft.dataScope
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.toastService.show('Thành công', res.message, 'success');
          this.loadRoles();
        }
      },
      error: () => this.saving.set(false)
    });
  }

  createNewRole(): void {
    if (!this.newRoleForm.roleCode.trim() || !this.newRoleForm.roleName.trim()) return;
    this.adminSettingsService.createRole({
      roleCode: this.newRoleForm.roleCode.trim(),
      roleName: this.newRoleForm.roleName.trim(),
      permissions: ['attendance.view', 'approvals.view', 'approvals.submit', 'payroll.view_self'],
      dataScope: this.newRoleForm.dataScope
    }).subscribe((res) => {
      if (res.success) {
        this.showNewRoleModal.set(false);
        this.newRoleForm = { roleCode: '', roleName: '', dataScope: 'Self' };
        this.toastService.show('Thành công', res.message, 'success');
        this.loadRoles();
      }
    });
  }

  // Offices & Holidays
  loadOffices(): void {
    this.attendanceService.getOfficeLocations().subscribe((res) => {
      if (res.success) this.offices.set(res.data);
    });
  }

  addQuickOffice(): void {
    this.attendanceService.getCurrentIp().subscribe((ipRes) => {
      const ip = ipRes.data?.ip || '127.0.0.1';
      this.attendanceService.createOfficeLocation({
        name: 'Văn phòng mới',
        wifiLabel: 'Office_WiFi',
        allowedIps: [ip],
        isActive: true
      }).subscribe((res) => {
        if (res.success) {
          this.toastService.show('Đã thêm', res.message, 'success');
          this.loadOffices();
        }
      });
    });
  }

  appendMyIpToOffice(o: OfficeLocationItem): void {
    this.attendanceService.getCurrentIp().subscribe((ipRes) => {
      const ip = ipRes.data?.ip;
      if (!ip) return;
      const ips = o.allowedIps.includes(ip) ? o.allowedIps : [...o.allowedIps, ip];
      this.attendanceService.updateOfficeLocation(o.id, {
        name: o.name,
        wifiLabel: o.wifiLabel ?? null,
        allowedIps: ips,
        latitude: o.latitude ?? null,
        longitude: o.longitude ?? null,
        radiusMeters: o.radiusMeters,
        isActive: o.isActive
      }).subscribe((res) => {
        if (res.success) {
          this.toastService.show('Đã cập nhật IP', `Đã thêm IP ${ip}`, 'success');
          this.loadOffices();
        }
      });
    });
  }

  deleteOffice(id: number): void {
    this.attendanceService.deleteOfficeLocation(id).subscribe(() => this.loadOffices());
  }

  addHolidayRow(): void {
    this.attendance.holidays = [...this.attendance.holidays, { date: new Date().toISOString().slice(0, 10), name: '' }];
    this.markDirty();
  }

  removeHolidayRow(idx: number): void {
    this.attendance.holidays = this.attendance.holidays.filter((_, i) => i !== idx);
    this.markDirty();
  }

  // Approval Step-Chain Designer & Finance Tiers
  readonly selectedTemplateType = signal<string>('Leave');
  readonly approverRoleOptions = [
    { value: 'DirectManager', label: 'Quản lý trực tiếp (DirectManager)' },
    { value: 'DepartmentHead', label: 'Trưởng phòng (DepartmentHead)' },
    { value: 'HR', label: 'Nhân sự (HR)' },
    { value: 'CB', label: 'Kế toán / C&B (CB)' },
    { value: 'SuperAdmin', label: 'Ban Giám đốc (SuperAdmin)' }
  ];
  readonly autoCcRoleOptions = [
    { value: 'HR', label: 'Nhân sự (HR)' },
    { value: 'CB', label: 'Kế toán / C&B (CB)' },
    { value: 'SuperAdmin', label: 'Ban Giám đốc (SuperAdmin)' }
  ];

  private readonly defaultTemplateSteps: Record<string, { steps: string[]; autoCcRoles: string[] }> = {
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
    Purchase: { steps: ['DirectManager', 'CB'], autoCcRoles: [] },
    General: { steps: ['DirectManager'], autoCcRoles: [] }
  };

  private readonly templateLabels: Record<string, string> = {
    Leave: 'Xin nghỉ phép',
    OT: 'Làm thêm giờ (OT)',
    LateEarly: 'Đi muộn / Về sớm',
    AttendanceFix: 'Giải trình công',
    WFH: 'Làm từ xa (WFH)',
    BusinessTrip: 'Đi công tác',
    Payment: 'Đề nghị thanh toán',
    Reimbursement: 'Hoàn ứng chi phí',
    CashAdvance: 'Tạm ứng tiền mặt',
    Recruitment: 'Đề xuất tuyển dụng',
    Resignation: 'Đơn xin nghỉ việc',
    Purchase: 'Đề xuất mua sắm',
    General: 'Đề xuất chung'
  };

  getTemplateLabel(requestType: string): string {
    return this.templateLabels[requestType] ?? requestType;
  }

  isFinanceTemplate(requestType: string): boolean {
    return ['Payment', 'Reimbursement', 'CashAdvance', 'Purchase'].includes(requestType);
  }

  private hydrateApprovalTemplates(): void {
    this.approval.templates = (this.approval.templates || []).map((tpl) => {
      const def = this.defaultTemplateSteps[tpl.requestType] ?? { steps: ['DirectManager'], autoCcRoles: [] };
      return {
        ...tpl,
        steps: tpl.steps && tpl.steps.length > 0 ? [...tpl.steps] : [...def.steps],
        autoCcRoles: tpl.autoCcRoles ? [...tpl.autoCcRoles] : [...def.autoCcRoles]
      };
    });
    if (this.approval.templates.length > 0 && !this.approval.templates.some((t) => t.requestType === this.selectedTemplateType())) {
      this.selectedTemplateType.set(this.approval.templates[0].requestType);
    }
  }

  getSelectedTemplate() {
    return this.approval.templates.find((t) => t.requestType === this.selectedTemplateType()) ?? this.approval.templates[0] ?? null;
  }

  addTemplateStep(tpl: { steps?: string[] }): void {
    tpl.steps = [...(tpl.steps || []), 'HR'];
    this.markDirty();
  }

  removeTemplateStep(tpl: { steps?: string[] }, idx: number): void {
    if (!tpl.steps || tpl.steps.length <= 1) return;
    tpl.steps = tpl.steps.filter((_, i) => i !== idx);
    this.markDirty();
  }

  moveTemplateStep(tpl: { steps?: string[] }, idx: number, dir: -1 | 1): void {
    if (!tpl.steps) return;
    const target = idx + dir;
    if (target < 0 || target >= tpl.steps.length) return;
    const arr = [...tpl.steps];
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    tpl.steps = arr;
    this.markDirty();
  }

  updateTemplateStep(tpl: { steps?: string[] }, idx: number, role: string): void {
    if (!tpl.steps) return;
    const arr = [...tpl.steps];
    arr[idx] = role;
    tpl.steps = arr;
    this.markDirty();
  }

  addAutoTrigger(): void {
    this.approval.autoTriggers = [
      ...(this.approval.autoTriggers || []),
      { event: 'Approved', action: 'NotifyRoles', roles: ['HR'], message: '' }
    ];
    this.markDirty();
  }

  removeAutoTrigger(index: number): void {
    this.approval.autoTriggers = (this.approval.autoTriggers || []).filter((_, i) => i !== index);
    this.markDirty();
  }

  updateAutoTriggerEvent(trigger: ApprovalAutoTriggerRule, event: string): void {
    trigger.event = event;
    this.markDirty();
  }

  toggleAutoTriggerRole(trigger: ApprovalAutoTriggerRule, role: string): void {
    const roles = trigger.roles || [];
    trigger.roles = roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role];
    this.markDirty();
  }

  updateAutoTriggerMessage(trigger: ApprovalAutoTriggerRule, message: string): void {
    trigger.message = message;
    this.markDirty();
  }

  addFormField(tpl: { formFields?: ApprovalFormFieldRule[] }): void {
    tpl.formFields = [
      ...(tpl.formFields || []),
      { key: '', label: '', fieldType: 'text', required: false, options: [] }
    ];
    this.markDirty();
  }

  removeFormField(tpl: { formFields?: ApprovalFormFieldRule[] }, index: number): void {
    tpl.formFields = (tpl.formFields || []).filter((_, i) => i !== index);
    this.markDirty();
  }

  updateFormField(
    tpl: { formFields?: ApprovalFormFieldRule[] },
    index: number,
    prop: 'key' | 'label' | 'fieldType',
    value: string
  ): void {
    const fields = [...(tpl.formFields || [])];
    if (!fields[index]) return;
    fields[index] = { ...fields[index], [prop]: value };
    tpl.formFields = fields;
    this.markDirty();
  }

  toggleFormFieldRequired(tpl: { formFields?: ApprovalFormFieldRule[] }, index: number): void {
    const fields = [...(tpl.formFields || [])];
    if (!fields[index]) return;
    fields[index] = { ...fields[index], required: !fields[index].required };
    tpl.formFields = fields;
    this.markDirty();
  }

  updateFormFieldOptions(tpl: { formFields?: ApprovalFormFieldRule[] }, index: number, value: string): void {
    const fields = [...(tpl.formFields || [])];
    if (!fields[index]) return;
    fields[index] = {
      ...fields[index],
      options: value.split(',').map((x) => x.trim()).filter((x) => x.length > 0)
    };
    tpl.formFields = fields;
    this.markDirty();
  }

  toggleTemplateAutoCc(tpl: { autoCcRoles?: string[] }, role: string): void {
    const current = tpl.autoCcRoles || [];
    tpl.autoCcRoles = current.includes(role)
      ? current.filter((r) => r !== role)
      : [...current, role];
    this.markDirty();
  }

  addFinanceTier(): void {
    this.approval.financeTiers = [...this.approval.financeTiers, { maxAmount: null, roles: ['DirectManager', 'CB'] }];
    this.markDirty();
  }

  removeFinanceTier(idx: number): void {
    this.approval.financeTiers = this.approval.financeTiers.filter((_, i) => i !== idx);
    this.markDirty();
  }

  addTierStep(tier: { roles: string[] }): void {
    tier.roles = [...tier.roles, 'SuperAdmin'];
    this.markDirty();
  }

  removeTierStep(tier: { roles: string[] }, idx: number): void {
    if (tier.roles.length <= 1) return;
    tier.roles = tier.roles.filter((_, i) => i !== idx);
    this.markDirty();
  }

  moveTierStep(tier: { roles: string[] }, idx: number, dir: -1 | 1): void {
    const target = idx + dir;
    if (target < 0 || target >= tier.roles.length) return;
    const arr = [...tier.roles];
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    tier.roles = arr;
    this.markDirty();
  }

  updateTierStep(tier: { roles: string[] }, idx: number, role: string): void {
    const arr = [...tier.roles];
    arr[idx] = role;
    tier.roles = arr;
    this.markDirty();
  }

  toggleTierRole(tier: { roles: string[] }, role: string): void {
    if (tier.roles.includes(role)) {
      tier.roles = tier.roles.filter((r) => r !== role);
    } else {
      tier.roles = [...tier.roles, role];
    }
    this.markDirty();
  }

  // Allowance templates
  addAllowanceRow(): void {
    this.payroll.allowanceTemplates = [...this.payroll.allowanceTemplates, { code: 'NEW', name: '', defaultAmount: 0, isTaxExempt: false }];
    this.markDirty();
  }

  removeAllowanceRow(idx: number): void {
    this.payroll.allowanceTemplates = this.payroll.allowanceTemplates.filter((_, i) => i !== idx);
    this.markDirty();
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

  goToAuditPage(page: number): void {
    const next = Math.max(1, Math.min(page, this.auditTotalPages()));
    if (next === this.auditPage()) return;
    this.auditPage.set(next);
    this.loadAuditLogs();
  }

  onAuditPageSizeChange(size: number): void {
    this.auditPageSize.set(Number(size) || 10);
    this.auditPage.set(1);
    this.loadAuditLogs();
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
          dailyLimitPerUser: res.data.dailyLimitPerUser
        };
      }
    });
  }

  isAiSkillEnabled(code: string): boolean {
    return this.aiGeneralDraft.enabledSkills.includes(code);
  }

  toggleAiSkill(code: string): void {
    if (this.isAiSkillEnabled(code)) {
      this.aiGeneralDraft.enabledSkills = this.aiGeneralDraft.enabledSkills.filter((x) => x !== code);
    } else {
      this.aiGeneralDraft.enabledSkills = [...this.aiGeneralDraft.enabledSkills, code];
    }
    this.markDirty();
  }

  openAiKeyDrawer(provider: AiProviderItem | null): void {
    this.showAiApiKeyText.set(false);
    if (provider) {
      this.editingAiProviderId.set(provider.id);
      this.aiKeyForm = {
        name: provider.name,
        providerType: provider.providerType,
        baseUrl: provider.baseUrl || '',
        apiKey: '',
        chatModel: provider.chatModel,
        agentModel: provider.agentModel,
        fallbackModel: provider.fallbackModel,
        thinkingLevel: provider.thinkingLevel,
        priority: provider.priority,
        isActive: provider.isActive
      };
    } else {
      this.editingAiProviderId.set(null);
      this.aiKeyForm = {
        name: '',
        providerType: 'Gemini',
        baseUrl: '',
        apiKey: '',
        chatModel: 'gemini-3.5-flash-lite',
        agentModel: 'gemini-4-hydrogen',
        fallbackModel: 'gemini-3.8-flash',
        thinkingLevel: 'Low',
        priority: (this.aiSettings().providers.length || 0) + 1,
        isActive: true
      };
    }
    this.showAiKeyDrawer.set(true);
  }

  saveAiProvider(): void {
    const id = this.editingAiProviderId();
    this.saving.set(true);
    const req$ = id
      ? this.aiAgentService.updateProvider(id, this.aiKeyForm)
      : this.aiAgentService.addProvider(this.aiKeyForm);

    req$.subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.showAiKeyDrawer.set(false);
          this.loadAiSettings();
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: () => this.saving.set(false)
    });
  }

  deleteAiProvider(id: string): void {
    this.aiAgentService.deleteProvider(id).subscribe((res) => {
      if (res.success) {
        this.loadAiSettings();
        this.toastService.show('Đã xóa', res.message, 'info');
      }
    });
  }

  testAiProvider(p: AiProviderItem): void {
    this.testingProviderId.set(p.id);
    this.aiAgentService.testProvider(p.id).subscribe({
      next: (res) => {
        this.testingProviderId.set(null);
        this.loadAiSettings();
        if (res.data) {
          this.toastService.show(
            res.data.status === 'Healthy' ? 'Kết nối thành công' : 'Cảnh báo API Key',
            `${res.data.message} (${res.data.latencyMs}ms)`,
            res.data.status === 'Healthy' ? 'success' : 'warning'
          );
        }
      },
      error: () => this.testingProviderId.set(null)
    });
  }

  toggleProviderActive(p: AiProviderItem): void {
    this.aiAgentService.updateProvider(p.id, {
      name: p.name,
      providerType: p.providerType,
      baseUrl: p.baseUrl,
      apiKey: '',
      chatModel: p.chatModel,
      agentModel: p.agentModel,
      fallbackModel: p.fallbackModel,
      thinkingLevel: p.thinkingLevel,
      priority: p.priority,
      isActive: !p.isActive
    }).subscribe(() => this.loadAiSettings());
  }

  changeProviderPriority(p: AiProviderItem, delta: number): void {
    const nextPriority = Math.max(1, p.priority + delta);
    this.aiAgentService.updateProvider(p.id, {
      name: p.name,
      providerType: p.providerType,
      baseUrl: p.baseUrl,
      apiKey: '',
      chatModel: p.chatModel,
      agentModel: p.agentModel,
      fallbackModel: p.fallbackModel,
      thinkingLevel: p.thinkingLevel,
      priority: nextPriority,
      isActive: p.isActive
    }).subscribe(() => this.loadAiSettings());
  }
}
