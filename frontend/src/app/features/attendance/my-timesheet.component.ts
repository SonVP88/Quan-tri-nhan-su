import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ChevronLeft, ChevronRight, FileCheck2, LucideAngularModule } from 'lucide-angular';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ApprovalService } from '../../core/services/approval.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AttendanceLogItem,
  MyTimesheetDayItem,
  MyTimesheetResponse
} from '../../core/models/attendance-leave.model';
import { LarkButtonComponent, LarkDrawerComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

interface CalendarDayCell {
  day: number | null;
  dateStr: string;
  isWeekend: boolean;
  meta?: MyTimesheetDayItem;
  log?: AttendanceLogItem;
}

@Component({
  selector: 'app-my-timesheet',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkButtonComponent,
    LarkDrawerComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-5">
      <!-- Header & Month Navigation -->
      <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Chấm công của tôi</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Theo dõi lịch công hàng tháng và gửi giải trình công nhanh khi thiếu chấm công
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex items-center border border-lark-border rounded-[6px] bg-white overflow-hidden">
            <button
              type="button"
              title="Tháng trước"
              (click)="prevMonth()"
              class="h-[36px] w-9 inline-flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
            >
              <lucide-icon [img]="ChevronLeftIcon" class="w-4 h-4"></lucide-icon>
            </button>
            <select
              [(ngModel)]="selectedMonth"
              (change)="loadTimesheet()"
              class="h-[36px] px-2 border-x border-lark-border bg-white text-[13px] outline-none"
            >
              @for (m of months; track m) {
                <option [ngValue]="m">Tháng {{ m }}</option>
              }
            </select>
            <select
              [(ngModel)]="selectedYear"
              (change)="loadTimesheet()"
              class="h-[36px] px-2 bg-white text-[13px] outline-none"
            >
              @for (y of years; track y) {
                <option [ngValue]="y">{{ y }}</option>
              }
            </select>
            <button
              type="button"
              title="Tháng sau"
              (click)="nextMonth()"
              class="h-[36px] w-9 inline-flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors border-l border-lark-border"
            >
              <lucide-icon [img]="ChevronRightIcon" class="w-4 h-4"></lucide-icon>
            </button>
          </div>
          <button
            type="button"
            (click)="goToday()"
            class="h-[36px] px-3 rounded-[6px] border border-lark-border bg-white text-[13px] font-medium text-lark-text hover:bg-lark-rowHover transition-colors"
          >
            Hôm nay
          </button>
        </div>
      </div>

      <!-- KPI Cards -->
      <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <div class="bg-lark-surface border border-lark-border rounded-[10px] p-4">
          <div class="flex items-center justify-between">
            <div class="text-[12px] text-lark-muted">Công thực tế</div>
            <span class="w-2 h-2 rounded-full bg-lark-success"></span>
          </div>
          <div class="text-[22px] font-bold text-lark-text mt-1 tabular-nums">
            {{ timesheet()?.presentDays ?? 0 }}
            <span class="text-[13px] font-normal text-lark-subtext">ngày</span>
          </div>
          <div class="text-[11px] text-lark-muted mt-1">
            Công chuẩn: {{ standardWorkDays() }} ngày
          </div>
        </div>

        <div class="bg-lark-surface border border-lark-border rounded-[10px] p-4">
          <div class="flex items-center justify-between">
            <div class="text-[12px] text-lark-muted">Thiếu công</div>
            <span class="w-2 h-2 rounded-full bg-lark-danger"></span>
          </div>
          <div class="text-[22px] font-bold text-lark-danger mt-1 tabular-nums">
            {{ missingDaysCount() }}
            <span class="text-[13px] font-normal text-lark-subtext">ngày</span>
          </div>
          <div class="text-[11px] text-lark-muted mt-1">
            @if (pendingExplanationCount() > 0) {
              {{ pendingExplanationCount() }} ngày chờ duyệt giải trình
            } @else {
              Trong tháng {{ timesheet()?.month ?? selectedMonth }}/{{ timesheet()?.year ?? selectedYear }}
            }
          </div>
        </div>

        <div class="bg-lark-surface border border-lark-border rounded-[10px] p-4">
          <div class="flex items-center justify-between">
            <div class="text-[12px] text-lark-muted">Đi muộn / Về sớm</div>
            <span class="w-2 h-2 rounded-full bg-lark-warning"></span>
          </div>
          <div class="text-[22px] font-bold text-lark-warning mt-1 tabular-nums">
            {{ timesheet()?.lateDays ?? 0 }}
            <span class="text-[13px] font-normal text-lark-subtext">lần</span>
          </div>
          <div class="text-[11px] text-lark-muted mt-1">Theo dữ liệu chấm công</div>
        </div>

        <div class="bg-lark-surface border border-lark-border rounded-[10px] p-4">
          <div class="flex items-center justify-between">
            <div class="text-[12px] text-lark-muted">Tổng giờ tăng ca (OT)</div>
            <span class="w-2 h-2 rounded-full bg-lark-primary"></span>
          </div>
          <div class="text-[22px] font-bold text-lark-primary mt-1 tabular-nums">
            {{ timesheet()?.totalOvertimeHours ?? 0 }}
            <span class="text-[13px] font-normal text-lark-subtext">giờ</span>
          </div>
          <div class="text-[11px] text-lark-muted mt-1">Tổng giờ làm thêm</div>
        </div>

        <div class="bg-lark-surface border border-lark-border rounded-[10px] p-4">
          <div class="flex items-center justify-between">
            <div class="text-[12px] text-lark-muted">Ngày nghỉ phép</div>
            <span class="w-2 h-2 rounded-full bg-purple-600"></span>
          </div>
          <div class="text-[22px] font-bold text-purple-600 mt-1 tabular-nums">
            {{ leaveDaysCount() }}
            <span class="text-[13px] font-normal text-lark-subtext">ngày</span>
          </div>
          <div class="text-[11px] text-lark-muted mt-1">Đơn nghỉ đã ghi nhận</div>
        </div>
      </div>

      <!-- Today strip -->
      @if (isCurrentMonth() && timesheet(); as ts) {
        <div class="bg-lark-surface border border-lark-border rounded-[10px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" [ngClass]="ts.todayLog ? dotClass(ts.todayLog.status) : 'bg-lark-muted'"></span>
            <div>
              <div class="text-[13px] font-medium text-lark-text">Hôm nay, {{ todayLabel() }}</div>
              <div class="text-[12px] text-lark-subtext">
                @if (ts.todayLog) {
                  {{ ts.todayLog.checkInTime ? (ts.todayLog.checkInTime | date:'HH:mm') : '—' }} - {{ ts.todayLog.checkOutTime ? (ts.todayLog.checkOutTime | date:'HH:mm') : '—' }}
                  · {{ statusLabel(ts.todayLog.status) }}
                } @else {
                  Chưa chấm công hôm nay
                }
              </div>
            </div>
          </div>
          @if (!ts.todayLog) {
            <a routerLink="/dashboard" class="text-[12.5px] font-medium text-lark-primary hover:underline">
              Chấm công ngay →
            </a>
          }
        </div>
      }

      <!-- Legend -->
      <div class="bg-lark-surface border border-lark-border rounded-[10px] px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-lark-subtext">
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-success"></span> Đủ công / WFH</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-warning"></span> Đi muộn / Về sớm</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-purple-600"></span> Nghỉ phép</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-danger"></span> Thiếu công (có thể giải trình)</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-amber-400"></span> Chờ duyệt giải trình</span>
      </div>

      <!-- Calendar -->
      <div class="bg-lark-surface border border-lark-border rounded-[10px] overflow-hidden">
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
        } @else if (errorMessage()) {
          <div class="py-14 px-4 text-center">
            <div class="text-[13px] text-lark-subtext">{{ errorMessage() }}</div>
            <button
              type="button"
              (click)="loadTimesheet()"
              class="mt-3 h-[32px] px-3 rounded-[6px] border border-lark-border bg-white text-[12.5px] font-medium text-lark-text hover:bg-lark-rowHover"
            >
              Thử lại
            </button>
          </div>
        } @else {
          <div class="grid grid-cols-7 divide-x divide-y divide-lark-border">
            @for (cell of calendarCells(); track $index) {
              <div
                class="min-h-[98px] p-2.5 transition-colors flex flex-col"
                [ngClass]="cellBackgroundClass(cell)"
              >
                @if (cell.day) {
                  <div class="flex items-start justify-between gap-1">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="text-[12.5px] font-semibold tabular-nums" [ngClass]="dayNumberClass(cell)">{{ cell.day }}</span>
                      @if (isToday(cell)) {
                        <span class="px-1.5 py-0.5 rounded-[4px] bg-lark-light text-lark-primary text-[10px] font-semibold">Hôm nay</span>
                      }
                    </div>
                    @if (cell.log) {
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" [ngClass]="dotClass(cell.log.status)"></span>
                    } @else if (isPastMissing(cell)) {
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" [ngClass]="cell.meta?.hasPendingExplanation ? 'bg-amber-400' : 'bg-lark-danger'"></span>
                    }
                  </div>

                  @if (cell.log) {
                    <div class="mt-1.5 space-y-0.5 text-[11px]">
                      <div class="text-lark-text font-medium tabular-nums">
                        {{ cell.log.checkInTime ? (cell.log.checkInTime | date:'HH:mm') : '—' }}
                        -
                        {{ cell.log.checkOutTime ? (cell.log.checkOutTime | date:'HH:mm') : '—' }}
                      </div>
                      <div class="text-[10.5px] font-medium" [ngClass]="logStatusClass(cell)">
                        {{ logDisplayStatus(cell) }}
                      </div>
                    </div>
                  } @else if (cell.meta?.isHoliday) {
                    <div class="mt-2 text-[11px] text-lark-subtext truncate" [title]="cell.meta?.holidayName || 'Nghỉ lễ'">
                      {{ cell.meta?.holidayName || 'Nghỉ lễ' }}
                    </div>
                  } @else if (isPastMissing(cell) && cell.meta?.hasPendingExplanation) {
                    <div class="mt-2 text-[11px] font-medium text-lark-warning leading-snug">Chờ duyệt giải trình</div>
                  } @else if (isPastMissing(cell)) {
                    <div class="mt-2 space-y-1">
                      <div class="text-[11px] font-medium text-lark-danger">Thiếu công</div>
                      <button
                        type="button"
                        (click)="openExplainDrawer(cell.dateStr)"
                        class="text-[11px] font-medium text-lark-primary hover:underline inline-flex items-center gap-1"
                      >
                        <lucide-icon [img]="FileCheckIcon" class="w-3 h-3"></lucide-icon>
                        Giải trình
                      </button>
                    </div>
                  } @else if (isToday(cell) && cell.meta?.isWorkingDay) {
                    <div class="mt-2 text-[11px] text-lark-subtext">Chưa chấm công</div>
                  } @else if (!cell.meta?.isWorkingDay && !cell.isWeekend && cell.meta?.isEmploymentDay && !cell.meta?.isHoliday) {
                    <div class="mt-2 text-[11px] text-lark-muted">Ngày nghỉ</div>
                  }
                }
              </div>
            }
          </div>
        }
      </div>

      <!-- Drawer: Gửi giải trình công -->
      <lark-drawer
        [open]="drawerOpen()"
        title="Gửi giải trình công"
        [subtitle]="'Ngày ' + formatDateLong(fixForm.workDate)"
        size="520px"
        (closed)="drawerOpen.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          <div class="p-3 rounded-[8px] bg-lark-canvas/60 border border-lark-border text-[12px] text-lark-subtext">
            Đơn giải trình sẽ được gửi tới người phê duyệt. Sau khi được duyệt, giờ công sẽ được cập nhật vào bảng chấm công.
          </div>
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

  readonly ChevronLeftIcon = ChevronLeft;
  readonly ChevronRightIcon = ChevronRight;
  readonly FileCheckIcon = FileCheck2;

  readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly years = Array.from({ length: 9 }, (_, index) => new Date().getFullYear() - 4 + index);
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly drawerOpen = signal(false);
  readonly timesheet = signal<MyTimesheetResponse | null>(null);
  readonly errorMessage = signal<string | null>(null);

  fixForm = {
    title: '',
    workDate: '',
    startTime: '08:30',
    endTime: '17:30',
    reason: ''
  };

  readonly leaveDaysCount = computed(() =>
    this.timesheet()?.logs.filter((log) => log.status === 'OnLeave').length ?? 0
  );

  readonly todayStr = computed(() => this.timesheet()?.today ?? this.localDateString(new Date()));

  readonly todayLabel = computed(() => this.formatDateLong(this.todayStr()));

  readonly isCurrentMonth = computed(() => {
    const ts = this.timesheet();
    if (!ts) return false;
    const now = new Date();
    return ts.month === now.getMonth() + 1 && ts.year === now.getFullYear();
  });

  readonly standardWorkDays = computed(() => {
    const ts = this.timesheet();
    if (!ts) return 0;
    if (ts?.standardWorkDays !== undefined) return ts.standardWorkDays;
    return this.calendarCells().filter((cell) => cell.day && cell.meta?.isWorkingDay).length;
  });

  readonly missingDaysCount = computed(() => {
    const ts = this.timesheet();
    if (!ts) return 0;
    if (ts?.missingDays !== undefined) return ts.missingDays;
    return this.calendarCells().filter((cell) => cell.day && cell.meta?.isWorkingDay && !cell.log && this.isPast(cell.dateStr)).length;
  });

  readonly pendingExplanationCount = computed(() =>
    this.calendarCells().filter((cell) => cell.day && !cell.log && cell.meta?.hasPendingExplanation).length
  );

  readonly calendarCells = computed<CalendarDayCell[]>(() => {
    const year = this.selectedYear;
    const month = this.selectedMonth;
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstDayJs = new Date(year, month - 1, 1).getDay();
    const leadingBlanks = firstDayJs === 0 ? 6 : firstDayJs - 1;

    const logByDate = new Map<string, AttendanceLogItem>();
    for (const log of this.timesheet()?.logs ?? []) {
      logByDate.set(log.workDate, log);
    }
    const metaByDate = new Map<string, MyTimesheetDayItem>();
    for (const day of this.timesheet()?.days ?? []) {
      metaByDate.set(day.workDate, day);
    }

    const cells: CalendarDayCell[] = [];
    for (let index = 0; index < leadingBlanks; index++) {
      cells.push({ day: null, dateStr: '', isWeekend: false });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dow = new Date(year, month - 1, day).getDay();
      const isWeekend = dow === 0 || dow === 6;
      const meta = metaByDate.get(dateStr) ?? {
        workDate: dateStr,
        isWorkingDay: !isWeekend,
        isHoliday: false,
        isEmploymentDay: true,
        holidayName: null,
        hasPendingExplanation: false
      };
      cells.push({ day, dateStr, isWeekend, meta, log: logByDate.get(dateStr) });
    }

    while (cells.length % 7 !== 0) {
      cells.push({ day: null, dateStr: '', isWeekend: false });
    }
    return cells;
  });

  ngOnInit(): void {
    this.loadTimesheet();
  }

  loadTimesheet(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.attendanceService.getMyTimesheet(this.selectedMonth, this.selectedYear).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success && res.data) {
          this.timesheet.set(res.data);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.timesheet.set(null);
        this.errorMessage.set(err?.error?.message || 'Không thể tải dữ liệu chấm công.');
      }
    });
  }

  prevMonth(): void {
    if (this.selectedMonth === 1) {
      this.selectedMonth = 12;
      this.selectedYear -= 1;
    } else {
      this.selectedMonth -= 1;
    }
    this.loadTimesheet();
  }

  nextMonth(): void {
    if (this.selectedMonth === 12) {
      this.selectedMonth = 1;
      this.selectedYear += 1;
    } else {
      this.selectedMonth += 1;
    }
    this.loadTimesheet();
  }

  goToday(): void {
    const now = new Date();
    this.selectedMonth = now.getMonth() + 1;
    this.selectedYear = now.getFullYear();
    this.loadTimesheet();
  }

  isToday(cell: CalendarDayCell): boolean {
    return !!cell.dateStr && cell.dateStr === this.todayStr();
  }

  isPast(dateStr: string): boolean {
    return !!dateStr && dateStr < this.todayStr();
  }

  isPastMissing(cell: CalendarDayCell): boolean {
    return !!cell.day && !!cell.meta?.isWorkingDay && !cell.log && this.isPast(cell.dateStr);
  }

  cellBackgroundClass(cell: CalendarDayCell): string {
    if (!cell.day) return 'bg-lark-canvas/30';
    if (this.isToday(cell)) return 'bg-lark-light/40 ring-1 ring-inset ring-lark-primary/25';
    if (this.isPastMissing(cell)) return cell.meta?.hasPendingExplanation ? 'bg-amber-50/70' : 'bg-red-50/60';
    if (cell.log && cell.meta && !cell.meta.isWorkingDay) return 'bg-emerald-50/50';
    if (cell.meta && !cell.meta.isWorkingDay) return 'bg-[#F9FAFB]';
    return 'bg-white hover:bg-lark-rowHover/50';
  }

  dayNumberClass(cell: CalendarDayCell): string {
    if (this.isToday(cell)) return 'text-lark-primary';
    if (cell.meta && !cell.meta.isWorkingDay) return 'text-lark-muted';
    return 'text-lark-text';
  }

  logDisplayStatus(cell: CalendarDayCell): string {
    if (!cell.log) return '';
    const meta = cell.meta;
    if (meta && !meta.isWorkingDay && (cell.log.status === 'Present' || cell.log.status === 'WFH')) {
      return meta.isHoliday ? 'Làm việc ngày lễ' : 'Làm thêm ngày nghỉ';
    }
    return this.statusLabel(cell.log.status);
  }

  logStatusClass(cell: CalendarDayCell): string {
    switch (cell.log?.status) {
      case 'Present':
      case 'WFH': return 'text-lark-success';
      case 'Late':
      case 'EarlyLeave': return 'text-lark-warning';
      case 'OnLeave': return 'text-purple-600';
      case 'Absent': return 'text-lark-danger';
      default: return 'text-lark-subtext';
    }
  }

  statusLabel(status?: string): string {
    switch (status) {
      case 'Present': return 'Đủ công';
      case 'WFH': return 'Làm từ xa (WFH)';
      case 'Late': return 'Đi muộn';
      case 'EarlyLeave': return 'Về sớm';
      case 'Absent': return 'Vắng mặt';
      case 'OnLeave': return 'Nghỉ phép';
      case 'Holiday': return 'Ngày lễ';
      default: return status || '—';
    }
  }

  dotClass(status: string): string {
    switch (status) {
      case 'Present':
      case 'WFH': return 'bg-lark-success';
      case 'Late':
      case 'EarlyLeave': return 'bg-lark-warning';
      case 'OnLeave': return 'bg-purple-600';
      case 'Absent': return 'bg-lark-danger';
      default: return 'bg-lark-muted';
    }
  }

  openExplainDrawer(dateStr: string): void {
    this.fixForm = {
      title: `Giải trình công ngày ${this.formatDateShort(dateStr)}`,
      workDate: dateStr,
      startTime: '08:30',
      endTime: '17:30',
      reason: ''
    };
    this.drawerOpen.set(true);
  }

  submitExplain(): void {
    if (!this.fixForm.title.trim() || !this.fixForm.startTime || !this.fixForm.endTime || !this.fixForm.reason.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập đầy đủ tiêu đề, giờ vào/ra và lý do giải trình.', 'warning');
      return;
    }
    if (this.fixForm.endTime <= this.fixForm.startTime) {
      this.toastService.show('Giờ không hợp lệ', 'Giờ ra phải lớn hơn giờ vào.', 'warning');
      return;
    }
    this.saving.set(true);
    this.approvalService.createRequest({
      requestType: 'AttendanceFix',
      ...this.fixForm,
      title: this.fixForm.title.trim(),
      reason: this.fixForm.reason.trim()
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.drawerOpen.set(false);
          this.toastService.show('Thành công', 'Đã gửi đơn giải trình công.', 'success');
          this.loadTimesheet();
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể gửi giải trình.', 'danger');
      }
    });
  }

  formatDateShort(dateStr: string): string {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  }

  formatDateLong(dateStr: string): string {
    if (!dateStr) return '';
    const date = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(date.getTime())) return this.formatDateShort(dateStr);
    const text = date.toLocaleDateString('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  private localDateString(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
}
