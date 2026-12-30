import { DatePipe } from '@angular/common';
import { Component, Input } from '@angular/core';
import { Check, Clock, Flag, LucideAngularModule, Send, Users, X } from 'lucide-angular';
import { LarkAvatarComponent, LarkBadgeComponent } from '../../lark-ui';
import { StatusTranslatePipe } from '../../pipes/status-translate.pipe';

export interface FlowStep {
  stepOrder: number;
  approverName: string;
  approverAvatarUrl?: string | null;
  avatarUrl?: string | null;
  stepRole?: string;
  /** Không có trạng thái nghĩa là đang xem trước, đơn chưa gửi. */
  status?: string;
  comment?: string;
  actionAt?: string;
  mode?: string;
  isAdded?: boolean;
  signatureUrl?: string | null;
}

export interface FlowStage {
  order: number;
  steps: FlowStep[];
  state: 'done' | 'active' | 'rejected' | 'waiting' | 'skipped';
  /** Lúc bước này bắt đầu chờ duyệt. */
  startedAt?: string;
}

/** Gom người duyệt cùng số bước thành một chặng: cần tất cả hoặc chỉ một người đồng ý tùy cấu hình. */
export function toStages(steps: readonly FlowStep[], submittedAt?: string): FlowStage[] {
  const stages: FlowStage[] = [];
  let startedAt = submittedAt;
  for (const order of [...new Set(steps.map((s) => s.stepOrder))].sort((a, b) => a - b)) {
    const group = steps.filter((s) => s.stepOrder === order);
    const has = (status: string) => group.some((s) => s.status === status);
    const state = has('Rejected') ? 'rejected'
      : has('Pending') ? 'active'
      : has('Waiting') || group.every((s) => !s.status) ? 'waiting'
      : has('Approved') ? 'done' : 'skipped';
    stages.push({ order, steps: group, state, startedAt });
    startedAt = group.map((s) => s.actionAt).filter((x): x is string => !!x).sort().at(-1) ?? startedAt;
  }
  return stages;
}

/** "2 ngày 3 giờ": đủ để người đọc biết đơn chờ lâu hay mới. */
export function durationText(from?: string, to?: string): string {
  if (!from) return '';
  const minutes = Math.max(0, Math.round(((to ? new Date(to) : new Date()).getTime() - new Date(from).getTime()) / 60000));
  if (minutes < 1) return 'dưới 1 phút';
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} ngày ${hours % 24} giờ` : `${days} ngày`;
}

/** Sơ đồ luồng duyệt dọc, dùng khi xem đơn, xem trước lúc tạo đơn và chạy thử trong cài đặt. */
@Component({
  selector: 'app-approval-flow',
  standalone: true,
  imports: [DatePipe, LucideAngularModule, LarkAvatarComponent, LarkBadgeComponent, StatusTranslatePipe],
  host: { class: 'block text-[13px]' },
  template: `
    <ol>
      <li class="relative flex gap-3 pb-4">
        <span class="absolute left-[13px] top-7 bottom-0 w-0.5" [class]="isPreview ? 'bg-lark-border' : 'bg-lark-success'"></span>
        <span class="z-[1] w-7 h-7 rounded-full flex items-center justify-center shrink-0" [class]="isPreview ? 'bg-lark-canvas text-lark-subtext' : 'bg-lark-success text-white'">
          <lucide-icon [img]="SendIcon" class="w-3.5 h-3.5"></lucide-icon>
        </span>
        <div class="min-w-0 pt-1">
          <span class="font-semibold text-lark-text">{{ requesterName }}</span>
          <span class="text-lark-subtext"> gửi đơn</span>
          @if (submittedAt) {
            <div class="text-[12px] text-lark-muted">{{ submittedAt | date: 'dd/MM/yyyy HH:mm' }}</div>
          }
        </div>
      </li>

      @for (stage of stages; track stage.order) {
        <li class="relative flex gap-3 pb-4" data-testid="flow-stage">
          <span class="absolute left-[13px] top-7 bottom-0 w-0.5" [class]="stage.state === 'done' ? 'bg-lark-success' : 'bg-lark-border'"></span>
          <span class="z-[1] w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[12px] font-semibold" [class]="dotClass(stage)">
            @switch (stage.state) {
              @case ('done') { <lucide-icon [img]="CheckIcon" class="w-4 h-4"></lucide-icon> }
              @case ('rejected') { <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon> }
              @default { {{ $index + 1 }} }
            }
          </span>
          <div class="flex-1 min-w-0 rounded-[8px] border p-3 space-y-2.5" [class]="stage.state === 'active' ? 'border-lark-primary bg-lark-light/40' : 'border-lark-border bg-lark-surface'">
            @if (stage.steps.length > 1 || stage.state === 'active') {
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                @if (stage.steps.length > 1) {
                  <span class="inline-flex items-center gap-1 font-medium text-lark-subtext">
                    <lucide-icon [img]="UsersIcon" class="w-3.5 h-3.5"></lucide-icon>
                    {{ stage.steps[0].mode === 'Any' ? 'Một trong ' + stage.steps.length + ' người duyệt là đủ' : 'Cần cả ' + stage.steps.length + ' người đồng ý' }}
                  </span>
                }
                @if (stage.state === 'active') {
                  <span class="inline-flex items-center gap-1 font-medium text-lark-primary">
                    <lucide-icon [img]="ClockIcon" class="w-3.5 h-3.5"></lucide-icon>
                    Đã chờ {{ duration(stage.startedAt) }}
                  </span>
                }
              </div>
            }
            @for (step of stage.steps; track $index) {
              <div>
                <div class="flex items-center gap-2.5">
                  <lark-avatar [name]="step.approverName" [url]="step.approverAvatarUrl || step.avatarUrl" [size]="28"></lark-avatar>
                  <div class="flex-1 min-w-0">
                    <div class="font-semibold text-lark-text truncate">{{ step.approverName }}</div>
                    <div class="text-[12px] text-lark-muted">
                      {{ step.stepRole | statusTranslate: 'ROLE' }}
                      @if (step.isAdded) { <span> · thêm khi duyệt</span> }
                      @if (step.actionAt) {
                        <span> · {{ step.actionAt | date: 'dd/MM/yyyy HH:mm' }} · xử lý sau {{ duration(stage.startedAt, step.actionAt) }}</span>
                      }
                    </div>
                  </div>
                  @if (step.status) {
                    <lark-badge [variant]="badge(step.status)">{{ step.status | statusTranslate }}</lark-badge>
                  }
                </div>
                @if (step.comment) {
                  <div class="mt-2 ml-[38px] px-3 py-2 rounded-[6px] bg-lark-canvas text-lark-text whitespace-pre-line break-words">{{ step.comment }}</div>
                }
                @if (step.signatureUrl) {
                  <img [src]="step.signatureUrl" [alt]="'Chữ ký của ' + step.approverName" class="mt-2 ml-[38px] h-14 max-w-[180px] object-contain rounded-[6px] border border-lark-border bg-white" />
                }
              </div>
            }
          </div>
        </li>
      }

      <li class="flex gap-3">
        <span class="z-[1] w-7 h-7 rounded-full flex items-center justify-center shrink-0" [class]="end.dot">
          <lucide-icon [img]="end.icon" class="w-3.5 h-3.5"></lucide-icon>
        </span>
        <div class="min-w-0 pt-1">
          <span class="font-medium" [class]="end.text">{{ end.label }}</span>
          @if (completedAt) {
            <div class="text-[12px] text-lark-muted">{{ completedAt | date: 'dd/MM/yyyy HH:mm' }} · tổng thời gian {{ duration(submittedAt, completedAt) }}</div>
          }
          @if (ccNames.length > 0) {
            <div class="text-[12px] text-lark-subtext mt-0.5">Gửi bản sao cho: {{ ccNames.join(', ') }}</div>
          }
        </div>
      </li>
    </ol>
    @if (notes?.length) {
      <ul class="mt-3 px-3 py-2.5 rounded-[6px] bg-lark-canvas text-[12px] text-lark-subtext space-y-1" data-testid="flow-notes">
        @for (note of notes; track $index) { <li>{{ note }}</li> }
      </ul>
    }
  `
})
export class ApprovalFlowComponent {
  readonly SendIcon = Send;
  readonly CheckIcon = Check;
  readonly XIcon = X;
  readonly UsersIcon = Users;
  readonly ClockIcon = Clock;
  readonly duration = durationText;

  @Input() requesterName = 'Người gửi đơn';
  @Input() submittedAt?: string;
  @Input() completedAt?: string;
  /** Trạng thái đơn; để trống khi xem trước. */
  @Input() status?: string;
  @Input() ccNames: string[] = [];
  @Input() notes?: string[] | null;
  stages: FlowStage[] = [];

  private _steps: readonly FlowStep[] = [];
  @Input({ required: true }) set steps(value: readonly FlowStep[]) { this._steps = value ?? []; }

  ngOnChanges(): void {
    this.stages = toStages(this._steps, this.submittedAt);
  }

  get isPreview(): boolean { return !this.status; }

  get end(): { label: string; dot: string; text: string; icon: typeof Flag } {
    switch (this.status) {
      case 'Approved': return { label: 'Đơn đã được duyệt xong', dot: 'bg-lark-success text-white', text: 'text-lark-success', icon: Check };
      case 'Rejected': return { label: 'Đơn bị từ chối', dot: 'bg-lark-danger text-white', text: 'text-lark-danger', icon: X };
      case 'Returned': return { label: 'Đang chờ người gửi sửa và gửi lại', dot: 'bg-lark-warning text-white', text: 'text-lark-warning', icon: Flag };
      case 'Replaced': return { label: 'Đơn đã được thay bằng đơn mới', dot: 'bg-lark-muted text-white', text: 'text-lark-subtext', icon: Check };
      case 'Withdrawn': return { label: 'Người gửi đã thu hồi đơn', dot: 'bg-lark-muted text-white', text: 'text-lark-subtext', icon: X };
      case 'Cancelled': return { label: 'Đơn đã bị hủy', dot: 'bg-lark-muted text-white', text: 'text-lark-subtext', icon: X };
      default: return { label: 'Hoàn tất khi mọi bước đồng ý', dot: 'bg-lark-canvas text-lark-muted', text: 'text-lark-subtext', icon: Flag };
    }
  }

  dotClass(stage: FlowStage): string {
    return {
      done: 'bg-lark-success text-white',
      active: 'bg-lark-primary text-white',
      rejected: 'bg-lark-danger text-white',
      waiting: 'bg-lark-canvas text-lark-subtext',
      skipped: 'bg-lark-canvas text-lark-muted'
    }[stage.state];
  }

  badge(status: string): 'success' | 'danger' | 'info' | 'neutral' {
    return status === 'Approved' ? 'success' : status === 'Rejected' ? 'danger' : status === 'Pending' ? 'info' : 'neutral';
  }
}

/** Thanh tiến độ gọn: mỗi đoạn là một bước, kèm câu cho biết đơn đang nằm ở đâu. */
@Component({
  selector: 'app-approval-progress',
  standalone: true,
  host: { class: 'block' },
  template: `
    <div class="flex gap-2.5" [class]="wide ? 'flex-col sm:flex-row sm:items-center gap-y-1.5' : 'items-center'">
      <div class="flex gap-1" [class]="wide ? 'w-full sm:w-40 shrink-0' : 'w-16 shrink-0'" aria-hidden="true">
        @for (stage of stages; track stage.order) {
          <span class="flex-1 h-1.5 rounded-full" [class]="color(stage.state)"></span>
        }
      </div>
      <span class="text-[12px] text-lark-subtext" [class.truncate]="!wide">{{ text }}</span>
    </div>
  `
})
export class ApprovalProgressComponent {
  @Input({ required: true }) steps: readonly FlowStep[] = [];
  @Input({ required: true }) status = '';
  @Input() submittedAt?: string;
  @Input() wide = false;
  stages: FlowStage[] = [];
  text = '';

  ngOnChanges(): void {
    this.stages = toStages(this.steps, this.submittedAt);
    const total = this.stages.length;
    const done = this.stages.filter((s) => s.state === 'done').length;
    const activeIndex = this.stages.findIndex((s) => s.state === 'active');
    if (this.status === 'Pending' && activeIndex >= 0) {
      const stage = this.stages[activeIndex];
      const pending = stage.steps.filter((s) => s.status === 'Pending').map((s) => s.approverName);
      const names = pending.join(stage.steps[0].mode === 'Any' ? ' hoặc ' : ', ');
      this.text = `Bước ${activeIndex + 1}/${total} · chờ ${names}` + (this.wide ? ` · đã chờ ${durationText(stage.startedAt)}` : '');
    } else if (this.status === 'Rejected') {
      const by = this.steps.find((s) => s.status === 'Rejected')?.approverName;
      this.text = by ? `${by} từ chối` : 'Bị từ chối';
    } else if (this.status === 'Returned') {
      this.text = 'Chờ người gửi sửa lại';
    } else {
      this.text = `Đã duyệt ${done}/${total} bước`;
    }
  }

  color(state: FlowStage['state']): string {
    return { done: 'bg-lark-success', active: 'bg-lark-primary', rejected: 'bg-lark-danger', waiting: 'bg-lark-border', skipped: 'bg-lark-border' }[state];
  }
}
