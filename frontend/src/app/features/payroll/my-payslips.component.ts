import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Download, Eye, EyeOff, LucideAngularModule, Printer } from 'lucide-angular';
import { PayrollService } from '../../core/services/payroll.service';
import { PayslipItem } from '../../core/models/payroll.model';
import { LarkBadgeComponent, LarkButtonComponent, LarkEmptyStateComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

@Component({
  selector: 'app-my-payslips',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkEmptyStateComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-5 max-w-4xl mx-auto">
      <!-- Header & Controls -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Phiếu lương của tôi (ESS)</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Chi tiết thu nhập, bảo hiểm, thuế TNCN và tải phiếu lương PDF
          </p>
        </div>

        @if (payslips().length > 0) {
          <div class="flex flex-wrap items-center gap-2">
            <select
              [(ngModel)]="selectedPayslipId"
              (change)="onSelectPeriod()"
              class="h-[36px] px-3 border border-lark-border bg-white text-[13px] font-medium"
            >
              @for (ps of payslips(); track ps.id) {
                <option [ngValue]="ps.id">Tháng {{ ps.month }}/{{ ps.year }} ({{ ps.periodCode }})</option>
              }
            </select>

            <button
              type="button"
              (click)="showAmounts.set(!showAmounts())"
              class="h-[36px] px-3 rounded-[6px] bg-white border border-lark-border hover:bg-lark-rowHover text-[13px] font-medium text-lark-text inline-flex items-center gap-1.5"
              title="Ẩn/Hiện số tiền"
            >
              <lucide-icon [img]="showAmounts() ? EyeOffIcon : EyeIcon" class="w-4 h-4"></lucide-icon>
              {{ showAmounts() ? 'Ẩn số tiền' : 'Hiện số tiền' }}
            </button>

            <lark-button variant="primary" (click)="downloadPdf()">
              <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
              Tải phiếu lương PDF
            </lark-button>
          </div>
        }
      </div>

      @if (loading()) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-6">
          <lark-skeleton [rows]="6"></lark-skeleton>
        </div>
      } @else if (payslips().length === 0) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px]">
          <lark-empty-state
            title="Chưa có phiếu lương nào được phát hành"
            description="Khi C&amp;B phát hành bảng lương hàng tháng, phiếu lương của bạn sẽ hiển thị tại đây."
          ></lark-empty-state>
        </div>
      } @else if (selectedPayslip()) {
        <!-- Printable Payslip Card -->
        <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
          <!-- Highlighted Header -->
          <div class="p-6 bg-gradient-to-r from-[#3370FF]/5 to-transparent border-b border-lark-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div class="flex items-center gap-2">
                <span class="text-[12px] font-semibold uppercase tracking-wider text-lark-primary">QTNSHRM · PHIẾU LƯƠNG</span>
                <lark-badge variant="success">{{ selectedPayslip()!.status }}</lark-badge>
              </div>
              <h2 class="text-[20px] font-bold text-lark-text mt-1">
                Kỳ lương tháng {{ selectedPayslip()!.month }}/{{ selectedPayslip()!.year }}
              </h2>
              <p class="text-[13px] text-lark-subtext mt-1">
                {{ selectedPayslip()!.employeeCode }} - {{ selectedPayslip()!.employeeName }}
                · Công thực tế: <strong class="text-lark-text">{{ selectedPayslip()!.actualWorkDays }}/{{ selectedPayslip()!.standardWorkDays }}</strong> ngày
              </p>
            </div>

            <div class="sm:text-right">
              <div class="text-[12px] text-lark-muted">Thực lĩnh (Net Salary)</div>
              <div class="text-[28px] font-bold text-lark-primary tabular-nums mt-0.5">
                {{ formatMoney(selectedPayslip()!.netSalary) }}
              </div>
            </div>
          </div>

          <!-- 2 Columns: Thu nhập (+) vs Khấu trừ (-) -->
          <div class="p-6 grid grid-cols-1 md:grid-cols-2 gap-8 text-[13px]">
            <!-- Thu nhập (+) -->
            <div class="space-y-3">
              <h3 class="text-[14px] font-semibold text-lark-success pb-2 border-b border-lark-border">
                Thu nhập (+)
              </h3>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Lương cơ bản theo công</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.baseSalary) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Tiền tăng ca ({{ selectedPayslip()!.overtimeHours }}h OT)</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.overtimePay) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Phụ cấp</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.allowances) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Thưởng</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.bonus) }}</span>
              </div>
              <div class="flex justify-between pt-3 border-t border-lark-border font-semibold text-lark-text">
                <span>Tổng thu nhập (Gross)</span>
                <span class="tabular-nums">{{ formatMoney(selectedPayslip()!.grossSalary) }}</span>
              </div>
            </div>

            <!-- Khấu trừ (-) -->
            <div class="space-y-3">
              <h3 class="text-[14px] font-semibold text-lark-danger pb-2 border-b border-lark-border">
                Khấu trừ (-)
              </h3>
              <div class="flex justify-between">
                <span class="text-lark-subtext">BHXH (8%)</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.bhxH_Employee, '-') }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">BHYT (1.5%)</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.bhyT_Employee, '-') }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">BHTN (1%)</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.bhtN_Employee, '-') }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Giảm trừ gia cảnh (Bản thân + NPT)</span>
                <span class="text-lark-muted tabular-nums">{{ formatMoney(selectedPayslip()!.personalDeduction + selectedPayslip()!.dependentDeduction) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Thuế TNCN (Lũy tiến 7 bậc)</span>
                <span class="font-medium text-lark-warning tabular-nums">{{ formatMoney(selectedPayslip()!.piT_Tax, '-') }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Khấu trừ khác</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.otherDeductions, '-') }}</span>
              </div>
            </div>
          </div>

          <div class="px-6 py-3 bg-lark-canvas/50 border-t border-lark-border flex items-center justify-between text-[12px] text-lark-muted print:hidden">
            <span>Mẹo: Bấm nút "Hiện số tiền" để xem chi tiết con số lương của bạn.</span>
            <button type="button" (click)="printPdf()" class="inline-flex items-center gap-1 text-lark-primary hover:underline font-medium">
              <lucide-icon [img]="PrinterIcon" class="w-3.5 h-3.5"></lucide-icon>
              In nhanh
            </button>
          </div>
        </div>
      }
    </div>
  `
})
export class MyPayslipsComponent implements OnInit {
  private readonly payrollService = inject(PayrollService);

  readonly PrinterIcon = Printer;
  readonly DownloadIcon = Download;
  readonly EyeIcon = Eye;
  readonly EyeOffIcon = EyeOff;

  readonly loading = signal(true);
  readonly payslips = signal<PayslipItem[]>([]);
  readonly selectedPayslip = signal<PayslipItem | null>(null);
  readonly showAmounts = signal(false); // Masked ******** by default
  selectedPayslipId: number | null = null;

  ngOnInit(): void {
    this.payrollService.getMyPayslips().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success && res.data.length > 0) {
          this.payslips.set(res.data);
          this.selectedPayslip.set(res.data[0]);
          this.selectedPayslipId = res.data[0].id;
        }
      },
      error: () => this.loading.set(false)
    });
  }

  onSelectPeriod(): void {
    const found = this.payslips().find((p) => p.id === this.selectedPayslipId) ?? null;
    this.selectedPayslip.set(found);
  }

  formatMoney(amount: number, prefix = ''): string {
    if (!this.showAmounts()) return '********';
    return `${prefix}${amount.toLocaleString('vi-VN')} ₫`;
  }

  downloadPdf(): void {
    const ps = this.selectedPayslip();
    if (!ps) return;
    this.payrollService.exportPayslipPdf(ps.id).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PhieuLuong_${ps.employeeCode}_T${ps.month}_${ps.year}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  printPdf(): void {
    window.print();
  }
}
