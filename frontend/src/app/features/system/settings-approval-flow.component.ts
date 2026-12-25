import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Trash2, LucideAngularModule } from 'lucide-angular';
import { ApprovalAutoTriggerRule, ApprovalFormFieldRule } from '../../core/services/admin-settings.service';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import type { SystemSettingsComponent } from './system-settings.component';

/** Cài đặt: luồng phê duyệt. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-approval-flow',
  standalone: true,
  imports: [StatusTranslatePipe, CommonModule, FormsModule, LucideAngularModule],
  host: { class: 'contents' },
  template: `
    <!-- TAB 4: Luồng Phê duyệt (Lark Step-Chain Designer) -->
    @if (host.activeTab() === 'approval') {
      <div class="space-y-6 max-w-5xl text-[13px]">
        <!-- 1. Trình thiết kế chuỗi bước cho từng mẫu đơn -->
        <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 class="text-[14px] font-semibold text-lark-text">1. Thiết kế luồng duyệt theo mẫu đơn</h3>
              <p class="text-[12px] text-lark-muted mt-0.5">Chọn từng mẫu đơn bên dưới để bật/tắt, sắp xếp thứ tự người duyệt và cấu hình tự động gửi bản sao.</p>
            </div>
          </div>

          <!-- Danh sách 13 mẫu đơn -->
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            @for (tpl of host.approval.templates; track tpl.requestType) {
              <div
                (click)="host.selectedTemplateType.set(tpl.requestType)"
                [ngClass]="host.selectedTemplateType() === tpl.requestType
                  ? 'border-lark-primary bg-[#EBF2FF]/60 ring-1 ring-lark-primary/30'
                  : 'border-lark-border bg-lark-canvas/30 hover:bg-lark-rowHover'"
                class="p-2.5 rounded-[6px] border cursor-pointer transition-colors flex items-center justify-between gap-2"
              >
                <div class="min-w-0">
                  <div class="font-medium text-lark-text truncate text-[12.5px]">{{ getTemplateLabel(tpl.requestType) }}</div>
                  <div class="text-[11px] text-lark-muted truncate">
                    {{ (tpl.steps?.length || 1) }} cấp
                    @if ((tpl.autoCcRoles?.length || 0) > 0) {
                      · Gửi bản sao: {{ tpl.autoCcRoles!.join(', ') }}
                    }
                  </div>
                </div>
                <input
                  type="checkbox"
                  [(ngModel)]="tpl.isEnabled"
                  (click)="$event.stopPropagation()"
                  (change)="host.markDirty()"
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
                      placeholder="Chọn người duyệt"
                      title="Chọn vai trò hoặc nhập nhiều vai trò cách nhau bằng dấu | để duyệt song song"
                      class="w-full h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white text-lark-text"
                    />
                    <div class="text-[11.5px] text-lark-subtext">{{ stepRole | statusTranslate: 'ROLE' }}</div>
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
                Gợi ý: nhập <strong>DirectManager|HR</strong> (Quản lý trực tiếp và Nhân sự) để hai người duyệt song song ở cùng một bước; danh sách vai trò vẫn chọn được từ ô nhập.
              </div>

              <!-- Auto CC Row -->
              <div class="pt-3 border-t border-lark-border flex flex-wrap items-center gap-3">
                <span class="text-[12px] font-medium text-lark-subtext">Tự động gửi bản sao:</span>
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
                    <div class="text-[12.5px] font-semibold text-lark-text">Trường tùy chỉnh trên mẫu đơn</div>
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
                      placeholder="Mã trường (vd: projectCode)"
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
            </div>
          }
        </div>

        <!-- 2. Ngưỡng định tuyến & Quy tắc duyệt -->
        <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
          <h3 class="text-[14px] font-semibold text-lark-text">2. Ngưỡng định tuyến &amp; Quy tắc duyệt</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label class="block font-medium mb-1">Nghỉ phép 1 cấp (≤ ngày)</label>
              <input type="number" [(ngModel)]="host.approval.leaveManagerMaxDays" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Làm thêm giờ 1 cấp (≤ giờ)</label>
              <input type="number" [(ngModel)]="host.approval.otManagerMaxHours" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Chuyển cấp trên sau (ngày làm việc, 0 = tắt)</label>
              <input type="number" min="0" max="30" data-testid="escalate-days" [(ngModel)]="host.approval.escalateAfterDays" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Công tác cần GĐ (VNĐ)</label>
              <input type="number" [(ngModel)]="host.approval.businessTripAmountThreshold" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Công tác cần GĐ (&gt; ngày)</label>
              <input type="number" [(ngModel)]="host.approval.businessTripDaysThreshold" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <div class="flex flex-wrap gap-6 pt-2">
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" [(ngModel)]="host.approval.allowDelegation" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
              Cho phép ủy quyền duyệt
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" [(ngModel)]="host.approval.autoMergeDuplicateApprover" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
              Tự động gộp bước nếu trùng người duyệt
            </label>
          </div>
          <div class="pt-3 border-t border-lark-border space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="text-[12.5px] font-semibold text-lark-text">Tự động kích hoạt khi đơn kết thúc</div>
                <div class="text-[11px] text-lark-muted">Gửi thông báo tự động khi đơn được duyệt xong, bị từ chối hoặc bị thu hồi.</div>
              </div>
              <button
                type="button"
                (click)="addAutoTrigger()"
                class="px-2.5 py-1 rounded-[6px] bg-white border border-lark-primary text-lark-primary hover:bg-[#EBF2FF] text-[12px] font-medium"
              >
                + Thêm kích hoạt tự động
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
                  placeholder="Nội dung (tùy chọn, dùng {title})"
                  class="flex-1 min-w-[220px] h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white"
                />
                <button
                  type="button"
                  (click)="removeAutoTrigger($index)"
                  class="w-6 h-6 rounded border border-lark-border text-lark-danger hover:bg-lark-dangerBg text-[13px]"
                  title="Xóa kích hoạt tự động"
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
            @for (tier of host.approval.financeTiers; track $index) {
              <div class="p-3.5 rounded-[6px] border border-lark-border bg-lark-canvas/30 flex flex-col gap-3">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="w-56">
                    <label class="block text-[11px] text-lark-muted mb-1">Hạn mức tối đa (trống = Không giới hạn)</label>
                    <input type="number" [(ngModel)]="tier.maxAmount" (input)="host.markDirty()" placeholder="Không giới hạn" class="w-full px-2.5 border border-lark-border bg-white" />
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
  `
})
export class SettingsApprovalFlowComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  readonly TrashIcon = Trash2;

  readonly approverRoleOptions = [
    { value: 'DirectManager', label: 'Quản lý trực tiếp' },
    { value: 'DepartmentHead', label: 'Trưởng phòng' },
    { value: 'HR', label: 'Nhân sự' },
    { value: 'CB', label: 'Lương & Phúc lợi' },
    { value: 'SuperAdmin', label: 'Giám đốc' }
  ];
  readonly autoCcRoleOptions = [
    { value: 'HR', label: 'Nhân sự' },
    { value: 'CB', label: 'Lương & Phúc lợi' },
    { value: 'SuperAdmin', label: 'Giám đốc' }
  ];

  private readonly templateLabels: Record<string, string> = {
    Leave: 'Xin nghỉ phép',
    OT: 'Làm thêm giờ',
    LateEarly: 'Đi muộn / Về sớm',
    AttendanceFix: 'Giải trình công',
    WFH: 'Làm từ xa',
    BusinessTrip: 'Đi công tác',
    Payment: 'Đề nghị thanh toán',
    Reimbursement: 'Hoàn ứng chi phí',
    CashAdvance: 'Tạm ứng tiền mặt',
    Recruitment: 'Đề xuất tuyển dụng',
    Resignation: 'Đơn xin nghỉ việc',
    ProfileUpdate: 'Cập nhật hồ sơ cá nhân',
    Purchase: 'Đề xuất mua sắm',
    General: 'Đề xuất chung'
  };

  getTemplateLabel(requestType: string): string {
    return this.templateLabels[requestType] ?? requestType;
  }

  isFinanceTemplate(requestType: string): boolean {
    return ['Payment', 'Reimbursement', 'CashAdvance', 'Purchase'].includes(requestType);
  }

  getSelectedTemplate() {
    return this.host.approval.templates.find((t) => t.requestType === this.host.selectedTemplateType()) ?? this.host.approval.templates[0] ?? null;
  }

  addTemplateStep(tpl: { steps?: string[] }): void {
    tpl.steps = [...(tpl.steps || []), 'HR'];
    this.host.markDirty();
  }

  removeTemplateStep(tpl: { steps?: string[] }, idx: number): void {
    if (!tpl.steps || tpl.steps.length <= 1) return;
    tpl.steps = tpl.steps.filter((_, i) => i !== idx);
    this.host.markDirty();
  }

  moveTemplateStep(tpl: { steps?: string[] }, idx: number, dir: -1 | 1): void {
    if (!tpl.steps) return;
    const target = idx + dir;
    if (target < 0 || target >= tpl.steps.length) return;
    const arr = [...tpl.steps];
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    tpl.steps = arr;
    this.host.markDirty();
  }

  updateTemplateStep(tpl: { steps?: string[] }, idx: number, role: string): void {
    if (!tpl.steps) return;
    const arr = [...tpl.steps];
    arr[idx] = role;
    tpl.steps = arr;
    this.host.markDirty();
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
    prop: 'key' | 'label' | 'fieldType',
    value: string
  ): void {
    const fields = [...(tpl.formFields || [])];
    if (!fields[index]) return;
    fields[index] = { ...fields[index], [prop]: value };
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

  addFinanceTier(): void {
    this.host.approval.financeTiers = [...this.host.approval.financeTiers, { maxAmount: null, roles: ['DirectManager', 'CB'] }];
    this.host.markDirty();
  }

  removeFinanceTier(idx: number): void {
    this.host.approval.financeTiers = this.host.approval.financeTiers.filter((_, i) => i !== idx);
    this.host.markDirty();
  }

  addTierStep(tier: { roles: string[] }): void {
    tier.roles = [...tier.roles, 'SuperAdmin'];
    this.host.markDirty();
  }

  removeTierStep(tier: { roles: string[] }, idx: number): void {
    if (tier.roles.length <= 1) return;
    tier.roles = tier.roles.filter((_, i) => i !== idx);
    this.host.markDirty();
  }

  moveTierStep(tier: { roles: string[] }, idx: number, dir: -1 | 1): void {
    const target = idx + dir;
    if (target < 0 || target >= tier.roles.length) return;
    const arr = [...tier.roles];
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    tier.roles = arr;
    this.host.markDirty();
  }

  updateTierStep(tier: { roles: string[] }, idx: number, role: string): void {
    const arr = [...tier.roles];
    arr[idx] = role;
    tier.roles = arr;
    this.host.markDirty();
  }
}
