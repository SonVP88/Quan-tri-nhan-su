import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Download, Eye, EyeOff, LucideAngularModule, MessageSquare, Printer } from 'lucide-angular';
import { PayrollService } from '../../core/services/payroll.service';
import { ToastService } from '../../core/services/toast.service';
import { PayslipItem } from '../../core/models/payroll.model';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkEmptyStateComponent, LarkModalComponent, LarkSkeletonComponent, LarkPageHeaderComponent } from '../../shared/lark-ui';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { PayslipFeedbackThreadComponent, feedbackState, readFeedback } from './payslip-feedback-thread.component';

@Component({
  selector: 'app-my-payslips',
  standalone: true,
  imports: [LarkPageHeaderComponent, StatusTranslatePipe, PayslipFeedbackThreadComponent, CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent, LarkEmptyStateComponent, LarkModalComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-5">
      <!-- Header & Controls -->
      <lark-page-header heading="Phiếu lương của tôi" description="Chi tiết thu nhập, bảo hiểm, thuế TNCN và tải phiếu lương PDF">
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

          <lark-button variant="secondary" (click)="showFeedbackDrawer.set(true)">
            <lucide-icon [img]="ChatIcon" class="w-4 h-4"></lucide-icon>
            Thắc mắc phiếu lương
            @if (stateOf(selectedPayslip()); as state) {
              <lark-badge [variant]="state.variant">{{ state.label }}</lark-badge>
            }
          </lark-button>

          <lark-button variant="primary" (click)="downloadPdf()">
            <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
            Tải phiếu lương PDF
          </lark-button>
        </div>
      }
      </lark-page-header>

      @if (loading()) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-6">
          <lark-skeleton [rows]="6"></lark-skeleton>
        </div>
      } @else if (payslips().length === 0) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px]">
          <lark-empty-state
            title="Chưa có phiếu lương nào được phát hành"
            description="Khi bộ phận Lương &amp; Phúc lợi phát hành bảng lương hàng tháng, phiếu lương của bạn sẽ hiển thị tại đây. Trong lúc chờ, hãy kiểm tra bảng công tháng này đã đủ chưa."
            actionLabel="Xem chấm công của tôi"
            (actionClick)="router.navigate(['/attendance/my-timesheet'])"
          ></lark-empty-state>
        </div>
      } @else if (selectedPayslip()) {
        <!-- Printable Payslip Card -->
        <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
          <!-- Highlighted Header -->
          <div class="p-6 bg-gradient-to-r from-[#3370FF]/5 to-transparent border-b border-lark-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-[12px] font-semibold uppercase tracking-wider text-lark-primary">QTNSHRM · PHIẾU LƯƠNG</span>
                <lark-badge variant="success">{{ selectedPayslip()!.status | statusTranslate }}</lark-badge>
                <lark-badge variant="info">{{ salaryModeLabel(selectedPayslip()!) }}</lark-badge>
              </div>
              <h2 class="text-[18px] font-bold text-lark-text mt-1">
                Kỳ lương tháng {{ selectedPayslip()!.month }}/{{ selectedPayslip()!.year }}
              </h2>
              <p class="text-[13px] text-lark-subtext mt-1">
                {{ selectedPayslip()!.employeeCode }} - {{ selectedPayslip()!.employeeName }}
                · Công thực tế: <strong class="text-lark-text">{{ selectedPayslip()!.actualWorkDays }}/{{ selectedPayslip()!.standardWorkDays }}</strong> ngày
              </p>
            </div>

            <div class="sm:text-right">
              <div class="text-[12px] text-lark-muted">Thực lĩnh</div>
              <div class="text-[28px] font-bold text-lark-primary tabular-nums mt-0.5">
                {{ formatMoney(selectedPayslip()!.netSalary) }}
              </div>
            </div>
          </div>

          <!-- 2 Columns: Thu nhập (+) vs Khấu trừ (-) -->
          <div class="p-6 grid grid-cols-1 md:grid-cols-2 gap-8 xl:gap-16 text-[13px]">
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
                <span class="text-lark-subtext">Tiền tăng ca ({{ selectedPayslip()!.overtimeHours }} giờ)</span>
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
                <span>Tổng thu nhập</span>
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
                <span class="text-lark-subtext">Giảm trừ gia cảnh (Bản thân + người phụ thuộc)</span>
                <span class="text-lark-muted tabular-nums">{{ formatMoney(selectedPayslip()!.personalDeduction + selectedPayslip()!.dependentDeduction) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Thuế TNCN (lũy tiến từng phần)</span>
                <span class="font-medium text-lark-warning tabular-nums">{{ formatMoney(selectedPayslip()!.piT_Tax, '-') }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-lark-subtext">Khấu trừ khác</span>
                <span class="font-medium tabular-nums">{{ formatMoney(selectedPayslip()!.otherDeductions, '-') }}</span>
              </div>
              @if (selectedPayslip()!.netSalaryOverride != null) {
                <div class="p-2.5 rounded-[6px] bg-lark-warningBg text-[12px] text-lark-subtext">
                  Thực nhận đã được kế toán điều chỉnh so với tính tự động.
                  @if (selectedPayslip()!.netSalaryOverrideReason) { Lý do: {{ selectedPayslip()!.netSalaryOverrideReason }} }
                </div>
              }
            </div>
          </div>

          <div class="px-6 py-3 bg-lark-canvas/50 border-t border-lark-border flex items-center justify-between text-[12px] text-lark-muted print:hidden">
            <span>Mẹo: Bấm nút "Hiện số tiền" để xem chi tiết con số lương của bạn.</span>
            <div class="flex items-center gap-4">
              <button type="button" (click)="showBreakdown.set(true)" class="text-lark-primary hover:underline font-medium">
                Chi tiết cách tính
              </button>
              <button type="button" (click)="printPdf()" class="inline-flex items-center gap-1 text-lark-primary hover:underline font-medium">
                <lucide-icon [img]="PrinterIcon" class="w-3.5 h-3.5"></lucide-icon>
                In nhanh
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Breakdown Modal -->
      <lark-modal
        [open]="showBreakdown()"
        title="Chi tiết công thức tính lương"
        maxWidth="540px"
        (closed)="showBreakdown.set(false)"
      >
        <div class="space-y-2.5 text-[13px]">
          @for (row of breakdownRows(); track $index) {
            <div class="p-2.5 rounded-[6px] border border-lark-border bg-lark-canvas/30 flex items-center justify-between gap-3">
              <div>
                <div class="font-medium text-lark-text">{{ row.label }}</div>
                <div class="text-[12px] text-lark-muted">{{ row.formula }}</div>
              </div>
              <div class="font-semibold tabular-nums" [ngClass]="row.amount < 0 ? 'text-lark-danger' : 'text-lark-text'">
                {{ showAmounts() ? ((row.amount | number:'1.0-0') + ' ₫') : '********' }}
              </div>
            </div>
          }
        </div>
      </lark-modal>

      <!-- Feedback Drawer -->
      <lark-drawer
        [open]="showFeedbackDrawer()"
        title="Thắc mắc phiếu lương với bộ phận Lương & Phúc lợi"
        [subtitle]="selectedPayslip() ? ('Tháng ' + selectedPayslip()!.month + '/' + selectedPayslip()!.year) : ''"
        size="520px"
        (closed)="showFeedbackDrawer.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          @if (messagesOf(selectedPayslip()).length === 0) {
            <div class="p-4 rounded-[8px] bg-lark-canvas text-lark-subtext text-center">
              Chưa có trao đổi nào. Nhập câu hỏi bên dưới để gửi tới bộ phận Lương &amp; Phúc lợi.
            </div>
          } @else {
            <app-payslip-feedback-thread [messages]="messagesOf(selectedPayslip())"></app-payslip-feedback-thread>
          }

          <div class="pt-3 border-t border-lark-border space-y-2.5">
            <textarea
              [(ngModel)]="feedbackText"
              rows="3"
                placeholder="Nhập thắc mắc về ngày công, làm thêm giờ, phụ cấp hoặc thuế TNCN..."
              class="w-full p-2.5 border border-lark-border rounded-[6px]"
            ></textarea>
            <div class="flex justify-end gap-2">
              @if (selectedPayslip()?.hasOpenFeedback && !feedbackText.trim()) {
                <lark-button variant="secondary" [disabled]="sendingFeedback()" (click)="sendFeedback(true)">Tôi đã rõ, kết thúc thắc mắc</lark-button>
              }
              <lark-button variant="primary" [loading]="sendingFeedback()" [disabled]="sendingFeedback() || !feedbackText.trim()" (click)="sendFeedback()">Gửi thắc mắc</lark-button>
            </div>
          </div>
        </div>
      </lark-drawer>
    </div>
  `
})
export class MyPayslipsComponent implements OnInit {
  private readonly payrollService = inject(PayrollService);
  private readonly toastService = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  readonly router = inject(Router);

  readonly PrinterIcon = Printer;
  readonly DownloadIcon = Download;
  readonly EyeIcon = Eye;
  readonly EyeOffIcon = EyeOff;
  readonly ChatIcon = MessageSquare;

  readonly showFeedbackDrawer = signal(false);
  readonly sendingFeedback = signal(false);
  feedbackText = '';

  readonly messagesOf = readFeedback;
  readonly stateOf = feedbackState;

  sendFeedback(resolve = false): void {
    const ps = this.selectedPayslip();
    if (!ps || this.sendingFeedback() || (!this.feedbackText.trim() && !resolve)) return;
    this.sendingFeedback.set(true);
    this.payrollService.submitPayslipFeedback(ps.id, this.feedbackText.trim(), resolve).subscribe({
      next: (res) => {
        this.sendingFeedback.set(false);
        if (res.success && res.data) {
          this.feedbackText = '';
          this.selectedPayslip.set(res.data);
          this.payslips.update((list) => list.map((x) => (x.id === res.data.id ? res.data : x)));
          this.toastService.show('Đã gửi', resolve ? 'Đã kết thúc thắc mắc.' : 'Thắc mắc của bạn đã được gửi tới bộ phận Lương & Phúc lợi.', 'success');
        }
      },
      error: (err) => {
        this.sendingFeedback.set(false);
        this.toastService.show('Chưa gửi được', err?.error?.message || 'Vui lòng thử lại.', 'danger');
      }
    });
  }

  readonly loading = signal(true);
  readonly payslips = signal<PayslipItem[]>([]);
  readonly selectedPayslip = signal<PayslipItem | null>(null);
  readonly showAmounts = signal(false); // Masked ******** by default
  readonly showBreakdown = signal(false);
  selectedPayslipId: number | null = null;

  breakdownRows(): { label: string; formula: string; amount: number }[] {
    const raw = this.selectedPayslip()?.calculationBreakdownJson;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : (parsed.items ?? []);
    }
    catch { return []; }
  }

  salaryModeLabel(ps: PayslipItem): string {
    if (ps.employmentTypeSnapshot === 'Probation') return 'Thử việc';
    if (ps.employmentTypeSnapshot === 'PartTime') return 'Bán thời gian';
    if (ps.employmentTypeSnapshot === 'Intern') return 'Thực tập';
    return `Chính thức - ${ps.salaryTypeSnapshot === 'Net' ? 'Lương thực nhận' : 'Lương gộp'}`;
  }

  ngOnInit(): void {
    this.loadPayslips();
    this.route.queryParamMap.subscribe((params) => {
      if (params.has('feedback') && !this.loading()) this.loadPayslips();
    });
  }

  private loadPayslips(): void {
    this.payrollService.getMyPayslips().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success && res.data.length > 0) {
          // Mở từ thông báo: chọn đúng phiếu lương và mở luôn phần trao đổi.
          const linkedId = Number(this.route.snapshot.queryParamMap.get('feedback'));
          const linked = res.data.find((p) => p.id === linkedId);
          const selected = linked ?? res.data[0];
          this.payslips.set(res.data);
          this.selectedPayslip.set(selected);
          this.selectedPayslipId = selected.id;
          if (linked) this.showFeedbackDrawer.set(true);
          if (linkedId) this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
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
