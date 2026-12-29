import { CommonModule } from '@angular/common';
import { Component, effect, ElementRef, inject, Injector, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ThemeService } from '../../core/services/theme.service';
import { WorkTaskService } from '../../core/services/work-task.service';
import { LarkButtonComponent } from '../../shared/lark-ui/lark-button.component';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { Chart, registerables } from 'chart.js';
import { applyChartTheme } from '../../shared/utils/chart-theme';
import type { WorkHubComponent } from './work-hub.component';

Chart.register(...registerables);

/** Dự án: lịch, tiến độ, biểu đồ và tự động hóa. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-work-reports',
  standalone: true,
  imports: [StatusTranslatePipe, VnDatePipe, CommonModule, FormsModule, LarkButtonComponent],
  host: { class: 'block' },
  template: `
    @if (host.activeView() === 'calendar') {
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-[14px] font-semibold text-lark-text">Lịch công việc theo hạn chót</h3>
          <span class="text-[12px] text-lark-muted">{{ host.tasks().length }} công việc</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          @for (t of host.tasks(); track t.id) {
            <div (click)="host.openTaskDetail(t.id)" class="p-3 rounded-[6px] border border-lark-border hover:border-lark-primary cursor-pointer space-y-1">
              <div class="text-[12px] font-semibold text-lark-primary">{{ (t.deadline || t.endDate || 'Chưa đặt hạn') | vnDate }}</div>
              <div class="text-[13px] font-medium text-lark-text truncate">{{ t.title }}</div>
              <div class="text-[12px] text-lark-subtext">{{ host.statusLabel(t.status) }} · {{ t.assigneeName || 'Chưa giao' }}</div>
            </div>
          }
        </div>
      </div>
    }

    @if (host.activeView() === 'gantt') {
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3 overflow-x-auto">
        <h3 class="text-[14px] font-semibold text-lark-text">Biểu đồ tiến độ</h3>
        <div class="space-y-2 min-w-[640px]">
          @for (t of host.tasks(); track t.id) {
            <div class="flex items-center gap-3 text-[13px]">
              <div class="w-56 truncate font-medium text-lark-text cursor-pointer hover:text-lark-primary" (click)="host.openTaskDetail(t.id)">
                {{ t.title }}
              </div>
              <div class="flex-1 h-6 bg-lark-canvas rounded relative overflow-hidden flex items-center px-2">
                <div
                  class="h-4 rounded px-2 text-[12px] text-white font-medium flex items-center truncate"
                  [ngClass]="t.status === 'Done' ? 'bg-lark-success w-full' : t.status === 'InProgress' ? 'bg-lark-primary w-2/3' : 'bg-slate-400 w-1/3'"
                >
                  {{ (t.startDate || '...') | vnDate }} → {{ (t.deadline || t.endDate || '...') | vnDate }}
                </div>
              </div>
            </div>
          }
        </div>
      </div>
    }

    @if (host.activeView() === 'dashboard' && host.whDashboard(); as db) {
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="text-[16px] font-semibold text-lark-text">Tổng quan công việc</h3>
          <span class="text-[13px] font-semibold text-lark-primary">Hoàn thành: {{ db.completionRate }}%</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[12px] text-lark-muted">Tổng</div><div class="text-[18px] font-bold">{{ db.totalTasks }}</div></div>
          <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[12px] text-lark-muted">Chờ làm</div><div class="text-[18px] font-bold">{{ db.todoCount }}</div></div>
          <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[12px] text-lark-muted">Đang làm</div><div class="text-[18px] font-bold text-lark-primary">{{ db.inProgressCount }}</div></div>
          <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[12px] text-lark-muted">Hoàn thành</div><div class="text-[18px] font-bold text-lark-success">{{ db.doneCount }}</div></div>
          <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[12px] text-lark-muted">Quá hạn</div><div class="text-[18px] font-bold text-lark-danger">{{ db.overdueCount }}</div></div>
        </div>

        <!-- Charts -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
            <div class="text-[13px] font-semibold text-lark-text mb-2">Phân bổ theo trạng thái</div>
            <div class="relative h-[230px]"><canvas #statusChartCanvas></canvas></div>
          </div>
          <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
            <div class="text-[13px] font-semibold text-lark-text mb-2">Phân bổ theo mức ưu tiên</div>
            <div class="relative h-[230px]"><canvas #priorityChartCanvas></canvas></div>
          </div>
          <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
            <div class="text-[13px] font-semibold text-lark-text mb-2">Hạn chót 14 ngày tới</div>
            <div class="relative h-[230px]"><canvas #dueChartCanvas></canvas></div>
          </div>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
            <div class="text-[13px] font-semibold text-lark-text mb-2">Khối lượng công việc theo người thực hiện</div>
            <div class="relative h-[260px]"><canvas #workloadChartCanvas></canvas></div>
          </div>
          <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
            <div class="text-[13px] font-semibold text-lark-text mb-3">Tiến độ theo dự án</div>
            @if (db.projectProgress?.length) {
              <div class="space-y-3">
                @for (p of db.projectProgress; track p.projectId) {
                  <div>
                    <div class="flex items-center justify-between text-[12px] mb-1">
                      <span class="font-medium text-lark-text truncate">{{ p.projectName }}</span>
                      <span class="text-lark-subtext">{{ p.done }}/{{ p.total }} ({{ p.total ? (p.done * 100 / p.total | number:'1.0-0') : 0 }}%)</span>
                    </div>
                    <div class="h-2 rounded-full bg-lark-canvas overflow-hidden">
                      <div class="h-full bg-lark-success rounded-full transition-all" [style.width.%]="p.total ? (p.done * 100 / p.total) : 0"></div>
                    </div>
                  </div>
                }
              </div>
            } @else {
              <div class="text-[13px] text-lark-muted py-10 text-center">Chưa có công việc nào thuộc dự án.</div>
            }
          </div>
        </div>
      </div>
    }

    @if (host.activeView() === 'automations') {
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-[14px] font-semibold text-lark-text">Quy tắc Tự động hóa</h3>
          <div class="flex flex-wrap items-center gap-2 text-[13px]">
            <input type="text" [(ngModel)]="newAutomation.name" placeholder="Tên quy tắc..." class="h-[32px] px-2.5 border border-lark-border rounded-[6px]" />
            <select [(ngModel)]="newAutomation.conditionStatus" class="h-[32px] px-2 border border-lark-border rounded-[6px]">
              <option value="Review">Khi chuyển sang Chờ duyệt</option>
              <option value="Done">Khi chuyển sang Hoàn thành</option>
              <option value="InProgress">Khi chuyển sang Đang làm</option>
            </select>
            <lark-button variant="primary" (click)="addAutomation()">+ Thêm quy tắc</lark-button>
          </div>
        </div>
        <div class="space-y-2">
          @for (a of host.whAutomations(); track a.id) {
            <div class="p-3 rounded-[6px] border border-lark-border flex items-center justify-between gap-3 text-[13px]">
              <div>
                <div class="font-medium text-lark-text">{{ a.name }}</div>
                <div class="text-[12px] text-lark-muted">{{ a.triggerEvent | statusTranslate: 'AUTOMATION' }} ({{ (a.conditionStatus | statusTranslate) || 'Mọi trạng thái' }}) → {{ a.actionType | statusTranslate: 'AUTOMATION' }}</div>
              </div>
              <div class="flex items-center gap-2">
                <button type="button" (click)="toggleAutomation(a.id)" class="px-2.5 py-1 rounded text-[12px] border border-lark-border">
                  {{ a.isActive ? 'Đang bật' : 'Đang tắt' }}
                </button>
                <button type="button" (click)="deleteAutomation(a.id)" class="text-lark-danger text-[12px] hover:underline">Xóa</button>
              </div>
            </div>
          }
        </div>
      </div>
    }
  `
})
export class WorkReportsComponent implements OnInit, OnDestroy {
  @Input({ required: true }) host!: WorkHubComponent;

  private readonly api = inject(WorkTaskService);

  newAutomation = { name: '', conditionStatus: 'Review' };

  addAutomation(): void {
    if (!this.newAutomation.name.trim()) return;
    this.api.createAutomation({
      name: this.newAutomation.name.trim(),
      triggerEvent: 'StatusChanged',
      conditionStatus: this.newAutomation.conditionStatus,
      actionType: 'NotifyAssignee'
    }).subscribe({
      next: (res) => {
        if (res.success) {
          this.newAutomation.name = '';
          this.host.switchToAutomations();
        }
      }
    });
  }

  toggleAutomation(id: number): void {
    this.api.toggleAutomation(id).subscribe({ next: () => this.host.switchToAutomations() });
  }

  deleteAutomation(id: number): void {
    this.api.deleteAutomation(id).subscribe({ next: () => this.host.switchToAutomations() });
  }

  private readonly injector = inject(Injector);
  private readonly themeService = inject(ThemeService);
  @ViewChild('statusChartCanvas') statusChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('priorityChartCanvas') priorityChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('dueChartCanvas') dueChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('workloadChartCanvas') workloadChartCanvas?: ElementRef<HTMLCanvasElement>;
  private dashCharts: Chart[] = [];

  ngOnInit(): void {
    effect(() => {
      this.themeService.theme();
      const view = this.host.activeView();
      const db = this.host.whDashboard();
      this.host.tasks();
      if (view === 'dashboard' && db) {
        setTimeout(() => {
          if (this.host.activeView() === 'dashboard' && this.statusChartCanvas) this.renderDashboardCharts();
        }, 80);
      } else {
        this.destroyCharts();
      }
    }, { injector: this.injector });
  }

  ngOnDestroy(): void {
    this.destroyCharts();
  }

  private destroyCharts(): void {
    this.dashCharts.forEach((c) => c.destroy());
    this.dashCharts = [];
  }

  private renderDashboardCharts(): void {
    const db = this.host.whDashboard();
    if (!db) return;
    this.destroyCharts();
    applyChartTheme();
    const tick = '#8F959E';
    const grid = 'rgba(143,149,158,0.2)';
    const legend = { position: 'bottom' as const, labels: { color: tick, boxWidth: 10, font: { size: 11 } } };

    if (this.statusChartCanvas) {
      this.dashCharts.push(new Chart(this.statusChartCanvas.nativeElement, {
        type: 'doughnut',
        data: {
          labels: ['Chờ làm', 'Đang làm', 'Chờ duyệt', 'Hoàn thành'],
          datasets: [{ data: [db.todoCount, db.inProgressCount, db.reviewCount ?? 0, db.doneCount], backgroundColor: ['#BBBFC4', '#3370FF', '#FF8800', '#00B42A'], borderWidth: 0 }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend } }
      }));
    }

    if (this.priorityChartCanvas) {
      const order = ['Urgent', 'High', 'Medium', 'Low'];
      const labels: Record<string, string> = { Urgent: 'Khẩn cấp', High: 'Cao', Medium: 'Trung bình', Low: 'Thấp' };
      const colors: Record<string, string> = { Urgent: '#F54A45', High: '#FF8800', Medium: '#3370FF', Low: '#BBBFC4' };
      const byP = (db.byPriority ?? {}) as Record<string, number>;
      const keys = order.filter((k) => byP[k] !== undefined);
      this.dashCharts.push(new Chart(this.priorityChartCanvas.nativeElement, {
        type: 'bar',
        data: { labels: keys.map((k) => labels[k]), datasets: [{ data: keys.map((k) => byP[k]), backgroundColor: keys.map((k) => colors[k]), borderRadius: 4 }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { x: { ticks: { color: tick }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: tick, precision: 0 }, grid: { color: grid } } }
        }
      }));
    }

    const list = this.host.tasks();

    if (this.dueChartCanvas) {
      const days: string[] = [];
      const counts: number[] = [];
      const today = new Date();
      for (let i = 0; i < 14; i++) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        days.push(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`);
        counts.push(list.filter((t) => t.status !== 'Done' && t.status !== 'Cancelled' && String(t.deadline ?? t.endDate ?? '').slice(0, 10) === key).length);
      }
      this.dashCharts.push(new Chart(this.dueChartCanvas.nativeElement, {
        type: 'line',
        data: { labels: days, datasets: [{ data: counts, borderColor: '#3370FF', backgroundColor: 'rgba(51,112,255,0.15)', fill: true, tension: 0.3, pointRadius: 3 }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { x: { ticks: { color: tick, maxRotation: 0, autoSkip: true }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: tick, precision: 0 }, grid: { color: grid } } }
        }
      }));
    }

    if (this.workloadChartCanvas) {
      const map = new Map<string, { open: number; done: number }>();
      for (const t of list) {
        const names = t.assignees?.length ? t.assignees.map((a: any) => a.fullName ?? a.name) : [t.assigneeName || 'Chưa giao'];
        for (const n of names) {
          const cur = map.get(n) ?? { open: 0, done: 0 };
          if (t.status === 'Done') cur.done++; else cur.open++;
          map.set(n, cur);
        }
      }
      const rows = [...map.entries()].sort((a, b) => (b[1].open + b[1].done) - (a[1].open + a[1].done)).slice(0, 8);
      this.dashCharts.push(new Chart(this.workloadChartCanvas.nativeElement, {
        type: 'bar',
        data: {
          labels: rows.map((r) => r[0]),
          datasets: [
            { label: 'Đang xử lý', data: rows.map((r) => r[1].open), backgroundColor: '#3370FF', borderRadius: 3 },
            { label: 'Hoàn thành', data: rows.map((r) => r[1].done), backgroundColor: '#00B42A', borderRadius: 3 }
          ]
        },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false,
          plugins: { legend },
          scales: { x: { stacked: true, beginAtZero: true, ticks: { color: tick, precision: 0 }, grid: { color: grid } }, y: { stacked: true, ticks: { color: tick }, grid: { display: false } } }
        }
      }));
    }
  }
}
