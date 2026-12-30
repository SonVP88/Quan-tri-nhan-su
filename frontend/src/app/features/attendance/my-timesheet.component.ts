import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ChevronLeft, ChevronRight, FileCheck2, LucideAngularModule } from 'lucide-angular';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ApprovalService } from '../../core/services/approval.service';
import { ToastService } from '../../core/services/toast.service';
import { MyAttendanceConfirmComponent } from './my-attendance-confirm.component';
import {
  AttendanceLogItem,
  MyTimesheetDayItem,
  MyTimesheetResponse
} from '../../core/models/attendance-leave.model';
import { LarkButtonComponent, LarkDrawerComponent, LarkSkeletonComponent, LarkPageHeaderComponent, LarkStatComponent } from '../../shared/lark-ui';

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
    MyAttendanceConfirmComponent,
    LarkStatComponent,
    LarkPageHeaderComponent,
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
      <lark-page-header heading="Chấm công của tôi" description="Lịch công theo tháng; gửi đơn khi thiếu công, đi muộn hoặc về sớm">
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
      </lark-page-header>

      <app-my-attendance-confirm [month]="selectedMonth" [year]="selectedYear"></app-my-attendance-confirm>

      <!-- Today strip -->
      @if (isCurrentMonth() && timesheet(); as ts) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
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
          @if (!ts.todayLog?.checkOutTime) {
            <a routerLink="/dashboard" data-testid="go-check" class="w-full sm:w-auto h-[40px] sm:h-[36px] px-4 rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[14px] font-medium inline-flex items-center justify-center">
              {{ ts.todayLog ? 'Chấm công ra' : 'Chấm công vào' }}
            </a>
          }
        </div>
      }

      <!-- KPI Cards -->
      <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <lark-stat label="Công thực tế" [value]="timesheet()?.presentDays ?? 0" unit="ngày" [note]="'Công chuẩn: ' + standardWorkDays() + ' ngày'"></lark-stat>
        <lark-stat label="Thiếu công" [value]="missingDaysCount()" unit="ngày" tone="danger"
          [note]="pendingExplanationCount() > 0 ? pendingExplanationCount() + ' ngày chờ duyệt giải trình' : 'Trong tháng ' + (timesheet()?.month ?? selectedMonth) + '/' + (timesheet()?.year ?? selectedYear)"></lark-stat>
        <lark-stat label="Đi muộn / Về sớm" [value]="timesheet()?.lateDays ?? 0" unit="lần" tone="warning"
          [note]="pendingLateFixCount() > 0 ? pendingLateFixCount() + ' ngày chờ duyệt sửa công' : 'Theo dữ liệu chấm công'"></lark-stat>
        <lark-stat label="Làm thêm" [value]="timesheet()?.totalOvertimeHours ?? 0" unit="giờ" tone="primary" note="Tổng giờ làm thêm"></lark-stat>
        <lark-stat label="Nghỉ phép" [value]="leaveDaysCount()" unit="ngày" tone="purple" note="Đơn nghỉ đã ghi nhận"></lark-stat>
      </div>

      <!-- Legend -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-lark-subtext">
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-success"></span> Đủ công / Làm từ xa</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-warning"></span> Đi muộn / Về sớm (có thể xin sửa công)</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-purple-600"></span> Nghỉ phép</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-lark-danger"></span> Thiếu công (có thể giải trình)</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-amber-400"></span> Chờ duyệt đơn</span>
      </div>

      <!-- Calendar -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        <div class="grid grid-cols-7 border-b border-lark-border bg-lark-canvas text-center text-[12px] font-semibold text-lark-subtext">
          <div class="py-2.5"><span class="sm:hidden">T2</span><span class="hidden sm:inline">Thứ 2</span></div>
          <div class="py-2.5"><span class="sm:hidden">T3</span><span class="hidden sm:inline">Thứ 3</span></div>
          <div class="py-2.5"><span class="sm:hidden">T4</span><span class="hidden sm:inline">Thứ 4</span></div>
          <div class="py-2.5"><span class="sm:hidden">T5</span><span class="hidden sm:inline">Thứ 5</span></div>
          <div class="py-2.5"><span class="sm:hidden">T6</span><span class="hidden sm:inline">Thứ 6</span></div>
          <div class="py-2.5 text-lark-muted"><span class="sm:hidden">T7</span><span class="hidden sm:inline">Thứ 7</span></div>
          <div class="py-2.5 text-lark-muted"><span class="sm:hidden">CN</span><span class="hidden sm:inline">Chủ nhật</span></div>
        </div>

        @if (loading()) {
          <lark-skeleton [rows]="5"></lark-skeleton>
        } @else if (errorMessage()) {
          <div class="py-14 px-4 text-center">
            <div class="text-[13px] text-lark-subtext">{{ errorMessage() }}</div>
            <button
              type="button"
              (click)="loadTimesheet()"
              class="mt-3 h-[32px] px-3 rounded-[6px] border border-lark-border bg-white text-[13px] font-medium text-lark-text hover:bg-lark-rowHover"
            >
              Thử lại
            </button>
          </div>
        } @else {
          <div class="grid grid-cols-7 divide-x divide-y divide-lark-border">
            @for (cell of calendarCells(); track $index) {
              <div
                class="relative min-h-[66px] sm:min-h-[98px] p-1.5 sm:p-2.5 transition-colors flex flex-col"
                [ngClass]="cellBackgroundClass(cell)"
                [class.max-sm:!bg-lark-light]="!!cell.day && cell.dateStr === selectedDate()"
              >
                @if (cell.day) {
                  <div class="flex items-start justify-between gap-1">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="text-[13px] font-semibold tabular-nums" [ngClass]="dayNumberClass(cell)">{{ cell.day }}</span>
                      @if (isToday(cell)) {
                        <span class="hidden sm:inline px-1.5 py-0.5 rounded-[4px] bg-lark-light text-lark-primary text-[12px] font-semibold">Hôm nay</span>
                      }
                    </div>
                    @if (cell.log) {
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" [ngClass]="dotClass(cell.log.status)"></span>
                    } @else if (isPastMissing(cell)) {
                      <span class="w-2.5 h-2.5 rounded-full shrink-0" [ngClass]="cell.meta?.hasPendingExplanation ? 'bg-amber-400' : 'bg-lark-danger'"></span>
                    }
                  </div>

                  <!-- Điện thoại: ô chỉ hiện giờ vào, giờ ra; chạm vào ô để xem đủ ở khung bên dưới. -->
                  <button type="button" (click)="selectDay(cell, dayPanel)" class="sm:hidden absolute inset-0" [attr.aria-label]="'Xem ngày ' + cell.day" [attr.aria-pressed]="cell.dateStr === selectedDate()"></button>
                  @if (cell.log) {
                    <div class="sm:hidden mt-1 text-[12px] leading-tight font-medium tabular-nums tracking-tight">
                      <div>{{ cell.log.checkInTime ? (cell.log.checkInTime | date:'HH:mm') : '—' }}</div>
                      <div>{{ cell.log.checkOutTime ? (cell.log.checkOutTime | date:'HH:mm') : '—' }}</div>
                    </div>
                  }
                  <div class="hidden sm:block">
                    <ng-container *ngTemplateOutlet="dayBody; context: { $implicit: cell }"></ng-container>
                  </div>
                }
              </div>
            }
          </div>
        }
      </div>

      <div #dayPanel class="sm:hidden bg-lark-surface border border-lark-border rounded-[8px] px-4 py-3" data-testid="day-panel">
        @if (selectedCell(); as cell) {
          <div class="text-[13px] font-semibold text-lark-text">{{ formatDateLong(cell.dateStr) }}</div>
          <ng-container *ngTemplateOutlet="dayBody; context: { $implicit: cell }"></ng-container>
          @if (!cell.log && cell.isWeekend) { <div class="mt-2 text-[12px] text-lark-muted">Cuối tuần</div> }
        } @else {
          <div class="text-[13px] text-lark-subtext">Chạm vào một ngày để xem chi tiết và gửi đơn.</div>
        }
      </div>

      <ng-template #dayBody let-cell>
              @for (permit of cell.meta?.permits ?? []; track permit.requestCode) {
                <div data-testid="permit" class="mt-1 text-[12px] font-medium leading-snug" [ngClass]="permit.isApproved ? 'text-lark-primary' : 'text-lark-warning'" [title]="'Theo đơn ' + permit.requestCode">
                  {{ permit.isApproved ? 'Được' : 'Chờ duyệt' }} {{ permit.subType === 'EarlyLeave' ? 'về sớm' : 'đi muộn' }} {{ permit.minutes }} phút
                </div>
              }
              @if (cell.log) {
                <div class="mt-1.5 space-y-0.5 text-[12px]">
                  @if (cell.meta?.correction; as fix) {
                    <div class="pb-1 mb-1 border-b border-dashed border-lark-border text-lark-subtext" title="Giờ chấm công ban đầu">
                      @if (fix.originalCheckIn || fix.originalCheckOut) {
                        <div class="tabular-nums">
                          {{ fix.originalCheckIn ? (fix.originalCheckIn | date:'HH:mm') : '—' }} - {{ fix.originalCheckOut ? (fix.originalCheckOut | date:'HH:mm') : '—' }}
                        </div>
                        @if (fix.originalLateMinutes > 0) { <div class="text-[12px] text-lark-warning">Đi muộn {{ fix.originalLateMinutes }} phút</div> }
                        @if (fix.originalEarlyLeaveMins > 0) { <div class="text-[12px] text-lark-warning">Về sớm {{ fix.originalEarlyLeaveMins }} phút</div> }
                      } @else {
                        <div>Không chấm công</div>
                      }
                    </div>
                    <div class="text-[12px] font-medium text-lark-primary" [title]="'Theo đơn ' + fix.requestCode">Cập nhật do sửa chấm công</div>
                  }
                  <div class="text-lark-text font-medium tabular-nums">
                    <span>{{ cell.log.checkInTime ? (cell.log.checkInTime | date:'HH:mm') : '—' }}</span>
                    <span> - </span>
                    <span>{{ cell.log.checkOutTime ? (cell.log.checkOutTime | date:'HH:mm') : '—' }}</span>
                  </div>
                  <div class="text-[12px] font-medium" [ngClass]="logStatusClass(cell)">
                    {{ logDisplayStatus(cell) }}@if (cell.log.lateMinutes > 0) { {{ cell.log.lateMinutes }} phút }
                  </div>
                  @if (cell.meta?.hasPendingExplanation) {
                    <div class="inline-flex items-center gap-1 text-[12px] font-medium text-amber-600" title="Bảng công giữ nguyên cho tới khi đơn được duyệt xong">
                      <span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span>Chờ duyệt sửa công
                    </div>
                  } @else if (canFixLog(cell)) {
                    <button
                      type="button"
                      (click)="openFixLogDrawer(cell)"
                      class="text-[12px] font-medium text-lark-primary hover:underline inline-flex items-center gap-1"
                    >
                      <lucide-icon [img]="FileCheckIcon" class="w-3 h-3"></lucide-icon>
                      Xin sửa công
                    </button>
                  }
                </div>
              } @else if (cell.meta?.isHoliday) {
                <div class="mt-2 text-[12px] text-lark-subtext truncate" [title]="cell.meta?.holidayName || 'Nghỉ lễ'">
                  {{ cell.meta?.holidayName || 'Nghỉ lễ' }}
                </div>
              } @else if (isPastMissing(cell) && cell.meta?.hasPendingExplanation) {
                <div class="mt-2 text-[12px] font-medium text-lark-warning leading-snug">Chờ duyệt giải trình</div>
              } @else if (isPastMissing(cell)) {
                <div class="mt-2 space-y-1">
                  <div class="text-[12px] font-medium text-lark-danger">Thiếu công</div>
                  <button
                    type="button"
                    (click)="openExplainDrawer(cell.dateStr)"
                    class="text-[12px] font-medium text-lark-primary hover:underline inline-flex items-center gap-1"
                  >
                    <lucide-icon [img]="FileCheckIcon" class="w-3 h-3"></lucide-icon>
                    Giải trình
                  </button>
                </div>
              } @else if (isToday(cell) && cell.meta?.isWorkingDay) {
                <div class="mt-2 text-[12px] text-lark-subtext">Chưa chấm công</div>
              } @else if (!cell.meta?.isWorkingDay && !cell.isWeekend && cell.meta?.isEmploymentDay && !cell.meta?.isHoliday) {
                <div class="mt-2 text-[12px] text-lark-muted">Ngày nghỉ</div>
              }
      </ng-template>

      <!-- Drawer: Gửi giải trình công -->
      <lark-drawer
        [open]="drawerOpen()"
        [title]="fixLog() ? 'Xin sửa chấm công' : 'Gửi giải trình công'"
        [subtitle]="'Ngày ' + formatDateLong(fixForm.workDate)"
        size="520px"
        (closed)="drawerOpen.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          <div class="p-3 rounded-[8px] bg-lark-canvas/60 border border-lark-border text-[12px] text-lark-subtext">
            Người phê duyệt sẽ quyết định có duyệt hay không và duyệt theo giờ nào. Khi đơn chưa được duyệt xong, bảng chấm công của ngày này giữ nguyên.
          </div>
          @if (fixLog(); as log) {
            <div class="p-3 rounded-[8px] border border-lark-border flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="text-[12px] text-lark-subtext">Giờ chấm công thực tế</div>
                <div class="font-semibold tabular-nums mt-0.5">
                  {{ log.checkInTime ? (log.checkInTime | date:'HH:mm') : '—' }} - {{ log.checkOutTime ? (log.checkOutTime | date:'HH:mm') : '—' }}
                </div>
              </div>
              <div class="text-[13px] font-medium text-lark-warning text-right">
                @if (log.lateMinutes > 0) { <div>Đi muộn {{ log.lateMinutes }} phút</div> }
                @if (log.earlyLeaveMins > 0) { <div>Về sớm {{ log.earlyLeaveMins }} phút</div> }
              </div>
            </div>
          }
          <div>
            <label class="block font-medium mb-1">Tiêu đề *</label>
            <input [(ngModel)]="fixForm.title" class="w-full px-3 border border-lark-border" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">{{ fixLog() ? 'Giờ vào xin sửa' : 'Giờ vào bổ sung' }} *</label>
              <input type="time" [(ngModel)]="fixForm.startTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">{{ fixLog() ? 'Giờ ra xin sửa' : 'Giờ ra bổ sung' }} *</label>
              <input type="time" [(ngModel)]="fixForm.endTime" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <div>
            <label class="block font-medium mb-1">Lý do giải trình *</label>
            <textarea [(ngModel)]="fixForm.reason" rows="3" [placeholder]="fixLog() ? 'Ví dụ: Đi gặp khách hàng buổi sáng, máy chấm công lỗi...' : 'Ví dụ: Quên chấm công khi đi gặp khách hàng...'" class="w-full p-3 border border-lark-border rounded-[6px]"></textarea>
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
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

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
  /** Bản ghi công đang xin sửa; để trống khi giải trình ngày thiếu công. */
  readonly fixLog = signal<AttendanceLogItem | null>(null);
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

  readonly pendingLateFixCount = computed(() =>
    this.calendarCells().filter((cell) => cell.log && cell.meta?.hasPendingExplanation).length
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

  readonly selectedDate = signal(this.localDateString(new Date()));
  readonly selectedCell = computed(() => this.calendarCells().find((cell) => cell.day && cell.dateStr === this.selectedDate()) ?? null);

  selectDay(cell: CalendarDayCell, panel: HTMLElement): void {
    this.selectedDate.set(cell.dateStr);
    setTimeout(() => panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      // Thông báo đối soát mở đúng tháng cần xem.
      const month = Number(q.get('month'));
      const year = Number(q.get('year'));
      if (month >= 1 && month <= 12 && year >= 2000) {
        this.selectedMonth = month;
        this.selectedYear = year;
      }
      this.loadTimesheet();
    });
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
      case 'WFH': return 'Làm từ xa';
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

  /** Ngày đi muộn/về sớm đã có đủ giờ vào ra thì được xin sửa; ngày hôm nay phải chấm công ra xong. */
  canFixLog(cell: CalendarDayCell): boolean {
    const log = cell.log;
    if (!log || (log.lateMinutes <= 0 && log.earlyLeaveMins <= 0)) return false;
    return this.isPast(cell.dateStr) || (this.isToday(cell) && !!log.checkOutTime);
  }

  openFixLogDrawer(cell: CalendarDayCell): void {
    const log = cell.log!;
    const minutesOf = (value: string | undefined, roundUp: boolean): number | null => {
      if (!value) return null;
      const time = new Date(value);
      return time.getHours() * 60 + time.getMinutes() + (roundUp && time.getSeconds() > 0 ? 1 : 0);
    };
    const clock = (minutes: number): string =>
      `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const isLate = log.lateMinutes > 0;
    const checkIn = minutesOf(log.checkInTime, isLate);
    const checkOut = minutesOf(log.checkOutTime, false);
    this.fixForm = {
      title: `Xin sửa công ngày ${this.formatDateShort(cell.dateStr)}`,
      workDate: cell.dateStr,
      startTime: checkIn === null ? '08:30' : clock(checkIn - log.lateMinutes),
      endTime: checkOut === null ? '17:30' : clock(checkOut + (isLate ? 0 : log.earlyLeaveMins)),
      reason: ''
    };
    this.fixLog.set(log);
    this.drawerOpen.set(true);
  }

  openExplainDrawer(dateStr: string): void {
    this.fixLog.set(null);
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
          this.toastService.show('Thành công', 'Đã gửi đơn. Bảng công sẽ được cập nhật khi đơn được duyệt xong.', 'success');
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
