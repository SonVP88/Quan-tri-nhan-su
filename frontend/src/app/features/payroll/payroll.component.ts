import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Calculator, Download, Lock, LucideAngularModule, Plus, Save, Send, X } from 'lucide-angular';
import { PayrollService } from '../../core/services/payroll.service';
import { PayrollPeriodItem, PayslipItem } from '../../core/models/payroll.model';
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';

@Component({
  selector: 'app-payroll',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, ConfirmModalComponent],
  template: `
    <div class="space-y-5">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-lark-text">Kỳ lương & Tính lương (C&B)</h1>
          <p class="text-xs text-lark-subtext mt-0.5">
            Tính lương tự động theo BHXH/BHYT/BHTN, giảm trừ gia cảnh và biểu thuế TNCN lũy tiến 7 bậc
          </p>
        </div>
        <button
          type="button"
          (click)="showCreateModal.set(true)"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-lark-primary hover:bg-lark-hover text-white text-xs font-medium"
        >
          <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
          Tạo kỳ lương
        </button>
      </div>

      <!-- Period Selector & Actions -->
      <div class="bg-lark-surface border border-lark-border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <select
            [(ngModel)]="selectedPeriodId"
            (change)="onPeriodChange()"
            class="h-9 px-3 rounded-lg border border-lark-border bg-white text-xs font-medium min-w-[200px]"
          >
            @for (p of periods(); track p.id) {
              <option [ngValue]="p.id">{{ p.periodCode }} (Tháng {{ p.month }}/{{ p.year }}) - {{ p.status }}</option>
            }
          </select>

          @if (selectedPeriod()) {
            <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold" [ngClass]="periodBadgeClass(selectedPeriod()!.status)">
              {{ selectedPeriod()!.status }}
            </span>
          }
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            [disabled]="!selectedPeriod() || isLocked() || processing()"
            (click)="calculate()"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-lark-primary hover:bg-lark-hover disabled:opacity-40 text-white text-xs font-medium"
          >
            <lucide-icon [img]="CalcIcon" class="w-3.5 h-3.5"></lucide-icon>
            {{ processing() ? 'Đang tính...' : 'Tính lương tự động' }}
          </button>

          <button
            type="button"
            [disabled]="!selectedPeriod() || isLocked() || payslips().length === 0"
            (click)="showLockConfirm.set(true)"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-lark-warning text-lark-warning hover:bg-lark-warning/5 disabled:opacity-40 text-xs font-medium"
          >
            <lucide-icon [img]="LockIcon" class="w-3.5 h-3.5"></lucide-icon>
            Chốt bảng lương
          </button>

          <button
            type="button"
            [disabled]="!selectedPeriod() || selectedPeriod()!.status === 'Paid' || payslips().length === 0"
            (click)="publish()"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-lark-success hover:opacity-90 disabled:opacity-40 text-white text-xs font-medium"
          >
            <lucide-icon [img]="SendIcon" class="w-3.5 h-3.5"></lucide-icon>
            Phát hành phiếu lương
          </button>

          <button
            type="button"
            [disabled]="payslips().length === 0"
            (click)="exportExcel()"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-lark-border hover:bg-lark-canvas disabled:opacity-40 text-xs font-medium text-lark-text"
          >
            <lucide-icon [img]="DownloadIcon" class="w-3.5 h-3.5"></lucide-icon>
            Xuất Excel (.xlsx)
          </button>
        </div>
      </div>

      @if (bannerMessage()) {
        <div class="px-4 py-2.5 rounded-lg bg-lark-light text-lark-primary text-xs font-medium">
          {{ bannerMessage() }}
        </div>
      }

      <!-- Payslips Summary Table -->
      <div class="bg-lark-surface border border-lark-border rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-lark-border bg-lark-canvas/60 text-[11px] font-semibold uppercase text-lark-muted">
                <th class="py-3 px-3">Nhân viên</th>
                <th class="py-3 px-3 text-right">Công / OT</th>
                <th class="py-3 px-3 text-right">Lương CB</th>
                <th class="py-3 px-3 text-right">Phụ cấp</th>
                <th class="py-3 px-3 text-right">Thưởng</th>
                <th class="py-3 px-3 text-right">Tổng Gross</th>
                <th class="py-3 px-3 text-right">BH (10.5%)</th>
                <th class="py-3 px-3 text-right">Thuế TNCN</th>
                <th class="py-3 px-3 text-right">Khấu trừ khác</th>
                <th class="py-3 px-3 text-right">Thực lĩnh (Net)</th>
                <th class="py-3 px-3 text-right">Lưu</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-lark-border">
              @if (loading()) {
                <tr><td colspan="11" class="py-10 text-center text-lark-muted">Đang tải bảng lương...</td></tr>
              } @else if (payslips().length === 0) {
                <tr><td colspan="11" class="py-10 text-center text-lark-muted">Chưa có dữ liệu phiếu lương. Bấm "Tính lương tự động" để khởi tạo.</td></tr>
              } @else {
                @for (ps of payslips(); track ps.id) {
                  <tr class="hover:bg-lark-canvas/40">
                    <td class="py-2.5 px-3">
                      <div class="font-medium text-lark-text">{{ ps.employeeName }}</div>
                      <div class="text-[11px] text-lark-muted">{{ ps.employeeCode }} · {{ ps.departmentName }}</div>
                    </td>
                    <td class="py-2.5 px-3 text-right text-lark-subtext">
                      {{ ps.actualWorkDays }}/{{ ps.standardWorkDays }}
                      @if (ps.overtimeHours > 0) {
                        <div class="text-[10px] text-lark-primary">+{{ ps.overtimeHours }}h OT</div>
                      }
                    </td>
                    <td class="py-2.5 px-3 text-right">{{ ps.baseSalary | number:'1.0-0' }}</td>
                    <td class="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        [(ngModel)]="ps.allowances"
                        [disabled]="isLocked()"
                        class="w-24 h-7 px-2 text-right border border-lark-border rounded bg-white disabled:bg-lark-canvas"
                      />
                    </td>
                    <td class="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        [(ngModel)]="ps.bonus"
                        [disabled]="isLocked()"
                        class="w-24 h-7 px-2 text-right border border-lark-border rounded bg-white disabled:bg-lark-canvas"
                      />
                    </td>
                    <td class="py-2.5 px-3 text-right font-medium">{{ ps.grossSalary | number:'1.0-0' }}</td>
                    <td class="py-2.5 px-3 text-right text-lark-subtext">
                      {{ (ps.bhxH_Employee + ps.bhyT_Employee + ps.bhtN_Employee) | number:'1.0-0' }}
                    </td>
                    <td class="py-2.5 px-3 text-right text-lark-warning">{{ ps.piT_Tax | number:'1.0-0' }}</td>
                    <td class="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        [(ngModel)]="ps.otherDeductions"
                        [disabled]="isLocked()"
                        class="w-24 h-7 px-2 text-right border border-lark-border rounded bg-white disabled:bg-lark-canvas"
                      />
                    </td>
                    <td class="py-2.5 px-3 text-right font-bold text-lark-primary">{{ ps.netSalary | number:'1.0-0' }} ₫</td>
                    <td class="py-2.5 px-3 text-right">
                      @if (!isLocked()) {
                        <button
                          type="button"
                          (click)="saveInline(ps)"
                          title="Lưu & tính lại"
                          class="p-1.5 rounded-md bg-lark-light text-lark-primary hover:bg-lark-primary hover:text-white transition-colors"
                        >
                          <lucide-icon [img]="SaveIcon" class="w-3.5 h-3.5"></lucide-icon>
                        </button>
                      } @else {
                        <span class="text-[11px] text-lark-muted">Đã chốt</span>
                      }
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Create Period Modal -->
      @if (showCreateModal()) {
        <div class="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div class="bg-lark-surface rounded-2xl w-full max-w-sm border border-lark-border shadow-xl overflow-hidden">
            <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
              <h2 class="text-sm font-semibold">Tạo kỳ lương mới</h2>
              <button type="button" (click)="showCreateModal.set(false)" class="text-lark-muted hover:text-lark-text">
                <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon>
              </button>
            </div>
            <div class="p-5 space-y-3 text-xs">
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block font-medium mb-1">Tháng</label>
                  <input type="number" [(ngModel)]="newMonth" min="1" max="12" class="w-full h-9 px-3 border border-lark-border rounded-lg" />
                </div>
                <div>
                  <label class="block font-medium mb-1">Năm</label>
                  <input type="number" [(ngModel)]="newYear" class="w-full h-9 px-3 border border-lark-border rounded-lg" />
                </div>
              </div>
              <div>
                <label class="block font-medium mb-1">Số ngày công chuẩn</label>
                <input type="number" [(ngModel)]="newStandardDays" class="w-full h-9 px-3 border border-lark-border rounded-lg" />
              </div>
              <div class="pt-2 flex justify-end gap-2">
                <button type="button" (click)="showCreateModal.set(false)" class="px-3.5 py-2 rounded-lg border border-lark-border">Hủy</button>
                <button type="button" (click)="createPeriod()" class="px-3.5 py-2 rounded-lg bg-lark-primary text-white font-medium">Tạo kỳ lương</button>
              </div>
            </div>
          </div>
        </div>
      }
      <app-confirm-modal
        [open]="showLockConfirm()"
        title="Chốt bảng lương kỳ này?"
        message="Sau khi chốt bảng lương, toàn bộ dữ liệu công, đơn từ và phiếu lương trong kỳ sẽ bị khóa không thể chỉnh sửa."
        confirmLabel="Xác nhận chốt"
        [danger]="false"
        (confirmed)="lock()"
        (cancelled)="showLockConfirm.set(false)"
      ></app-confirm-modal>
    </div>
  `
})
export class PayrollComponent implements OnInit {
  private readonly payrollService = inject(PayrollService);

  readonly PlusIcon = Plus;
  readonly CalcIcon = Calculator;
  readonly LockIcon = Lock;
  readonly SendIcon = Send;
  readonly DownloadIcon = Download;
  readonly SaveIcon = Save;
  readonly XIcon = X;

  readonly periods = signal<PayrollPeriodItem[]>([]);
  readonly payslips = signal<PayslipItem[]>([]);
  readonly loading = signal(true);
  readonly processing = signal(false);
  readonly showCreateModal = signal(false);
  readonly showLockConfirm = signal(false);
  readonly bannerMessage = signal<string | null>(null);

  selectedPeriodId: number | null = null;
  newMonth = new Date().getMonth() + 1;
  newYear = new Date().getFullYear();
  newStandardDays = 22;

  readonly selectedPeriod = computed(() => this.periods().find((p) => p.id === this.selectedPeriodId) ?? null);
  readonly isLocked = computed(() => {
    const status = this.selectedPeriod()?.status;
    return status === 'Closed' || status === 'Paid';
  });

  ngOnInit(): void {
    this.loadPeriods();
  }

  loadPeriods(): void {
    this.loading.set(true);
    this.payrollService.getPeriods().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success && res.data.length > 0) {
          this.periods.set(res.data);
          this.selectedPeriodId ??= res.data[0].id;
          this.onPeriodChange();
        }
      },
      error: () => this.loading.set(false)
    });
  }

  onPeriodChange(): void {
    if (!this.selectedPeriodId) return;
    this.loading.set(true);
    this.payrollService.getPayslipsByPeriod(this.selectedPeriodId).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.payslips.set(res.data);
      },
      error: () => this.loading.set(false)
    });
  }

  createPeriod(): void {
    this.payrollService.createPeriod(this.newYear, this.newMonth, this.newStandardDays).subscribe({
      next: (res) => {
        if (res.success) {
          this.showCreateModal.set(false);
          this.selectedPeriodId = res.data.id;
          this.loadPeriods();
        }
      }
    });
  }

  calculate(): void {
    if (!this.selectedPeriodId) return;
    this.processing.set(true);
    this.payrollService.calculatePeriod(this.selectedPeriodId).subscribe({
      next: (res) => {
        this.processing.set(false);
        if (res.success) {
          this.payslips.set(res.data);
          this.bannerMessage.set(res.message);
          this.loadPeriods();
        }
      },
      error: () => this.processing.set(false)
    });
  }

  saveInline(ps: PayslipItem): void {
    this.payrollService.updatePayslipAdjustment(ps.id, {
      allowances: Number(ps.allowances) || 0,
      bonus: Number(ps.bonus) || 0,
      otherDeductions: Number(ps.otherDeductions) || 0,
      notes: ps.notes
    }).subscribe({
      next: (res) => {
        if (res.success) {
          this.payslips.update((list) => list.map((item) => (item.id === ps.id ? res.data : item)));
          this.bannerMessage.set(`Đã cập nhật & tính lại lương cho ${ps.employeeName}.`);
        }
      }
    });
  }

  lock(): void {
    if (!this.selectedPeriodId) return;
    this.showLockConfirm.set(false);
    this.payrollService.lockPeriod(this.selectedPeriodId).subscribe((res) => {
      if (res.success) {
        this.bannerMessage.set(res.message);
        this.loadPeriods();
      }
    });
  }

  publish(): void {
    if (!this.selectedPeriodId) return;
    this.payrollService.publishPeriod(this.selectedPeriodId).subscribe((res) => {
      if (res.success) {
        this.bannerMessage.set(res.message);
        this.loadPeriods();
      }
    });
  }

  exportExcel(): void {
    const period = this.selectedPeriod();
    if (!period || this.payslips().length === 0) return;

    this.payrollService.exportPayrollExcel(period.id).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `BangLuong_${period.periodCode}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    });
  }

  periodBadgeClass(status: string): string {
    switch (status) {
      case 'Paid': return 'bg-lark-success/10 text-lark-success';
      case 'Closed': return 'bg-lark-warning/10 text-lark-warning';
      case 'Processing': return 'bg-lark-light text-lark-primary';
      default: return 'bg-lark-canvas text-lark-subtext';
    }
  }
}

