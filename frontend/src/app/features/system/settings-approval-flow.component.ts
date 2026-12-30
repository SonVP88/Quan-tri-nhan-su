import { CommonModule } from '@angular/common';
import { Component, computed, inject, Input, OnInit, signal, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertTriangle, LucideAngularModule } from 'lucide-angular';
import {
  ApprovalAutoTriggerRule,
  ApprovalFormFieldRule,
  ApprovalNodeRule,
  ApprovalTemplateRuleItem
} from '../../core/services/admin-settings.service';
import { LarkTab, LarkTabsComponent } from '../../shared/lark-ui';
import { FlowSimulatorComponent } from './flow-simulator.component';
import { ApprovalService } from '../../core/services/approval.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { PickerOption } from '../../shared/components/employee-picker/employee-picker.component';
import { requestTypeLabel } from '../approvals/approvals.shared';
import { Choice, FlowLookups, isFinance } from './flow-config';
import { FlowOptionsComponent } from './flow-options.component';
import { FlowStepsEditorComponent } from './flow-steps-editor.component';
import type { SystemSettingsComponent } from './system-settings.component';

type Section = 'flow' | 'rules';
type Panel = 'flow' | 'fields' | 'options';

/** Cài đặt: luồng phê duyệt. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-approval-flow',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkTabsComponent, FlowStepsEditorComponent, FlowOptionsComponent, FlowSimulatorComponent],
  host: { class: 'contents' },
  template: `
    @if (host.activeTab() === 'approval') {
      <div class="space-y-5 text-[13px]">
        <div class="border-b border-lark-border">
          <lark-tabs [tabs]="sections" [active]="section()" (activeChange)="section.set($event)" label="Cấu hình phê duyệt"></lark-tabs>
        </div>

        @if (section() === 'flow') {
          <div class="grid grid-cols-1 xl:grid-cols-[230px_minmax(0,1fr)] gap-5 items-start">
            <!-- Chọn mẫu đơn: màn rộng là danh sách, màn hẹp là một ô chọn -->
            <label class="xl:hidden block">
              <span class="block text-[12px] text-lark-subtext mb-1">Mẫu đơn</span>
              <select [ngModel]="host.selectedTemplateType()" (ngModelChange)="select($event)" data-testid="template-select" class="w-full h-[40px] px-3 border border-lark-border font-medium">
                @for (group of groups; track group.label) {
                  <optgroup [label]="group.label">
                    @for (type of group.types; track type) { <option [value]="type">{{ label(type) }}{{ template(type)?.isEnabled === false ? ' (đang tắt)' : '' }}</option> }
                  </optgroup>
                }
              </select>
            </label>
            <nav class="hidden xl:block space-y-4" aria-label="Mẫu đơn">
              @for (group of groups; track group.label) {
                <div>
                  <div class="px-2 mb-1 text-[12px] font-semibold text-lark-muted">{{ group.label }}</div>
                  @for (type of group.types; track type) {
                    @if (template(type); as tpl) {
                      <button
                        type="button"
                        (click)="select(type)"
                        [attr.aria-current]="current()?.requestType === type ? 'true' : null"
                        class="w-full px-2 py-1.5 rounded-[6px] text-left flex items-center justify-between gap-2 transition-colors"
                        [class]="current()?.requestType === type ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-text hover:bg-lark-rowHover'"
                      >
                        <span class="truncate" [class.opacity-50]="!tpl.isEnabled">{{ label(type) }}</span>
                        <span class="text-[12px] shrink-0" [class]="tpl.isEnabled ? 'text-lark-muted' : 'text-lark-warning'">{{ tpl.isEnabled ? stepCount(tpl) : 'Đang tắt' }}</span>
                      </button>
                    }
                  }
                </div>
              }
            </nav>

            @if (current(); as activeTpl) {
              <div class="min-w-0 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <h3 class="text-[16px] font-semibold text-lark-text">{{ label(activeTpl.requestType) }}</h3>
                  <div class="flex items-center gap-4">
                    @if (canReset(activeTpl)) {
                      <button type="button" (click)="reset(activeTpl)" class="text-lark-primary font-medium hover:underline whitespace-nowrap">Về luồng mặc định</button>
                    }
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="activeTpl.isEnabled" (change)="changed()" data-testid="template-enabled" class="rounded border-lark-border text-lark-primary" />
                      Cho phép tạo đơn này
                    </label>
                  </div>
                </div>

                <lark-tabs kind="filter" [tabs]="panels" [active]="panel()" (activeChange)="panel.set($event)" label="Nội dung cấu hình"></lark-tabs>

                @if (panel() === 'flow') {
                  <div class="grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
                    <div class="space-y-4 min-w-0">
                      @if (activeTpl.requestType === 'ProfileUpdate') {
                        <p class="px-3 py-2.5 rounded-[6px] bg-lark-canvas text-lark-text">Đơn cập nhật hồ sơ luôn do <strong>Nhân sự</strong> duyệt, vì chỉ Nhân sự được sửa hồ sơ nhân viên.</p>
                      } @else {
                        <app-flow-steps-editor [nodes]="activeTpl.nodes ?? []" [requestType]="activeTpl.requestType" [formFields]="activeTpl.formFields ?? []" [lookups]="lookups()" (nodesChange)="activeTpl.nodes = $event; changed()"></app-flow-steps-editor>
                        @if (sameFlowTypes().length > 0) {
                          <button type="button" (click)="copyToFinance(activeTpl)" data-testid="copy-finance" class="text-lark-primary font-medium hover:underline text-left">Dùng luồng này cho cả {{ sameFlowTypes().join(', ') }}</button>
                        }
                      }

                      @for (warning of warnings(); track warning) {
                        <p class="px-3 py-2.5 rounded-[6px] bg-lark-warningBg text-lark-text flex gap-2" data-testid="flow-warning">
                          <lucide-icon [img]="AlertIcon" class="w-4 h-4 mt-0.5 text-lark-warning shrink-0"></lucide-icon>{{ warning }}
                        </p>
                      }

                      <div class="pt-4 border-t border-lark-border">
                        <div class="font-semibold text-lark-text mb-2">Gửi bản sao cho</div>
                        <div class="flex flex-wrap gap-x-5 gap-y-2">
                          @for (opt of ccRoles; track opt.value) {
                            <label class="inline-flex items-center gap-2 cursor-pointer">
                              <input type="checkbox" [checked]="(activeTpl.autoCcRoles || []).includes(opt.value)" (change)="toggleTemplateAutoCc(activeTpl, opt.value); changed()" class="rounded border-lark-border text-lark-primary" />
                              {{ opt.label }}
                            </label>
                          }
                        </div>
                      </div>
                    </div>

                    <section class="p-4 rounded-[8px] bg-lark-canvas/60 border border-lark-border" data-testid="simulator">
                      <h4 class="text-[14px] font-semibold text-lark-text">Chạy thử</h4>
                      <p class="text-[12px] text-lark-subtext mt-0.5 mb-3">Xem đơn sẽ tới tay ai theo cấu hình đang sửa, kể cả khi chưa lưu.</p>
                      <app-flow-simulator [rules]="host.approval" [requestType]="activeTpl.requestType" [leaveTypes]="lookups().leaveTypes"></app-flow-simulator>
                    </section>
                  </div>
                } @else if (panel() === 'options') {
                  <app-flow-options [tpl]="activeTpl" [lookups]="lookups()" (changed)="changed()"></app-flow-options>
                } @else {
              <div class="space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div class="text-[13px] font-semibold text-lark-text">Trường bổ sung trên mẫu đơn</div>
                    <div class="text-[12px] text-lark-muted">Hiện thêm khi nhân viên tạo đơn này.</div>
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
                      [ngModel]="field.label"
                      (ngModelChange)="updateFormField(activeTpl, $index, 'label', $event)"
                      placeholder="Tên trường, ví dụ: Mã dự án"
                      class="flex-1 min-w-[150px] h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border"
                    />
                    <select
                      [ngModel]="field.fieldType"
                      (ngModelChange)="updateFormField(activeTpl, $index, 'fieldType', $event)"
                      class="h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white"
                    >
                      <option value="text">Văn bản</option>
                      <option value="textarea">Đoạn văn</option>
                      <option value="number">Số</option>
                      <option value="date">Ngày</option>
                      <option value="select">Lựa chọn</option>
                      <option value="checkbox">Ô đánh dấu</option>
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
                }
              </div>
            }
          </div>
        } @else {
          <div class="space-y-5 max-w-3xl">
            <div class="rounded-[8px] border border-lark-border divide-y divide-lark-border">
              <div class="p-4 flex flex-wrap items-center justify-between gap-3">
                <div class="max-w-md">
                  <div class="font-semibold text-lark-text">Chuyển lên cấp trên khi duyệt chậm</div>
                  <div class="text-[12px] text-lark-subtext mt-0.5">Quá số ngày làm việc này mà chưa duyệt, đơn tự chuyển cho quản lý của người duyệt. Nhập 0 để tắt.</div>
                </div>
                <label class="flex items-center gap-2"><input type="number" min="0" max="30" data-testid="escalate-days" aria-label="Số ngày làm việc trước khi chuyển cấp" [(ngModel)]="host.approval.escalateAfterDays" (input)="host.markDirty()" class="w-20 px-2 border border-lark-border text-center" /> ngày</label>
              </div>
              <label class="p-4 flex items-center justify-between gap-3 cursor-pointer">
                <span class="max-w-md">
                  <span class="block font-semibold text-lark-text">Cho phép ủy quyền duyệt</span>
                  <span class="block text-[12px] text-lark-subtext mt-0.5">Người duyệt vắng mặt có thể nhờ người khác duyệt thay trong một khoảng ngày.</span>
                </span>
                <input type="checkbox" [(ngModel)]="host.approval.allowDelegation" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary shrink-0" />
              </label>
              <label class="p-4 flex flex-wrap items-center justify-between gap-3">
                <span class="max-w-md">
                  <span class="block font-semibold text-lark-text">Một người có mặt ở nhiều bước</span>
                  <span class="block text-[12px] text-lark-subtext mt-0.5">Ví dụ người vừa là quản lý trực tiếp vừa là Nhân sự. Đơn bị trả lại hoặc bị sửa nội dung thì họ vẫn phải duyệt lại.</span>
                </span>
                <select [(ngModel)]="host.approval.dedupMode" (ngModelChange)="host.markDirty()" data-testid="dedup-mode" class="w-full sm:w-[330px] h-[36px] px-3 border border-lark-border rounded-[6px]">
                  <option value="First">Duyệt một lần, các bước sau tự qua</option>
                  <option value="Consecutive">Chỉ tự qua khi hai bước liền nhau</option>
                  <option value="None">Bước nào cũng phải duyệt</option>
                </select>
              </label>
            </div>
          <div class="p-5 rounded-[8px] border border-lark-border space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="text-[13px] font-semibold text-lark-text">Thông báo khi đơn kết thúc</div>
                <div class="text-[12px] text-lark-muted">Gửi thông báo tự động khi đơn được duyệt xong, bị từ chối hoặc bị thu hồi.</div>
              </div>
              <button
                type="button"
                (click)="addAutoTrigger()"
                class="px-2.5 py-1 rounded-[6px] bg-white border border-lark-primary text-lark-primary hover:bg-[#EBF2FF] text-[12px] font-medium"
              >
                + Thêm thông báo
              </button>
            </div>
            @for (trigger of (host.approval.autoTriggers || []); track $index) {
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
                  placeholder="Nội dung riêng, {title} là tên đơn"
                  class="flex-1 min-w-[220px] h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white"
                />
                <button
                  type="button"
                  (click)="removeAutoTrigger($index)"
                  class="w-6 h-6 rounded border border-lark-border text-lark-danger hover:bg-lark-dangerBg text-[13px]"
                  title="Xóa thông báo"
                >×</button>
              </div>
            }
          </div>
          </div>
        }
      </div>
    }
  `
})
export class SettingsApprovalFlowComponent implements OnInit {
  @Input({ required: true }) host!: SystemSettingsComponent;
  @ViewChild(FlowSimulatorComponent) private simulator?: FlowSimulatorComponent;

  readonly AlertIcon = AlertTriangle;

  readonly sections: LarkTab<Section>[] = [
    { key: 'flow', label: 'Luồng theo mẫu đơn' },
    { key: 'rules', label: 'Quy tắc chung' }
  ];
  readonly panels: LarkTab<Panel>[] = [
    { key: 'flow', label: 'Luồng duyệt' },
    { key: 'fields', label: 'Trường bổ sung' },
    { key: 'options', label: 'Quyền gửi, hủy và sửa' }
  ];
  readonly groups = [
    { label: 'Nghỉ và chấm công', types: ['Leave', 'OT', 'LateEarly', 'AttendanceFix', 'FaceCheck', 'WFH', 'BusinessTrip'] },
    { label: 'Tài chính', types: ['Payment', 'Reimbursement', 'CashAdvance', 'Purchase'] },
    { label: 'Nhân sự', types: ['Recruitment', 'Resignation', 'ProfileUpdate'] },
    { label: 'Khác', types: ['General'] }
  ];
  readonly ccRoles = [
    { value: 'HR', label: 'Nhân sự' },
    { value: 'CB', label: 'Lương & Phúc lợi' },
    { value: 'SuperAdmin', label: 'Giám đốc' }
  ];
  readonly autoCcRoleOptions = this.ccRoles;

  readonly section = signal<Section>('flow');
  readonly panel = signal<Panel>('flow');

  private readonly approvals = inject(ApprovalService);
  private readonly leave = inject(AttendanceLeaveService);
  private readonly coreHr = inject(CoreHrService);
  private readonly people = signal<PickerOption[]>([]);
  private readonly departments = signal<Choice[]>([]);
  private readonly leaveTypes = signal<Choice[]>([]);
  private readonly defaults = signal<ApprovalTemplateRuleItem[]>([]);
  readonly lookups = computed<FlowLookups>(() => ({
    people: this.people(),
    departments: this.departments(),
    leaveTypes: this.leaveTypes(),
    roles: this.host.roles().filter((r) => r.isActive).map((r) => ({ value: r.roleCode, label: this.roleNames[r.roleCode] ?? r.roleName }))
  }));
  private readonly roleNames: Record<string, string> = {
    SuperAdmin: 'Quản trị viên cao nhất', Director: 'Giám đốc', HR: 'Nhân sự', CB: 'Lương & Phúc lợi', Accountant: 'Kế toán',
    ITAdmin: 'Quản trị hệ thống', Manager: 'Quản lý', Leader: 'Trưởng nhóm', Employee: 'Nhân viên'
  };

  ngOnInit(): void {
    if (this.host.roles().length === 0) this.host.loadRoles();
    this.approvals.getApproverCandidates().subscribe((res) =>
      this.people.set((res.data ?? []).map((c) => ({ id: c.employeeId, label: c.fullName, sub: c.departmentName }))));
    this.coreHr.getDepartments().subscribe((res) => this.departments.set((res.data ?? []).map((d) => ({ value: String(d.id), label: d.departmentName }))));
    this.leave.getAvailableLeaveTypes().subscribe((res) => this.leaveTypes.set((res.data?.leaveTypes ?? []).map((t) => ({ value: t.code, label: t.nameVi }))));
    this.approvals.getDefaultFlow().subscribe((res) => this.defaults.set(res.data?.templates ?? []));
  }

  readonly label = requestTypeLabel;

  template(type: string): ApprovalTemplateRuleItem | undefined {
    return this.host.approval.templates.find((t) => t.requestType === type);
  }

  current(): ApprovalTemplateRuleItem | undefined {
    return this.template(this.host.selectedTemplateType()) ?? this.host.approval.templates[0];
  }

  select(type: string): void {
    this.host.selectedTemplateType.set(type);
  }

  /** Các đơn tài chính khác, để chép một luồng cho cả nhóm thay vì sửa từng đơn. */
  sameFlowTypes(): string[] {
    const tpl = this.current();
    if (!tpl || !isFinance(tpl.requestType)) return [];
    const mine = JSON.stringify(tpl.nodes);
    return this.host.approval.templates
      .filter((t) => isFinance(t.requestType) && t !== tpl && JSON.stringify(t.nodes) !== mine)
      .map((t) => this.label(t.requestType).toLowerCase());
  }

  copyToFinance(tpl: ApprovalTemplateRuleItem): void {
    // Trường bổ sung của mỗi mẫu đơn khác nhau nên không chép phần nhắc tới chúng
    const own = (key: string) => key.startsWith('extra:');
    const clean = (nodes: ApprovalNodeRule[]) => nodes.map((n) => ({
      ...n,
      conditions: n.conditions.filter((g) => !g.some((c) => own(c.field))),
      hiddenFields: n.hiddenFields.filter((k) => !own(k)),
      editableFields: []
    }));
    for (const t of this.host.approval.templates)
      if (isFinance(t.requestType) && t !== tpl) t.nodes = clean(structuredClone(tpl.nodes ?? []));
    this.changed();
  }

  stepCount(tpl: ApprovalTemplateRuleItem): string {
    return `${tpl.nodes?.length || 1} bước`;
  }

  /** Cấu hình đổi thì đánh dấu chưa lưu và chạy thử lại ngay. */
  changed(): void {
    this.host.markDirty();
    this.simulator?.run();
  }

  private defaultOf(tpl: ApprovalTemplateRuleItem): ApprovalTemplateRuleItem | undefined {
    return this.defaults().find((t) => t.requestType === tpl.requestType);
  }

  canReset(tpl: ApprovalTemplateRuleItem): boolean {
    const def = this.defaultOf(tpl);
    return !!def && tpl.requestType !== 'ProfileUpdate'
      && (JSON.stringify(tpl.nodes) !== JSON.stringify(def.nodes) || [...(tpl.autoCcRoles ?? [])].sort().join() !== [...(def.autoCcRoles ?? [])].sort().join());
  }

  reset(tpl: ApprovalTemplateRuleItem): void {
    const def = structuredClone(this.defaultOf(tpl)!);
    tpl.nodes = def.nodes;
    tpl.autoCcRoles = def.autoCcRoles;
    this.changed();
  }

  warnings(): string[] {
    const nodes = this.current()?.nodes ?? [];
    const out: string[] = [];
    const empty = nodes.findIndex((n) => n.approvers.length === 0);
    if (empty >= 0) out.push(`Bước ${empty + 1} chưa có người duyệt. Hãy chọn trước khi lưu.`);
    if (nodes.some((n) => n.conditions.some((g) => g.some((c) => !c.value)))) out.push('Có điều kiện chưa nhập giá trị. Hãy nhập đủ trước khi lưu.');
    if (nodes.length > 0 && nodes.every((n) => n.conditions.length > 0)) out.push('Bước nào cũng có điều kiện. Đơn không khớp điều kiện nào sẽ chuyển cho quản trị viên duyệt.');
    return out;
  }

  addAutoTrigger(): void {
    this.host.approval.autoTriggers = [
      ...(this.host.approval.autoTriggers || []),
      { event: 'Approved', action: 'NotifyRoles', roles: ['HR'], message: '' }
    ];
    this.host.markDirty();
  }

  removeAutoTrigger(index: number): void {
    this.host.approval.autoTriggers = (this.host.approval.autoTriggers || []).filter((_, i) => i !== index);
    this.host.markDirty();
  }

  updateAutoTriggerEvent(trigger: ApprovalAutoTriggerRule, event: string): void {
    trigger.event = event;
    this.host.markDirty();
  }

  toggleAutoTriggerRole(trigger: ApprovalAutoTriggerRule, role: string): void {
    const roles = trigger.roles || [];
    trigger.roles = roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role];
    this.host.markDirty();
  }

  updateAutoTriggerMessage(trigger: ApprovalAutoTriggerRule, message: string): void {
    trigger.message = message;
    this.host.markDirty();
  }

  private fieldKey(label: string, index: number): string {
    const words = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().match(/[a-z0-9]+/g);
    return words ? `${words.join('_')}_${index + 1}` : '';
  }

  /** Bước duyệt đang nhắc tới trường thì đổi theo mã mới của trường. */
  private renameField(from: string, to: string): void {
    const tpl = this.current();
    if (tpl?.nodes && from) tpl.nodes = JSON.parse(JSON.stringify(tpl.nodes).replaceAll(`"extra:${from}"`, `"extra:${to}"`));
  }

  private forgetField(field: string): void {
    const tpl = this.current();
    for (const n of tpl?.nodes ?? []) {
      n.conditions = n.conditions.map((g) => g.filter((c) => c.field !== field)).filter((g) => g.length > 0);
      n.hiddenFields = n.hiddenFields.filter((k) => k !== field);
      n.editableFields = n.editableFields.filter((k) => k !== field);
    }
    if (tpl?.ccHiddenFields) tpl.ccHiddenFields = tpl.ccHiddenFields.filter((k) => k !== field);
  }

  addFormField(tpl: { formFields?: ApprovalFormFieldRule[] }): void {
    tpl.formFields = [
      ...(tpl.formFields || []),
      { key: '', label: '', fieldType: 'text', required: false, options: [] }
    ];
    this.host.markDirty();
  }

  removeFormField(tpl: { formFields?: ApprovalFormFieldRule[] }, index: number): void {
    const key = tpl.formFields?.[index]?.key;
    tpl.formFields = (tpl.formFields || []).filter((_, i) => i !== index);
    if (key) this.forgetField(`extra:${key}`);
    this.host.markDirty();
  }

  updateFormField(
    tpl: { formFields?: ApprovalFormFieldRule[] },
    index: number,
    prop: 'label' | 'fieldType',
    value: string
  ): void {
    const fields = [...(tpl.formFields || [])];
    if (!fields[index]) return;
    const field = fields[index];
    fields[index] = { ...field, [prop]: value };
    // Mã trường do hệ thống dùng: sinh từ tên khi mới tạo, trường đã có thì giữ mã cũ để không mất dữ liệu đơn trước
    if (prop === 'label' && field.key === this.fieldKey(field.label, index)) {
      fields[index].key = this.fieldKey(value, index);
      this.renameField(field.key, fields[index].key);
    }
    tpl.formFields = fields;
    this.host.markDirty();
  }

  toggleFormFieldRequired(tpl: { formFields?: ApprovalFormFieldRule[] }, index: number): void {
    const fields = [...(tpl.formFields || [])];
    if (!fields[index]) return;
    fields[index] = { ...fields[index], required: !fields[index].required };
    tpl.formFields = fields;
    this.host.markDirty();
  }

  updateFormFieldOptions(tpl: { formFields?: ApprovalFormFieldRule[] }, index: number, value: string): void {
    const fields = [...(tpl.formFields || [])];
    if (!fields[index]) return;
    fields[index] = {
      ...fields[index],
      options: value.split(',').map((x) => x.trim()).filter((x) => x.length > 0)
    };
    tpl.formFields = fields;
    this.host.markDirty();
  }

  toggleTemplateAutoCc(tpl: { autoCcRoles?: string[] }, role: string): void {
    const current = tpl.autoCcRoles || [];
    tpl.autoCcRoles = current.includes(role)
      ? current.filter((r) => r !== role)
      : [...current, role];
    this.host.markDirty();
  }
}
