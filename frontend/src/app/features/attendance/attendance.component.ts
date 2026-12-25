import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Calendar, Clock, Download, LucideAngularModule } from 'lucide-angular';
import { ApprovalService } from '../../core/services/approval.service';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { Department } from '../../core/models/core-hr.model';
import { AttendanceSummaryResponse, MyTimesheetResponse } from '../../core/models/attendance-leave.model';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';

@Component({
  selector: 'app-attendance',
  standalone: true,
  imports: [StatusTranslatePipe, VnDatePipe, CommonModule, FormsModule, TranslateModule, LucideAngularModule],
  template: `
    <div class="space-y-5">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-lark-text">Bảng chấm công</h1>
          <p class="text-xs text-lark-subtext mt-0.5">
            Theo dõi công cá nhân và ma trận chấm công tổng hợp theo tháng (ngày 1–31)
          </p>
        </div>

        <div class="flex items-center gap-2">
          <select [(ngModel)]="selectedMonth" (change)="reload()" class="h-9 px-3 rounded-lg border border-lark-border bg-white text-xs">
            @for (m of months; track m) {
              <option [ngValue]="m">Tháng {{ m }}</option>
            }
          </select>
          <select [(ngModel)]="selectedYear" (change)="reload()" class="h-9 px-3 rounded-lg border border-lark-border bg-white text-xs">
            <option [ngValue]="2025">2025</option>
            <option [ngValue]="2026">2026</option>
          </select>
        </div>
      </div>

      <!-- View Mode Tabs -->
      <div class="bg-lark-surface border border-lark-border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <button
            type="button"
            (click)="activeTab.set('my')"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors"
            [ngClass]="activeTab() === 'my' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-canvas'"
          >
            <lucide-icon [img]="ClockIcon" class="w-3.5 h-3.5"></lucide-icon>
            Bảng công cá nhân
          </button>
          @if (canViewSummary()) {
            <button
              type="button"
              (click)="switchToSummary()"
              class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors"
              [ngClass]="activeTab() === 'summary' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-canvas'"
            >
              <lucide-icon [img]="CalendarIcon" class="w-3.5 h-3.5"></lucide-icon>
              Ma trận tổng hợp (1–31)
            </button>
          }
        </div>

        @if (activeTab() === 'summary' && canViewSummary()) {
          <div class="flex items-center gap-2">
            <select [(ngModel)]="selectedDepartmentId" (change)="loadSummary()" class="h-8 px-3 rounded-lg border border-lark-border bg-white text-xs">
              <option [ngValue]="null">Tất cả phòng ban</option>
              @for (d of departments(); track d.id) {
                <option [ngValue]="d.id">{{ d.departmentName }}</option>
              }
            </select>
            <button
              type="button"
              (click)="exportExcel()"
              class="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-lark-border hover:bg-lark-canvas text-xs font-medium text-lark-text"
            >
              <lucide-icon [img]="DownloadIcon" class="w-3.5 h-3.5"></lucide-icon>
              Xuất bảng công (.xlsx)
            </button>
          </div>
        }
      </div>

      <!-- TAB 1: My Timesheet -->
      @if (activeTab() === 'my') {
        @if (myTimesheet()) {
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div class="bg-lark-surface border border-lark-border rounded-xl p-4">
              <div class="text-[11px] text-lark-muted">Ngày có công</div>
              <div class="text-xl font-semibold text-lark-text mt-1">{{ myTimesheet()!.presentDays }}</div>
            </div>
            <div class="bg-lark-surface border border-lark-border rounded-xl p-4">
              <div class="text-[11px] text-lark-muted">Số lần đi muộn</div>
              <div class="text-xl font-semibold text-lark-warning mt-1">{{ myTimesheet()!.lateDays }}</div>
            </div>
            <div class="bg-lark-surface border border-lark-border rounded-xl p-4">
              <div class="text-[11px] text-lark-muted">Ngày Làm từ xa</div>
              <div class="text-xl font-semibold text-lark-primary mt-1">{{ myTimesheet()!.wfhDays }}</div>
            </div>
            <div class="bg-lark-surface border border-lark-border rounded-xl p-4">
              <div class="text-[11px] text-lark-muted">Tổng giờ công</div>
              <div class="text-xl font-semibold text-lark-success mt-1">{{ myTimesheet()!.totalWorkHours }}h</div>
            </div>
            <div class="bg-lark-surface border border-lark-border rounded-xl p-4">
              <div class="text-[11px] text-lark-muted">Tổng giờ làm thêm</div>
              <div class="text-xl font-semibold text-lark-text mt-1">{{ myTimesheet()!.totalOvertimeHours }}h</div>
            </div>
          </div>
        }

        <div class="bg-lark-surface border border-lark-border rounded-xl overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas/60 text-[11px] font-semibold uppercase text-lark-muted">
                  <th class="py-3 px-4">Ngày</th>
                  <th class="py-3 px-4">Ca làm việc</th>
                  <th class="py-3 px-4">Giờ vào</th>
                  <th class="py-3 px-4">Giờ ra</th>
                  <th class="py-3 px-4 text-right">Đi muộn</th>
                  <th class="py-3 px-4 text-right">Giờ công</th>
                  <th class="py-3 px-4">Trạng thái</th>
                  <th class="py-3 px-4">Nguồn</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @if (loading()) {
                  <tr><td colspan="8" class="py-10 text-center text-lark-muted">Đang tải bảng công...</td></tr>
                } @else if (!myTimesheet() || myTimesheet()!.logs.length === 0) {
                  <tr><td colspan="8" class="py-10 text-center text-lark-muted">Chưa có dữ liệu chấm công trong tháng này.</td></tr>
                } @else {
                  @for (log of myTimesheet()!.logs; track log.id) {
                    <tr class="hover:bg-lark-canvas/50">
                      <td class="py-3 px-4 font-medium">{{ log.workDate | vnDate }}</td>
                      <td class="py-3 px-4 text-lark-subtext">{{ log.shiftName }}</td>
                      <td class="py-3 px-4">{{ log.checkInTime ? (log.checkInTime | date:'HH:mm') : '—' }}</td>
                      <td class="py-3 px-4">{{ log.checkOutTime ? (log.checkOutTime | date:'HH:mm') : '—' }}</td>
                      <td class="py-3 px-4 text-right" [class.text-lark-warning]="log.lateMinutes > 0">{{ log.lateMinutes }}p</td>
                      <td class="py-3 px-4 text-right font-medium">{{ log.workHours }}h</td>
                      <td class="py-3 px-4">
                        @if (getPartialLeaveInfo(log.workDate, log.workHours); as pl) {
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-lark-success/10 text-lark-success">
                              {{ 'SMART_LEAVE.PARTIAL_WORK_BADGE' | translate:{ days: pl.workDays } }}
                            </span>
                            <span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-purple-100 text-purple-700">
                              {{ 'SMART_LEAVE.PARTIAL_LEAVE_BADGE' | translate:{
                                days: pl.leaveDays,
                                name: (pl.leaveNameKey | translate),
                                session: (pl.sessionKey | translate)
                              } }}
                            </span>
                          </div>
                        } @else {
                          <span class="px-2 py-0.5 rounded-full text-[11px] font-medium" [ngClass]="statusBadgeClass(log.status)">
                            {{ log.status | statusTranslate }}
                          </span>
                        }
                      </td>
                      <td class="py-3 px-4 text-lark-muted">{{ (log.checkInSource | statusTranslate: 'SOURCE') || '—' }}</td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      <!-- TAB 2: Summary Matrix (1-31) -->
      @if (activeTab() === 'summary') {
        <!-- Color Legend -->
        <div class="bg-lark-surface border border-lark-border rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-4 text-[11px] text-lark-subtext">
          <span class="font-semibold text-lark-text">Chú thích:</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-5 h-5 rounded bg-lark-success/15 text-lark-success font-bold flex items-center justify-center">P</span> Đủ công</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-5 h-5 rounded bg-lark-warning/15 text-lark-warning font-bold flex items-center justify-center">L</span> Đi muộn</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-5 h-5 rounded bg-lark-light text-lark-primary font-bold flex items-center justify-center">W</span> Làm từ xa</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-5 h-5 rounded bg-purple-100 text-purple-700 font-bold flex items-center justify-center">O</span> Nghỉ phép</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-5 h-5 rounded bg-lark-danger/15 text-lark-danger font-bold flex items-center justify-center">A</span> Vắng</span>
        </div>

        <div class="bg-lark-surface border border-lark-border rounded-xl overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas/60 text-lark-muted font-semibold">
                  <th class="py-2.5 px-3 sticky left-0 bg-lark-canvas z-10 min-w-[170px]">Nhân viên</th>
                  @for (d of dayHeaders(); track d) {
                    <th class="py-2.5 px-1 text-center min-w-[28px]">{{ d }}</th>
                  }
                  <th class="py-2.5 px-2.5 text-right min-w-[56px]">Công</th>
                  <th class="py-2.5 px-2.5 text-right min-w-[56px]">Giờ</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @if (loading()) {
                  <tr><td colspan="35" class="py-10 text-center text-lark-muted">Đang tải ma trận công...</td></tr>
                } @else if (summary()) {
                  @for (emp of summary()!.employees; track emp.employeeId) {
                    <tr class="hover:bg-lark-canvas/40">
                      <td class="py-2 px-3 sticky left-0 bg-white z-10 border-r border-lark-border">
                        <div class="font-medium text-lark-text truncate max-w-[155px]">{{ emp.fullName }}</div>
                        <div class="text-[10px] text-lark-muted">{{ emp.employeeCode }} · {{ emp.departmentName }}</div>
                      </td>
                      @for (cell of emp.days; track cell.day) {
                        <td class="py-1.5 px-0.5 text-center">
                          <span
                            [title]="(cell.status === 'None' ? 'Chưa có dữ liệu' : (cell.status | statusTranslate)) + (cell.workHours ? ' (' + cell.workHours + 'h)' : '')"
                            class="w-6 h-6 mx-auto rounded flex items-center justify-center font-semibold text-[10px]"
                            [ngClass]="matrixCellClass(cell.status)"
                          >
                            {{ matrixSymbol(cell.status) }}
                          </span>
                        </td>
                      }
                      <td class="py-2 px-2.5 text-right font-semibold text-lark-text">{{ emp.presentDays }}</td>
                      <td class="py-2 px-2.5 text-right text-lark-subtext">{{ emp.totalWorkHours }}h</td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </div>
  `
})
export class AttendanceComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly approvalService = inject(ApprovalService);
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);

  readonly approvedLeavesByDate = signal<Record<string, { leaveTypeCode: string; session: string; totalDays: number }>>({});

  readonly ClockIcon = Clock;
  readonly CalendarIcon = Calendar;
  readonly DownloadIcon = Download;

  readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();
  selectedDepartmentId: number | null = null;

  readonly activeTab = signal<'my' | 'summary'>('my');
  readonly loading = signal(true);
  readonly myTimesheet = signal<MyTimesheetResponse | null>(null);
  readonly summary = signal<AttendanceSummaryResponse | null>(null);
  readonly departments = signal<Department[]>([]);

  readonly canViewSummary = computed(() => this.authService.hasPermission('employees.view'));
  readonly dayHeaders = computed(() => {
    const count = this.summary()?.daysInMonth ?? 31;
    return Array.from({ length: count }, (_, i) => i + 1);
  });

  ngOnInit(): void {
    this.loadMyTimesheet();
    if (this.canViewSummary()) {
      this.coreHrService.getDepartments().subscribe((r) => r.success && this.departments.set(r.data));
    }
  }

  reload(): void {
    if (this.activeTab() === 'my') this.loadMyTimesheet();
    else this.loadSummary();
  }

  switchToSummary(): void {
    this.activeTab.set('summary');
    this.loadSummary();
  }

  loadMyTimesheet(): void {
    this.loading.set(true);
    this.attendanceService.getMyTimesheet(this.selectedMonth, this.selectedYear).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.myTimesheet.set(res.data);
      },
      error: () => this.loading.set(false)
    });
    this.approvalService.getCenter().subscribe({
      next: (res) => {
        if (!res.success || !res.data) return;
        const map: Record<string, { leaveTypeCode: string; session: string; totalDays: number }> = {};
        for (const req of res.data.myRequests) {
          if (req.requestType !== 'Leave' || req.status !== 'Approved' || !req.payloadJson) continue;
          try {
            const p = JSON.parse(req.payloadJson);
            const session = p.session || p.leaveSession || 'FullDay';
            if (p.startDate && (session === 'Morning' || session === 'Afternoon' || session === 'Hourly')) {
              map[String(p.startDate).slice(0, 10)] = {
                leaveTypeCode: p.leaveTypeCode || 'Annual',
                session,
                totalDays: Number(p.totalDays ?? 0.5)
              };
            }
          } catch {
            // ignore malformed payload
          }
        }
        this.approvedLeavesByDate.set(map);
      }
    });
  }

  getPartialLeaveInfo(workDate: string, workHours: number): { workDays: number; leaveDays: number; leaveNameKey: string; sessionKey: string } | null {
    const key = String(workDate).slice(0, 10);
    const info = this.approvedLeavesByDate()[key];
    if (!info) return null;
    const leaveDays = info.totalDays > 0 && info.totalDays < 1 ? info.totalDays : 0.5;
    const workDays = workHours > 0 ? Math.max(0, Math.round((1 - leaveDays) * 100) / 100) : 0;
    const sessionKey =
      info.session === 'Morning'
        ? 'SMART_LEAVE.SESSION_MORNING'
        : info.session === 'Afternoon'
          ? 'SMART_LEAVE.SESSION_AFTERNOON'
          : 'SMART_LEAVE.SESSION_HOURLY';
    return {
      workDays,
      leaveDays,
      leaveNameKey: `LEAVE_TYPES.NAMES.${info.leaveTypeCode}`,
      sessionKey
    };
  }

  loadSummary(): void {
    this.loading.set(true);
    this.attendanceService.getAttendanceSummary(this.selectedMonth, this.selectedYear, this.selectedDepartmentId).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.summary.set(res.data);
      },
      error: () => this.loading.set(false)
    });
  }

  exportExcel(): void {
    this.attendanceService.exportAttendanceExcel(this.selectedMonth, this.selectedYear, this.selectedDepartmentId).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BangChamCong_${String(this.selectedMonth).padStart(2, '0')}_${this.selectedYear}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  statusBadgeClass(status: string): string {
    switch (status) {
      case 'Present': return 'bg-lark-success/10 text-lark-success';
      case 'Late': return 'bg-lark-warning/10 text-lark-warning';
      case 'WFH': return 'bg-lark-light text-lark-primary';
      case 'EarlyLeave': return 'bg-amber-100 text-amber-700';
      default: return 'bg-lark-canvas text-lark-muted';
    }
  }

  matrixSymbol(status: string): string {
    switch (status) {
      case 'Present': return 'P';
      case 'Late': return 'L';
      case 'WFH': return 'W';
      case 'EarlyLeave': return 'E';
      case 'OnLeave': return 'O';
      case 'Absent': return 'A';
      default: return '·';
    }
  }

  matrixCellClass(status: string): string {
    switch (status) {
      case 'Present': return 'bg-lark-success/15 text-lark-success';
      case 'Late': return 'bg-lark-warning/15 text-lark-warning';
      case 'WFH': return 'bg-lark-light text-lark-primary';
      case 'EarlyLeave': return 'bg-amber-100 text-amber-700';
      case 'OnLeave': return 'bg-purple-100 text-purple-700';
      case 'Absent': return 'bg-lark-danger/15 text-lark-danger';
      default: return 'text-lark-muted/50';
    }
  }
}

