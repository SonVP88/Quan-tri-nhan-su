import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  effect,
  OnDestroy,
  OnInit,
  ViewChild,
  afterNextRender,
  computed,
  inject,
  signal,
  untracked
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';
import { ThemeService } from '../../core/services/theme.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { Department } from '../../core/models/core-hr.model';
import { HrAnalyticsDashboard } from '../../core/models/analytics.model';
import { LarkEmptyStateComponent, LarkFiltersComponent, LarkPageHeaderComponent, LarkSkeletonComponent, LarkStatComponent } from '../../shared/lark-ui';
import { applyChartTheme } from '../../shared/utils/chart-theme';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';

Chart.register(...registerables);

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [LarkStatComponent, VnDatePipe, CommonModule, FormsModule, RouterLink, LarkEmptyStateComponent, LarkFiltersComponent, LarkPageHeaderComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-5">
      <lark-page-header heading="Báo cáo và phân tích nhân sự" description="Biến động nhân sự, chuyên cần và quỹ lương trong kỳ">
        <button type="button" (click)="exportReport('excel')" [disabled]="!data()" class="h-[36px] px-3 border border-lark-border bg-lark-surface hover:bg-lark-rowHover rounded-[6px] text-[13px] font-medium text-lark-text disabled:opacity-50">Xuất Excel</button>
        <button type="button" (click)="exportReport('pdf')" [disabled]="!data()" class="h-[36px] px-3 border border-lark-border bg-lark-surface hover:bg-lark-rowHover rounded-[6px] text-[13px] font-medium text-lark-text disabled:opacity-50">Xuất PDF</button>
      </lark-page-header>

      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3.5 flex flex-wrap items-center gap-2">
        <select [(ngModel)]="periodType" (change)="onPeriodTypeChange()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
          <option value="month">Theo Tháng</option>
          <option value="year">Theo Năm</option>
          <option value="custom">Khoảng ngày</option>
        </select>
        <select *ngIf="periodType !== 'custom' && periodType !== 'year'" [(ngModel)]="selectedMonth" (change)="loadAnalytics()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
          @for (m of months; track m) {
            <option [ngValue]="m">Tháng {{ m }}</option>
          }
        </select>
        <select [(ngModel)]="selectedYear" (change)="onYearChange()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
          <option [ngValue]="2025">2025</option>
          <option [ngValue]="2026">2026</option>
          <option [ngValue]="2027">2027</option>
        </select>
        <lark-filters [count]="selectedDepartmentId ? 1 : 0">
        <select [(ngModel)]="selectedDepartmentId" (change)="loadAnalytics()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
          <option [ngValue]="null">Tất cả phòng ban</option>
          @for (d of departments(); track d.id) {
            <option [ngValue]="d.id">{{ d.departmentName }}</option>
          }
        </select>
        @if (periodType === 'custom') {
          <input type="date" [(ngModel)]="fromDate" (change)="loadAnalytics()" class="h-[36px] px-2 border border-lark-border bg-white text-[13px]" />
          <input type="date" [(ngModel)]="toDate" (change)="loadAnalytics()" class="h-[36px] px-2 border border-lark-border bg-white text-[13px]" />
        }
        <button type="button" (click)="resetFilters()" class="h-[36px] px-2 text-[13px] text-lark-primary hover:underline">Đặt lại</button>
        </lark-filters>
      </div>

      <div class="px-3.5 py-2.5 rounded-[8px] bg-lark-light/60 border border-lark-primary/15 text-[12px] text-lark-subtext flex flex-wrap items-center justify-between gap-2">
        <span>Số liệu được lọc theo phạm vi dữ liệu bạn được phân quyền. <span class="hidden sm:inline">Rê chuột vào từng chỉ số để xem cách tính.</span></span>
        @if (data(); as d) {
          <span class="text-lark-muted">Kỳ báo cáo: <strong class="text-lark-text">{{ d.periodStartDate | vnDate }} → {{ d.periodEndDate | vnDate }}</strong></span>
        }
      </div>

      @if (!data()) {
        @if (loadError()) {
          <div class="bg-lark-surface border border-lark-border rounded-[8px]">
            <lark-empty-state title="Chưa tải được báo cáo" description="Vui lòng kiểm tra kết nối rồi thử lại." actionLabel="Tải lại" (actionClick)="loadAnalytics()"></lark-empty-state>
          </div>
        } @else {
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 animate-pulse" data-testid="analytics-loading" aria-label="Đang tải báo cáo">
            @for (i of [1, 2, 3, 4, 5]; track i) {
              <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3">
                <div class="h-3 w-24 rounded bg-lark-border/60"></div>
                <div class="h-6 w-16 rounded bg-lark-border/60"></div>
                <div class="h-3 w-28 rounded bg-lark-border/60"></div>
              </div>
            }
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="bg-lark-surface border border-lark-border rounded-[8px]"><lark-skeleton [rows]="7"></lark-skeleton></div>
            <div class="bg-lark-surface border border-lark-border rounded-[8px]"><lark-skeleton [rows]="7"></lark-skeleton></div>
          </div>
        }
      } @else {
      @if (data(); as d) {
        <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <a routerLink="/hr/employees" class="block"><lark-stat label="Tổng nhân sự" [value]="d.kpis.totalEmployees" [clickable]="true"
            [note]="(d.kpis.headcountChangePercent >= 0 ? '+' : '') + d.kpis.headcountChangePercent + '% so với tháng trước'"
            tip="Số nhân viên còn làm việc tại thời điểm cuối kỳ báo cáo."></lark-stat></a>
          <a routerLink="/hr/employees" class="block"><lark-stat label="Nhân sự mới" [value]="d.kpis.newHiresThisMonth" tone="success" [clickable]="true" note="Trong kỳ báo cáo"
            tip="Số nhân viên có ngày vào làm trong kỳ báo cáo."></lark-stat></a>
          <lark-stat label="Tỷ lệ nghỉ việc" [value]="(d.kpis.turnoverRate | number) + '%'" tone="warning" [note]="'Tính theo năm ' + selectedYear"
            tip="Tỷ lệ nghỉ việc trong kỳ trên số nhân sự trung bình của đầu kỳ và cuối kỳ."></lark-stat>
          <a routerLink="/approvals" class="block"><lark-stat label="Đơn chờ duyệt" [value]="d.kpis.pendingApprovals" tone="primary" [clickable]="true" note="Mở trung tâm duyệt →"
            tip="Số đơn đang chờ duyệt thuộc phạm vi nhân viên bạn được xem."></lark-stat></a>
          <a routerLink="/contracts" class="block"><lark-stat label="Hợp đồng sắp hết hạn" [value]="d.kpis.expiringContractsCount" tone="danger" [clickable]="true" note="Xem danh sách →"
            tip="Hợp đồng đang hiệu lực hết hạn trong vòng 30 ngày tính từ cuối kỳ báo cáo."></lark-stat></a>
        </div>
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <lark-stat label="Nhân sự đầu kỳ" [value]="d.kpis.headcountAtPeriodStart" [note]="'Nghỉ việc trong kỳ: ' + d.kpis.resignationsInPeriod"
            tip="Số nhân viên đang làm việc tại thời điểm bắt đầu kỳ báo cáo."></lark-stat>
          <lark-stat label="Nghỉ phép" [value]="(d.leaveSummary?.paidLeaveDays ?? 0 | number)" unit="ngày có lương"
            [note]="'Không lương/vắng: ' + (d.leaveSummary?.unpaidLeaveDays ?? 0 | number) + ' · Phép còn: ' + (d.leaveSummary?.leaveBalanceRemaining ?? 0 | number)"
            tip="Ngày nghỉ có lương/không lương và số dư phép còn lại của nhân viên trong phạm vi."></lark-stat>
          <lark-stat label="Làm thêm" [value]="(d.overtimeSummary?.totalOvertimeHours ?? 0 | number)" unit="giờ" tone="warning"
            [note]="'Chờ duyệt: ' + (d.overtimeSummary?.pendingApprovalHours ?? 0 | number) + ' giờ (' + (d.overtimeSummary?.pendingApprovalRequests ?? 0) + ' đơn)'"
            tip="Tổng giờ làm thêm ghi nhận trong kỳ và số giờ làm thêm đang chờ duyệt."></lark-stat>
          <lark-stat label="Tỷ lệ vắng" [value]="(d.attendanceBreakdown.absenceRatePercent | number) + '%'" tone="danger"
            [note]="'Tổng phút muộn: ' + (d.attendanceBreakdown.totalLateMinutes | number) + ' · Về sớm: ' + d.attendanceBreakdown.earlyLeaveCount"
            tip="Tính trên ngày làm việc thực tế của từng nhân viên: theo lịch nhóm chấm công nếu có, nếu chưa phân nhóm thì thứ 2 đến thứ 6; đã trừ ngày lễ công ty."></lark-stat>
        </div>
      }

      <!-- Row 2 (50/50): Department Distribution & 6-Month Headcount Trend -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
          <h2 class="text-[14px] font-semibold text-lark-text mb-4">Cơ cấu nhân sự theo phòng ban</h2>
          <div class="h-64"><canvas #deptChartCanvas></canvas></div>
        </div>

        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
          <h2 class="text-[14px] font-semibold text-lark-text mb-4">Biến động nhân sự 6 tháng gần nhất (Tuyển mới so với Nghỉ việc)</h2>
          <div class="h-64"><canvas #trendChartCanvas></canvas></div>
        </div>
      </div>

      @if (data()?.departmentDetails?.length) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 overflow-x-auto">
          <div class="flex items-center justify-between gap-3 mb-3">
            <h2 class="text-[14px] font-semibold text-lark-text">Chi tiết theo phòng ban</h2>
            <span class="text-[12px] text-lark-muted">Kỳ {{ data()!.periodStartDate | vnDate }} → {{ data()!.periodEndDate | vnDate }}</span>
          </div>
          <table class="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr class="bg-lark-canvas text-lark-subtext">
                <th class="p-2">Phòng ban</th><th class="p-2">Số nhân sự</th><th class="p-2">Tuyển mới</th><th class="p-2">Nghỉ việc</th>
                <th class="p-2">Có mặt</th><th class="p-2">Nghỉ phép</th><th class="p-2">Vắng</th><th class="p-2">Làm thêm (giờ)</th>
                @if (canViewPayroll()) { <th class="p-2">Tổng thu nhập</th><th class="p-2">Thực lĩnh</th> }
              </tr>
            </thead>
            <tbody class="divide-y divide-lark-border">
              @for (dept of data()!.departmentDetails!; track dept.departmentId) {
                <tr>
                  <td class="p-2 font-medium text-lark-text">{{ dept.departmentName }}</td>
                  <td class="p-2">{{ dept.headcount }}</td>
                  <td class="p-2">{{ dept.newHires }}</td>
                  <td class="p-2">{{ dept.resignations }}</td>
                  <td class="p-2">{{ dept.presentDays }}</td>
                  <td class="p-2">{{ dept.paidLeaveDays }}</td>
                  <td class="p-2">{{ dept.unpaidLeaveDays }}</td>
                  <td class="p-2">{{ dept.overtimeHours }}</td>
                  @if (canViewPayroll()) { <td class="p-2 tabular-nums">{{ dept.payrollGross | number:'1.0-0' }}</td><td class="p-2 tabular-nums">{{ dept.payrollNet | number:'1.0-0' }}</td> }
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      <!-- Row 3 (50/50): Attendance Donut & Monthly Payroll Trend -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
          <h2 class="text-[14px] font-semibold text-lark-text mb-4">Tỷ lệ chấm công trong kỳ</h2>
          <div class="h-64 flex items-center justify-center"><canvas #attendanceChartCanvas></canvas></div>
        </div>

        @if (canViewPayroll()) {
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
            <h2 class="text-[14px] font-semibold text-lark-text mb-4" title="Chỉ gồm các kỳ lương đã phát hành trong kỳ báo cáo.">Tổng quỹ lương theo tháng trong năm</h2>
            @if (data()?.monthlyPayrollTrend?.length) {
              <div class="h-64"><canvas #payrollChartCanvas></canvas></div>
            } @else {
              <div class="h-64 flex flex-col items-center justify-center text-center text-[13px] text-lark-muted border border-dashed border-lark-border rounded-[8px]">
                <div class="font-medium text-lark-text">Chưa có dữ liệu quỹ lương</div>
                <div class="mt-1">Chưa có kỳ lương nào được phát hành trong kỳ báo cáo.</div>
              </div>
            }
          </div>
        }
      </div>
      }
    </div>
  `
})
export class AnalyticsComponent implements OnInit, OnDestroy {
  private readonly analyticsService = inject(AnalyticsService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly themeService = inject(ThemeService);
  /** Đổi nền sáng/tối khi đang xem báo cáo thì vẽ lại biểu đồ theo màu mới. */
  private readonly redrawOnTheme = effect(() => {
    this.themeService.theme();
    const d = untracked(() => this.data());
    if (d && this.charts.length > 0) this.renderCharts(d);
  });

  @ViewChild('deptChartCanvas') deptChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('trendChartCanvas') trendChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('attendanceChartCanvas') attendanceChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('payrollChartCanvas') payrollChartCanvas?: ElementRef<HTMLCanvasElement>;

  readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  periodType = 'month';
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();
  selectedDepartmentId: number | null = null;
  fromDate = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;
  toDate = new Date().toISOString().slice(0, 10);

  readonly departments = signal<Pick<Department, 'id' | 'departmentName'>[]>([]);
  readonly data = signal<HrAnalyticsDashboard | null>(null);
  readonly loadError = signal(false);
  readonly canViewPayroll = computed(
    () => this.authService.hasPermission('employees.manage')
      || this.authService.hasPermission('payroll.pay')
      || this.authService.hasPermission('payroll.manage')
      || this.authService.hasPermission('payroll.approve')
  );

  private charts: Chart[] = [];

  ngOnInit(): void {
    this.loadAnalytics();
  }

  ngOnDestroy(): void {
    this.charts.forEach((c) => c.destroy());
  }

  loadAnalytics(): void {
    if (this.periodType === 'custom' && this.fromDate && this.toDate && this.fromDate > this.toDate) {
      this.toastService.show('Khoảng ngày không hợp lệ', 'Ngày kết thúc phải sau ngày bắt đầu.', 'warning');
      return;
    }
    this.loadError.set(false);
    this.analyticsService.getDashboard(this.buildFilters()).subscribe({ next: (res) => {
      this.loadError.set(!res.success);
      if (res.success && res.data) {
        this.data.set(res.data);
        this.departments.set((res.data.departmentDetails ?? []).map((d) => ({
          id: d.departmentId,
          departmentName: d.departmentName
        })));
        afterNextRender(() => this.renderCharts(res.data), { injector: this.injector });
      }
    }, error: () => this.loadError.set(true) });
  }

  onPeriodTypeChange(): void {
    if (this.periodType === 'year') {
      this.fromDate = `${this.selectedYear}-01-01`;
      this.toDate = this.selectedYear === new Date().getFullYear()
        ? new Date().toISOString().slice(0, 10)
        : `${this.selectedYear}-12-31`;
    } else if (this.periodType === 'month') {
      const lastDay = new Date(this.selectedYear, this.selectedMonth, 0).getDate();
      this.fromDate = `${this.selectedYear}-${String(this.selectedMonth).padStart(2, '0')}-01`;
      this.toDate = `${this.selectedYear}-${String(this.selectedMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    }
    this.loadAnalytics();
  }

  onYearChange(): void {
    if (this.periodType === 'year') {
      this.fromDate = `${this.selectedYear}-01-01`;
      this.toDate = this.selectedYear === new Date().getFullYear()
        ? new Date().toISOString().slice(0, 10)
        : `${this.selectedYear}-12-31`;
      this.loadAnalytics();
      return;
    }
    if (this.periodType === 'month') {
      this.onPeriodTypeChange();
      return;
    }
    this.onPeriodTypeChange();
  }

  resetFilters(): void {
    const now = new Date();
    this.periodType = 'month';
    this.selectedMonth = now.getMonth() + 1;
    this.selectedYear = now.getFullYear();
    this.selectedDepartmentId = null;
    this.fromDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    this.toDate = now.toISOString().slice(0, 10);
    this.loadAnalytics();
  }

  private buildFilters(): { year: number; month?: number; departmentId: number | null; fromDate?: string; toDate?: string } {
    const base = {
      year: this.selectedYear,
      departmentId: this.selectedDepartmentId
    };
    if (this.periodType === 'month') {
      return { ...base, month: this.selectedMonth };
    }
    if (this.periodType === 'year') {
      const endDate = this.selectedYear === new Date().getFullYear()
        ? new Date().toISOString().slice(0, 10)
        : `${this.selectedYear}-12-31`;
      return { ...base, fromDate: `${this.selectedYear}-01-01`, toDate: endDate };
    }
    return { ...base, fromDate: this.fromDate, toDate: this.toDate };
  }

  exportReport(format: 'excel' | 'pdf'): void {
    const filters = this.buildFilters();
    this.analyticsService.exportDashboard({ format, ...filters }).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `HR_Analytics_${new Date().toISOString().slice(0, 10)}.${format === 'excel' ? 'xlsx' : 'pdf'}`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.toastService.show('Lỗi', 'Không thể xuất báo cáo.', 'danger')
    });
  }

  private renderCharts(d: HrAnalyticsDashboard): void {
    this.charts.forEach((c) => c.destroy());
    this.charts = [];
    applyChartTheme();

    const palette = ['#3370FF', '#34C759', '#FF9500', '#AF52DE', '#00B42A', '#646A73'];

    if (this.deptChartCanvas) {
      this.charts.push(new Chart(this.deptChartCanvas.nativeElement, {
        type: 'bar',
        data: {
          labels: d.departmentDistribution.map((x) => x.departmentName),
          datasets: [{
            label: 'Nhân sự',
            data: d.departmentDistribution.map((x) => x.employeeCount),
            backgroundColor: d.departmentDistribution.map((_, i) => palette[i % palette.length]),
            borderRadius: 6
          }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 } } } }
      }));
    }

    if (this.trendChartCanvas) {
      const canvas = this.trendChartCanvas.nativeElement;
      const ctx = canvas.getContext('2d');
      const greenGrad = ctx?.createLinearGradient(0, 0, 0, 240);
      greenGrad?.addColorStop(0, 'rgba(52, 199, 89, 0.25)');
      greenGrad?.addColorStop(1, 'rgba(52, 199, 89, 0.0)');

      this.charts.push(new Chart(canvas, {
        type: 'line',
        data: {
          labels: d.headcountTrend.map((t) => t.monthLabel),
          datasets: [
            {
              label: 'Tuyển mới',
              data: d.headcountTrend.map((t) => t.newHires),
              borderColor: '#34C759',
              backgroundColor: greenGrad ?? 'rgba(52, 199, 89, 0.15)',
              tension: 0.4,
              fill: true
            },
            {
              label: 'Nghỉ việc',
              data: d.headcountTrend.map((t) => t.resignations),
              borderColor: '#F54A45',
              backgroundColor: 'rgba(245, 74, 69, 0.08)',
              tension: 0.4,
              fill: true
            }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 } } } }
      }));
    }

    if (this.attendanceChartCanvas) {
      const ab = d.attendanceBreakdown;
      this.charts.push(new Chart(this.attendanceChartCanvas.nativeElement, {
        type: 'doughnut',
        data: {
            labels: ['Đúng giờ', 'Đi muộn', 'Về sớm', 'Nghỉ phép', 'Vắng'],
            datasets: [{
              data: [ab.onTimeCount, ab.lateCount, ab.earlyLeaveCount ?? 0, ab.onLeaveCount, ab.absentCount],
              backgroundColor: ['#34C759', '#FF9500', '#FFCC00', '#AF52DE', '#F54A45']
          }]
        },
        options: { responsive: true, maintainAspectRatio: false }
      }));
    }

    if (this.payrollChartCanvas && d.monthlyPayrollTrend) {
      this.charts.push(new Chart(this.payrollChartCanvas.nativeElement, {
        type: 'bar',
        data: {
          labels: d.monthlyPayrollTrend.map((p) => p.monthLabel),
          datasets: [
            { label: 'Tổng thu nhập (VNĐ)', data: d.monthlyPayrollTrend.map((p) => p.totalGrossSalary), backgroundColor: '#3370FF', borderRadius: 6 },
            { label: 'Thực lĩnh (VNĐ)', data: d.monthlyPayrollTrend.map((p) => p.totalNetSalary), backgroundColor: '#34C759', borderRadius: 6 },
            { label: 'Chi phí công ty (VNĐ)', data: d.monthlyPayrollTrend.map((p) => p.totalEmployerCost ?? 0), backgroundColor: '#FF9500', borderRadius: 6 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false }
      }));
    }
  }
}
