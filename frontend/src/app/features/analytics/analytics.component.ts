import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { Department } from '../../core/models/core-hr.model';
import { HrAnalyticsDashboard } from '../../core/models/analytics.model';
import { LarkBadgeComponent } from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';

Chart.register(...registerables);

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [VnDatePipe, CommonModule, FormsModule, RouterLink, LarkBadgeComponent],
  template: `
    <div class="space-y-5">
      <!-- Header & Filters -->
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Báo cáo &amp; Phân tích Nhân sự</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Theo dõi biến động nhân sự, chuyên cần và tổng quỹ lương doanh nghiệp
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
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
          <button type="button" (click)="exportReport('excel')" class="h-[36px] px-3 border border-lark-border bg-white rounded-[6px] text-[13px] text-lark-primary">Xuất Excel</button>
          <button type="button" (click)="exportReport('pdf')" class="h-[36px] px-3 border border-lark-border bg-white rounded-[6px] text-[13px] text-lark-primary">Xuất PDF</button>
          <button type="button" (click)="resetFilters()" class="h-[36px] px-3 border border-lark-border bg-white rounded-[6px] text-[13px] text-lark-subtext hover:text-lark-primary">Đặt lại</button>
        </div>
      </div>

      <div class="px-3.5 py-2.5 rounded-[8px] bg-lark-light/60 border border-lark-primary/15 text-[12px] text-lark-subtext flex flex-wrap items-center justify-between gap-2">
        <span>Số liệu được lọc theo phạm vi dữ liệu bạn được phân quyền. Rê chuột vào từng chỉ số để xem cách tính.</span>
        @if (data(); as d) {
          <span class="text-lark-muted">Kỳ báo cáo: <strong class="text-lark-text">{{ d.periodStartDate | vnDate }} → {{ d.periodEndDate | vnDate }}</strong></span>
        }
      </div>

      <!-- Row 1: 5 KPI Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <a routerLink="/hr/employees" class="bg-lark-surface border border-lark-border hover:border-lark-primary/40 rounded-[8px] p-4 transition-colors">
          <div class="text-[12px] text-lark-muted" title="Số nhân viên còn làm việc tại thời điểm cuối kỳ báo cáo.">Tổng nhân sự</div>
          <div class="flex items-center justify-between mt-2">
            <span class="text-[24px] font-bold text-lark-text">{{ data()?.kpis?.totalEmployees ?? 0 }}</span>
            <lark-badge [variant]="(data()?.kpis?.headcountChangePercent ?? 0) >= 0 ? 'success' : 'danger'">
              {{ (data()?.kpis?.headcountChangePercent ?? 0) >= 0 ? '+' : '' }}{{ data()?.kpis?.headcountChangePercent ?? 0 }}%
            </lark-badge>
          </div>
          <div class="text-[11.5px] text-lark-subtext mt-1">So với tháng trước</div>
        </a>

        <a routerLink="/hr/employees" class="bg-lark-surface border border-lark-border hover:border-lark-primary/40 rounded-[8px] p-4 transition-colors">
          <div class="text-[12px] text-lark-muted" title="Số nhân viên có ngày vào làm trong kỳ báo cáo.">Nhân sự mới</div>
          <div class="text-[24px] font-bold text-lark-success mt-2">+{{ data()?.kpis?.newHiresThisMonth ?? 0 }}</div>
          <div class="text-[11.5px] text-lark-subtext mt-1">Trong kỳ báo cáo</div>
        </a>

        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted" title="Tỷ lệ nghỉ việc trong kỳ trên số nhân sự trung bình của đầu kỳ và cuối kỳ.">Tỷ lệ nghỉ việc</div>
          <div class="text-[24px] font-bold text-lark-warning mt-2">{{ data()?.kpis?.turnoverRate ?? 0 }}%</div>
          <div class="text-[11.5px] text-lark-subtext mt-1">Tính theo năm {{ selectedYear }}</div>
        </div>

        <a routerLink="/approvals" class="bg-lark-surface border border-lark-border hover:border-lark-primary/40 rounded-[8px] p-4 transition-colors">
          <div class="text-[12px] text-lark-muted" title="Số đơn đang chờ duyệt thuộc phạm vi nhân viên bạn được xem.">Đơn chờ duyệt</div>
          <div class="text-[24px] font-bold text-lark-primary mt-2">{{ data()?.kpis?.pendingApprovals ?? 0 }}</div>
          <div class="text-[11.5px] text-lark-primary mt-1">Mở trung tâm duyệt →</div>
        </a>

        <a routerLink="/contracts" class="bg-lark-surface border border-lark-border hover:border-lark-primary/40 rounded-[8px] p-4 transition-colors">
          <div class="text-[12px] text-lark-muted" title="Hợp đồng đang hiệu lực hết hạn trong vòng 30 ngày tính từ cuối kỳ báo cáo.">Hợp đồng sắp hết hạn</div>
          <div class="text-[24px] font-bold text-lark-danger mt-2">{{ data()?.kpis?.expiringContractsCount ?? 0 }}</div>
          <div class="text-[11.5px] text-lark-danger mt-1">Xem danh sách lọc sẵn →</div>
        </a>
      </div>

      @if (data(); as d) {
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
            <div class="text-[12px] text-lark-muted" title="Số nhân viên đang làm việc tại thời điểm bắt đầu kỳ báo cáo.">Số nhân sự đầu kỳ</div>
            <div class="text-[22px] font-bold text-lark-text mt-1">{{ d.kpis.headcountAtPeriodStart ?? 0 }}</div>
            <div class="text-[11.5px] text-lark-subtext">Nghỉ việc trong kỳ: {{ d.kpis.resignationsInPeriod ?? 0 }}</div>
          </div>
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
            <div class="text-[12px] text-lark-muted" title="Ngày nghỉ có lương/không lương và số dư phép còn lại của nhân viên trong phạm vi.">Nghỉ phép / Quỹ phép</div>
            <div class="text-[22px] font-bold text-lark-text mt-1">{{ d.leaveSummary?.paidLeaveDays ?? 0 }} <span class="text-[12px] font-normal">ngày có lương</span></div>
            <div class="text-[11.5px] text-lark-subtext">Không lương/vắng: {{ d.leaveSummary?.unpaidLeaveDays ?? 0 }} · Phép còn: {{ d.leaveSummary?.leaveBalanceRemaining ?? 0 }}</div>
          </div>
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
            <div class="text-[12px] text-lark-muted" title="Tổng giờ làm thêm ghi nhận trong kỳ và số giờ làm thêm đang chờ duyệt.">Giờ làm thêm</div>
            <div class="text-[22px] font-bold text-lark-warning mt-1">{{ d.overtimeSummary?.totalOvertimeHours ?? 0 }} <span class="text-[12px] font-normal">giờ</span></div>
            <div class="text-[11.5px] text-lark-subtext">Chờ duyệt: {{ d.overtimeSummary?.pendingApprovalHours ?? 0 }} giờ ({{ d.overtimeSummary?.pendingApprovalRequests ?? 0 }} đơn)</div>
          </div>
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
            <div class="text-[12px] text-lark-muted" title="Tỷ lệ vắng tính trên ngày làm việc thực tế của từng nhân viên: theo lịch nhóm chấm công nếu có, nếu chưa phân nhóm thì T2–T6; đã trừ ngày lễ công ty.">Vắng / Đi muộn</div>
            <div class="text-[22px] font-bold text-lark-danger mt-1">{{ d.attendanceBreakdown.absenceRatePercent ?? 0 }}% <span class="text-[12px] font-normal">tỷ lệ vắng</span></div>
            <div class="text-[11.5px] text-lark-subtext">Tổng phút muộn: {{ d.attendanceBreakdown.totalLateMinutes ?? 0 }} · Về sớm: {{ d.attendanceBreakdown.earlyLeaveCount ?? 0 }}</div>
          </div>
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
          <table class="w-full text-left border-collapse text-[12.5px]">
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
              <div class="h-64 flex flex-col items-center justify-center text-center text-[12.5px] text-lark-muted border border-dashed border-lark-border rounded-[8px]">
                <div class="font-medium text-lark-text">Chưa có dữ liệu quỹ lương</div>
                <div class="mt-1">Chưa có kỳ lương nào được phát hành trong kỳ báo cáo.</div>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `
})
export class AnalyticsComponent implements OnInit, OnDestroy {
  private readonly analyticsService = inject(AnalyticsService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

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
    const filters = this.buildFilters();
    this.analyticsService.getDashboard({
      ...filters
    }).subscribe((res) => {
      if (res.success && res.data) {
        this.data.set(res.data);
        this.departments.set((res.data.departmentDetails ?? []).map((d) => ({
          id: d.departmentId,
          departmentName: d.departmentName
        })));
        setTimeout(() => this.renderCharts(res.data), 0);
      }
    });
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
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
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
        options: { responsive: true, maintainAspectRatio: false }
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
