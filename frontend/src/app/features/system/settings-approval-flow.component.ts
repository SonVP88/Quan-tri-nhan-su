import { CommonModule } from '@angular/common';
import { Component, Input, signal, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertTriangle, LucideAngularModule, Trash2 } from 'lucide-angular';
import {
  ApprovalAutoTriggerRule,
  ApprovalFormFieldRule,
  ApprovalTemplateRuleItem,
  FinanceTierRule
} from '../../core/services/admin-settings.service';
import { LarkTab, LarkTabsComponent } from '../../shared/lark-ui';
import { FlowSimulatorComponent } from './flow-simulator.component';
import { FlowStepsEditorComponent } from './flow-steps-editor.component';
import type { SystemSettingsComponent } from './system-settings.component';

type Section = 'flow' | 'rules';
type Panel = 'flow' | 'fields';

const money = (value: number) => `${value.toLocaleString('vi-VN')} ₫`;

/** Cài đặt: luồng phê duyệt. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-approval-flow',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkTabsComponent, FlowStepsEditorComponent, FlowSimulatorComponent],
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
                      <button type="button" (click)="reset(activeTpl)" class="text-lark-primary font-medium hover:underline">Về luồng mặc định</button>
                    }
                    <label class="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" [(ngModel)]="activeTpl.isEnabled" (change)="changed()" data-testid="template-enabled" class="rounded border-lark-border text-lark-primary" />
                      Cho phép nhân viên tạo đơn này
                    </label>
                  </div>
                </div>

                <lark-tabs kind="filter" [tabs]="panels" [active]="panel()" (activeChange)="panel.set($event)" label="Nội dung cấu hình"></lark-tabs>

                @if (panel() === 'flow') {
                  <div class="grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
                    <div class="space-y-4 min-w-0">
                      @switch (activeTpl.requestType) {
                        @case ('Leave') {
                          <p class="px-3 py-2.5 rounded-[6px] bg-lark-canvas text-lark-text leading-[32px]">
                            Nghỉ từ <input type="number" min="0" step="1" [(ngModel)]="host.approval.leaveManagerMaxDays" (input)="changed()" aria-label="Số ngày nghỉ chỉ cần bước đầu duyệt" data-testid="leave-threshold" class="w-16 px-2 mx-1 border border-lark-border text-center" /> ngày trở xuống chỉ cần <strong>bước 1</strong> duyệt, Nhân sự nhận bản sao. Nghỉ lâu hơn thì đi đủ các bước.
                          </p>
                        }
                        @case ('OT') {
                          <p class="px-3 py-2.5 rounded-[6px] bg-lark-canvas text-lark-text leading-[32px]">
                            Làm thêm từ <input type="number" min="0" step="0.5" [(ngModel)]="host.approval.otManagerMaxHours" (input)="changed()" aria-label="Số giờ làm thêm chỉ cần bước đầu duyệt" class="w-16 px-2 mx-1 border border-lark-border text-center" /> giờ trở xuống chỉ cần <strong>bước 1</strong> duyệt. Nhiều hơn thì đi đủ các bước.
                          </p>
                        }
                        @case ('BusinessTrip') {
                          <p class="px-3 py-2.5 rounded-[6px] bg-lark-canvas text-lark-text leading-[32px]">
                            Bước <strong>Giám đốc</strong> chỉ cần khi đi trên <input type="number" min="0" step="1" [(ngModel)]="host.approval.businessTripDaysThreshold" (input)="changed()" aria-label="Số ngày công tác cần Giám đốc duyệt" class="w-16 px-2 mx-1 border border-lark-border text-center" /> ngày hoặc chi phí trên <input type="text" inputmode="numeric" [value]="formatMoney(host.approval.businessTripAmountThreshold)" (change)="setTripAmount($event)" aria-label="Chi phí công tác cần Giám đốc duyệt" class="w-32 px-2 mx-1 border border-lark-border text-right" /> ₫.
                          </p>
                        }
                      }

                      @if (activeTpl.requestType === 'ProfileUpdate') {
                        <p class="px-3 py-2.5 rounded-[6px] bg-lark-canvas text-lark-text">Đơn cập nhật hồ sơ luôn do <strong>Nhân sự</strong> duyệt, vì chỉ Nhân sự được sửa hồ sơ nhân viên.</p>
                      } @else if (isFinance(activeTpl.requestType)) {
                        <div>
                          <div class="flex flex-wrap items-center gap-1.5">
                            @for (tier of tiers(); track tier; let i = $index) {
                              <button type="button" (click)="tierIndex.set(i)" data-testid="tier-tab"
                                class="h-8 px-3 rounded-[6px] border font-medium"
                                [class]="tierIndex() === i ? 'border-lark-primary bg-lark-light text-lark-primary' : 'border-lark-border text-lark-subtext hover:bg-lark-rowHover'">
                                {{ tierLabel(i) }}
                              </button>
                            }
                            <button type="button" (click)="addTier()" class="h-8 px-2.5 rounded-[6px] text-lark-primary font-medium hover:bg-lark-light">+ Thêm mốc tiền</button>
                          </div>
                          <p class="text-[12px] text-lark-subtext mt-2">Các mốc tiền dùng chung cho đơn Thanh toán, Hoàn ứng, Tạm ứng và Mua sắm.</p>
                        </div>
                        @if (tiers()[tierIndex()]; as tier) {
                          <div class="flex flex-wrap items-end gap-3">
                            <label class="block">
                              <span class="block text-[12px] text-lark-subtext mb-1">Áp dụng đến số tiền (để trống là không giới hạn)</span>
                              <span class="flex items-center gap-2">
                                <input type="text" inputmode="numeric" [value]="formatMoney(tier.maxAmount)" (change)="setTierAmount(tier, $event)" placeholder="Không giới hạn" data-testid="tier-amount" class="w-44 px-3 border border-lark-border text-right" /> ₫
                              </span>
                            </label>
                            @if (tiers().length > 1) {
                              <button type="button" (click)="removeTier(tier)" class="h-9 px-2.5 rounded-[6px] text-lark-danger hover:bg-lark-dangerBg inline-flex items-center gap-1.5">
                                <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon> Xóa mốc này
                              </button>
                            }
                          </div>
                          <app-flow-steps-editor [steps]="tier.roles" (stepsChange)="tier.roles = $event; changed()"></app-flow-steps-editor>
                        }
                      } @else {
                        <app-flow-steps-editor [steps]="activeTpl.steps || []" [noteFor]="noteFor" (stepsChange)="activeTpl.steps = $event; changed()"></app-flow-steps-editor>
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
                      <app-flow-simulator [rules]="host.approval" [requestType]="activeTpl.requestType"></app-flow-simulator>
                    </section>
                  </div>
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
              <label class="p-4 flex items-center justify-between gap-3 cursor-pointer">
                <span class="max-w-md">
                  <span class="block font-semibold text-lark-text">Gộp hai bước liền nhau của cùng một người</span>
                  <span class="block text-[12px] text-lark-subtext mt-0.5">Người vừa là quản lý trực tiếp vừa là Nhân sự chỉ phải duyệt một lần.</span>
                </span>
                <input type="checkbox" [(ngModel)]="host.approval.autoMergeDuplicateApprover" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary shrink-0" />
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
export class SettingsApprovalFlowComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;
  @ViewChild(FlowSimulatorComponent) private simulator?: FlowSimulatorComponent;

  readonly TrashIcon = Trash2;
  readonly AlertIcon = AlertTriangle;

  readonly sections: LarkTab<Section>[] = [
    { key: 'flow', label: 'Luồng theo mẫu đơn' },
    { key: 'rules', label: 'Quy tắc chung' }
  ];
  readonly panels: LarkTab<Panel>[] = [
    { key: 'flow', label: 'Luồng duyệt' },
    { key: 'fields', label: 'Trường bổ sung' }
  ];
  readonly groups = [
    { label: 'Nghỉ và chấm công', types: ['Leave', 'OT', 'LateEarly', 'AttendanceFix', 'WFH', 'BusinessTrip'] },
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
  readonly tierIndex = signal(0);

  private readonly labels: Record<string, string> = {
    Leave: 'Xin nghỉ phép',
    OT: 'Làm thêm giờ',
    LateEarly: 'Đi muộn, về sớm',
    AttendanceFix: 'Giải trình công',
    WFH: 'Làm từ xa',
    BusinessTrip: 'Đi công tác',
    Payment: 'Đề nghị thanh toán',
    Reimbursement: 'Hoàn ứng chi phí',
    CashAdvance: 'Tạm ứng tiền mặt',
    Recruitment: 'Đề xuất tuyển dụng',
    Resignation: 'Xin nghỉ việc',
    ProfileUpdate: 'Cập nhật hồ sơ',
    Purchase: 'Đề xuất mua sắm',
    General: 'Đề xuất chung'
  };

  label(type: string): string {
    return this.labels[type] ?? type;
  }

  template(type: string): ApprovalTemplateRuleItem | undefined {
    return this.host.approval.templates.find((t) => t.requestType === type);
  }

  current(): ApprovalTemplateRuleItem | undefined {
    return this.template(this.host.selectedTemplateType()) ?? this.host.approval.templates[0];
  }

  select(type: string): void {
    this.host.selectedTemplateType.set(type);
    this.tierIndex.set(0);
  }

  isFinance(type: string): boolean {
    return ['Payment', 'Reimbursement', 'CashAdvance', 'Purchase'].includes(type);
  }

  stepCount(tpl: ApprovalTemplateRuleItem): string {
    return this.isFinance(tpl.requestType) ? `${this.host.approval.financeTiers.length} mốc` : `${tpl.steps?.length || 1} bước`;
  }

  /** Cấu hình đổi thì đánh dấu chưa lưu và chạy thử lại ngay. */
  changed(): void {
    this.host.markDirty();
    this.simulator?.run();
  }

  readonly noteFor = (step: string, index: number): string => {
    const rules = this.host.approval;
    switch (this.current()?.requestType) {
      case 'Leave': return index > 0 ? `Chỉ khi nghỉ trên ${rules.leaveManagerMaxDays} ngày` : '';
      case 'OT': return index > 0 ? `Chỉ khi làm thêm trên ${rules.otManagerMaxHours} giờ` : '';
      case 'BusinessTrip':
        return step === 'SuperAdmin' || step === 'Director'
          ? `Chỉ khi trên ${rules.businessTripDaysThreshold} ngày hoặc trên ${money(rules.businessTripAmountThreshold)}` : '';
      default: return '';
    }
  };

  canReset(tpl: ApprovalTemplateRuleItem): boolean {
    const def = this.host.defaultTemplateSteps[tpl.requestType];
    return !!def && !this.isFinance(tpl.requestType) && tpl.requestType !== 'ProfileUpdate'
      && (JSON.stringify(tpl.steps) !== JSON.stringify(def.steps) || [...(tpl.autoCcRoles ?? [])].sort().join() !== [...def.autoCcRoles].sort().join());
  }

  reset(tpl: ApprovalTemplateRuleItem): void {
    const def = this.host.defaultTemplateSteps[tpl.requestType];
    tpl.steps = [...def.steps];
    tpl.autoCcRoles = [...def.autoCcRoles];
    this.changed();
  }

  warnings(): string[] {
    const tpl = this.current();
    if (!tpl) return [];
    const out: string[] = [];
    if (this.isFinance(tpl.requestType)) {
      const amounts = this.host.approval.financeTiers.map((t) => t.maxAmount ?? null);
      if (new Set(amounts).size !== amounts.length) out.push('Có hai mốc tiền trùng nhau. Hãy sửa số tiền trước khi lưu.');
      if (!amounts.includes(null)) out.push(`Đơn trên ${money(Math.max(...amounts.map((a) => a ?? 0)))} chưa có mốc riêng. Hãy để trống số tiền ở mốc cao nhất.`);
    } else if (tpl.requestType === 'BusinessTrip' && (tpl.steps?.length ?? 0) > 1 && !tpl.steps?.some((s) => s === 'SuperAdmin' || s === 'Director')) {
      out.push('Luồng này không có bước Giám đốc riêng nên ngưỡng số ngày và chi phí không có tác dụng.');
    }
    return out;
  }

  // Mốc tiền
  tiers(): FinanceTierRule[] {
    return this.host.approval.financeTiers;
  }

  private sortTiers(selected?: FinanceTierRule): void {
    const tiers = [...this.host.approval.financeTiers].sort((a, b) => (a.maxAmount ?? Infinity) - (b.maxAmount ?? Infinity));
    this.host.approval.financeTiers = tiers;
    this.tierIndex.set(Math.max(0, selected ? tiers.indexOf(selected) : 0));
    this.changed();
  }

  tierLabel(i: number): string {
    const tiers = this.tiers();
    const from = i > 0 ? tiers[i - 1].maxAmount : null;
    const to = tiers[i].maxAmount;
    if (to == null) return from == null ? 'Mọi số tiền' : `Trên ${this.shortMoney(from)}`;
    return from == null ? `Đến ${this.shortMoney(to)}` : `Trên ${this.shortMoney(from)} đến ${this.shortMoney(to)}`;
  }

  private shortMoney(value: number): string {
    return value >= 1e6 && value % 1e5 === 0 ? `${(value / 1e6).toLocaleString('vi-VN')} triệu` : money(value);
  }

  formatMoney(value: number | null | undefined): string {
    return value == null ? '' : value.toLocaleString('vi-VN');
  }

  private readMoney(event: Event): number | null {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '');
    const value = digits ? Number(digits) : null;
    input.value = this.formatMoney(value);
    return value;
  }

  setTierAmount(tier: FinanceTierRule, event: Event): void {
    tier.maxAmount = this.readMoney(event);
    this.sortTiers(tier);
  }

  setTripAmount(event: Event): void {
    this.host.approval.businessTripAmountThreshold = this.readMoney(event) ?? 0;
    this.changed();
  }

  addTier(): void {
    const highest = Math.max(0, ...this.tiers().map((t) => t.maxAmount ?? 0));
    const tier: FinanceTierRule = { maxAmount: highest ? highest * 2 : 5_000_000, roles: ['DirectManager', 'CB'] };
    this.host.approval.financeTiers = [...this.tiers(), tier];
    this.sortTiers(tier);
  }

  removeTier(tier: FinanceTierRule): void {
    this.host.approval.financeTiers = this.tiers().filter((t) => t !== tier);
    this.sortTiers();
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

  addFormField(tpl: { formFields?: ApprovalFormFieldRule[] }): void {
    tpl.formFields = [
      ...(tpl.formFields || []),
      { key: '', label: '', fieldType: 'text', required: false, options: [] }
    ];
    this.host.markDirty();
  }

  removeFormField(tpl: { formFields?: ApprovalFormFieldRule[] }, index: number): void {
    tpl.formFields = (tpl.formFields || []).filter((_, i) => i !== index);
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
    if (prop === 'label' && field.key === this.fieldKey(field.label, index)) fields[index].key = this.fieldKey(value, index);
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
