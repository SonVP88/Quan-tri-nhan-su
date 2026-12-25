import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApprovalDelegation, ApproverCandidateItem } from '../../core/models/approval.model';
import { ApprovalService } from '../../core/services/approval.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { EmployeePickerComponent, PickerOption } from '../../shared/components/employee-picker/employee-picker.component';
import { LarkBadgeComponent, LarkButtonComponent, LarkModalComponent } from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';

/** Ủy quyền người khác duyệt đơn thay trong một khoảng ngày. */
@Component({
  selector: 'app-approval-delegation',
  standalone: true,
  imports: [FormsModule, VnDatePipe, EmployeePickerComponent, LarkBadgeComponent, LarkButtonComponent, LarkModalComponent],
  template: `
    <lark-modal [open]="open" title="Ủy quyền duyệt đơn" maxWidth="600px" (closed)="closed.emit()">
      <div class="space-y-4 text-[13px]" data-testid="delegation">
        <p class="text-lark-subtext">
          Đơn gửi đến bạn trong khoảng ngày này sẽ chuyển thẳng cho người nhận. Đơn đang chờ bạn từ trước không tự chuyển.
        </p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="sm:col-span-2">
            <label class="block font-medium mb-1">Người duyệt thay *</label>
            <app-employee-picker [options]="people()" [(ngModel)]="toUserId" />
          </div>
          <div>
            <label class="block font-medium mb-1">Từ ngày *</label>
            <input type="date" [(ngModel)]="startDate" [min]="today" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Đến hết ngày *</label>
            <input type="date" [(ngModel)]="endDate" [min]="startDate" class="w-full px-3 border border-lark-border" />
          </div>
        </div>
        @if (error()) { <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger">{{ error() }}</div> }
        <div class="flex justify-end">
          <lark-button [loading]="saving()" [disabled]="!toUserId || !startDate || !endDate" (click)="submit()">Tạo ủy quyền</lark-button>
        </div>

        <div class="border-t border-lark-border pt-3">
          <div class="font-semibold text-lark-text mb-2">Danh sách ủy quyền</div>
          @for (d of list(); track d.id) {
            <div class="flex items-center justify-between gap-3 py-2 border-b border-lark-border last:border-0">
              <div class="min-w-0">
                <div class="text-lark-text">{{ d.fromUserId === myId() ? 'Bạn' : d.fromUserName }} → {{ d.toUserId === myId() ? 'Bạn' : d.toUserName }}</div>
                <div class="text-[12px] text-lark-muted">{{ d.startDate | vnDate }} đến {{ d.endDate | vnDate }}</div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <lark-badge [variant]="state(d).variant">{{ state(d).label }}</lark-badge>
                @if (d.fromUserId === myId() && d.endDate >= today) {
                  <button type="button" (click)="cancel(d)" class="px-2 py-1 text-lark-danger hover:underline">Hủy ủy quyền</button>
                }
              </div>
            </div>
          } @empty {
            <div class="text-lark-muted">Chưa có ủy quyền nào.</div>
          }
        </div>
      </div>
    </lark-modal>
  `
})
export class ApprovalDelegationComponent {
  private readonly service = inject(ApprovalService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  open = false;
  @Input('open') set openInput(v: boolean) {
    this.open = v;
    if (v) this.load();
  }
  @Output() closed = new EventEmitter<void>();

  readonly today = new Date().toLocaleDateString('sv-SE');
  readonly list = signal<ApprovalDelegation[]>([]);
  readonly candidates = signal<ApproverCandidateItem[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly myId = computed(() => this.auth.currentUser()?.userId ?? 0);
  readonly people = computed<PickerOption[]>(() =>
    this.candidates().filter((c) => c.userId !== this.myId()).map((c) => ({ id: c.userId, label: c.fullName, sub: c.departmentName })));

  toUserId: number | null = null;
  startDate = this.today;
  endDate = this.today;

  state(d: ApprovalDelegation): { label: string; variant: 'success' | 'warning' | 'neutral' } {
    if (d.endDate < this.today) return { label: 'Đã kết thúc', variant: 'neutral' };
    return d.startDate > this.today ? { label: 'Sắp tới', variant: 'warning' } : { label: 'Đang áp dụng', variant: 'success' };
  }

  submit(): void {
    if (!this.toUserId || !this.startDate || !this.endDate || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.service.createDelegation({ toUserId: this.toUserId, startDate: this.startDate, endDate: this.endDate }).subscribe({
      next: () => {
        this.saving.set(false);
        this.toUserId = null;
        this.toast.show('Đã ủy quyền', 'Người nhận sẽ duyệt thay bạn trong khoảng ngày đã chọn.', 'success');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message || 'Không thể tạo ủy quyền.');
      }
    });
  }

  cancel(d: ApprovalDelegation): void {
    this.service.deleteDelegation(d.id).subscribe({
      next: (res) => { this.toast.show('Đã hủy', res.message, 'success'); this.load(); },
      error: (err) => this.error.set(err?.error?.message || 'Không thể hủy ủy quyền.')
    });
  }

  private load(): void {
    this.error.set('');
    this.service.getDelegations().subscribe({
      next: (res) => this.list.set(res.data ?? []),
      error: (err) => this.error.set(err?.error?.message || 'Không tải được danh sách ủy quyền.')
    });
    if (this.candidates().length === 0) {
      this.service.getApproverCandidates().subscribe({
        next: (res) => this.candidates.set(res.data ?? []),
        error: (err) => this.error.set(err?.error?.message || 'Không tải được danh sách nhân viên.')
      });
    }
  }
}
