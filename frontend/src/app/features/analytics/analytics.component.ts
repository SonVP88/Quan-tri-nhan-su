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
import { CoreHrService } from '../../core/services/core-hr.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { Department } from '../../core/models/core-hr.model';
import { HrAnalyticsDashboard } from '../../core/models/analytics.model';
import { LarkBadgeComponent } from '../../shared/lark-ui';

Chart.register(...registerables);

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LarkBadgeComponent],
  template: `
    <div class="space-y-5">
      <!-- Header & Filters -->
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Báo cáo &amp; Phân tích Nhân sự (HR Analytics)</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Theo dõi biến động nhân sự, chuyên cần và tổng quỹ lương doanh nghiệp
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select [(ngModel)]="periodType" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
            <option value="month">Theo Tháng</option>
            <option value="quarter">Theo Quý</option>
            <option value="year">Theo Năm</option>
          </select>
          <select [(ngModel)]="selectedMonth" (change)="loadAnalytics()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
            @for (m of months; track m) {
              <option [ngValue]="m">Tháng {{ m }}</option>
            }
          </select>
          <select [(ngModel)]="selectedYear" (change)="loadAnalytics()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
            <option [ngValue]="2025">2025</option>
            <option [ngValue]="2026">2026</option>
          </select>
          <select [(ngModel)]="selectedDepartmentId" (change)="loadAnalytics()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
            <option [ngValue]="null">Tất cả phòng ban</option>
            @for (d of departments(); track d.id) {
              <option [ngValue]="d.id">{{ d.departmentName }}</option>
            }
          </select>
        </div>
      </div>

      <!-- Row 1: 5 KPI Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <a routerLink="/hr/employees" class="bg-lark-surface border border-lark-border hover:border-lark-primary/40 rounded-[8px] p-4 transition-colors">
          <div class="text-[12px] text-lark-muted">Tổng nhân sự</div>
          <div class="flex items-center justify-between mt-2">
            <span class="text-[24px] font-bold text-lark-text">{{ data()?.kpis?.totalEmployees ?? 0 }}</span>
            <lark-badge [variant]="(data()?.kpis?.headcountChangePercent ?? 0) >= 0 ? 'success' : 'danger'">
              {{ (data()?.kpis?.headcountChangePercent ?? 0) >= 0 ? '+' : '' }}{{ data()?.kpis?.headcountChangePercent ?? 0 }}%
            </lark-badge>
          </div>
          <div class="text-[11.5px] text-lark-subtext mt-1">So với tháng trước</div>
        </a>

        <a routerLink="/hr/employees" class="bg-lark-surface border border-lark-border hover:border-lark-primary/40 rounded-[8px] p-4 transition-colors">
          <div class="text-[12px] text-lark-muted">Nhân sự mới</div>
          <div class="text-[24px] font-bold text-lark-success mt-2">+{{ data()?.kpis?.newHiresThisMonth ?? 0 }}</div>
          <div class="text-[11.5px] text-lark-subtext mt-1">Trong tháng {{ selectedMonth }}/{{ selectedYear }}</div>
        </a>

        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tỷ lệ nghỉ việc (Turnover)</div>
          <div class="text-[24px] font-bold text-lark-warning mt-2">{{ data()?.kpis?.turnoverRate ?? 0 }}%</div>
          <div class="text-[11.5px] text-lark-subtext mt-1">Tính theo năm {{ selectedYear }}</div>
        </div>

        <a routerLink="/approvals" class="bg-lark-surface border border-lark-border hover:border-lark-primary/40 rounded-[8px] p-4 transition-colors">
          <div class="text-[12px] text-lark-muted">Đơn chờ duyệt</div>
          <div class="text-[24px] font-bold text-lark-primary mt-2">{{ data()?.kpis?.pendingApprovals ?? 0 }}</div>
          <div class="text-[11.5px] text-lark-primary mt-1">Mở trung tâm duyệt →</div>
        </a>

        <a routerLink="/contracts" class="bg-lark-surface border border-lark-border hover:border-lark-primary/40 rounded-[8px] p-4 transition-colors">
          <div class="text-[12px] text-lark-muted">Hợp đồng sắp hết hạn</div>
          <div class="text-[24px] font-bold text-lark-danger mt-2">{{ data()?.kpis?.expiringContractsCount ?? 0 }}</div>
          <div class="text-[11.5px] text-lark-danger mt-1">Xem danh sách lọc sẵn →</div>
        </a>
      </div>

      <!-- Row 2 (50/50): Department Distribution & 6-Month Headcount Trend -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
          <h2 class="text-[14px] font-semibold text-lark-text mb-4">Cơ cấu nhân sự theo phòng ban</h2>
          <div class="h-64"><canvas #deptChartCanvas></canvas></div>
        </div>

        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
          <h2 class="text-[14px] font-semibold text-lark-text mb-4">Biến động nhân sự 6 tháng gần nhất (Tuyển mới vs Nghỉ việc)</h2>
          <div class="h-64"><canvas #trendChartCanvas></canvas></div>
        </div>
      </div>

      <!-- Row 3 (50/50): Attendance Donut & Monthly Payroll Trend -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
          <h2 class="text-[14px] font-semibold text-lark-text mb-4">Tỷ lệ chấm công tháng hiện tại</h2>
          <div class="h-64 flex items-center justify-center"><canvas #attendanceChartCanvas></canvas></div>
        </div>

        @if (canViewPayroll()) {
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
            <h2 class="text-[14px] font-semibold text-lark-text mb-4">Tổng quỹ lương theo tháng trong năm</h2>
            <div class="h-64"><canvas #payrollChartCanvas></canvas></div>
          </div>
        }
      </div>
    </div>
  `
})
export class AnalyticsComponent implements OnInit, OnDestroy {
  private readonly analyticsService = inject(AnalyticsService);
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);

  @ViewChild('deptChartCanvas') deptChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('trendChartCanvas') trendChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('attendanceChartCanvas') attendanceChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('payrollChartCanvas') payrollChartCanvas?: ElementRef<HTMLCanvasElement>;

  readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  periodType = 'month';
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();
  selectedDepartmentId: number | null = null;

  readonly departments = signal<Department[]>([]);
  readonly data = signal<HrAnalyticsDashboard | null>(null);
  readonly canViewPayroll = computed(
    () => this.authService.hasPermission('payroll.manage') || this.authService.hasPermission('payroll.approve')
  );

  private charts: Chart[] = [];

  ngOnInit(): void {
    this.coreHrService.getDepartments().subscribe((r) => r.success && this.departments.set(r.data));
    this.loadAnalytics();
  }

  ngOnDestroy(): void {
    this.charts.forEach((c) => c.destroy());
  }

  loadAnalytics(): void {
    this.analyticsService.getDashboard({
      year: this.selectedYear,
      month: this.selectedMonth,
      departmentId: this.selectedDepartmentId
    }).subscribe((res) => {
      if (res.success && res.data) {
        this.data.set(res.data);
        setTimeout(() => this.renderCharts(res.data), 0);
      }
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
          labels: ['Đúng giờ', 'Đi muộn', 'Nghỉ phép', 'Vắng'],
          datasets: [{
            data: [ab.onTimeCount, ab.lateCount, ab.onLeaveCount, ab.absentCount],
            backgroundColor: ['#34C759', '#FF9500', '#AF52DE', '#F54A45']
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
            { label: 'Tổng Gross (VNĐ)', data: d.monthlyPayrollTrend.map((p) => p.totalGrossSalary), backgroundColor: '#3370FF', borderRadius: 6 },
            { label: 'Thực lĩnh Net (VNĐ)', data: d.monthlyPayrollTrend.map((p) => p.totalNetSalary), backgroundColor: '#34C759', borderRadius: 6 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false }
      }));
    }
  }
}
