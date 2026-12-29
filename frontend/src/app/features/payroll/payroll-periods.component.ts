import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Calculator, CheckCircle2, Eye, LucideAngularModule, LucideIconData, Plus, Send, SendHorizonal } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { PayrollService } from '../../core/services/payroll.service';
import { TaxPolicyService } from '../../core/services/tax-policy.service';
import { ToastService } from '../../core/services/toast.service';
import { PayrollPeriodItem } from '../../core/models/payroll.model';
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkEmptyStateComponent,
  LarkModalComponent,
  LarkSkeletonComponent,
  LarkPageHeaderComponent
} from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { ConfirmService } from '../../core/services/confirm.service';

@Component({
  selector: 'app-payroll-periods',
  standalone: true,
  imports: [
    LarkPageHeaderComponent,
    VnDatePipe,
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
      <lark-page-header heading="Quản lý kỳ lương" description="Lương và phúc lợi lập bảng → Giám đốc duyệt → Kế toán chi trả và phát hành phiếu lương">
      @if (canManagePayroll()) {
        <lark-button variant="primary" (click)="openCreateModal()">
          <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
          Tạo kỳ lương mới
        </lark-button>
      }
      </lark-page-header>

      <!-- Filters -->
      @if (periods().length > 0) {
        <div class="flex flex-wrap items-center gap-2" data-testid="period-filters">
          <select [ngModel]="yearFilter()" (ngModelChange)="yearFilter.set($event)" aria-label="Lọc theo năm" class="px-3 border border-lark-border">
            <option [ngValue]="null">Tất cả các năm</option>
            @for (y of years(); track y) {
              <option [ngValue]="y">Năm {{ y }}</option>
            }
          </select>
          <select [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event)" aria-label="Lọc theo trạng thái" class="px-3 border border-lark-border">
            <option value="">Tất cả trạng thái</option>
            @for (s of statuses(); track s) {
              <option [value]="s">{{ s }}</option>
            }
          </select>
          <span class="text-[13px] text-lark-muted">{{ visiblePeriods().length }}/{{ periods().length }} kỳ</span>
        </div>
      }

      <!-- Periods Table -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        @if (loading()) {
          <lark-skeleton [rows]="4"></lark-skeleton>
        } @else if (periods().length === 0) {
          <lark-empty-state
            title="Chưa có kỳ lương nào"
            description="Tạo kỳ lương tháng mới để bắt đầu tổng hợp công và tính lương."
            [actionLabel]="canManagePayroll() ? 'Tạo kỳ lương mới' : ''"
            (actionClick)="openCreateModal()"
          ></lark-empty-state>
        } @else if (visiblePeriods().length === 0) {
          <lark-empty-state
            title="Không có kỳ lương phù hợp"
            description="Thử đổi năm hoặc trạng thái ở bộ lọc phía trên."
          ></lark-empty-state>
        } @else {
          <div class="overflow-x-auto">
            <table class="card-table w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th class="py-3 px-4">Kỳ lương</th>
                  <th class="py-3 px-4">Thời gian</th>
                  <th class="py-3 px-4 text-right">Công chuẩn</th>
                  <th class="py-3 px-4 text-right">Số nhân viên</th>
                  <th class="py-3 px-4 text-right">Tổng quỹ lương</th>
                  <th class="py-3 px-4">Trạng thái</th>
                  <th class="py-3 px-4 text-right">Quy trình xử lý</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (p of visiblePeriods(); track p.id) {
                  <tr class="h-[56px] hover:bg-[#F7F8FA] transition-colors" [ngClass]="isCurrent(p) ? 'bg-lark-light/40' : ''">
                    <td class="card-title py-2.5 px-4">
                      <a [routerLink]="['/payroll/periods', p.id]" class="font-semibold text-lark-primary hover:underline">
                        Tháng {{ p.month }}/{{ p.year }}
                      </a>
                      @if (isCurrent(p)) {
                        <span class="ml-1.5 text-[12px] font-medium text-lark-primary">Kỳ hiện tại</span>
                      }
                      <div class="text-[12px] text-lark-muted">{{ p.periodCode }}</div>
                      @if (p.openFeedbackCount) {
                        <a [routerLink]="['/payroll/periods', p.id]" class="text-[12px] font-medium text-lark-danger hover:underline">{{ p.openFeedbackCount }} thắc mắc chờ xử lý</a>
                      }
                    </td>
                    <td data-label="Thời gian" class="py-2.5 px-4 text-lark-subtext">{{ p.startDate | vnDate }} → {{ p.endDate | vnDate }}</td>
                    <td data-label="Công chuẩn" class="py-2.5 px-4 text-right tabular-nums">{{ p.standardWorkDays }}</td>
                    <td data-label="Số nhân viên" class="py-2.5 px-4 text-right tabular-nums font-medium">{{ p.payslipCount }}</td>
                    <td data-label="Tổng quỹ lương" class="py-2.5 px-4 text-right tabular-nums font-semibold text-lark-text">
                      {{ p.totalNetSalary | number:'1.0-0' }} ₫
                    </td>
                    <td data-label="Trạng thái" class="py-2.5 px-4">
                      <lark-badge [variant]="statusVariant(p.status)">{{ statusLabel(p.status) }}</lark-badge>
                    </td>
                    <td class="card-full py-2.5 px-4 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        @if (canManagePayroll() && p.status === 'Calculated') {
                          <button
                            type="button"
                            (click)="calculate(p.id)"
                            class="w-[32px] h-[32px] rounded-[6px] text-lark-subtext hover:bg-lark-rowHover hover:text-lark-primary inline-flex items-center justify-center transition-colors"
                            title="Tính lại"
                            [attr.aria-label]="'Tính lại kỳ ' + p.month + '/' + p.year"
                          >
                            <lucide-icon [img]="CalcIcon" class="w-4 h-4"></lucide-icon>
                          </button>
                        }
                        @if (mainAction(p); as a) {
                          <button
                            type="button"
                            (click)="runAction(a.kind, p)"
                            [ngClass]="isDue(p) ? 'bg-lark-primary text-white hover:bg-lark-hover' : 'border border-lark-border text-lark-text hover:bg-lark-rowHover'"
                            class="h-[32px] px-3 rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <lucide-icon [img]="a.icon" class="w-3.5 h-3.5"></lucide-icon>
                            {{ a.label }}
                          </button>
                        } @else {
                          <a
                            [routerLink]="['/payroll/periods', p.id]"
                            class="h-[32px] px-3 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[13px] font-medium text-lark-text inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <lucide-icon [img]="EyeIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Xem bảng lương
                          </a>
                        }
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
              <option value="Monthly">Lương tháng</option>
              <option value="Bonus">Kỳ thưởng / Tháng 13</option>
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

      <!-- Confirm Paid Modal -->
      <app-confirm-modal
        [open]="confirmPublishId() !== null"
        title="Xác nhận đã chi trả lương?"
        message="Kỳ lương sẽ chuyển sang Đã chi trả, phiếu lương được phát hành và nhân viên có thể xem phiếu lương."
        confirmLabel="Xác nhận đã chi trả"
        (confirmed)="confirmPublish()"
        (cancelled)="confirmPublishId.set(null)"
      ></app-confirm-modal>
    </div>
  `
})
export class PayrollPeriodsComponent implements OnInit {
  private readonly payrollService = inject(PayrollService);
  private readonly taxPolicyService = inject(TaxPolicyService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);
  private readonly confirmService = inject(ConfirmService);

  readonly PlusIcon = Plus;
  readonly CalcIcon = Calculator;
  readonly SendIcon = Send;
  readonly SubmitIcon = SendHorizonal;
  readonly ApproveIcon = CheckCircle2;
  readonly EyeIcon = Eye;

  readonly canManagePayroll = computed(() => this.authService.hasPermission('payroll.manage'));
  readonly canPayPayroll = computed(() => this.authService.hasPermission('payroll.pay'));
  readonly canApprovePayroll = computed(() => this.authService.hasPermission('payroll.approve'));

  readonly periods = signal<PayrollPeriodItem[]>([]);
  readonly loading = signal(true);
  readonly showCreateModal = signal(false);
  readonly confirmPublishId = signal<number | null>(null);

  private readonly today = new Date();
  readonly yearFilter = signal<number | null>(null);
  readonly statusFilter = signal('');
  readonly years = computed(() => [...new Set(this.periods().map((p) => p.year))].sort((a, b) => b - a));
  readonly statuses = computed(() => [...new Set(this.periods().map((p) => this.statusLabel(p.status)))]);
  /** Kỳ hiện tại đứng đầu, sau đó từ mới đến cũ. */
  readonly visiblePeriods = computed(() =>
    this.periods()
      .filter((p) => (this.yearFilter() === null || p.year === this.yearFilter()) &&
        (!this.statusFilter() || this.statusLabel(p.status) === this.statusFilter()))
      .sort((a, b) => Number(this.isCurrent(b)) - Number(this.isCurrent(a)) || b.year - a.year || b.month - a.month)
  );

  newMonth = new Date().getMonth() + 1;
  newYear = new Date().getFullYear();
  newStandardDays = 22;
  newPeriodType: 'Monthly' | 'Bonus' = 'Monthly';

  ngOnInit(): void {
    this.loadPeriods();
  }

  openCreateModal(): void {
    if (!this.canManagePayroll()) return;
    this.showCreateModal.set(true);
  }

  loadPeriods(): void {
    this.loading.set(true);
    this.payrollService.getPeriods().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) {
          const firstLoad = this.periods().length === 0;
          this.periods.set(res.data);
          const year = this.today.getFullYear();
          if (firstLoad && res.data.some((p) => p.year === year)) this.yearFilter.set(year);
        }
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
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tính lương.', 'danger')
    });
  }

  isCurrent(p: PayrollPeriodItem): boolean {
    return p.year === this.today.getFullYear() && p.month === this.today.getMonth() + 1;
  }

  /** Nút chỉ tô đậm khi kỳ đã đến hạn xử lý, tránh bấm nhầm kỳ tương lai. */
  isDue(p: PayrollPeriodItem): boolean {
    return p.year * 12 + p.month <= this.today.getFullYear() * 12 + this.today.getMonth() + 1;
  }

  mainAction(p: PayrollPeriodItem): { kind: 'calculate' | 'submit' | 'approve' | 'publish'; label: string; icon: LucideIconData } | null {
    if (this.canManagePayroll()) {
      if (p.status === 'Draft' || (p.status === 'Calculated' && p.payslipCount === 0)) {
        return { kind: 'calculate', label: 'Tính lương', icon: this.CalcIcon };
      }
      if (p.status === 'Calculated') return { kind: 'submit', label: 'Trình duyệt', icon: this.SubmitIcon };
    }
    if (this.canPayPayroll() && (p.status === 'Approved' || p.status === 'Locked')) {
      return { kind: 'publish', label: 'Xác nhận đã chi trả', icon: this.SendIcon };
    }
    if (this.canApprovePayroll() && p.status === 'PendingApproval') {
      return { kind: 'approve', label: 'Phê duyệt', icon: this.ApproveIcon };
    }
    return null;
  }

  async runAction(kind: 'calculate' | 'submit' | 'approve' | 'publish', p: PayrollPeriodItem): Promise<void> {
    if (kind === 'calculate') return this.calculate(p.id);
    if (kind === 'publish') return this.confirmPublishId.set(p.id);
    const name = `kỳ lương tháng ${p.month}/${p.year}`;
    const total = `${p.payslipCount} nhân viên, tổng thực lĩnh ${p.totalNetSalary.toLocaleString('vi-VN')} ₫`;
    const ok = await this.confirmService.ask(
      kind === 'submit'
        ? { title: `Trình duyệt ${name}?`, message: `${total}. Sau khi trình, bảng lương chờ Giám đốc phê duyệt.`, confirmLabel: 'Trình duyệt' }
        : { title: `Phê duyệt ${name}?`, message: `${total}.`, confirmLabel: 'Phê duyệt' }
    );
    if (!ok) return;
    if (kind === 'submit') this.submitForApproval(p.id);
    else this.approvePeriod(p.id);
  }

  submitForApproval(periodId: number): void {
    this.taxPolicyService.preFlightCheck(periodId).subscribe({
      next: (res) => {
        const check = res.data;
        if (!check?.canSubmit) {
          this.toastService.show(
            'Chưa thể trình duyệt',
            check?.blockingErrors?.[0] || 'Còn lỗi cần xử lý trước khi trình duyệt bảng lương.',
            'warning'
          );
          return;
        }
        this.payrollService.submitPeriod(periodId).subscribe({
          next: (submitRes) => {
            if (submitRes.success) {
              this.toastService.show('Đã trình duyệt', submitRes.message, 'info');
              this.loadPeriods();
            }
          },
          error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể trình duyệt bảng lương.', 'danger')
        });
      },
      error: (err) => {
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể kiểm tra dữ liệu trước khi trình duyệt.', 'danger');
      }
    });
  }

  approvePeriod(periodId: number): void {
    this.payrollService.approvePeriod(periodId).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã phê duyệt', res.message, 'success');
          this.loadPeriods();
        }
      },
      error: (err) => this.toastService.show('Không thể phê duyệt', err?.error?.message || 'Chỉ Giám đốc mới có thể phê duyệt kỳ lương.', 'danger')
    });
  }

  confirmPublish(): void {
    const periodId = this.confirmPublishId();
    if (!periodId) return;
    this.confirmPublishId.set(null);
    this.payrollService.publishPeriod(periodId).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã xác nhận chi trả', res.message, 'success');
          this.loadPeriods();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể xác nhận chi trả.', 'danger')
    });
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'Draft':
      case 'Open': return 'Nháp';
      case 'Calculated':
      case 'Processing': return 'Đã tính';
      case 'PendingApproval': return 'Chờ Giám đốc duyệt';
      case 'Approved': return 'Đã duyệt';
      case 'Closed':
      case 'Locked': return 'Đã khóa';
      case 'Paid': return 'Đã chi trả';
      case 'TaxFiled': return 'Đã chốt thuế';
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
