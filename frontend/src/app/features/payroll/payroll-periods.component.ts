import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Calculator, CheckCircle2, Eye, Lock, LucideAngularModule, Plus, Send, SendHorizonal } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { PayrollService } from '../../core/services/payroll.service';
import { ToastService } from '../../core/services/toast.service';
import { PayrollPeriodItem } from '../../core/models/payroll.model';
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkEmptyStateComponent,
  LarkModalComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';

@Component({
  selector: 'app-payroll-periods',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    ConfirmModalComponent,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkModalComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-5">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Quản lý Kỳ lương (Payroll Periods)</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Khởi tạo kỳ lương hàng tháng, chạy tính lương tự động, chốt khóa kỳ và phát hành phiếu lương
          </p>
        </div>
        @if (canManagePayroll()) {
          <lark-button variant="primary" (click)="showCreateModal.set(true)">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Tạo kỳ lương mới
          </lark-button>
        }
      </div>

      <!-- Periods Table -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        @if (loading()) {
          <lark-skeleton [rows]="4"></lark-skeleton>
        } @else if (periods().length === 0) {
          <lark-empty-state
            title="Chưa có kỳ lương nào"
            description="Tạo kỳ lương tháng mới để bắt đầu tổng hợp công và tính lương."
            actionLabel="Tạo kỳ lương mới"
            (actionClick)="showCreateModal.set(true)"
          ></lark-empty-state>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th class="py-3 px-4">Kỳ lương</th>
                  <th class="py-3 px-4">Thời gian</th>
                  <th class="py-3 px-4 text-right">Công chuẩn</th>
                  <th class="py-3 px-4 text-right">Số nhân viên</th>
                  <th class="py-3 px-4 text-right">Tổng quỹ lương (Net)</th>
                  <th class="py-3 px-4">Trạng thái</th>
                  <th class="py-3 px-4 text-right">Quy trình xử lý</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (p of periods(); track p.id) {
                  <tr class="h-[56px] hover:bg-[#F7F8FA] transition-colors">
                    <td class="py-2.5 px-4">
                      <a [routerLink]="['/payroll/periods', p.id]" class="font-semibold text-lark-primary hover:underline">
                        Tháng {{ p.month }}/{{ p.year }}
                      </a>
                      <div class="text-[11.5px] text-lark-muted">{{ p.periodCode }}</div>
                    </td>
                    <td class="py-2.5 px-4 text-lark-subtext">{{ p.startDate }} → {{ p.endDate }}</td>
                    <td class="py-2.5 px-4 text-right tabular-nums">{{ p.standardWorkDays }}</td>
                    <td class="py-2.5 px-4 text-right tabular-nums font-medium">{{ p.payslipCount }}</td>
                    <td class="py-2.5 px-4 text-right tabular-nums font-semibold text-lark-text">
                      {{ p.totalNetSalary | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2.5 px-4">
                      <lark-badge [variant]="statusVariant(p.status)">{{ statusLabel(p.status) }}</lark-badge>
                    </td>
                    <td class="py-2.5 px-4 text-right">
                      <div class="inline-flex items-center gap-2">
                        @if (canManagePayroll() && (p.status === 'Draft' || p.status === 'Calculated')) {
                          <button
                            type="button"
                            (click)="calculate(p.id)"
                            class="h-[30px] px-2.5 rounded-[6px] bg-lark-light text-lark-primary hover:bg-lark-primary hover:text-white text-[12px] font-medium inline-flex items-center gap-1 transition-colors"
                          >
                            <lucide-icon [img]="CalcIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Tính lương
                          </button>
                        }
                        @if (canManagePayroll() && p.status === 'Calculated' && p.payslipCount > 0) {
                          <button
                            type="button"
                            (click)="submitForApproval(p.id)"
                            class="h-[30px] px-2.5 rounded-[6px] bg-lark-primary text-white hover:bg-lark-hover text-[12px] font-medium inline-flex items-center gap-1"
                          >
                            <lucide-icon [img]="SubmitIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Trình duyệt
                          </button>
                        }
                        @if (canApprovePayroll() && p.status === 'PendingApproval') {
                          <button
                            type="button"
                            (click)="approvePeriod(p.id)"
                            class="h-[30px] px-2.5 rounded-[6px] bg-[#00B42A] text-white hover:opacity-90 text-[12px] font-medium inline-flex items-center gap-1"
                          >
                            <lucide-icon [img]="ApproveIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Phê duyệt
                          </button>
                        }
                        @if (canManagePayroll() && p.status === 'Approved') {
                          <button
                            type="button"
                            (click)="confirmLockId.set(p.id)"
                            class="h-[30px] px-2.5 rounded-[6px] border border-lark-warning text-lark-warning hover:bg-lark-warningBg/40 text-[12px] font-medium inline-flex items-center gap-1"
                          >
                            <lucide-icon [img]="LockIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Chốt &amp; Khóa kỳ
                          </button>
                        }
                        @if (canManagePayroll() && (p.status === 'Approved' || p.status === 'Locked')) {
                          <button
                            type="button"
                            (click)="publish(p.id)"
                            class="h-[30px] px-2.5 rounded-[6px] bg-lark-success text-white hover:opacity-90 text-[12px] font-medium inline-flex items-center gap-1"
                          >
                            <lucide-icon [img]="SendIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Phát hành phiếu lương
                          </button>
                        }
                        <a
                          [routerLink]="['/payroll/periods', p.id]"
                          class="h-[30px] px-2.5 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[12px] font-medium text-lark-text inline-flex items-center gap-1"
                        >
                          <lucide-icon [img]="EyeIcon" class="w-3.5 h-3.5"></lucide-icon>
                          Bảng lương
                        </a>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <!-- Create Period Modal -->
      <lark-modal
        [open]="showCreateModal()"
        title="Tạo kỳ lương mới"
        maxWidth="400px"
        (closed)="showCreateModal.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Tháng *</label>
              <input type="number" [(ngModel)]="newMonth" min="1" max="12" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Năm *</label>
              <input type="number" [(ngModel)]="newYear" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <div>
            <label class="block font-medium mb-1">Loại kỳ lương</label>
            <select [(ngModel)]="newPeriodType" class="w-full px-3 border border-lark-border">
              <option value="Monthly">Lương tháng (Monthly)</option>
              <option value="Bonus">Kỳ thưởng / Tháng 13 (Bonus)</option>
            </select>
          </div>
          <div>
            <label class="block font-medium mb-1">Số ngày công chuẩn</label>
            <input type="number" [(ngModel)]="newStandardDays" class="w-full px-3 border border-lark-border" />
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <lark-button variant="secondary" (click)="showCreateModal.set(false)">Hủy</lark-button>
            <lark-button variant="primary" (click)="createPeriod()">Tạo kỳ lương</lark-button>
          </div>
        </div>
      </lark-modal>

      <!-- Confirm Lock Modal -->
      <app-confirm-modal
        [open]="confirmLockId() !== null"
        title="Chốt &amp; Khóa kỳ lương?"
        message="Sau khi khóa, dữ liệu công và lương trong kỳ này chỉ được xem, không thể chỉnh sửa."
        confirmLabel="Xác nhận khóa"
        (confirmed)="lockPeriod()"
        (cancelled)="confirmLockId.set(null)"
      ></app-confirm-modal>
    </div>
  `
})
export class PayrollPeriodsComponent implements OnInit {
  private readonly payrollService = inject(PayrollService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);

  readonly PlusIcon = Plus;
  readonly CalcIcon = Calculator;
  readonly LockIcon = Lock;
  readonly SendIcon = Send;
  readonly SubmitIcon = SendHorizonal;
  readonly ApproveIcon = CheckCircle2;
  readonly EyeIcon = Eye;

  readonly canManagePayroll = computed(() => this.authService.hasPermission('payroll.manage'));
  readonly canApprovePayroll = computed(() => this.authService.hasPermission('payroll.approve'));

  readonly periods = signal<PayrollPeriodItem[]>([]);
  readonly loading = signal(true);
  readonly showCreateModal = signal(false);
  readonly confirmLockId = signal<number | null>(null);

  newMonth = new Date().getMonth() + 1;
  newYear = new Date().getFullYear();
  newStandardDays = 22;
  newPeriodType: 'Monthly' | 'Bonus' = 'Monthly';

  ngOnInit(): void {
    this.loadPeriods();
  }

  loadPeriods(): void {
    this.loading.set(true);
    this.payrollService.getPeriods().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.periods.set(res.data);
      },
      error: () => this.loading.set(false)
    });
  }

  createPeriod(): void {
    this.payrollService.createPeriod(this.newYear, this.newMonth, this.newStandardDays, this.newPeriodType).subscribe({
      next: (res) => {
        if (res.success) {
          this.showCreateModal.set(false);
          this.toastService.show('Thành công', res.message, 'success');
          this.router.navigate(['/payroll/periods', res.data.id]);
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo kỳ lương.', 'danger')
    });
  }

  calculate(periodId: number): void {
    this.payrollService.calculatePeriod(periodId).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã tính lương', res.message, 'success');
          this.loadPeriods();
        }
      }
    });
  }

  submitForApproval(periodId: number): void {
    this.payrollService.submitPeriod(periodId).subscribe((res) => {
      if (res.success) {
        this.toastService.show('Đã trình duyệt', res.message, 'info');
        this.loadPeriods();
      }
    });
  }

  approvePeriod(periodId: number): void {
    this.payrollService.approvePeriod(periodId).subscribe((res) => {
      if (res.success) {
        this.toastService.show('Đã phê duyệt', res.message, 'success');
        this.loadPeriods();
      }
    });
  }

  lockPeriod(): void {
    const id = this.confirmLockId();
    if (!id) return;
    this.confirmLockId.set(null);
    this.payrollService.lockPeriod(id).subscribe((res) => {
      if (res.success) {
        this.toastService.show('Đã khóa kỳ lương', res.message, 'warning');
        this.loadPeriods();
      }
    });
  }

  publish(periodId: number): void {
    this.payrollService.publishPeriod(periodId).subscribe((res) => {
      if (res.success) {
        this.toastService.show('Đã phát hành', res.message, 'success');
        this.loadPeriods();
      }
    });
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'Draft':
      case 'Open': return 'Nháp';
      case 'Calculated':
      case 'Processing': return 'Đã tính';
      case 'PendingApproval': return 'Chờ duyệt';
      case 'Approved': return 'Đã duyệt';
      case 'Closed':
      case 'Locked': return 'Đã khóa';
      case 'Paid': return 'Đã phát hành';
      default: return status;
    }
  }

  statusVariant(status: string): 'neutral' | 'info' | 'warning' | 'success' {
    switch (status) {
      case 'Calculated':
      case 'Processing': return 'info';
      case 'PendingApproval':
      case 'Closed':
      case 'Locked': return 'warning';
      case 'Approved':
      case 'Paid': return 'success';
      default: return 'neutral';
    }
  }
}
