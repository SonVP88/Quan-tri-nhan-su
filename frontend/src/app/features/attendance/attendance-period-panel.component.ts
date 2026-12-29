import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckCircle2, Lock, LucideAngularModule } from 'lucide-angular';
import { Observable } from 'rxjs';
import { AttendanceConfirmationItem, AttendancePeriodSummary } from '../../core/models/attendance-leave.model';
import { ApiResponse } from '../../core/models/auth.model';
import { AttendancePeriodService } from '../../core/services/attendance-period.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkAvatarComponent, LarkBadgeComponent, LarkButtonComponent, LarkModalComponent } from '../../shared/lark-ui';

type Dialog = 'open' | 'list' | 'lock' | 'unlock';

/** Nhân sự: mở đối soát, xem ai đã xác nhận, trả lời báo sai lệch rồi chốt bảng công của tháng. */
@Component({
  selector: 'app-attendance-period-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkAvatarComponent, LarkBadgeComponent, LarkButtonComponent, LarkModalComponent],
  host: { class: 'block empty:hidden' },
  template: `
    @if (period(); as p) {
      <section data-testid="period-panel" class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-3.5 flex flex-col xl:flex-row xl:items-center gap-3.5 xl:gap-6">
        <ol class="flex items-center gap-2 shrink-0" aria-label="Các bước chốt công">
          @for (s of steps; track s; let i = $index) {
            @if (i > 0) { <li aria-hidden="true" class="w-5 h-px" [ngClass]="i <= stage() ? 'bg-lark-primary' : 'bg-lark-border'"></li> }
            <li class="inline-flex items-center gap-1.5 text-[13px]" [attr.aria-current]="i === stage() ? 'step' : null"
              [ngClass]="i === stage() ? 'font-semibold text-lark-text' : 'text-lark-subtext'">
              <span class="w-5 h-5 rounded-full text-[12px] font-semibold flex items-center justify-center"
                [ngClass]="i <= stage() ? 'bg-lark-primary text-white' : 'bg-lark-canvas border border-lark-border text-lark-subtext'">{{ i + 1 }}</span>
              <span class="whitespace-nowrap" [ngClass]="i === stage() ? '' : 'hidden sm:inline'">{{ s }}</span>
            </li>
          }
        </ol>

        <div class="flex-1 min-w-0 text-[13px] text-lark-subtext">
          @switch (p.status) {
            @case ('Locked') {
              Đã chốt lúc {{ p.lockedAt | date:'HH:mm dd/MM/yyyy' }}{{ p.lockedByName ? ' bởi ' + p.lockedByName : '' }}. Có thể tính lương tháng này.
            }
            @case ('Confirming') {
              <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span><strong class="text-lark-success tabular-nums">{{ p.confirmedCount }}</strong> đã xác nhận</span>
                <span><strong class="tabular-nums" [ngClass]="p.disputedCount ? 'text-lark-danger' : 'text-lark-text'">{{ p.disputedCount }}</strong> báo sai lệch</span>
                <span><strong class="text-lark-text tabular-nums">{{ p.pendingCount }}</strong> chưa trả lời</span>
                @if (p.confirmDeadline) {
                  <span [class.text-lark-warning]="overdue()">{{ overdue() ? 'Đã hết hạn trả lời lúc' : 'Hạn trả lời' }} {{ p.confirmDeadline | date:'HH:mm dd/MM' }}</span>
                }
              </div>
              <div class="mt-1.5 h-1.5 rounded-full bg-lark-canvas overflow-hidden flex" aria-hidden="true">
                <span class="bg-lark-success" [style.width.%]="percent(p.confirmedCount)"></span>
                <span class="bg-lark-danger" [style.width.%]="percent(p.disputedCount)"></span>
              </div>
            }
            @default { Bảng công tháng này chưa đối soát. Mở đối soát để nhân viên kiểm tra trước khi chốt và tính lương. }
          }
          @if (p.status !== 'Locked' && p.pendingRequestCount > 0) {
            <div class="mt-1 text-lark-warning">Còn {{ p.pendingRequestCount }} đơn chấm công trong tháng chờ duyệt.</div>
          }
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          @switch (p.status) {
            @case ('Locked') {
              @if (canUnlock()) { <lark-button variant="secondary" (click)="show('unlock')">Mở khóa</lark-button> }
            }
            @case ('Confirming') {
              <lark-button variant="secondary" (click)="openList()">Xem trả lời</lark-button>
              <lark-button variant="secondary" (click)="show('open')">Nhắc lại</lark-button>
              <lark-button (click)="show('lock')"><lucide-icon [img]="LockIcon" class="w-4 h-4"></lucide-icon>Chốt công</lark-button>
            }
            @default {
              <lark-button variant="secondary" [disabled]="isFuture()" (click)="show('lock')">Chốt luôn</lark-button>
              <lark-button [disabled]="isFuture()" (click)="show('open')">Mở đối soát</lark-button>
            }
          }
        </div>
      </section>

      <lark-modal [open]="dialog() === 'open'" [title]="p.status === 'Confirming' ? 'Nhắc nhân viên xác nhận' : 'Mở đối soát bảng công ' + label()" (closed)="dialog.set(null)">
        <div class="space-y-4 text-[13px]">
          <p class="text-lark-subtext">{{ p.status === 'Confirming' ? 'Gửi lại thông báo cho ' + p.pendingCount + ' người chưa trả lời.' : 'Mọi nhân viên đang làm việc nhận thông báo để kiểm tra bảng công của mình.' }}</p>
          <div>
            <label for="period-deadline" class="block font-medium mb-1">Hạn trả lời (17:30 ngày)</label>
            <input id="period-deadline" type="date" [min]="today" [(ngModel)]="deadline" class="w-full px-3 border border-lark-border bg-lark-surface" />
          </div>
          <div class="flex justify-end gap-2">
            <lark-button variant="secondary" (click)="dialog.set(null)">Đóng</lark-button>
            <lark-button [loading]="busy()" [disabled]="!deadline || deadline < today" (click)="submitOpen()">{{ p.status === 'Confirming' ? 'Gửi nhắc' : 'Mở đối soát' }}</lark-button>
          </div>
        </div>
      </lark-modal>

      <lark-modal [open]="dialog() === 'lock'" [title]="'Chốt bảng công ' + label()" (closed)="dialog.set(null)">
        <div class="space-y-3.5 text-[13px]">
          <p class="text-lark-text">Sau khi chốt, không ai sửa được công và không duyệt được đơn thuộc tháng này. Chỉ người quản trị mở khóa được, và chỉ khi lương chưa duyệt.</p>
          @if (lockWarnings().length) {
            <ul class="p-3 rounded-[6px] bg-lark-warningBg/50 text-lark-text space-y-1 list-disc pl-7">
              @for (w of lockWarnings(); track w) { <li>{{ w }}</li> }
            </ul>
          } @else {
            <p class="inline-flex items-center gap-1.5 text-lark-success"><lucide-icon [img]="CheckIcon" class="w-4 h-4"></lucide-icon>Mọi người đã xác nhận, không còn đơn chờ duyệt.</p>
          }
          <div class="flex justify-end gap-2">
            <lark-button variant="secondary" (click)="dialog.set(null)">Đóng</lark-button>
            <lark-button [variant]="p.disputedCount ? 'danger' : 'primary'" [loading]="busy()" (click)="submitLock()">{{ lockWarnings().length ? 'Vẫn chốt' : 'Chốt công' }}</lark-button>
          </div>
        </div>
      </lark-modal>

      <lark-modal [open]="dialog() === 'unlock'" [title]="'Mở khóa bảng công ' + label()" (closed)="dialog.set(null)">
        <div class="space-y-3.5 text-[13px]">
          <label for="period-unlock" class="block font-medium">Lý do mở khóa</label>
          <textarea id="period-unlock" rows="3" [(ngModel)]="text" class="w-full px-3 py-2 border border-lark-border bg-lark-surface"></textarea>
          <div class="flex justify-end gap-2">
            <lark-button variant="secondary" (click)="dialog.set(null)">Đóng</lark-button>
            <lark-button [loading]="busy()" [disabled]="!text.trim()" (click)="submitUnlock()">Mở khóa</lark-button>
          </div>
        </div>
      </lark-modal>

      <lark-modal [open]="dialog() === 'list'" [title]="'Trả lời đối soát ' + label()" maxWidth="640px" (closed)="dialog.set(null)">
        <ul class="divide-y divide-lark-border text-[13px]">
          @for (c of rows(); track c.employeeId) {
            <li class="py-3 first:pt-0">
              <div class="flex items-center gap-3">
                <lark-avatar [name]="c.fullName" [url]="c.avatarUrl" [size]="32"></lark-avatar>
                <div class="flex-1 min-w-0">
                  <div class="font-medium text-lark-text truncate">{{ c.fullName }}</div>
                  <div class="text-[12px] text-lark-subtext truncate">{{ c.employeeCode }} · {{ c.departmentName }}</div>
                </div>
                <lark-badge [variant]="c.status === 'Confirmed' ? 'success' : c.status === 'Disputed' ? 'danger' : 'neutral'">
                  {{ c.status === 'Confirmed' ? 'Đã xác nhận' : c.status === 'Disputed' ? 'Báo sai lệch' : 'Chưa trả lời' }}
                </lark-badge>
              </div>
              @if (c.status === 'Disputed') {
                <div class="mt-2 sm:ml-11 p-3 rounded-[6px] bg-lark-dangerBg/40 space-y-2.5">
                  <p class="text-lark-text break-words">{{ c.disputeNote }}</p>
                  @if (replyTo() === c.employeeId) {
                    <textarea rows="2" [(ngModel)]="text" [attr.aria-label]="'Trả lời ' + c.fullName" placeholder="Ví dụ: Đã bổ sung công ngày 05/12." class="w-full px-3 py-2 border border-lark-border bg-lark-surface"></textarea>
                    <div class="flex justify-end gap-2">
                      <lark-button variant="secondary" (click)="replyTo.set(null)">Hủy</lark-button>
                      <lark-button [loading]="busy()" [disabled]="text.trim().length < 3" (click)="submitReply(c.employeeId)">Gửi trả lời</lark-button>
                    </div>
                  } @else {
                    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <button type="button" class="text-lark-primary font-medium hover:underline" (click)="locate(c)">Xem dòng công để sửa</button>
                      <button type="button" class="text-lark-primary font-medium hover:underline" (click)="replyTo.set(c.employeeId); text = ''">Trả lời</button>
                    </div>
                  }
                </div>
              }
            </li>
          } @empty { <li class="py-6 text-center text-lark-subtext">Chưa có ai trong danh sách đối soát.</li> }
        </ul>
      </lark-modal>
    }
  `
})
export class AttendancePeriodPanelComponent implements OnChanges {
  @Input({ required: true }) month!: number;
  @Input({ required: true }) year!: number;
  /** Người dùng muốn xem dòng công của một nhân viên. */
  @Output() locateEmployee = new EventEmitter<string>();

  private readonly service = inject(AttendancePeriodService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly LockIcon = Lock;
  readonly CheckIcon = CheckCircle2;
  readonly steps = ['Chưa đối soát', 'Đang đối soát', 'Đã chốt'];
  readonly today = new Date().toLocaleDateString('sv-SE');

  readonly period = signal<AttendancePeriodSummary | null>(null);
  readonly rows = signal<AttendanceConfirmationItem[]>([]);
  readonly dialog = signal<Dialog | null>(null);
  readonly replyTo = signal<number | null>(null);
  readonly busy = signal(false);
  readonly canUnlock = computed(() => this.auth.hasPermission('system.roles_manage'));
  readonly stage = computed(() => ({ Confirming: 1, Locked: 2 })[this.period()?.status ?? ''] ?? 0);
  readonly overdue = computed(() => {
    const d = this.period()?.confirmDeadline;
    return !!d && new Date(d).getTime() < Date.now();
  });
  readonly lockWarnings = computed(() => {
    const p = this.period();
    if (!p) return [];
    return [
      p.disputedCount ? `${p.disputedCount} người báo sai lệch chưa được trả lời.` : '',
      p.pendingRequestCount ? `${p.pendingRequestCount} đơn chấm công trong tháng chưa duyệt, chốt xong sẽ không duyệt được nữa.` : '',
      p.status === 'Open' ? 'Chưa mở đối soát, nhân viên chưa được kiểm tra công.' : p.pendingCount ? `${p.pendingCount} người chưa trả lời.` : '',
      this.monthNotEnded() ? 'Tháng này chưa kết thúc. Chốt bây giờ thì những ngày còn lại không chấm công được.' : ''
    ].filter(Boolean);
  });
  deadline = '';
  text = '';

  ngOnChanges(): void {
    this.period.set(null);
    this.load();
  }

  load(): void {
    const { year, month } = this;
    this.service.get(year, month).subscribe({
      next: (res) => {
        if (res.success && year === this.year && month === this.month) this.period.set(res.data);
      },
      error: (err) => this.toast.show('Lỗi', err?.error?.message || 'Không tải được trạng thái chốt công.', 'danger')
    });
  }

  label(): string {
    return `tháng ${String(this.month).padStart(2, '0')}/${this.year}`;
  }

  percent(count: number): number {
    return (count / Math.max(1, this.period()?.totalActiveEmployees ?? 1)) * 100;
  }

  isFuture(): boolean {
    return new Date(this.year, this.month - 1, 1) > new Date();
  }

  private monthNotEnded(): boolean {
    return new Date(this.year, this.month, 1) > new Date();
  }

  show(dialog: Dialog): void {
    this.text = '';
    const d = new Date();
    d.setDate(d.getDate() + 2);
    this.deadline = d.toLocaleDateString('sv-SE');
    this.dialog.set(dialog);
  }

  openList(): void {
    this.replyTo.set(null);
    this.show('list');
    this.loadRows();
  }

  private loadRows(): void {
    this.service.confirmations(this.year, this.month).subscribe((res) => this.rows.set(res.data ?? []));
  }

  locate(c: AttendanceConfirmationItem): void {
    this.dialog.set(null);
    this.locateEmployee.emit(c.employeeCode);
  }

  submitOpen(): void {
    this.run(this.service.open(this.year, this.month, new Date(`${this.deadline}T17:30:00`).toISOString()));
  }

  submitLock(): void {
    this.run(this.service.lock(this.year, this.month, (this.period()?.disputedCount ?? 0) > 0));
  }

  submitUnlock(): void {
    this.run(this.service.unlock(this.year, this.month, this.text.trim()));
  }

  submitReply(employeeId: number): void {
    this.run(this.service.resolve(this.year, this.month, employeeId, this.text.trim()), true);
  }

  private run(call: Observable<ApiResponse<AttendancePeriodSummary>>, keepOpen = false): void {
    this.busy.set(true);
    call.subscribe({
      next: (res) => {
        this.busy.set(false);
        this.period.set(res.data);
        this.replyTo.set(null);
        if (keepOpen) this.loadRows();
        else this.dialog.set(null);
        this.toast.show('Thành công', res.message, 'success');
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.show('Chưa thực hiện được', err?.error?.message || 'Vui lòng thử lại.', 'danger');
      }
    });
  }
}
