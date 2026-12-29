import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { PayslipFeedbackMessage, PayslipItem } from '../../core/models/payroll.model';
import { LarkBadgeComponent } from '../../shared/lark-ui';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';

export function readFeedback(ps: PayslipItem | null): PayslipFeedbackMessage[] {
  if (!ps?.feedbackJson) return [];
  try {
    const parsed = JSON.parse(ps.feedbackJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export interface FeedbackState {
  label: string;
  variant: 'success' | 'warning' | 'danger';
}

/** Trạng thái thắc mắc của một phiếu lương; null khi chưa có trao đổi nào. */
export function feedbackState(ps: PayslipItem | null): FeedbackState | null {
  const messages = readFeedback(ps);
  if (!ps || messages.length === 0) return null;
  if (!ps.hasOpenFeedback) return { label: 'Đã giải quyết', variant: 'success' };
  return messages[messages.length - 1].kind === 'Reply'
    ? { label: 'Đã phản hồi, chưa kết thúc', variant: 'warning' }
    : { label: 'Chờ trả lời', variant: 'danger' };
}

@Component({
  selector: 'app-payslip-feedback-thread',
  standalone: true,
  host: { class: 'block' },
  imports: [CommonModule, LarkBadgeComponent, StatusTranslatePipe],
  template: `
    <div class="space-y-2.5" data-testid="feedback-thread">
      @for (msg of messages; track $index) {
        <div class="p-3 rounded-[8px] border border-lark-border bg-lark-canvas/40">
          <div class="flex items-center justify-between gap-2 text-[12px] text-lark-subtext mb-1">
            <strong>{{ msg.senderName }} ({{ msg.senderRole | statusTranslate: 'ROLE' }})</strong>
            <span class="shrink-0">{{ msg.createdAt | date:'dd/MM/yyyy HH:mm' }}</span>
          </div>
          <div class="text-lark-text whitespace-pre-line break-words">{{ msg.message }}</div>
          @if (msg.kind === 'Resolved') {
            <div class="mt-2 flex flex-wrap items-center gap-2">
              <lark-badge variant="success">Kết thúc thắc mắc</lark-badge>
              @if (msg.adjustmentAmount; as amount) {
                <lark-badge variant="info">
                  {{ amount > 0 ? 'Bù' : 'Trừ' }} {{ (amount > 0 ? amount : -amount) | number:'1.0-0' }} ₫ vào kỳ lương sau
                </lark-badge>
              }
            </div>
          }
        </div>
      }
    </div>
  `
})
export class PayslipFeedbackThreadComponent {
  @Input() messages: PayslipFeedbackMessage[] = [];
}
