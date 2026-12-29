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
import type { ApprovalsComponent } from './approvals.component';
import { settlementOf } from './approvals.shared';

/** Phê duyệt: các hộp thoại xác nhận. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-approval-dialogs',
  standalone: true,
  imports: [
    EmployeePickerComponent,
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
          <app-employee-picker [options]="candidateOptions()" [(ngModel)]="host.handoverFromEmployeeId" />
        </div>
        <div>
          <label class="block text-[12px] font-medium text-lark-subtext mb-1">Sang nhân viên</label>
          <app-employee-picker [options]="candidateOptions()" [(ngModel)]="host.handoverToEmployeeId" />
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
        @if (host.stepActionMode() === 'remove') {
          <div>
            <label class="block text-[12px] font-medium text-lark-subtext mb-1">Chọn bước duyệt cần bỏ</label>
            <select
              [(ngModel)]="host.stepActionRemoveStepId"
              class="w-full h-[36px] px-2.5 text-[13px] rounded-[6px] border border-lark-border bg-white"
            >
              <option [ngValue]="null">Chọn bước duyệt</option>
              @for (step of removableSteps(); track step.id) {
                <option [ngValue]="step.id">Bước {{ step.stepOrder }} · {{ step.approverName }} ({{ step.status | statusTranslate }})</option>
              }
            </select>
          </div>
        } @else {
          <div>
            <label class="block text-[12px] font-medium text-lark-subtext mb-1">Chọn nhân viên</label>
            <app-employee-picker [options]="candidateOptions()" [(ngModel)]="host.stepActionTargetEmployeeId" />
          </div>
        }
        <div>
          <label class="block text-[12px] font-medium text-lark-subtext mb-1">Ghi chú</label>
          <input
            type="text"
            [(ngModel)]="host.stepActionComment"
            placeholder="Nhập ghi chú (không bắt buộc)..."
            class="w-full h-[36px] px-3 text-[13px] rounded-[6px] border border-lark-border bg-white"
          />
        </div>
        @if (host.stepActionError()) {
          <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ host.stepActionError() }}</div>
        }
        <div class="flex justify-end gap-2 pt-2">
          <lark-button variant="secondary" (click)="closeStepAction()">Hủy</lark-button>
          <lark-button variant="primary" [loading]="stepActionLoading()" (click)="submitStepAction()">Xác nhận</lark-button>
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

    <app-confirm-modal
      [open]="host.showRejectConfirm()"
      title="Xác nhận từ chối đơn"
      message="Bạn có chắc chắn muốn từ chối yêu cầu này? Người gửi sẽ nhận được thông báo kèm ghi chú của bạn."
      confirmLabel="Từ chối đơn"
      [danger]="true"
      (confirmed)="handleReject()"
      (cancelled)="host.showRejectConfirm.set(false)"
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
  readonly stepActionTitle = computed(() => {
    switch (this.host.stepActionMode()) {
      case 'transfer': return 'Chuyển người duyệt bước hiện tại';
      case 'add': return 'Thêm người duyệt vào quy trình';
      case 'remove': return 'Bỏ người duyệt khỏi quy trình';
      default: return '';
    }
  });
  readonly removableSteps = computed(() =>
    (this.host.selectedRequest()?.steps ?? []).filter((s) => s.status === 'Pending' || s.status === 'Waiting'));
  readonly candidateOptions = computed(() =>
    this.host.approverCandidates().map((c) => ({ id: c.employeeId, label: c.fullName, sub: c.departmentName })));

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

  handleReject(): void {
    const req = this.host.selectedRequest();
    if (!req) return;
    this.host.showRejectConfirm.set(false);
    this.host.acting.set(true);
    this.approvalService.reject(req.id, this.host.actionComment).subscribe({
      next: (res) => {
        this.host.acting.set(false);
        if (res.success) {
          this.host.selectedRequest.set(res.data);
          this.toastService.show('Đã từ chối', res.message, 'warning');
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.host.acting.set(false);
        this.host.drawerError.set(err?.error?.message || 'Không thể từ chối.');
      }
    });
  }

  closeStepAction(): void {
    this.host.stepActionMode.set(null);
    this.host.stepActionError.set(null);
  }

  submitStepAction(): void {
    const req = this.host.selectedRequest();
    const mode = this.host.stepActionMode();
    if (!req || !mode) return;
    if (mode !== 'remove' && !this.host.stepActionTargetEmployeeId) {
      this.host.stepActionError.set('Vui lòng chọn nhân viên.');
      return;
    }
    if (mode === 'remove' && !this.host.stepActionRemoveStepId) {
      this.host.stepActionError.set('Vui lòng chọn bước duyệt cần bỏ.');
      return;
    }

    this.stepActionLoading.set(true);
    this.host.stepActionError.set(null);
    const activeStep = req.steps.find((s) => s.status === 'Pending');
    const request$ = mode === 'transfer'
      ? this.approvalService.transferStep(req.id, this.host.stepActionTargetEmployeeId!, this.host.stepActionComment)
      : mode === 'add'
        ? this.approvalService.addApprover(req.id, this.host.stepActionTargetEmployeeId!, activeStep?.stepOrder, undefined, this.host.stepActionComment)
        : this.approvalService.removeApprover(req.id, this.host.stepActionRemoveStepId!, this.host.stepActionComment);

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
        this.host.stepActionError.set(err?.error?.message || 'Không thể cập nhật người duyệt.');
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
