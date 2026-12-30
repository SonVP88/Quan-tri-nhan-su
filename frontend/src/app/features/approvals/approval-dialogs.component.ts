import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Download, LucideAngularModule } from 'lucide-angular';
import { ApprovalService } from '../../core/services/approval.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';
import { LarkButtonComponent, LarkModalComponent } from '../../shared/lark-ui';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { ApprovalDelegationComponent } from './approval-delegation.component';
import { EmployeePickerComponent } from '../../shared/components/employee-picker/employee-picker.component';
import { PeopleSelectComponent } from '../../shared/components/people-select/people-select.component';
import type { ApprovalsComponent } from './approvals.component';
import { StepActionMode, settlementOf } from './approvals.shared';

/** Phê duyệt: các hộp thoại xác nhận. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-approval-dialogs',
  standalone: true,
  imports: [
    EmployeePickerComponent,
    PeopleSelectComponent,
    ApprovalDelegationComponent,
    StatusTranslatePipe,
    CommonModule,
    FormsModule,
    LucideAngularModule,
    ConfirmModalComponent,
    LarkButtonComponent,
    LarkModalComponent
  ],
  host: { class: 'contents' },
  template: `
    <!-- Mark Paid Modal (for CB / SuperAdmin) -->
    <lark-modal
      [open]="host.showMarkPaidModal()"
      [title]="refund() ? 'Xác nhận đã thu lại tiền' : 'Xác nhận đã chi tiền'"
      (closed)="host.showMarkPaidModal.set(false)"
    >
      <div class="space-y-3.5 text-[13px]">
        <div class="p-3 rounded-[6px] bg-lark-infoBg text-lark-primary text-[13px]">
          {{ refund() ? 'Số tiền nhân viên trả lại' : 'Số tiền thanh toán' }}: <strong>{{ payAmount() | number:'1.0-0' }} ₫</strong>
        </div>
        <div>
          <label class="block font-medium mb-1">{{ refund() ? 'Đính kèm chứng từ thu tiền (nếu có)' : 'Đính kèm ảnh Ủy nhiệm chi (nếu có)' }}</label>
          <input type="file" accept=".jpg,.jpeg,.png,.pdf" (change)="onUncFileSelected($event)" class="text-[13px]" />
          @if (host.markPaidProofUrl()) {
            <div class="text-[12px] text-lark-success mt-1">Đã tải lên: {{ host.markPaidProofUrl() }}</div>
          }
        </div>
        <div>
          <label class="block font-medium mb-1">Mã giao dịch / Ghi chú kế toán</label>
          <input [(ngModel)]="host.markPaidNote" placeholder="VD: FT26349001 - Đã chuyển khoản Techcombank" class="w-full px-3 border border-lark-border" />
        </div>
      </div>
      <div modal-footer class="px-5 py-3 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
        <lark-button variant="secondary" (click)="host.showMarkPaidModal.set(false)">Hủy</lark-button>
        <lark-button variant="primary" [loading]="host.acting()" (click)="submitMarkPaid()">{{ refund() ? 'Xác nhận đã thu' : 'Xác nhận đã chi' }}</lark-button>
      </div>
    </lark-modal>

    <!-- Lightbox / Attachment Preview Modal -->
    <lark-modal
      [open]="!!host.lightboxUrl()"
      [title]="host.lightboxTitle()"
      (closed)="host.lightboxUrl.set(null)"
    >
      <div class="flex flex-col items-center gap-3">
        <img [src]="host.lightboxUrl()!" [alt]="host.lightboxTitle()" class="max-h-[70vh] rounded-[6px] border border-lark-border object-contain" />
        <a [href]="host.lightboxUrl()!" target="_blank" class="text-[13px] font-medium text-lark-primary hover:underline inline-flex items-center gap-1">
          <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
          Mở ảnh gốc trong thẻ mới
        </a>
      </div>
    </lark-modal>

    <!-- Confirm Reject Modal -->
    <lark-modal
      [open]="host.showHandoverModal()"
      title="Bàn giao đơn phê duyệt đang chờ"
      (closed)="host.showHandoverModal.set(false)"
    >
      <div class="space-y-3">
        <p class="text-[13px] text-lark-subtext">
          Chuyển toàn bộ bước duyệt đang chờ của một nhân viên sang người khác (dùng khi nghỉ việc, thay đổi công việc...).
        </p>
        <div>
          <label class="block text-[12px] font-medium text-lark-subtext mb-1">Từ nhân viên</label>
          <app-employee-picker [options]="host.candidateOptions()" [(ngModel)]="host.handoverFromEmployeeId" />
        </div>
        <div>
          <label class="block text-[12px] font-medium text-lark-subtext mb-1">Sang nhân viên</label>
          <app-employee-picker [options]="host.candidateOptions()" [(ngModel)]="host.handoverToEmployeeId" />
        </div>
        @if (host.handoverError()) {
          <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ host.handoverError() }}</div>
        }
        <div class="flex justify-end gap-2 pt-2">
          <lark-button variant="secondary" (click)="host.showHandoverModal.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="handoverLoading()" (click)="submitHandover()">Bàn giao</lark-button>
        </div>
      </div>
    </lark-modal>

    <lark-modal
      [open]="!!host.stepActionMode()"
      [title]="stepActionTitle()"
      (closed)="closeStepAction()"
    >
      <div class="space-y-3">
        @switch (host.stepActionMode()) {
          @case ('transfer') {
            <div>
              <span class="block text-[12px] font-medium text-lark-subtext mb-1">Chuyển cho</span>
              <app-employee-picker [options]="host.candidateOptions()" [(ngModel)]="action.targetId" />
            </div>
          }
          @case ('add') {
            <div>
              <span class="block text-[12px] font-medium text-lark-subtext mb-1">Người duyệt cần thêm</span>
              <app-people-select [options]="host.candidateOptions()" [(ngModel)]="action.people" />
            </div>
            <fieldset class="space-y-1.5">
              <legend class="text-[12px] font-medium text-lark-subtext mb-1">Họ duyệt lúc nào</legend>
              @for (p of positions; track p.key) {
                <label class="flex items-start gap-2 text-[13px] cursor-pointer">
                  <input type="radio" name="add-position" [value]="p.key" [(ngModel)]="action.position" class="mt-0.5" />
                  <span><span class="font-medium text-lark-text">{{ p.label }}</span><span class="block text-[12px] text-lark-subtext">{{ p.hint }}</span></span>
                </label>
              }
            </fieldset>
            @if (action.people.length > 1) {
              <label class="flex items-center gap-2 text-[13px] cursor-pointer">
                <input type="checkbox" [(ngModel)]="action.anyOne" class="rounded border-lark-border" />
                Chỉ cần một trong {{ action.people.length }} người này đồng ý
              </label>
            }
          }
          @case ('remove') {
            <div>
              <label for="remove-step" class="block text-[12px] font-medium text-lark-subtext mb-1">Người duyệt cần bỏ</label>
              <select id="remove-step" [(ngModel)]="action.stepId" class="w-full h-[36px] px-2.5 text-[13px] rounded-[6px] border border-lark-border bg-white">
                <option [ngValue]="null">Chọn người duyệt</option>
                @for (step of removableSteps(); track step.id) {
                  <option [ngValue]="step.id">{{ step.approverName }} ({{ step.status | statusTranslate }})</option>
                }
              </select>
              <p class="mt-1 text-[12px] text-lark-subtext">Chỉ bỏ được người được thêm trong lúc duyệt.</p>
            </div>
          }
          @case ('return') {
            <fieldset class="space-y-1.5">
              <legend class="text-[12px] font-medium text-lark-subtext mb-1">Trả lại cho</legend>
              @for (t of returnTargets(); track t.order) {
                <label class="flex items-start gap-2 text-[13px] cursor-pointer">
                  <input type="radio" name="return-target" [value]="t.order" [(ngModel)]="action.returnTo" class="mt-0.5" />
                  <span><span class="font-medium text-lark-text">{{ t.label }}</span><span class="block text-[12px] text-lark-subtext">{{ t.hint }}</span></span>
                </label>
              }
            </fieldset>
            @if (action.returnTo && canResume()) {
              <label class="flex items-center gap-2 text-[13px] cursor-pointer">
                <input type="checkbox" [(ngModel)]="action.resume" class="rounded border-lark-border" />
                Họ duyệt xong thì quay thẳng về bước của tôi, không duyệt lại các bước ở giữa
              </label>
            }
          }
          @case ('cc') {
            <div>
              <span class="block text-[12px] font-medium text-lark-subtext mb-1">Người nhận bản sao</span>
              <app-people-select [options]="host.candidateOptions()" [(ngModel)]="action.people" />
              <p class="mt-1 text-[12px] text-lark-subtext">Họ xem được đơn và bình luận, không duyệt.</p>
            </div>
          }
        }
        @if (stepActionNote()) { <p class="text-[13px] text-lark-subtext">{{ stepActionNote() }}</p> }
        <div>
          <label for="step-reason" class="block text-[12px] font-medium text-lark-subtext mb-1">{{ host.stepActionMode() === 'cc' ? 'Lời nhắn (không bắt buộc)' : host.stepActionMode() === 'withdraw' ? 'Lý do (không bắt buộc)' : 'Lý do *' }}</label>
          <textarea id="step-reason" rows="2" maxlength="400" [(ngModel)]="action.reason" class="w-full p-2.5 text-[13px] rounded-[6px] border border-lark-border bg-white"></textarea>
        </div>
        @if (host.stepActionError()) {
          <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ host.stepActionError() }}</div>
        }
        <div class="flex justify-end gap-2 pt-2">
          <lark-button variant="secondary" (click)="closeStepAction()">Hủy</lark-button>
          <lark-button [variant]="host.stepActionMode() === 'reject' || host.stepActionMode() === 'revoke' ? 'danger' : 'primary'" [loading]="stepActionLoading()" (click)="submitStepAction()">{{ stepActionConfirm() }}</lark-button>
        </div>
      </div>
    </lark-modal>

    <app-approval-delegation [open]="host.showDelegation()" (closed)="host.showDelegation.set(false)" />

    <app-confirm-modal
      [open]="!!host.batchConfirm()"
      [title]="host.batchConfirm() === 'Reject' ? 'Từ chối nhiều đơn' : 'Duyệt nhiều đơn'"
      [message]="batchMessage()"
      [confirmLabel]="(host.batchConfirm() === 'Reject' ? 'Từ chối ' : 'Duyệt ') + host.selectedBatchIds().length + ' đơn'"
      [danger]="host.batchConfirm() === 'Reject'"
      (confirmed)="handleBatchAction(host.batchConfirm()!)"
      (cancelled)="host.batchConfirm.set(null)"
    ></app-confirm-modal>
  `
})
export class ApprovalDialogsComponent {
  @Input({ required: true }) host!: ApprovalsComponent;

  private readonly approvalService = inject(ApprovalService);
  private readonly toastService = inject(ToastService);
  readonly DownloadIcon = Download;

  readonly stepActionLoading = signal(false);
  readonly handoverLoading = signal(false);
  readonly positions: { key: 'Before' | 'With' | 'After'; label: string; hint: string }[] = [
    { key: 'Before', label: 'Trước tôi', hint: 'Họ duyệt xong, đơn quay lại cho tôi' },
    { key: 'With', label: 'Cùng lúc với tôi', hint: 'Tôi và họ cùng duyệt bước này' },
    { key: 'After', label: 'Sau tôi', hint: 'Tôi duyệt luôn bây giờ, rồi tới lượt họ' }
  ];
  private static readonly texts: Record<StepActionMode, { title: string; confirm: string; note?: string }> = {
    transfer: { title: 'Chuyển người khác duyệt', confirm: 'Chuyển duyệt' },
    add: { title: 'Thêm người duyệt', confirm: 'Thêm người duyệt' },
    remove: { title: 'Bỏ người duyệt đã thêm', confirm: 'Bỏ người duyệt' },
    return: { title: 'Trả lại đơn', confirm: 'Trả lại' },
    cc: { title: 'Gửi thêm bản sao', confirm: 'Gửi bản sao' },
    reject: { title: 'Từ chối đơn', confirm: 'Từ chối đơn', note: 'Đơn sẽ dừng lại. Nếu chỉ cần người gửi bổ sung, hãy dùng "Trả lại".' },
    withdraw: { title: 'Thu hồi đơn', confirm: 'Thu hồi đơn', note: 'Đơn không còn được duyệt nữa. Bạn có thể tạo lại đơn khác.' },
    revoke: { title: 'Xin hủy đơn đã duyệt', confirm: 'Gửi yêu cầu hủy', note: 'Đơn chỉ được hủy khi mọi người đã duyệt đồng ý.' }
  };
  action = this.emptyAction();
  readonly stepActionTitle = computed(() => this.textOf(this.host.stepActionMode()).title);
  readonly stepActionConfirm = computed(() => this.textOf(this.host.stepActionMode()).confirm);
  readonly stepActionNote = computed(() => this.textOf(this.host.stepActionMode()).note);
  readonly removableSteps = computed(() =>
    (this.host.selectedRequest()?.steps ?? []).filter((s) => s.isAdded && (s.status === 'Pending' || s.status === 'Waiting')));

  private readonly currentOrder = computed(() => this.host.selectedRequest()?.steps.find((s) => s.status === 'Pending')?.stepOrder ?? 0);
  /** Người gửi và mọi bước đã qua. */
  readonly returnTargets = computed(() => {
    const req = this.host.selectedRequest();
    if (!req) return [];
    const orders = [...new Set(req.steps.map((s) => s.stepOrder))].filter((o) => o < this.currentOrder()).sort((a, b) => a - b);
    return [
      ...(['FaceCheck', 'ProfileUpdate', 'EMPLOYEE_PROFILE_UPDATE'].includes(req.requestType) ? []
        : [{ order: 0, label: req.requesterName, hint: 'Người gửi sửa rồi gửi lại, duyệt lại từ đầu' }]),
      ...orders.map((order, i) => ({
        order,
        label: req.steps.filter((s) => s.stepOrder === order && s.status !== 'Skipped').map((s) => s.approverName).join(', ') || `Bước ${i + 1}`,
        hint: `Duyệt lại từ bước ${i + 1}`
      }))
    ];
  });

  canResume(): boolean {
    return (this.host.selectedRequest()?.steps ?? []).some((s) => s.stepOrder > this.action.returnTo! && s.stepOrder < this.currentOrder());
  }

  private textOf(mode: StepActionMode | null) { return mode ? ApprovalDialogsComponent.texts[mode] : { title: '', confirm: '' }; }

  private emptyAction() {
    return {
      targetId: null as number | null,
      people: [] as number[],
      position: 'Before' as 'Before' | 'With' | 'After',
      anyOne: false,
      stepId: null as number | null,
      returnTo: null as number | null,
      resume: false,
      reason: ''
    };
  }

  batchMessage(): string {
    const picked = (this.host.center()?.pendingMyApproval ?? []).filter((r) => this.host.selectedBatchIds().includes(r.id));
    const money = picked.reduce((s, r) => s + (r.totalAmount ?? 0), 0);
    const people = new Set(picked.map((r) => r.requesterName)).size;
    return `${picked.length} đơn của ${people} người${money > 0 ? `, tổng ${money.toLocaleString('vi-VN')} ₫` : ''}. Người gửi sẽ nhận được thông báo.`;
  }

  handleBatchAction(action: 'Approve' | 'Reject'): void {
    this.host.batchConfirm.set(null);
    const ids = this.host.selectedBatchIds();
    if (ids.length === 0) return;
    this.host.acting.set(true);
    this.approvalService.batchAction(ids, action, action === 'Approve' ? 'Duyệt hàng loạt' : 'Từ chối hàng loạt').subscribe({
      next: (res) => {
        this.host.acting.set(false);
        if (res.success && res.data) {
          this.host.selectedBatchIds.set([]);
          this.toastService.show(
            'Hoàn tất xử lý hàng loạt',
            [
              `Thành công: ${res.data.successCount}/${res.data.totalRequested} đơn.`,
              ...res.data.results.filter((r) => !r.success).slice(0, 3).map((r) => `${r.requestCode}: ${r.message}`)
            ].join(' '),
            res.data.failedCount > 0 ? 'warning' : 'success'
          );
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.host.acting.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không xử lý được các đơn đã chọn.', 'danger');
      }
    });
  }

  closeStepAction(): void {
    this.action = this.emptyAction();
    this.host.stepActionMode.set(null);
    this.host.stepActionError.set(null);
  }

  private stepActionProblem(mode: StepActionMode): string {
    const a = this.action;
    if (mode === 'transfer' && !a.targetId) return 'Vui lòng chọn người nhận duyệt.';
    if ((mode === 'add' || mode === 'cc') && a.people.length === 0) return 'Vui lòng chọn ít nhất một người.';
    if (mode === 'remove' && !a.stepId) return 'Vui lòng chọn người duyệt cần bỏ.';
    if (mode === 'return' && a.returnTo === null) return 'Vui lòng chọn nơi trả lại đơn.';
    if (mode === 'cc' || mode === 'withdraw') return '';
    const shortest = mode === 'reject' || mode === 'revoke' ? 5 : 1;
    return a.reason.trim().length < shortest ? (shortest > 1 ? 'Vui lòng nhập lý do, ít nhất 5 ký tự.' : 'Vui lòng nhập lý do.') : '';
  }

  submitStepAction(): void {
    const req = this.host.selectedRequest();
    const mode = this.host.stepActionMode();
    if (!req || !mode) return;
    const problem = this.stepActionProblem(mode);
    this.host.stepActionError.set(problem || null);
    if (problem) return;
    const a = this.action;
    this.stepActionLoading.set(true);
    const reason = a.reason.trim();
    const request$ = {
      transfer: () => this.approvalService.transferStep(req.id, a.targetId!, reason),
      add: () => this.approvalService.addApprover(req.id, a.people, a.position, a.anyOne && a.people.length > 1 ? 'Any' : 'All', reason),
      remove: () => this.approvalService.removeApprover(req.id, a.stepId!, reason),
      return: () => this.approvalService.returnStep(req.id, a.returnTo!, reason, a.resume && this.canResume()),
      cc: () => this.approvalService.addCc(req.id, a.people, reason || undefined),
      reject: () => this.approvalService.reject(req.id, reason),
      withdraw: () => this.approvalService.withdraw(req.id, reason),
      revoke: () => this.approvalService.requestRevoke(req.id, reason)
    }[mode]();

    request$.subscribe({
      next: (res) => {
        this.stepActionLoading.set(false);
        if (res.success) {
          this.host.selectedRequest.set(res.data);
          this.closeStepAction();
          this.toastService.show('Thành công', res.message, 'success');
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.stepActionLoading.set(false);
        this.host.stepActionError.set(err?.error?.message || 'Chưa thực hiện được. Vui lòng thử lại.');
      }
    });
  }

  submitHandover(): void {
    if (!this.host.handoverFromEmployeeId || !this.host.handoverToEmployeeId) {
      this.host.handoverError.set('Vui lòng chọn đủ nhân viên bàn giao và nhân viên nhận.');
      return;
    }
    if (this.host.handoverFromEmployeeId === this.host.handoverToEmployeeId) {
      this.host.handoverError.set('Người nhận bàn giao phải khác người bàn giao.');
      return;
    }
    this.handoverLoading.set(true);
    this.host.handoverError.set(null);
    this.approvalService.handoverApprovals(this.host.handoverFromEmployeeId, this.host.handoverToEmployeeId).subscribe({
      next: (res) => {
        this.handoverLoading.set(false);
        if (res.success && res.data) {
          this.host.showHandoverModal.set(false);
          this.toastService.show(
            'Đã bàn giao đơn',
            `Đã chuyển ${res.data.transferredSteps} bước duyệt thuộc ${res.data.affectedRequests} đơn.`,
            'success'
          );
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.handoverLoading.set(false);
        this.host.handoverError.set(err?.error?.message || 'Không thể bàn giao đơn.');
      }
    });
  }

  onUncFileSelected(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.approvalService.uploadAttachment(file).subscribe((res) => {
      if (res.success) {
        this.host.markPaidProofUrl.set(res.data.fileUrl);
      }
    });
  }

  readonly refund = computed(() => (settlementOf(this.host.selectedRequest())?.netAmount ?? 0) < 0);
  /** Đơn hoàn ứng chỉ chi hoặc thu phần chênh lệch với tiền đã tạm ứng. */
  readonly payAmount = computed(() => {
    const req = this.host.selectedRequest();
    return Math.abs(settlementOf(req)?.netAmount ?? req?.totalAmount ?? 0);
  });

  submitMarkPaid(): void {
    const req = this.host.selectedRequest();
    if (!req) return;
    this.host.acting.set(true);
    this.approvalService.markPaid(req.id, this.host.markPaidProofUrl() ?? undefined, this.host.markPaidNote).subscribe({
      next: (res) => {
        this.host.acting.set(false);
        if (res.success) {
          this.host.showMarkPaidModal.set(false);
          this.host.selectedRequest.set(res.data);
          this.toastService.show('Thành công', res.message, 'success');
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.host.acting.set(false);
        this.toastService.show('Chưa thực hiện được', err?.error?.message || 'Vui lòng thử lại.', 'danger');
      }
    });
  }
}
