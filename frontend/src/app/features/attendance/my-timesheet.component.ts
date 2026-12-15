import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Calendar, FileCheck2, LucideAngularModule } from 'lucide-angular';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ApprovalService } from '../../core/services/approval.service';
import { ToastService } from '../../core/services/toast.service';
import { AttendanceLogItem, MyTimesheetResponse } from '../../core/models/attendance-leave.model';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

interface CalendarDayCell {
  day: number | null;
  dateStr: string;
  isWeekend: boolean;
  log?: AttendanceLogItem;
}

@Component({
  selector: 'app-my-timesheet',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-5">
      <!-- Header & Month/Year Selector -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Chấm công của tôi</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Theo dõi lịch công hàng tháng và gửi giải trình công nhanh khi thiếu chấm công
          </p>
        </div>

        <div class="flex items-center gap-2">
          <select [(ngModel)]="selectedMonth" (change)="loadTimesheet()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
            @for (m of months; track m) {
              <option [ngValue]="m">Tháng {{ m }}</option>
            }
          </select>
          <select [(ngModel)]="selectedYear" (change)="loadTimesheet()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
            <option [ngValue]="2025">2025</option>
            <option [ngValue]="2026">2026</option>
          </select>
        </div>
      </div>

      <!-- 4 KPI Mini Cards -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng công thực tế</div>
          <div class="text-[22px] font-bold text-lark-text mt-1">{{ timesheet()?.presentDays ?? 0 }} <span class="text-[13px] font-normal text-lark-subtext">ngày</span></div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Đi muộn / Về sớm</div>
          <div class="text-[22px] font-bold text-lark-warning mt-1">{{ timesheet()?.lateDays ?? 0 }} <span class="text-[13px] font-normal text-lark-subtext">lần</span></div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng giờ tăng ca (OT)</div>
          <div class="text-[22px] font-bold text-lark-primary mt-1">{{ timesheet()?.totalOvertimeHours ?? 0 }} <span class="text-[13px] font-normal text-lark-subtext">giờ</span></div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Ngày nghỉ phép</div>
          <div class="text-[22px] font-bold text-purple-600 mt-1">{{ leaveDaysCount() }} <span class="text-[13px] font-normal text-lark-subtext">ngày</span></div>
        </div>
      </div>

      <!-- Legend -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-2.5 flex flex-wrap items-center gap-5 text-[12px] text-lark-subtext">
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-success"></span> Đủ công / WFH</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-warning"></span> Đi muộn / Về sớm</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-purple-600"></span> Nghỉ phép</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-danger"></span> Thiếu công (click để giải trình)</span>
      </div>

      <!-- Calendar Grid (7 columns T2 - CN) -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        <div class="grid grid-cols-7 border-b border-lark-border bg-lark-canvas text-center text-[12px] font-semibold text-lark-subtext">
          <div class="py-2.5">Thứ 2</div>
          <div class="py-2.5">Thứ 3</div>
          <div class="py-2.5">Thứ 4</div>
          <div class="py-2.5">Thứ 5</div>
          <div class="py-2.5">Thứ 6</div>
          <div class="py-2.5 text-lark-muted">Thứ 7</div>
          <div class="py-2.5 text-lark-muted">Chủ nhật</div>
        </div>

        @if (loading()) {
          <lark-skeleton [rows]="5"></lark-skeleton>
        } @else {
          <div class="grid grid-cols-7 divide-x divide-y divide-lark-border">
            @for (cell of calendarCells(); track $index) {
              <div
                class="min-h-[92px] p-2.5 transition-colors flex flex-col justify-between"
                [ngClass]="!cell.day ? 'bg-lark-canvas/40' : cell.isWeekend ? 'bg-[#F9FAFB]' : 'bg-white hover:bg-lark-rowHover/60'"
              >
                @if (cell.day) {
                  <div class="flex items-center justify-between">
                    <span class="text-[12.5px] font-semibold" [class.text-lark-muted]="cell.isWeekend">{{ cell.day }}</span>
                    @if (cell.log) {
                      <span class="w-2.5 h-2.5 rounded-full" [ngClass]="dotClass(cell.log.status)"></span>
                    } @else if (!cell.isWeekend && isPastOrToday(cell.dateStr)) {
                      <span class="w-2.5 h-2.5 rounded-full bg-lark-danger"></span>
                    }
                  </div>

                  @if (cell.log) {
                    <div class="mt-1.5 space-y-0.5 text-[11px]">
                      <div class="text-lark-text font-medium tabular-nums">
                        {{ cell.log.checkInTime ? (cell.log.checkInTime | date:'HH:mm') : '—' }}
                        -
                        {{ cell.log.checkOutTime ? (cell.log.checkOutTime | date:'HH:mm') : '—' }}
                      </div>
                      <div class="text-lark-muted">{{ cell.log.status }}</div>
                    </div>
                  } @else if (!cell.isWeekend && isPastOrToday(cell.dateStr)) {
                    <button
                      type="button"
                      (click)="openExplainDrawer(cell.dateStr)"
                      class="mt-2 text-left text-[11px] font-medium text-lark-primary hover:underline inline-flex items-center gap-1"
                    >
                      <lucide-icon [img]="FileCheckIcon" class="w-3 h-3"></lucide-icon>
                      Gửi giải trình
                    </button>
                  }
                }
              </div>
            }
          </div>
        }
      </div>

      <!-- LarkDrawer: Gửi giải trình công (AttendanceFix) -->
      <lark-drawer
        [open]="drawerOpen()"
        title="Gửi giải trình công (AttendanceFix)"
        [subtitle]="'Ngày ' + fixForm.workDate"
        size="520px"
        (closed)="drawerOpen.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          <div>
            <label class="block font-medium mb-1">Tiêu đề *</label>
            <input [(ngModel)]="fixForm.title" class="w-full px-3 border border-lark-border" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Giờ vào bổ sung *</label>
              <input type="time" [(ngModel)]="fixForm.startTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Giờ ra bổ sung *</label>
              <input type="time" [(ngModel)]="fixForm.endTime" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <div>
            <label class="block font-medium mb-1">Lý do giải trình *</label>
            <textarea [(ngModel)]="fixForm.reason" rows="3" placeholder="VD: Quên chấm công khi đi gặp khách hàng..." class="w-full p-3 border border-lark-border rounded-[6px]"></textarea>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="drawerOpen.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" (click)="submitExplain()">Gửi phê duyệt</lark-button>
        </div>
      </lark-drawer>
    </div>
  `
})
export class MyTimesheetComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly approvalService = inject(ApprovalService);
  private readonly toastService = inject(ToastService);

  readonly CalendarIcon = Calendar;
  readonly FileCheckIcon = FileCheck2;

  readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly drawerOpen = signal(false);
  readonly timesheet = signal<MyTimesheetResponse | null>(null);

  fixForm = {
    title: '',
    workDate: '',
    startTime: '08:30',
    endTime: '17:30',
    reason: ''
  };

  readonly leaveDaysCount = computed(() =>
    this.timesheet()?.logs.filter((l) => l.status === 'OnLeave').length ?? 0
  );

  readonly calendarCells = computed<CalendarDayCell[]>(() => {
    const year = this.selectedYear;
    const month = this.selectedMonth;
    const daysInMonth = new Date(year, month, 0).getDate();
    // Monday = 0 ... Sunday = 6
    const firstDayJs = new Date(year, month - 1, 1).getDay();
    const leadingBlanks = firstDayJs === 0 ? 6 : firstDayJs - 1;

    const logByDate = new Map<string, AttendanceLogItem>();
    for (const l of this.timesheet()?.logs ?? []) {
      logByDate.set(l.workDate, l);
    }

    const cells: CalendarDayCell[] = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ day: null, dateStr: '', isWeekend: false });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(year, month - 1, d).getDay();
      cells.push({
        day: d,
        dateStr,
        isWeekend: dow === 0 || dow === 6,
        log: logByDate.get(dateStr)
      });
    }

    return cells;
  });

  ngOnInit(): void {
    this.loadTimesheet();
  }

  loadTimesheet(): void {
    this.loading.set(true);
    this.attendanceService.getMyTimesheet(this.selectedMonth, this.selectedYear).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.timesheet.set(res.data);
      },
      error: () => this.loading.set(false)
    });
  }

  isPastOrToday(dateStr: string): boolean {
    if (!dateStr) return false;
    return dateStr <= new Date().toISOString().slice(0, 10);
  }

  openExplainDrawer(dateStr: string): void {
    this.fixForm = {
      title: `Giải trình quên chấm công ngày ${dateStr}`,
      workDate: dateStr,
      startTime: '08:30',
      endTime: '17:30',
      reason: ''
    };
    this.drawerOpen.set(true);
  }

  submitExplain(): void {
    this.saving.set(true);
    this.approvalService.createRequest({
      requestType: 'AttendanceFix',
      ...this.fixForm
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.drawerOpen.set(false);
          this.toastService.show('Thành công', 'Đã gửi đơn giải trình công.', 'success');
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể gửi giải trình.', 'danger');
      }
    });
  }

  dotClass(status: string): string {
    switch (status) {
      case 'Present':
      case 'WFH': return 'bg-lark-success';
      case 'Late':
      case 'EarlyLeave': return 'bg-lark-warning';
      case 'OnLeave': return 'bg-purple-600';
      default: return 'bg-lark-danger';
    }
  }
}

