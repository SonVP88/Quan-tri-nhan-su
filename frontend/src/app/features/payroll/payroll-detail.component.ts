import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AlertTriangle, ArrowLeft, Calculator, Download, LucideAngularModule } from 'lucide-angular';
import { PayrollService } from '../../core/services/payroll.service';
import { ToastService } from '../../core/services/toast.service';
import { PayrollPeriodItem, PayslipItem } from '../../core/models/payroll.model';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

@Component({
  selector: 'app-payroll-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="space-y-1">
          <a routerLink="/payroll/periods" class="inline-flex items-center gap-1.5 text-[12.5px] text-lark-subtext hover:text-lark-primary">
            <lucide-icon [img]="ArrowLeftIcon" class="w-4 h-4"></lucide-icon>
            Danh sách kỳ lương
          </a>
          <h1 class="text-[18px] font-semibold text-lark-text">
            Chi tiết bảng lương {{ period() ? ('Tháng ' + period()!.month + '/' + period()!.year) : '' }}
          </h1>
        </div>

        <div class="flex items-center gap-2">
          <lark-button variant="secondary" [disabled]="payslips().length === 0" (click)="exportExcel()">
            <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
            Xuất Excel (.xlsx)
          </lark-button>
          @if (!isLocked()) {
            <lark-button variant="primary" [loading]="calculating()" (click)="recalculateAll()">
              <lucide-icon [img]="CalcIcon" class="w-4 h-4"></lucide-icon>
              Tính lại toàn bộ
            </lark-button>
          }
        </div>
      </div>

      <!-- Locked Warning Banner -->
      @if (isLocked()) {
        <div class="px-4 py-3 rounded-[8px] bg-lark-warningBg border border-lark-warning/30 text-lark-warning text-[13px] font-medium flex items-center gap-2">
          <lucide-icon [img]="AlertIcon" class="w-4 h-4 shrink-0"></lucide-icon>
          Kỳ lương đã khóa — dữ liệu công và lương chỉ được xem
        </div>
      }

      <!-- Top Summary Strip (4 KPIs) -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng lương Gross</div>
          <div class="text-[20px] font-bold text-lark-text tabular-nums mt-1">{{ totalGross() | number:'1.0-0' }} ₫</div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng BHXH / YT / TN</div>
          <div class="text-[20px] font-bold text-lark-subtext tabular-nums mt-1">{{ totalInsurance() | number:'1.0-0' }} ₫</div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng Thuế TNCN</div>
          <div class="text-[20px] font-bold text-lark-warning tabular-nums mt-1">{{ totalPit() | number:'1.0-0' }} ₫</div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng thực lĩnh (Net)</div>
          <div class="text-[20px] font-bold text-lark-primary tabular-nums mt-1">{{ totalNet() | number:'1.0-0' }} ₫</div>
        </div>
      </div>

      <!-- Spreadsheet Table with Sticky Left & Sticky Right -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        @if (loading()) {
          <lark-skeleton [rows]="6"></lark-skeleton>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th class="py-3 px-4 sticky left-0 bg-lark-canvas z-20 min-w-[200px] border-r border-lark-border">Nhân viên</th>
                  <th class="py-3 px-3 text-right">Công / OT</th>
                  <th class="py-3 px-3 text-right">Lương cơ bản</th>
                  <th class="py-3 px-3 text-right">Phụ cấp</th>
                  <th class="py-3 px-3 text-right">Tiền OT</th>
                  <th class="py-3 px-3 text-right">Thưởng</th>
                  <th class="py-3 px-3 text-right">Tổng Gross</th>
                  <th class="py-3 px-3 text-right">BH (10.5%)</th>
                  <th class="py-3 px-3 text-right">Thuế TNCN</th>
                  <th class="py-3 px-3 text-right">Khấu trừ khác</th>
                  <th class="py-3 px-4 sticky right-0 bg-lark-canvas z-20 min-w-[160px] text-right border-l border-lark-border">Thực lĩnh (Net)</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (ps of payslips(); track ps.id) {
                  <tr class="h-[52px] hover:bg-[#F7F8FA]">
                    <td class="py-2 px-4 sticky left-0 bg-white z-10 border-r border-lark-border">
                      <div class="font-medium text-lark-text">{{ ps.employeeName }}</div>
                      <div class="text-[11.5px] text-lark-muted">{{ ps.employeeCode }} · {{ ps.departmentName }}</div>
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums text-lark-subtext">
                      {{ ps.actualWorkDays }}/{{ ps.standardWorkDays }}
                      @if (ps.overtimeHours > 0) {
                        <span class="text-[11px] text-lark-primary block">+{{ ps.overtimeHours }}h OT</span>
                      }
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums">{{ ps.baseSalary | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-3 text-right tabular-nums"
                      [class.cursor-pointer]="!isLocked()"
                      [class.text-lark-primary]="!isLocked()"
                      [class.underline]="!isLocked()"
                    >
                      {{ ps.allowances | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums">{{ ps.overtimePay | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-3 text-right tabular-nums"
                      [class.cursor-pointer]="!isLocked()"
                      [class.text-lark-primary]="!isLocked()"
                      [class.underline]="!isLocked()"
                    >
                      {{ ps.bonus | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums font-medium">{{ ps.grossSalary | number:'1.0-0' }} ₫</td>
                    <td class="py-2 px-3 text-right tabular-nums text-lark-subtext">
                      {{ (ps.bhxH_Employee + ps.bhyT_Employee + ps.bhtN_Employee) | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums text-lark-warning">{{ ps.piT_Tax | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-3 text-right tabular-nums"
                      [class.cursor-pointer]="!isLocked()"
                      [class.text-lark-primary]="!isLocked()"
                      [class.underline]="!isLocked()"
                    >
                      {{ ps.otherDeductions | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-4 sticky right-0 bg-white z-10 text-right border-l border-lark-border font-bold text-[#3370FF] tabular-nums">
                      {{ ps.netSalary | number:'1.0-0' }} ₫
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <!-- LarkDrawer: Chỉnh sửa Phụ cấp / Thưởng / Khấu trừ -->
      <lark-drawer
        [open]="!!adjustingSlip()"
        title="Điều chỉnh phụ cấp, thưởng &amp; khấu trừ"
        [subtitle]="adjustingSlip() ? (adjustingSlip()!.employeeCode + ' - ' + adjustingSlip()!.employeeName) : ''"
        size="520px"
        (closed)="adjustingSlip.set(null)"
      >
        <div class="space-y-4 text-[13px]">
          <div>
            <label class="block font-medium mb-1">Phụ cấp (VNĐ)</label>
            <input type="number" [(ngModel)]="adjustForm.allowances" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Thưởng (VNĐ)</label>
            <input type="number" [(ngModel)]="adjustForm.bonus" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Khấu trừ khác (VNĐ)</label>
            <input type="number" [(ngModel)]="adjustForm.otherDeductions" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Ghi chú</label>
            <textarea [(ngModel)]="adjustForm.notes" rows="2" class="w-full p-3 border border-lark-border rounded-[6px]"></textarea>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="adjustingSlip.set(null)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="savingAdjust()" (click)="saveAdjustment()">Lưu &amp; Tính lại</lark-button>
        </div>
      </lark-drawer>
    </div>
  `
})
export class PayrollDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly payrollService = inject(PayrollService);
  private readonly toastService = inject(ToastService);

  readonly ArrowLeftIcon = ArrowLeft;
  readonly DownloadIcon = Download;
  readonly CalcIcon = Calculator;
  readonly AlertIcon = AlertTriangle;

  private periodId = 0;
  readonly period = signal<PayrollPeriodItem | null>(null);
  readonly payslips = signal<PayslipItem[]>([]);
  readonly loading = signal(true);
  readonly calculating = signal(false);
  readonly savingAdjust = signal(false);
  readonly adjustingSlip = signal<PayslipItem | null>(null);

  adjustForm = { allowances: 0, bonus: 0, otherDeductions: 0, notes: '' };

  readonly isLocked = computed(() => {
    const s = this.period()?.status;
    return s === 'Closed' || s === 'Locked' || s === 'Paid';
  });

  readonly totalGross = computed(() => this.payslips().reduce((s, p) => s + p.grossSalary, 0));
  readonly totalInsurance = computed(() => this.payslips().reduce((s, p) => s + p.bhxH_Employee + p.bhyT_Employee + p.bhtN_Employee, 0));
  readonly totalPit = computed(() => this.payslips().reduce((s, p) => s + p.piT_Tax, 0));
  readonly totalNet = computed(() => this.payslips().reduce((s, p) => s + p.netSalary, 0));

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      this.periodId = Number(params.get('id'));
      if (this.periodId) {
        this.loadData();
      }
    });
  }

  private loadData(): void {
    this.loading.set(true);
    this.payrollService.getPeriods().subscribe((res) => {
      if (res.success) {
        this.period.set(res.data.find((p) => p.id === this.periodId) ?? null);
      }
    });
    this.payrollService.getPayslipsByPeriod(this.periodId).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.payslips.set(res.data);
      },
      error: () => this.loading.set(false)
    });
  }

  recalculateAll(): void {
    this.calculating.set(true);
    this.payrollService.calculatePeriod(this.periodId).subscribe({
      next: (res) => {
        this.calculating.set(false);
        if (res.success) {
          this.payslips.set(res.data);
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => {
        this.calculating.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tính lại.', 'danger');
      }
    });
  }

  openAdjustDrawer(ps: PayslipItem): void {
    if (this.isLocked()) return;
    this.adjustForm = {
      allowances: ps.allowances,
      bonus: ps.bonus,
      otherDeductions: ps.otherDeductions,
      notes: ps.notes ?? ''
    };
    this.adjustingSlip.set(ps);
  }

  saveAdjustment(): void {
    const ps = this.adjustingSlip();
    if (!ps) return;
    this.savingAdjust.set(true);
    this.payrollService.updatePayslipAdjustment(ps.id, this.adjustForm).subscribe({
      next: (res) => {
        this.savingAdjust.set(false);
        if (res.success) {
          this.payslips.update((list) => list.map((item) => (item.id === ps.id ? res.data : item)));
          this.adjustingSlip.set(null);
          this.toastService.show('Đã cập nhật', res.message, 'success');
        }
      },
      error: (err) => {
        this.savingAdjust.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật.', 'danger');
      }
    });
  }

  exportExcel(): void {
    this.payrollService.exportPayrollExcel(this.periodId).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BangLuong_${this.period()?.periodCode || this.periodId}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
}

