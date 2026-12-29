import { CommonModule } from '@angular/common';
import { Component, computed, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LifecycleTemplateItem } from '../../core/services/admin-settings.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent } from '../../shared/lark-ui';
import type { SystemSettingsComponent } from './system-settings.component';
import { AuditLogItem, AuditDiffRow, RawAuditDiff, isAuditRecord } from './system-settings.shared';

/** Cài đặt: tự động hóa và nhật ký hệ thống. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-automation',
  standalone: true,
  imports: [CommonModule, FormsModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent],
  host: { class: 'contents' },
  template: `
          <!-- TAB 6: Tự động hóa & Audit Logs -->
          @if (host.activeTab() === 'automation') {
            <div class="space-y-6 text-[13px]">
              @if (!host.auditOnly()) {
              <div class="p-5 rounded-[8px] border border-lark-border space-y-4 max-w-4xl">
                <h3 class="text-[14px] font-semibold text-lark-text">1. Quy tắc Tự động hóa &amp; Nhắc việc</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label class="block font-medium mb-1">Mốc ngày nhắc hết hạn HĐ (VD: 30, 15, 7)</label>
                    <input [(ngModel)]="host.contractAlertDaysText" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">Nhắc đánh giá thử việc trước (ngày)</label>
                    <input type="number" [(ngModel)]="host.automation.probationReviewAlertDaysBefore" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">Giờ chạy tác vụ tự động buổi sáng (0–23h)</label>
                    <input type="number" min="0" max="23" [(ngModel)]="host.automation.dailyJobHour" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
                  </div>
                </div>
                <div class="flex flex-wrap gap-6 pt-1">
                  <label class="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" [(ngModel)]="host.automation.autoDisableAccountOnResign" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                    Tự động khóa tài khoản khi nhân viên nghỉ việc
                  </label>
                  <label class="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" [(ngModel)]="host.automation.forceChangePasswordFirstLogin" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                    Ép đổi mật khẩu ở lần đăng nhập đầu tiên
                  </label>
                  <label class="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" [(ngModel)]="host.automation.autoExpireContracts" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                    Tự động chuyển hợp đồng quá hạn sang "Hết hạn"
                  </label>
                </div>
              </div>

              <div class="p-5 rounded-[8px] border border-lark-border space-y-3 max-w-4xl" data-testid="probation-rules">
                <div>
                  <h3 class="text-[14px] font-semibold text-lark-text">2. Thời hạn thử việc</h3>
                  <p class="text-[12px] text-lark-subtext mt-0.5">Nếu nhân viên có hợp đồng thử việc, hệ thống lấy ngày kết thúc trong hợp đồng. Nếu không, lấy theo chức danh, rồi đến thời hạn chung.</p>
                </div>
                <label class="flex flex-wrap items-center gap-2">
                  Thời hạn chung
                  <input type="number" min="1" max="180" [(ngModel)]="host.automation.probationDays" (input)="host.markDirty()" class="w-24 px-3 border border-lark-border" />
                  ngày
                </label>
                @for (rule of host.automation.probationDaysByPosition; track rule) {
                  <div class="flex flex-wrap items-center gap-2" data-testid="probation-rule">
                    <select [(ngModel)]="rule.positionId" (change)="host.markDirty()" aria-label="Chức danh" class="px-3 border border-lark-border bg-white min-w-[220px]">
                      @for (p of host.positions(); track p.id) { <option [ngValue]="p.id">{{ p.positionName }}</option> }
                    </select>
                    <input type="number" min="1" max="180" [(ngModel)]="rule.days" (input)="host.markDirty()" aria-label="Số ngày" class="w-24 px-3 border border-lark-border" />
                    ngày
                    <button type="button" (click)="removeProbationRule(rule)" class="text-lark-danger hover:underline px-1">Xóa</button>
                  </div>
                }
                <lark-button variant="secondary" size="sm" (click)="addProbationRule()">Thêm theo chức danh</lark-button>
              </div>

              <div class="p-5 rounded-[8px] border border-lark-border space-y-4 max-w-4xl" data-testid="lifecycle-templates">
                <div>
                  <h3 class="text-[14px] font-semibold text-lark-text">3. Mẫu việc khi nhận việc và nghỉ việc</h3>
                  <p class="text-[12px] text-lark-subtext mt-0.5">Thay đổi chỉ áp dụng cho danh sách tạo sau khi lưu.</p>
                </div>
                <div class="flex flex-wrap gap-6">
                  <label class="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" [(ngModel)]="host.automation.autoOnboardingChecklist" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                    Tự tạo khi thêm nhân viên mới
                  </label>
                  <label class="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" [(ngModel)]="host.automation.autoOffboardingOnResign" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                    Tự tạo khi duyệt xong đơn nghỉ việc
                  </label>
                </div>
                @for (group of lifecycleGroups; track group.type) {
                  <div class="space-y-2">
                    <div><span class="font-semibold">{{ group.label }}</span> <span class="ml-1.5 text-[12px] text-lark-subtext">{{ group.hint }}</span></div>
                    @for (item of templatesOf(group.type); track item) {
                      <div class="flex flex-wrap items-center gap-2" data-testid="lifecycle-template">
                        <input [(ngModel)]="item.title" (input)="host.markDirty()" maxlength="180" placeholder="Tên việc" aria-label="Tên việc" class="flex-1 min-w-[180px] px-3 border border-lark-border" />
                        <select [(ngModel)]="item.assigneeRole" (change)="host.markDirty()" aria-label="Người phụ trách" class="px-3 border border-lark-border bg-white">
                          @for (r of assigneeRoles; track r.value) { <option [ngValue]="r.value">{{ r.label }}</option> }
                        </select>
                        <span class="inline-flex items-center gap-1.5">
                          <input type="number" min="-90" max="180" [(ngModel)]="item.dueDays" (input)="host.markDirty()" aria-label="Hạn (ngày)" class="w-20 px-2 border border-lark-border" /> ngày
                        </span>
                        <button type="button" (click)="removeTemplate(item)" class="text-lark-danger hover:underline px-1">Xóa</button>
                      </div>
                    }
                    <lark-button variant="secondary" size="sm" (click)="addTemplate(group.type)">Thêm việc</lark-button>
                  </div>
                }
              </div>
              }

              <!-- Audit Logs (chỉ hiển thị ở trang Nhật ký hệ thống riêng) -->
              @if (host.auditOnly()) {
              <div class="space-y-3">
                <h3 class="text-[14px] font-semibold text-lark-text">{{ host.auditOnly() ? 'Nhật ký hệ thống' : '2. Nhật ký hệ thống' }}</h3>
                <p class="text-[12px] text-lark-subtext">
                  Mỗi dòng ghi lại ai đã thao tác gì và khi nào. Bấm “Xem chi tiết” để xem các trường thay đổi; dữ liệu nhạy cảm được ẩn.
                </p>
                <div class="flex flex-wrap items-center gap-2.5">
                  <input [(ngModel)]="host.auditFilter.userEmail" placeholder="Lọc theo email người sửa..." class="h-[34px] px-3 border border-lark-border w-full sm:w-52" />
                  <select [(ngModel)]="host.auditFilter.entityName" class="h-[34px] px-3 border border-lark-border bg-white w-full sm:w-auto">
                    <option value="">Tất cả đối tượng</option>
                    <option value="SystemSettings">Cấu hình hệ thống</option>
                    <option value="Employees">Hồ sơ nhân viên</option>
                    <option value="Contracts">Hợp đồng lao động</option>
                    <option value="ApprovalRequests">Đơn từ / phê duyệt</option>
                    <option value="Payslips">Phiếu lương</option>
                    <option value="User">Tài khoản người dùng</option>
                  </select>
                  <input type="date" [(ngModel)]="host.auditFilter.fromDate" class="h-[34px] px-3 border border-lark-border flex-1 min-w-[130px] sm:flex-none" />
                  <input type="date" [(ngModel)]="host.auditFilter.toDate" class="h-[34px] px-3 border border-lark-border flex-1 min-w-[130px] sm:flex-none" />
                  <lark-button variant="secondary" (click)="host.loadAuditLogs(true)">Lọc dữ liệu</lark-button>
                </div>

                <div class="border border-lark-border rounded-[8px] overflow-hidden">
                  <table class="card-table w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr class="border-b border-lark-border bg-lark-canvas font-semibold text-lark-subtext">
                        <th class="py-2.5 px-4">Thời gian</th>
                        <th class="py-2.5 px-4">Người thực hiện</th>
                        <th class="py-2.5 px-4">Hành động</th>
                        <th class="py-2.5 px-4">Đối tượng &amp; thay đổi</th>
                        <th class="py-2.5 px-4 text-right">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-lark-border">
                      @for (log of host.auditLogs(); track log.id) {
                        <tr (click)="selectedAuditLog.set(log)" class="h-[44px] hover:bg-[#F7F8FA] cursor-pointer">
                          <td data-label="Thời gian" class="py-2 px-4 text-lark-subtext">{{ log.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}</td>
                          <td data-label="Người thực hiện" class="py-2 px-4 font-medium">{{ log.userEmail }}</td>
                          <td data-label="Hành động" class="py-2 px-4">
                            <lark-badge [variant]="auditActionVariant(log.action)">{{ auditActionLabel(log.action) }}</lark-badge>
                          </td>
                          <td class="card-title py-2 px-4">
                            <div class="font-medium text-lark-text">{{ auditEntityLabel(log) }}</div>
                            <div class="text-[12px] text-lark-muted mt-0.5">{{ auditRowSummaries().get(log.id) }}</div>
                          </td>
                          <td class="card-full py-2 px-4 text-right text-lark-primary font-medium whitespace-nowrap">Xem chi tiết →</td>
                        </tr>
                      }
                      @if (host.auditLogs().length === 0) {
                        <tr>
                          <td colspan="5" class="py-8 text-center text-[13px] text-lark-muted">Không có nhật ký phù hợp.</td>
                        </tr>
                      }
                    </tbody>
                  </table>

                  <!-- Audit Logs Pagination -->
                  <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-lark-border bg-lark-canvas/60 text-[12px] text-lark-subtext">
                    <div class="flex items-center gap-2">
                      <span>Tổng <strong class="text-lark-text">{{ host.auditTotalCount() }}</strong> bản ghi</span>
                      <span>·</span>
                      <select
                        [ngModel]="host.auditPageSize()"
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
                        [disabled]="host.auditPage() <= 1"
                        (click)="goToAuditPage(host.auditPage() - 1)"
                        class="h-[28px] px-2.5 rounded-[5px] border border-lark-border bg-white hover:bg-lark-rowHover disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Trước
                      </button>
                      <span class="px-2 font-medium text-lark-text">
                        Trang {{ host.auditPage() }} / {{ auditTotalPages() }}
                      </span>
                      <button
                        type="button"
                        [disabled]="host.auditPage() >= auditTotalPages()"
                        (click)="goToAuditPage(host.auditPage() + 1)"
                        class="h-[28px] px-2.5 rounded-[5px] border border-lark-border bg-white hover:bg-lark-rowHover disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Sau
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              }
            </div>
          }

    <!-- Audit Log Diff Drawer -->
    <lark-drawer
      [open]="!!selectedAuditLog()"
      title="Chi tiết thay đổi"
      [subtitle]="selectedAuditLog() ? (auditEntityLabel(selectedAuditLog()!) + ' · ' + auditActionLabel(selectedAuditLog()!.action) + ' · ' + selectedAuditLog()!.userEmail) : ''"
      size="720px"
      (closed)="selectedAuditLog.set(null)"
    >
      @if (selectedAuditLog()) {
        <div class="space-y-4 text-[13px]">
          <div class="flex flex-wrap items-center gap-2.5 p-3 rounded-[8px] bg-lark-canvas/60 border border-lark-border text-[12px]">
            <lark-badge [variant]="auditActionVariant(selectedAuditLog()!.action)">{{ auditActionLabel(selectedAuditLog()!.action) }}</lark-badge>
            <span class="text-lark-subtext">{{ selectedAuditLog()!.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}</span>
            <span class="text-lark-muted">·</span>
            <span class="font-medium text-lark-text">{{ selectedAuditLog()!.userEmail }}</span>
          </div>

          <div class="text-[12px] text-lark-subtext">
            Chỉ hiển thị các trường có thay đổi. Dữ liệu nhạy cảm như khóa API, mật khẩu được ẩn.
          </div>

          @if (auditDiffRows().length > 0) {
            <div class="border border-lark-border rounded-[8px] overflow-hidden">
              <table class="w-full text-left border-collapse text-[12px]">
                <thead class="bg-lark-canvas text-lark-subtext">
                  <tr class="border-b border-lark-border">
                    <th class="py-2.5 px-3.5">Nội dung thay đổi</th>
                    <th class="py-2.5 px-3.5">Giá trị cũ</th>
                    <th class="py-2.5 px-3.5">Giá trị mới</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-lark-border">
                  @for (row of auditDiffRows(); track $index) {
                    <tr class="align-top">
                      <td class="py-2.5 px-3.5">
                        <div class="font-medium text-lark-text">{{ row.label }}</div>
                        @if (row.changeType === 'added') {
                          <lark-badge variant="success">Thêm mới</lark-badge>
                        } @else if (row.changeType === 'removed') {
                          <lark-badge variant="danger">Đã xóa</lark-badge>
                        }
                      </td>
                      <td class="py-2.5 px-3.5 text-lark-danger whitespace-pre-wrap break-words">{{ row.oldValue }}</td>
                      <td class="py-2.5 px-3.5 text-lark-success whitespace-pre-wrap break-words">{{ row.newValue }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <div class="p-4 rounded-[8px] border border-lark-border bg-lark-canvas/60 text-lark-subtext">
              Không có trường dữ liệu nào thay đổi giữa hai phiên bản. Có thể thao tác chỉ lưu lại cấu hình hoặc dữ liệu nhạy cảm đã được ẩn.
            </div>
          }

          <details class="rounded-[8px] border border-lark-border overflow-hidden">
            <summary class="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-lark-subtext hover:bg-lark-canvas/60">
              Xem dữ liệu gốc — dành cho kỹ thuật
            </summary>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 p-3.5 border-t border-lark-border text-[12px]">
              <div class="border border-lark-danger/30 rounded-[8px] overflow-hidden">
                <div class="px-3.5 py-2 bg-lark-dangerBg text-lark-danger font-semibold">Dữ liệu cũ</div>
                <pre class="p-3.5 bg-white overflow-x-auto text-lark-text whitespace-pre-wrap break-all">{{ host.formatJson(selectedAuditLog()!.oldValues) }}</pre>
              </div>
              <div class="border border-lark-success/30 rounded-[8px] overflow-hidden">
                <div class="px-3.5 py-2 bg-lark-successBg text-lark-success font-semibold">Dữ liệu mới</div>
                <pre class="p-3.5 bg-white overflow-x-auto text-lark-text whitespace-pre-wrap break-all">{{ host.formatJson(selectedAuditLog()!.newValues) }}</pre>
              </div>
            </div>
          </details>
        </div>
      }
    </lark-drawer>
  `
})
export class SettingsAutomationComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  readonly lifecycleGroups: { type: LifecycleTemplateItem['workflowType']; label: string; hint: string }[] = [
    { type: 'Onboarding', label: 'Nhận việc', hint: 'Hạn tính từ ngày vào làm.' },
    { type: 'Offboarding', label: 'Nghỉ việc', hint: 'Hạn tính từ ngày làm việc cuối; số âm là trước ngày đó.' }
  ];
  readonly assigneeRoles: { value: LifecycleTemplateItem['assigneeRole']; label: string }[] = [
    { value: 'Employee', label: 'Chính nhân viên' },
    { value: 'Manager', label: 'Quản lý trực tiếp' },
    { value: 'HR', label: 'Nhân sự' },
    { value: 'IT', label: 'IT' },
    { value: 'CB', label: 'Lương thưởng' }
  ];

  templatesOf(type: LifecycleTemplateItem['workflowType']): LifecycleTemplateItem[] {
    return this.host.automation.lifecycleTemplates.filter((t) => t.workflowType === type);
  }

  addTemplate(type: LifecycleTemplateItem['workflowType']): void {
    this.host.automation.lifecycleTemplates = [...this.host.automation.lifecycleTemplates, { workflowType: type, title: '', assigneeRole: 'HR', dueDays: 1 }];
    this.host.markDirty();
  }

  removeTemplate(item: LifecycleTemplateItem): void {
    this.host.automation.lifecycleTemplates = this.host.automation.lifecycleTemplates.filter((t) => t !== item);
    this.host.markDirty();
  }

  addProbationRule(): void {
    const used = new Set(this.host.automation.probationDaysByPosition.map((r) => r.positionId));
    const next = this.host.positions().find((p) => !used.has(p.id));
    if (!next) return;
    this.host.automation.probationDaysByPosition = [...this.host.automation.probationDaysByPosition, { positionId: next.id, days: this.host.automation.probationDays }];
    this.host.markDirty();
  }

  removeProbationRule(rule: { positionId: number; days: number }): void {
    this.host.automation.probationDaysByPosition = this.host.automation.probationDaysByPosition.filter((r) => r !== rule);
    this.host.markDirty();
  }
  readonly auditTotalPages = computed(() => Math.max(1, Math.ceil(this.host.auditTotalCount() / this.host.auditPageSize())));
  readonly selectedAuditLog = signal<AuditLogItem | null>(null);

  private readonly auditActionLabels: Record<string, string> = {
    ApprovalEscalated: 'Chuyển cấp duyệt',
    UserRolesChanged: 'Đổi vai trò tài khoản',
    RolePermissionsChanged: 'Đổi quyền của vai trò',
    AdminResetPassword: 'Cấp lại mật khẩu',
    insert: 'Tạo mới',
    create: 'Tạo mới',
    update: 'Cập nhật',
    delete: 'Xóa',
    seed: 'Khởi tạo dữ liệu',
    approvalrevoked: 'Thu hồi phê duyệt',
    markpaid: 'Xác nhận đã chi trả',
    attendanceperiodlocked: 'Khóa kỳ chấm công',
    attendancedisputeresolved: 'Trả lời sai lệch công',
    attendanceperiodunlocked: 'Mở khóa kỳ chấm công',
    chatmessagerecalled: 'Thu hồi tin nhắn',
    aichatconfirmaction: 'Xác nhận hành động AI',
    aichatcancelaction: 'Hủy hành động AI',
    aiactionconfirm: 'Xác nhận hành động AI',
    aiactioncancel: 'Hủy hành động AI',
    payrollselfapproveoverride: 'Tự phê duyệt kỳ lương',
    probationpassconverted: 'Chuyển chính thức thử việc',
    probationextended: 'Gia hạn thử việc',
    probationfailed: 'Đánh giá thử việc không đạt',
    payrollemergencyunlock: 'Mở khóa kỳ lương khẩn cấp',
    exporttaxdeclaration: 'Xuất bảng kê thuế TNCN',
    exportinsurancesummary: 'Xuất tổng hợp BHXH',
    exportbanktransfer: 'Xuất tệp chuyển khoản ngân hàng'
  };

  private readonly auditEntityLabels: Record<string, string> = {
    systemsettings: 'Cấu hình hệ thống',
    employee: 'Hồ sơ nhân viên',
    employees: 'Hồ sơ nhân viên',
    contract: 'Hợp đồng lao động',
    contracts: 'Hợp đồng lao động',
    approvalrequest: 'Đơn từ / phê duyệt',
    approvalrequests: 'Đơn từ / phê duyệt',
    approvalstep: 'Bước phê duyệt',
    payslip: 'Phiếu lương',
    payslips: 'Phiếu lương',
    payrollperiod: 'Kỳ lương',
    payrollperiods: 'Kỳ lương',
    attendanceperiod: 'Kỳ chấm công',
    attendanceperiods: 'Kỳ chấm công',
    attendancelog: 'Dữ liệu chấm công',
    user: 'Tài khoản người dùng',
    users: 'Tài khoản người dùng',
    role: 'Vai trò & phân quyền',
    roles: 'Vai trò & phân quyền',
    chatroom: 'Phòng trò chuyện',
    chatroommember: 'Thành viên phòng trò chuyện',
    chatmessage: 'Tin nhắn nội bộ',
    chatmessages: 'Tin nhắn nội bộ',
    worktask: 'Công việc',
    aimessages: 'Hội thoại AI',
    probationreviews: 'Đánh giá thử việc',
    leavetypeconfigs: 'Loại nghỉ phép',
    database: 'Cơ sở dữ liệu'
  };

  private readonly auditSettingGroupLabels: Record<string, string> = {
    'company.profile': 'Thông tin doanh nghiệp',
    'company.smtp': 'Cấu hình email (SMTP)',
    'attendance.rules': 'Quy tắc chấm công',
    'approval.workflowrules': 'Quy trình phê duyệt',
    'payroll.rules': 'Cấu hình lương',
    'automation.rules': 'Quy tắc tự động hóa',
    'ai.settings': 'Cấu hình AI'
  };

  private readonly auditFieldLabels: Record<string, string> = {
    id: 'Mã',
    name: 'Tên',
    fullname: 'Họ và tên',
    employeecode: 'Mã nhân viên',
    email: 'Email',
    phone: 'Số điện thoại',
    phonenumber: 'Số điện thoại',
    status: 'Trạng thái',
    isactive: 'Đang hoạt động',
    createdat: 'Thời gian tạo',
    updatedat: 'Thời gian cập nhật',
    lastloginat: 'Đăng nhập gần nhất',
    refreshtokenexpiry: 'Hạn phiên đăng nhập',
    role: 'Vai trò',
    rolecode: 'Mã vai trò',
    rolename: 'Tên vai trò',
    datascope: 'Phạm vi dữ liệu',
    department: 'Phòng ban',
    departmentid: 'Phòng ban',
    departmentname: 'Phòng ban',
    position: 'Chức vụ',
    positionid: 'Chức vụ',
    positionname: 'Chức vụ',
    basesalary: 'Lương cơ bản',
    insurancesalary: 'Lương đóng bảo hiểm',
    salarytype: 'Hình thức lương',
    probationrate: 'Tỷ lệ thử việc (%)',
    hassocialinsurance: 'Tham gia BHXH',
    hastaxcommitment08: 'Cam kết 08',
    bankaccountno: 'Số tài khoản ngân hàng',
    bankname: 'Ngân hàng',
    taxcode: 'Mã số thuế',
    socialinsuranceno: 'Số sổ BHXH',
    hiredate: 'Ngày vào làm',
    terminationdate: 'Ngày nghỉ việc',
    employmenttype: 'Loại hình nhân sự',
    allowances: 'Phụ cấp',
    allowance: 'Phụ cấp',
    bonus: 'Thưởng',
    otherdeductions: 'Khấu trừ khác',
    overtimehours: 'Giờ tăng ca',
    salary: 'Lương',
    netsalary: 'Thực lĩnh',
    grosssalary: 'Tổng thu nhập',
    pittax: 'Thuế TNCN',
    bhxhemployee: 'BHXH người lao động',
    bhyttemployee: 'BHYT người lao động',
    bhtnemployee: 'BHTN người lao động',
    notes: 'Ghi chú',
    note: 'Ghi chú',
    reason: 'Lý do',
    title: 'Tiêu đề',
    content: 'Nội dung',
    message: 'Nội dung tin nhắn',
    roomid: 'Phòng trò chuyện',
    roomname: 'Tên phòng trò chuyện',
    code: 'Mã',
    contractcode: 'Mã hợp đồng',
    periodcode: 'Mã kỳ lương',
    year: 'Năm',
    month: 'Tháng',
    monthlabel: 'Kỳ',
    description: 'Mô tả',
    companyname: 'Tên công ty',
    companyaddress: 'Địa chỉ công ty',
    companyphone: 'Số điện thoại công ty',
    companyemail: 'Email công ty',
    companywebsite: 'Website công ty',
    logourl: 'Logo',
    host: 'Máy chủ',
    port: 'Cổng',
    username: 'Tên đăng nhập',
    password: 'Mật khẩu',
    fromemail: 'Email gửi đi',
    fromname: 'Tên người gửi',
    enablessl: 'Bật SSL/TLS',
    providers: 'Danh sách nhà cung cấp AI',
    providertype: 'Loại nhà cung cấp',
    baseurl: 'Địa chỉ API',
    encryptedapikey: 'Khóa API',
    apikey: 'Khóa API',
    chatmodel: 'Mô hình hỏi đáp',
    agentmodel: 'Mô hình tác vụ',
    fallbackmodel: 'Mô hình dự phòng',
    thinkinglevel: 'Mức suy luận',
    priority: 'Độ ưu tiên',
    lasttestedat: 'Lần kiểm tra gần nhất',
    laststatus: 'Trạng thái kết nối',
    executionmode: 'Chế độ thực thi',
    enableautofailover: 'Tự động chuyển khóa dự phòng',
    enabledskills: 'Kỹ năng AI đang bật',
    dailylimitperuser: 'Giới hạn mỗi ngày/người dùng',
    hoursperworkday: 'Giờ làm việc mỗi ngày',
    holidays: 'Ngày nghỉ lễ',
    workshifts: 'Ca làm việc',
    lategraceminutes: 'Số phút đi muộn được phép',
    probationdefaultrate: 'Tỷ lệ lương thử việc (%)',
    otweekdayrate: 'Hệ số làm thêm giờ ngày thường (%)',
    otweekendrate: 'Hệ số làm thêm giờ ngày nghỉ (%)',
    otholidayrate: 'Hệ số làm thêm giờ ngày lễ (%)',
    requiremultilevelapproval: 'Duyệt lương đa cấp',
    allowancetemplates: 'Danh mục phụ cấp mẫu',
    defaultamount: 'Số tiền mặc định',
    istaxexempt: 'Miễn thuế',
    socialinsurancerate: 'BHXH người lao động (%)',
    healthinsurancerate: 'BHYT người lao động (%)',
    unemploymentinsurancerate: 'BHTN người lao động (%)',
    socialinsurancecap: 'Trần BHXH/BHYT',
    unemploymentinsurancecap: 'Trần BHTN',
    personaldeduction: 'Giảm trừ bản thân',
    dependentdeduction: 'Giảm trừ người phụ thuộc',
    flattaxthreshold: 'Ngưỡng thuế vãng lai',
    flattaxrate: 'Thuế vãng lai (%)',
    taxbrackets: 'Biểu thuế lũy tiến',
    from: 'Từ mức',
    to: 'Đến mức',
    rate: 'Thuế suất (%)',
    contractalertdays: 'Nhắc hết hạn hợp đồng (ngày)',
    probationreviewalertdaysbefore: 'Nhắc đánh giá thử việc trước (ngày)',
    dailyjobhour: 'Giờ chạy tác vụ tự động buổi sáng',
    autodisableaccountonresign: 'Tự khóa tài khoản khi nghỉ việc',
    forcechangepasswordfirstlogin: 'Ép đổi mật khẩu lần đầu',
    workflowrules: 'Quy tắc luồng phê duyệt',
    autotriggerrules: 'Quy tắc tự động kích hoạt',
    formfieldrules: 'Quy tắc trường biểu mẫu',
    approvers: 'Người phê duyệt',
    steps: 'Các bước phê duyệt',
    order: 'Thứ tự',
    isrequired: 'Bắt buộc',
    isenabled: 'Đang bật'
  };

  readonly auditDiffRows = computed<AuditDiffRow[]>(() => this.buildAuditDiff(this.selectedAuditLog()));
  readonly auditRowSummaries = computed(() => {
    const summaries = new Map<number, string>();
    for (const log of this.host.auditLogs()) {
      const rows = this.buildAuditDiff(log);
      if (rows.length === 0) {
        summaries.set(log.id, (log.action || '').toLowerCase() === 'update'
          ? 'Không có thay đổi giá trị hiển thị'
          : 'Không có chi tiết thay đổi');
        continue;
      }
      const labels = [...new Set(rows.map((row) => row.label))];
      const preview = labels.slice(0, 2).map((label) => label.length > 44 ? label.slice(0, 41) + '…' : label).join('; ');
      summaries.set(log.id, `${rows.length} thay đổi: ${preview}${labels.length > 2 ? '; …' : ''}`);
    }
    return summaries;
  });

  goToAuditPage(page: number): void {
    const next = Math.max(1, Math.min(page, this.auditTotalPages()));
    if (next === this.host.auditPage()) return;
    this.host.auditPage.set(next);
    this.host.loadAuditLogs();
  }

  onAuditPageSizeChange(size: number): void {
    this.host.auditPageSize.set(Number(size) || 10);
    this.host.auditPage.set(1);
    this.host.loadAuditLogs();
  }

  auditActionLabel(action?: string): string {
    if (!action) return 'Không xác định';
    return this.lookupAuditLabel(this.auditActionLabels, action) ?? this.humanizeAuditKey(action);
  }

  auditActionVariant(action?: string): 'success' | 'danger' | 'warning' | 'info' {
    const key = (action ?? '').toLowerCase();
    if (key === 'insert' || key === 'create') return 'success';
    if (key === 'delete') return 'danger';
    if (/(override|revoke|failed|unlock|recall|emergency)/.test(key)) return 'warning';
    return 'info';
  }

  auditEntityLabel(log: AuditLogItem): string {
    const entityKey = (log.entityName ?? '').toLowerCase();
    if (entityKey === 'systemsettings') {
      return this.lookupAuditLabel(this.auditSettingGroupLabels, log.entityId) ?? 'Cấu hình hệ thống';
    }
    const label = this.lookupAuditLabel(this.auditEntityLabels, log.entityName) ?? this.humanizeAuditKey(log.entityName);
    const name = this.extractAuditEntityName(log);
    return name ? `${label} · ${name}` : `${label} #${log.entityId ?? '—'}`;
  }

  private lookupAuditLabel(labels: Record<string, string>, key?: string): string | undefined {
    if (!key) return undefined;
    return labels[key.trim().toLowerCase()];
  }

  private extractAuditEntityName(log: AuditLogItem): string | null {
    for (const raw of [log.newValues, log.oldValues]) {
      const parsed = this.host.parseAuditValue(raw);
      if (!isAuditRecord(parsed)) continue;
      for (const key of ['fullName', 'periodCode', 'contractCode', 'roleName', 'roomName', 'title', 'name', 'code']) {
        const value = this.host.auditProp(parsed, key);
        if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
      }
    }
    return null;
  }

  private buildAuditDiff(log: AuditLogItem | null): AuditDiffRow[] {
    if (!log) return [];
    const oldValue = this.host.parseAuditValue(log.oldValues);
    const newValue = this.host.parseAuditValue(log.newValues);
    if (oldValue === undefined && newValue === undefined) return [];

    const rows: RawAuditDiff[] = [];
    const action = (log.action ?? '').toLowerCase();
    const isCreateOrDelete = action === 'insert' || action === 'create' || action === 'delete';
    if (oldValue === undefined) {
      this.collectAuditOneSided(newValue, [], rows, 'added');
    } else if (newValue === undefined) {
      this.collectAuditOneSided(oldValue, [], rows, 'removed');
    } else {
      this.collectAuditDiff(oldValue, newValue, [], rows, !isCreateOrDelete);
    }

    return rows.slice(0, 80).map((row) => ({
      label: row.labels.filter(Boolean).join(' › ') || 'Giá trị',
      oldValue: row.oldValue,
      newValue: row.newValue,
      changeType: row.changeType
    }));
  }

  private collectAuditDiff(
    oldValue: unknown,
    newValue: unknown,
    labels: string[],
    rows: RawAuditDiff[],
    partial: boolean,
    sensitive = false
  ): void {
    if (rows.length >= 80 || oldValue === newValue) return;
    if (oldValue === undefined) {
      if (!partial) this.collectAuditOneSided(newValue, labels, rows, 'added', sensitive);
      return;
    }
    if (newValue === undefined) {
      if (!partial) this.collectAuditOneSided(oldValue, labels, rows, 'removed', sensitive);
      return;
    }
    if (isAuditRecord(oldValue) && isAuditRecord(newValue)) {
      const keys = new Set([...Object.keys(oldValue), ...Object.keys(newValue)]);
      for (const key of keys) {
        if (rows.length >= 80) return;
        const hasOld = Object.prototype.hasOwnProperty.call(oldValue, key);
        const hasNew = Object.prototype.hasOwnProperty.call(newValue, key);
        const childLabels = [...labels, this.auditFieldLabel(key)];
        const childSensitive = sensitive || this.isSensitiveAuditKey(key);
        if (!hasOld) {
          if (!partial) this.collectAuditOneSided(newValue[key], childLabels, rows, 'added', childSensitive);
          continue;
        }
        if (!hasNew) {
          if (!partial) this.collectAuditOneSided(oldValue[key], childLabels, rows, 'removed', childSensitive);
          continue;
        }
        this.collectAuditDiff(oldValue[key], newValue[key], childLabels, rows, partial, childSensitive);
      }
      return;
    }
    if (Array.isArray(oldValue) && Array.isArray(newValue)) {
      this.collectAuditArrayDiff(oldValue, newValue, labels, rows, partial, sensitive);
      return;
    }
    if (sensitive) {
      rows.push({ labels, oldValue: 'Đã ẩn (bảo mật)', newValue: 'Đã ẩn (bảo mật)', changeType: 'changed' });
      return;
    }
    const oldText = this.formatAuditValue(oldValue);
    const newText = this.formatAuditValue(newValue);
    if (oldText !== newText) rows.push({ labels, oldValue: oldText, newValue: newText, changeType: 'changed' });
  }

  private collectAuditOneSided(
    value: unknown,
    labels: string[],
    rows: RawAuditDiff[],
    changeType: 'added' | 'removed',
    sensitive = false
  ): void {
    if (rows.length >= 80) return;
    if (sensitive) {
      rows.push({
        labels,
        oldValue: changeType === 'removed' ? 'Đã ẩn (bảo mật)' : '—',
        newValue: changeType === 'added' ? 'Đã ẩn (bảo mật)' : '—',
        changeType
      });
      return;
    }
    if (isAuditRecord(value)) {
      for (const [key, child] of Object.entries(value)) {
        if (rows.length >= 80) return;
        this.collectAuditOneSided(
          child,
          [...labels, this.auditFieldLabel(key)],
          rows,
          changeType,
          this.isSensitiveAuditKey(key)
        );
      }
      return;
    }
    const text = this.formatAuditValue(value);
    rows.push({
      labels,
      oldValue: changeType === 'removed' ? text : '—',
      newValue: changeType === 'added' ? text : '—',
      changeType
    });
  }

  private collectAuditArrayDiff(
    oldItems: unknown[],
    newItems: unknown[],
    labels: string[],
    rows: RawAuditDiff[],
    partial: boolean,
    sensitive = false
  ): void {
    if (JSON.stringify(oldItems) === JSON.stringify(newItems)) return;
    if (sensitive) {
      rows.push({
        labels,
        oldValue: 'Đã ẩn (bảo mật)',
        newValue: 'Đã ẩn (bảo mật)',
        changeType: 'changed'
      });
      return;
    }

    const identityKey = this.auditIdentityKey([oldItems, newItems]);
    if (identityKey) {
      const oldMap = new Map<string, unknown>();
      for (const item of oldItems) {
        if (!isAuditRecord(item)) continue;
        oldMap.set(String(this.host.auditProp(item, identityKey)), item);
      }
      const newMap = new Map<string, unknown>();
      for (const item of newItems) {
        if (!isAuditRecord(item)) continue;
        newMap.set(String(this.host.auditProp(item, identityKey)), item);
      }
      for (const [id, item] of oldMap) {
        if (!newMap.has(id)) {
          rows.push({
            labels: [...labels, this.auditItemLabel(item)],
            oldValue: this.auditItemSummary(item),
            newValue: '—',
            changeType: 'removed'
          });
        }
      }
      for (const [id, item] of newMap) {
        if (!oldMap.has(id)) {
          rows.push({
            labels: [...labels, this.auditItemLabel(item)],
            oldValue: '—',
            newValue: this.auditItemSummary(item),
            changeType: 'added'
          });
        }
      }
      for (const [id, oldItem] of oldMap) {
        const newItem = newMap.get(id);
        if (newItem !== undefined) {
          this.collectAuditDiff(
            oldItem,
            newItem,
            [...labels, this.auditItemLabel(oldItem)],
            rows,
            partial
          );
        }
      }
      return;
    }

    rows.push({
      labels,
      oldValue: this.formatAuditValue(oldItems),
      newValue: this.formatAuditValue(newItems),
      changeType: 'changed'
    });
  }

  private auditIdentityKey(arrays: unknown[][]): string | null {
    const combined = arrays.flat();
    if (combined.length === 0 || !combined.every(isAuditRecord)) return null;
    const candidates = ['name', 'fullName', 'roleName', 'roleCode', 'code', 'id', 'email', 'key'];
    for (const candidate of candidates) {
      const hasCandidate = combined.every((item) =>
        Object.keys(item).some((key) => key.toLowerCase() === candidate.toLowerCase())
      );
      if (!hasCandidate) continue;
      let unique = true;
      for (const array of arrays) {
        if (array.length === 0) continue;
        const values = array.map((item) =>
          isAuditRecord(item) ? String(this.host.auditProp(item, candidate) ?? '') : ''
        );
        if (values.some((value) => !value) || new Set(values).size !== values.length) {
          unique = false;
          break;
        }
      }
      if (unique) return candidate;
    }
    return null;
  }

  private auditItemLabel(item: unknown): string {
    if (isAuditRecord(item)) {
      for (const key of ['name', 'fullName', 'roleName', 'title', 'code', 'roleCode', 'email']) {
        const value = this.host.auditProp(item, key);
        if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
      }
      const id = this.host.auditProp(item, 'id');
      if (id !== undefined && id !== null && String(id).trim()) return `#${id}`;
    }
    return 'Mục dữ liệu';
  }

  private auditItemSummary(item: unknown): string {
    if (!isAuditRecord(item)) return this.formatAuditValue(item);
    const parts: string[] = [];
    for (const key of ['name', 'fullName', 'roleName', 'title', 'code', 'roleCode', 'providerType', 'email', 'id']) {
      const value = this.host.auditProp(item, key);
      if (value === undefined || value === null || !String(value).trim()) continue;
      parts.push(key.toLowerCase() === 'id' ? `#${value}` : String(value).trim());
      if (parts.length >= 2) break;
    }
    return parts.length ? parts.join(' · ') : this.truncateAuditText(JSON.stringify(item));
  }

  private auditFieldLabel(key: string): string {
    return this.lookupAuditLabel(this.auditFieldLabels, key) ?? this.humanizeAuditKey(key);
  }

  private humanizeAuditKey(key?: string): string {
    if (!key) return 'Không xác định';
    return key
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^./, (char) => char.toUpperCase());
  }

  private isSensitiveAuditKey(key?: string): boolean {
    const normalized = (key ?? '').toLowerCase();
    return normalized.includes('password')
      || normalized.includes('secret')
      || normalized.includes('apikey')
      || normalized.includes('api_key')
      || normalized.includes('encrypted')
      || normalized === 'token'
      || normalized === 'accesstoken'
      || normalized === 'refreshtoken';
  }

  private formatAuditValue(value: unknown, sensitive = false): string {
    if (sensitive) return 'Đã ẩn (bảo mật)';
    if (value === null || value === undefined) return '—';
    if (typeof value === 'boolean') return value ? 'Có' : 'Không';
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') {
      const text = value.trim();
      if (!text) return '(Trống)';
      if (['[REDACTED]', '********', '[MASKED]'].includes(text)) return 'Đã ẩn (bảo mật)';
      if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
        const date = new Date(text);
        if (!Number.isNaN(date.getTime())) {
          return date.toLocaleString('vi-VN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
          });
        }
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
        const [year, month, day] = text.split('-');
        return `${day}/${month}/${year}`;
      }
      return this.truncateAuditText(text);
    }
    if (Array.isArray(value)) {
      if (value.length === 0) return '—';
      return value
        .map((item) => isAuditRecord(item) ? this.auditItemSummary(item) : this.formatAuditValue(item))
        .join('; ');
    }
    if (isAuditRecord(value)) return this.truncateAuditText(JSON.stringify(value));
    return String(value);
  }

  private truncateAuditText(text: string, maxLength = 180): string {
    return text.length > maxLength ? text.slice(0, maxLength - 1) + '…' : text;
  }
}
