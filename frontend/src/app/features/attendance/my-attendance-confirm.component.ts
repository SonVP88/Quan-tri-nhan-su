import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AttendancePeriodSummary } from '../../core/models/attendance-leave.model';
import { AttendancePeriodService } from '../../core/services/attendance-period.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent, LarkModalComponent } from '../../shared/lark-ui';

/** Nhân viên xác nhận hoặc báo sai lệch bảng công khi tháng đang mở đối soát. */
@Component({
  selector: 'app-my-attendance-confirm',
  standalone: true,
  imports: [CommonModule, FormsModule, LarkButtonComponent, LarkModalComponent],
  host: { class: 'block empty:hidden' },
  template: `
    @if (period(); as p) {
      @if (p.status === 'Locked') {
        <div data-testid="my-confirm" class="px-4 py-3 rounded-[8px] border border-lark-border bg-lark-canvas text-[13px] text-lark-subtext">
          Bảng công tháng này đã chốt, không gửi được đơn sửa công nữa.
        </div>
      } @else if (p.status === 'Confirming') {
        <div data-testid="my-confirm" class="px-4 py-3 rounded-[8px] border flex flex-col sm:flex-row sm:items-center gap-3" [ngClass]="tone()">
          <div class="flex-1 min-w-0 text-[13px]">
            <div class="font-semibold text-lark-text">
              {{ p.myConfirmationStatus === 'Confirmed' ? 'Bạn đã xác nhận bảng công' : p.myConfirmationStatus === 'Disputed' ? 'Đã gửi báo sai lệch, chờ Nhân sự trả lời' : 'Kiểm tra và xác nhận bảng công tháng này' }}
            </div>
            <div class="text-lark-subtext mt-0.5 break-words">
              @if (p.myConfirmationStatus === 'Disputed') { Bạn ghi: {{ p.myDisputeNote }} }
              @else if (p.confirmDeadline) { Hạn trả lời: {{ p.confirmDeadline | date:'HH:mm dd/MM/yyyy' }} }
            </div>
          </div>
          <div class="flex gap-2 shrink-0">
            <lark-button variant="secondary" (click)="openDispute()">{{ p.myConfirmationStatus === 'Disputed' ? 'Sửa nội dung' : 'Báo sai lệch' }}</lark-button>
            @if (p.myConfirmationStatus !== 'Confirmed') { <lark-button [loading]="busy()" (click)="send(true)">Công đã đúng</lark-button> }
          </div>
        </div>
        <lark-modal [open]="disputing()" title="Báo sai lệch bảng công" (closed)="disputing.set(false)">
          <div class="space-y-3.5 text-[13px]">
            <p class="text-lark-subtext">Ghi rõ ngày và phần bị sai. Nếu thiếu công hoặc đi muộn có lý do, bấm vào ngày đó trên lịch để gửi đơn sửa công.</p>
            <textarea rows="4" maxlength="1000" [(ngModel)]="note" aria-label="Nội dung sai lệch" placeholder="Ví dụ: Ngày 05/12 tôi có đi làm nhưng bị ghi thiếu công." class="w-full px-3 py-2 border border-lark-border bg-lark-surface"></textarea>
            <div class="flex justify-end gap-2">
              <lark-button variant="secondary" (click)="disputing.set(false)">Đóng</lark-button>
              <lark-button [loading]="busy()" [disabled]="note.trim().length < 3" (click)="send(false)">Gửi</lark-button>
            </div>
          </div>
        </lark-modal>
      }
    }
  `
})
export class MyAttendanceConfirmComponent implements OnChanges {
  @Input({ required: true }) month!: number;
  @Input({ required: true }) year!: number;

  private readonly service = inject(AttendancePeriodService);
  private readonly toast = inject(ToastService);
  readonly period = signal<AttendancePeriodSummary | null>(null);
  readonly disputing = signal(false);
  readonly busy = signal(false);
  note = '';

  ngOnChanges(): void {
    this.period.set(null);
    const { year, month } = this;
    this.service.get(year, month).subscribe({
      next: (res) => {
        if (res.success && year === this.year && month === this.month) this.period.set(res.data);
      },
      error: () => undefined
    });
  }

  tone(): string {
    const status = this.period()?.myConfirmationStatus;
    return status === 'Confirmed' ? 'border-lark-success/40 bg-lark-successBg/40'
      : status === 'Disputed' ? 'border-lark-warning/50 bg-lark-warningBg/40'
        : 'border-lark-primary/40 bg-lark-light/40';
  }

  openDispute(): void {
    this.note = this.period()?.myDisputeNote ?? '';
    this.disputing.set(true);
  }

  send(confirmed: boolean): void {
    this.busy.set(true);
    this.service.myConfirm(this.year, this.month, confirmed, confirmed ? undefined : this.note.trim()).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.disputing.set(false);
        this.period.set(res.data);
        this.toast.show('Thành công', res.message, 'success');
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.show('Chưa gửi được', err?.error?.message || 'Vui lòng thử lại.', 'danger');
      }
    });
  }
}
