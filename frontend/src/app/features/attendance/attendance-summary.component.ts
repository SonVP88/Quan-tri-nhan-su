import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  LucideAngularModule,
  Search,
  Users,
  AlertCircle,
  X
} from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import { Department } from '../../core/models/core-hr.model';
import {
  AttendanceDayCell,
  AttendanceSummaryResponse,
  EmployeeAttendanceSummary
} from '../../core/models/attendance-leave.model';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkEmptyStateComponent,
  LarkModalComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';
import { normalizeText } from '../../shared/utils/download';

type QuickFilter = 'all' | 'hasWork' | 'late' | 'leave' | 'absent' | 'issue';

@Component({
  selector: 'app-attendance-summary',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    LarkBadgeComponent,
    LarkButtonComponent,
    LarkEmptyStateComponent,
    LarkModalComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-4">
      <!-- Page Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Bảng công tổng hợp</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Ma trận chấm công theo tháng · Rê chuột để xem chi tiết giờ vào/ra hoặc bấm vào ô để hậu kiểm &amp; chỉnh sửa
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Month Switcher -->
          <div class="inline-flex items-center h-[36px] rounded-[6px] border border-lark-border bg-lark-surface overflow-hidden">
            <button
              type="button"
              (click)="shiftMonth(-1)"
              class="w-8 h-full flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
              title="Tháng trước"
            >
              <lucide-icon [img]="ChevronLeftIcon" class="w-4 h-4"></lucide-icon>
            </button>
            <span class="px-3 text-[13px] font-semibold text-lark-text tabular-nums select-none">
              Tháng {{ selectedMonth < 10 ? '0' + selectedMonth : selectedMonth }}/{{ selectedYear }}
            </span>
            <button
              type="button"
              (click)="shiftMonth(1)"
              class="w-8 h-full flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
              title="Tháng sau"
            >
              <lucide-icon [img]="ChevronRightIcon" class="w-4 h-4"></lucide-icon>
            </button>
          </div>

          <button
            type="button"
            (click)="goToCurrentMonth()"
            class="h-[36px] px-3 rounded-[6px] bg-lark-surface border border-lark-border hover:bg-lark-rowHover text-[13px] font-medium text-lark-text transition-colors"
          >
            Tháng này
          </button>

          <button
            type="button"
            (click)="exportExcel()"
            class="h-[36px] px-3.5 rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
            Xuất Excel (.xlsx)
          </button>
        </div>
      </div>

      <!-- KPI Summary Strip -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          (click)="quickFilter.set('all')"
          class="bg-lark-surface border rounded-[8px] px-4 py-3 cursor-pointer transition-colors"
          [ngClass]="quickFilter() === 'all' ? 'border-lark-primary bg-lark-light/30' : 'border-lark-border hover:border-lark-primary/40'"
        >
          <div class="flex items-center justify-between text-[12px] text-lark-subtext">
            <span>Tổng nhân sự</span>
            <lucide-icon [img]="UsersIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
          </div>
          <div class="mt-1.5 flex items-baseline gap-2">
            <span class="text-[20px] font-bold text-lark-text tabular-nums">{{ kpiStats().totalEmployees }}</span>
            <span class="text-[12.5px] text-lark-muted">{{ kpiStats().withWorkCount }} người có công</span>
          </div>
        </div>

        <div
          (click)="quickFilter.set('hasWork')"
          class="bg-lark-surface border rounded-[8px] px-4 py-3 cursor-pointer transition-colors"
          [ngClass]="quickFilter() === 'hasWork' ? 'border-lark-primary bg-lark-light/30' : 'border-lark-border hover:border-lark-primary/40'"
        >
          <div class="flex items-center justify-between text-[12px] text-lark-subtext">
            <span>Tổng ngày công</span>
            <lucide-icon [img]="CalendarIcon" class="w-4 h-4 text-lark-success"></lucide-icon>
          </div>
          <div class="mt-1.5 flex items-baseline gap-2">
            <span class="text-[20px] font-bold text-lark-success tabular-nums">{{ kpiStats().totalPresentDays }}</span>
            <span class="text-[12.5px] text-lark-muted tabular-nums">{{ kpiStats().totalWorkHours | number:'1.0-1' }} giờ làm</span>
          </div>
        </div>

        <div
          (click)="quickFilter.set('late')"
          class="bg-lark-surface border rounded-[8px] px-4 py-3 cursor-pointer transition-colors"
          [ngClass]="quickFilter() === 'late' ? 'border-lark-warning bg-lark-warningBg/30' : 'border-lark-border hover:border-lark-warning/50'"
        >
          <div class="flex items-center justify-between text-[12px] text-lark-subtext">
            <span>Đi muộn / Về sớm</span>
            <lucide-icon [img]="ClockIcon" class="w-4 h-4 text-lark-warning"></lucide-icon>
          </div>
          <div class="mt-1.5 flex items-baseline gap-2">
            <span class="text-[20px] font-bold text-lark-warning tabular-nums">{{ kpiStats().totalLateDays }}</span>
            <span class="text-[12.5px] text-lark-muted">{{ kpiStats().lateEmployees }} nhân sự</span>
          </div>
        </div>

        <div
          (click)="quickFilter.set('leave')"
          class="bg-lark-surface border rounded-[8px] px-4 py-3 cursor-pointer transition-colors"
          [ngClass]="quickFilter() === 'leave' ? 'border-purple-500 bg-purple-500/5' : 'border-lark-border hover:border-purple-400/50'"
        >
          <div class="flex items-center justify-between text-[12px] text-lark-subtext">
            <span>Nghỉ phép · Làm từ xa · Làm thêm giờ</span>
            <lucide-icon [img]="AlertIcon" class="w-4 h-4 text-purple-600"></lucide-icon>
          </div>
          <div class="mt-1.5 flex items-baseline gap-2">
            <span class="text-[20px] font-bold text-purple-600 tabular-nums">{{ kpiStats().totalLeaveDays }}</span>
            <span class="text-[12.5px] text-lark-muted tabular-nums">Làm từ xa: {{ kpiStats().totalWfhDays }} · Làm thêm: {{ kpiStats().totalOtHours | number:'1.0-1' }}h</span>
          </div>
        </div>
      </div>

      <!-- Filter Bar + Quick Chips + Legend -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3.5 space-y-3">
        <div class="flex flex-wrap items-center gap-2.5">
          <select
            [(ngModel)]="selectedMonth"
            (change)="loadSummary()"
            class="h-[36px] px-3 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] text-lark-text focus:border-lark-primary focus:outline-none"
          >
            @for (m of months; track m) {
              <option [ngValue]="m">Tháng {{ m }}</option>
            }
          </select>

          <select
            [(ngModel)]="selectedYear"
            (change)="loadSummary()"
            class="h-[36px] px-3 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] text-lark-text focus:border-lark-primary focus:outline-none"
          >
            @for (y of years; track y) {
              <option [ngValue]="y">{{ y }}</option>
            }
          </select>

          <select
            [(ngModel)]="selectedDepartmentId"
            (change)="loadSummary()"
            class="h-[36px] px-3 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] text-lark-text min-w-[175px] focus:border-lark-primary focus:outline-none"
          >
            <option [ngValue]="null">Tất cả phòng ban</option>
            @for (d of departments(); track d.id) {
              <option [ngValue]="d.id">{{ d.departmentName }}</option>
            }
          </select>

          <!-- Search Input (Flex container prevents icon overlap) -->
          <div class="flex items-center gap-2 flex-1 min-w-[220px] h-[36px] px-3 rounded-[6px] bg-lark-canvas border border-lark-border focus-within:bg-lark-surface focus-within:border-lark-primary transition-colors">
            <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted shrink-0"></lucide-icon>
            <input
              type="text"
              [ngModel]="searchQuery()"
              (ngModelChange)="onSearchChange($event)"
              placeholder="Tìm theo họ tên, mã NV hoặc phòng ban..."
              class="w-full h-full bg-transparent border-0 text-[13px] text-lark-text placeholder:text-lark-muted focus:outline-none"
            />
            @if (searchQuery()) {
              <button
                type="button"
                (click)="onSearchChange('')"
                class="text-lark-muted hover:text-lark-text shrink-0"
                title="Xóa tìm kiếm"
              >
                <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
              </button>
            }
          </div>
        </div>

        <!-- Quick Status Filters & Compact Legend -->
        <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-2.5 border-t border-lark-border/70">
          <div class="flex flex-wrap items-center gap-1.5">
            @for (f of filterTabs(); track f.key) {
              <button
                type="button"
                (click)="setQuickFilter(f.key)"
                class="h-[28px] px-2.5 rounded-full text-[12px] font-medium transition-colors inline-flex items-center gap-1.5"
                [ngClass]="
                  quickFilter() === f.key
                    ? 'bg-lark-primary text-white'
                    : 'bg-lark-canvas text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text'
                "
              >
                <span>{{ f.label }}</span>
                <span
                  class="px-1.5 py-0.2 rounded-full text-[12px] tabular-nums"
                  [ngClass]="quickFilter() === f.key ? 'bg-white/20 text-white' : 'bg-lark-surface text-lark-muted'"
                >
                  {{ f.count }}
                </span>
              </button>
            }
          </div>

          <div class="flex flex-wrap items-center gap-3 text-[12.5px] text-lark-subtext">
            <span class="inline-flex items-center gap-1.5">
              <span class="w-5 h-5 rounded-[4px] bg-lark-successBg text-lark-success font-bold flex items-center justify-center text-[12px]">✓</span>
              Đủ công
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="w-5 h-5 rounded-[4px] bg-lark-warningBg text-lark-warning font-bold flex items-center justify-center text-[12px]">M</span>
              Đi muộn
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="w-5 h-5 rounded-[4px] bg-purple-100 text-purple-700 font-bold flex items-center justify-center text-[12px]">P</span>
              Nghỉ phép
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="w-5 h-5 rounded-[4px] bg-lark-infoBg text-lark-primary font-bold flex items-center justify-center text-[12px]">W</span>
              Làm từ xa
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="w-5 h-5 rounded-[4px] bg-lark-dangerBg text-lark-danger font-bold flex items-center justify-center text-[12px]">!</span>
              Thiếu công
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="w-5 h-5 rounded-[4px] bg-lark-canvas border border-lark-border text-lark-muted flex items-center justify-center text-[12px]">T7</span>
              Cuối tuần
            </span>
          </div>
        </div>
      </div>

      <!-- Attendance Matrix Table with Sticky Header + 2 Sticky Left Columns -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        @if (loading()) {
          <div class="p-4">
            <lark-skeleton [rows]="7"></lark-skeleton>
          </div>
        } @else if (filteredEmployees().length === 0) {
          <div class="py-10">
            <lark-empty-state
              title="Không có nhân sự phù hợp"
              description="Thử thay đổi bộ lọc phòng ban, trạng thái hoặc từ khóa tìm kiếm."
            ></lark-empty-state>
          </div>
        } @else {
          <div class="overflow-auto max-h-[calc(100vh-350px)] min-h-[320px]">
            <table class="w-full text-left border-collapse text-[12px]">
              <thead class="sticky top-0 z-30">
                <tr class="border-b border-lark-border bg-lark-canvas text-lark-subtext font-semibold">
                  <th class="py-2 px-2.5 md:px-3.5 sticky left-0 bg-lark-canvas z-40 min-w-[132px] w-[132px] md:min-w-[220px] md:w-[220px] border-r border-lark-border">
                    Nhân viên
                  </th>
                  <th class="py-2 px-2.5 sticky left-[132px] md:left-[220px] bg-lark-canvas z-40 min-w-[60px] w-[60px] md:min-w-[96px] md:w-[96px] text-center border-r border-lark-border shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)]">
                    Tổng công
                  </th>
                  @for (d of dayHeaders(); track d) {
                    <th
                      class="py-1.5 px-1 text-center min-w-[36px] border-r border-lark-border/40 last:border-r-0"
                      [ngClass]="
                        isToday(d)
                          ? 'bg-lark-light text-lark-primary'
                          : isWeekendDay(d)
                            ? 'bg-lark-rowHover/70 text-lark-muted'
                            : 'bg-lark-canvas text-lark-subtext'
                      "
                    >
                      <div class="text-[13px] font-semibold leading-tight tabular-nums">{{ d < 10 ? '0' + d : d }}</div>
                      <div class="text-[12px] font-normal mt-0.5" [class.font-semibold]="isToday(d)">
                        {{ weekdayLabel(d) }}
                      </div>
                    </th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (emp of paginatedEmployees(); track emp.employeeId) {
                  <tr class="group hover:bg-lark-rowHover/60 transition-colors">
                    <!-- Sticky Employee Column -->
                    <td class="py-2 px-2.5 md:px-3.5 sticky left-0 bg-lark-surface group-hover:bg-lark-rowHover/60 z-20 border-r border-lark-border transition-colors">
                      <div class="flex items-center gap-2.5">
                        <span class="w-7 h-7 rounded-full bg-lark-light text-lark-primary text-[12px] font-semibold hidden md:flex items-center justify-center shrink-0">
                          {{ getInitials(emp.fullName) }}
                        </span>
                        <div class="min-w-0">
                          <div class="font-medium text-lark-text truncate max-w-[108px] md:max-w-[155px]" [title]="emp.fullName">
                            {{ emp.fullName }}
                          </div>
                          <div class="text-[12px] text-lark-muted truncate max-w-[108px] md:max-w-[155px]">
                            {{ emp.employeeCode }} · {{ emp.departmentName }}
                          </div>
                        </div>
                      </div>
                    </td>

                    <!-- Sticky Total Column -->
                    <td class="py-2 px-2 sticky left-[132px] md:left-[220px] bg-lark-surface group-hover:bg-lark-rowHover/60 z-20 text-center border-r border-lark-border shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] transition-colors">
                      <div
                        class="text-[13.5px] font-bold tabular-nums leading-tight"
                        [ngClass]="emp.presentDays > 0 ? 'text-lark-primary' : 'text-lark-muted'"
                      >
                        {{ emp.presentDays }}
                      </div>
                      @if (emp.lateDays > 0 || emp.totalOvertimeHours > 0) {
                        <div class="mt-0.5 flex flex-wrap items-center justify-center gap-1 text-[12px] tabular-nums whitespace-nowrap">
                          @if (emp.lateDays > 0) {
                            <span class="px-1 rounded bg-lark-warningBg text-lark-warning font-medium">M {{ emp.lateDays }}</span>
                          }
                          @if (emp.totalOvertimeHours > 0) {
                            <span class="px-1 rounded bg-lark-infoBg text-lark-primary font-medium">+{{ emp.totalOvertimeHours }}h</span>
                          }
                        </div>
                      } @else {
                        <div class="text-[12px] text-lark-muted">ngày</div>
                      }
                    </td>

                    <!-- Day Matrix Cells -->
                    @for (cell of emp.days; track cell.day) {
                      <td
                        (click)="openCellEdit(emp, cell)"
                        [title]="cellTooltip(cell)"
                        class="py-1.5 px-0.5 text-center cursor-pointer border-r border-lark-border/30 last:border-r-0"
                        [ngClass]="
                          isToday(cell.day)
                            ? 'bg-lark-light/35'
                            : isWeekendDay(cell.day)
                              ? 'bg-lark-canvas/65'
                              : ''
                        "
                      >
                        <span
                          class="w-8 h-8 mx-auto rounded-[6px] flex items-center justify-center font-semibold text-[13px] transition-all hover:ring-2 hover:ring-lark-primary/40"
                          [ngClass]="cellClass(cell.status)"
                        >
                          {{ cellSymbol(cell.status) }}
                        </span>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <!-- Pagination Footer -->
          <div class="px-4 py-2.5 border-t border-lark-border bg-lark-canvas/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12px] text-lark-subtext">
            <div>
              Hiển thị <strong class="text-lark-text">{{ paginatedEmployees().length }}</strong> /
              <strong class="text-lark-text">{{ filteredEmployees().length }}</strong> nhân viên
            </div>

            <div class="flex items-center gap-2">
              <select
                [ngModel]="pageSize()"
                (ngModelChange)="onPageSizeChange($event)"
                class="h-[28px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12px]"
              >
                <option [ngValue]="15">15 dòng / trang</option>
                <option [ngValue]="30">30 dòng / trang</option>
                <option [ngValue]="50">50 dòng / trang</option>
                <option [ngValue]="9999">Tất cả</option>
              </select>

              @if (totalPages() > 1) {
                <div class="inline-flex items-center gap-1">
                  <button
                    type="button"
                    [disabled]="currentPage() <= 1"
                    (click)="currentPage.set(currentPage() - 1)"
                    class="h-[28px] px-2 rounded-[6px] border border-lark-border bg-lark-surface hover:bg-lark-rowHover disabled:opacity-40"
                  >
                    Trước
                  </button>
                  <span class="px-2 tabular-nums font-medium text-lark-text">{{ currentPage() }} / {{ totalPages() }}</span>
                  <button
                    type="button"
                    [disabled]="currentPage() >= totalPages()"
                    (click)="currentPage.set(currentPage() + 1)"
                    class="h-[28px] px-2 rounded-[6px] border border-lark-border bg-lark-surface hover:bg-lark-rowHover disabled:opacity-40"
                  >
                    Sau
                  </button>
                </div>
              }
            </div>
          </div>
        }
      </div>

      <!-- Cell Detail & Edit Modal -->
      <lark-modal
        [open]="!!editingCell()"
        [title]="'Chi tiết công ngày ' + (editingCell()?.workDate || '')"
        maxWidth="460px"
        (closed)="editingCell.set(null)"
      >
        @if (editingCell(); as cellInfo) {
          <div class="space-y-4 text-[13px]">
            <div class="flex items-center justify-between p-3 rounded-[8px] bg-lark-canvas/70 border border-lark-border">
              <div>
                <div class="font-semibold text-lark-text">{{ cellInfo.employeeName }}</div>
                <div class="text-[12px] text-lark-subtext mt-0.5">
                  Giờ làm: <strong>{{ cellInfo.workHours | number:'1.0-2' }}h</strong>
                  @if (cellInfo.lateMinutes > 0) {
                    · <span class="text-lark-warning font-medium">Đi muộn {{ cellInfo.lateMinutes }} phút</span>
                  }
                </div>
              </div>
              <lark-badge [variant]="statusBadgeVariant(cellInfo.originalStatus)">
                {{ statusLabel(cellInfo.originalStatus) }}
              </lark-badge>
            </div>

            @if (cellInfo.wifiLabel || cellInfo.checkInIp || cellInfo.faceMatchScore) {
              <div class="p-3 rounded-[8px] bg-lark-canvas/50 border border-lark-border text-[12px] space-y-1">
                @if (cellInfo.wifiLabel || cellInfo.checkInIp) {
                  <div>Wi-Fi / IP: <strong>{{ cellInfo.wifiLabel || '—' }}</strong> ({{ cellInfo.checkInIp || '—' }})</div>
                }
                @if (cellInfo.faceMatchScore) {
                  <div>Độ khớp khuôn mặt: <strong class="text-lark-success">{{ cellInfo.faceMatchScore }}%</strong></div>
                }
              </div>
            }

            @if (cellInfo.checkInPhotoUrl || cellInfo.checkOutPhotoUrl) {
              <div class="grid grid-cols-2 gap-2.5">
                @if (cellInfo.checkInPhotoUrl) {
                  <div>
                    <div class="text-[11px] text-lark-muted mb-1">Ảnh chấm công vào</div>
                    <img [src]="cellInfo.checkInPhotoUrl!" alt="Check-in" class="w-full h-28 object-cover rounded-[6px] border border-lark-border" />
                  </div>
                }
                @if (cellInfo.checkOutPhotoUrl) {
                  <div>
                    <div class="text-[11px] text-lark-muted mb-1">Ảnh chấm công ra</div>
                    <img [src]="cellInfo.checkOutPhotoUrl!" alt="Check-out" class="w-full h-28 object-cover rounded-[6px] border border-lark-border" />
                  </div>
                }
              </div>
            }

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[12px] font-medium mb-1">Giờ vào</label>
                <input type="time" [(ngModel)]="editForm.checkInTime" [disabled]="!canManageAttendance()" class="w-full px-3 border border-lark-border bg-lark-surface" />
              </div>
              <div>
                <label class="block text-[12px] font-medium mb-1">Giờ ra</label>
                <input type="time" [(ngModel)]="editForm.checkOutTime" [disabled]="!canManageAttendance()" class="w-full px-3 border border-lark-border bg-lark-surface" />
              </div>
            </div>

            <div>
              <label class="block text-[12px] font-medium mb-1">Trạng thái chấm công</label>
              <select [(ngModel)]="editForm.status" [disabled]="!canManageAttendance()" class="w-full px-3 border border-lark-border bg-lark-surface">
                <option value="Present">Đủ công</option>
                <option value="Late">Đi muộn</option>
                <option value="EarlyLeave">Về sớm</option>
                <option value="WFH">Làm việc từ xa</option>
                <option value="OnLeave">Nghỉ phép</option>
                <option value="Absent">Thiếu công / Vắng</option>
              </select>
            </div>

            <div class="pt-2 flex justify-end gap-2 border-t border-lark-border">
              <lark-button variant="secondary" (click)="editingCell.set(null)">Đóng</lark-button>
              @if (canManageAttendance()) {
                <lark-button variant="primary" [loading]="savingCell()" (click)="saveCellEdit()">Lưu bản ghi chấm công</lark-button>
              }
            </div>
          </div>
        }
      </lark-modal>
    </div>
  `
})
export class AttendanceSummaryComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  readonly DownloadIcon = Download;
  readonly SearchIcon = Search;
  readonly ChevronLeftIcon = ChevronLeft;
  readonly ChevronRightIcon = ChevronRight;
  readonly UsersIcon = Users;
  readonly CalendarIcon = CalendarDays;
  readonly ClockIcon = Clock;
  readonly AlertIcon = AlertCircle;
  readonly XIcon = X;

  readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly years = [-2, -1, 0, 1].map((n) => new Date().getFullYear() + n);
  private readonly now = new Date();
  selectedMonth = this.now.getMonth() + 1;
  selectedYear = this.now.getFullYear();
  selectedDepartmentId: number | null = null;

  readonly searchQuery = signal('');
  readonly quickFilter = signal<QuickFilter>('all');
  readonly pageSize = signal(15);
  readonly currentPage = signal(1);

  readonly loading = signal(true);
  readonly savingCell = signal(false);
  readonly summary = signal<AttendanceSummaryResponse | null>(null);
  readonly departments = signal<Department[]>([]);
  readonly editingCell = signal<{
    employeeId: number;
    employeeName: string;
    workDate: string;
    originalStatus: string;
    workHours: number;
    lateMinutes: number;
    checkInPhotoUrl?: string;
    checkOutPhotoUrl?: string;
    faceMatchScore?: number;
    checkInIp?: string;
    wifiLabel?: string;
  } | null>(null);
  editForm = { checkInTime: '08:30', checkOutTime: '17:30', status: 'Present' };

  readonly canManageAttendance = computed(() => this.authService.hasPermission('attendance.manage'));

  readonly dayHeaders = computed(() => {
    const count = this.summary()?.daysInMonth ?? new Date(this.selectedYear, this.selectedMonth, 0).getDate();
    return Array.from({ length: count }, (_, i) => i + 1);
  });

  private readonly searchedEmployees = computed<EmployeeAttendanceSummary[]>(() => {
    const list = this.summary()?.employees ?? [];
    const q = normalizeText(this.searchQuery());
    if (!q) return list;
    return list.filter((e) => normalizeText(`${e.fullName} ${e.employeeCode} ${e.departmentName}`).includes(q));
  });

  /** Người còn việc phải xem lại: có ngày đi muộn, về sớm hoặc thiếu công. */
  private hasIssue(e: EmployeeAttendanceSummary): boolean {
    return e.lateDays > 0 || e.days.some((d) => d.status === 'Absent' || d.status === 'Late' || d.status === 'EarlyLeave');
  }

  readonly kpiStats = computed(() => {
    const list = this.searchedEmployees();
    let withWorkCount = 0;
    let totalPresentDays = 0;
    let totalWorkHours = 0;
    let totalLateDays = 0;
    let lateEmployees = 0;
    let totalLeaveDays = 0;
    let totalWfhDays = 0;
    let totalOtHours = 0;

    for (const e of list) {
      if (e.presentDays > 0 || e.wfhDays > 0) withWorkCount++;
      totalPresentDays += e.presentDays;
      totalWorkHours += e.totalWorkHours;
      totalLateDays += e.lateDays;
      if (e.lateDays > 0) lateEmployees++;
      totalWfhDays += e.wfhDays;
      totalOtHours += e.totalOvertimeHours;
      totalLeaveDays += e.days.filter((d) => d.status === 'OnLeave').length;
    }

    return {
      totalEmployees: list.length,
      withWorkCount,
      totalPresentDays,
      totalWorkHours,
      totalLateDays,
      lateEmployees,
      totalLeaveDays,
      totalWfhDays,
      totalOtHours
    };
  });

  readonly filterTabs = computed<{ key: QuickFilter; label: string; count: number }[]>(() => {
    const list = this.searchedEmployees();
    return [
      { key: 'all', label: 'Tất cả', count: list.length },
      { key: 'issue', label: 'Cần xử lý', count: list.filter((e) => this.hasIssue(e)).length },
      { key: 'hasWork', label: 'Có công', count: list.filter((e) => e.presentDays > 0 || e.wfhDays > 0).length },
      { key: 'late', label: 'Đi muộn', count: list.filter((e) => e.lateDays > 0).length },
      { key: 'leave', label: 'Nghỉ phép', count: list.filter((e) => e.days.some((d) => d.status === 'OnLeave')).length },
      { key: 'absent', label: 'Thiếu công', count: list.filter((e) => e.days.some((d) => d.status === 'Absent')).length }
    ];
  });

  readonly filteredEmployees = computed<EmployeeAttendanceSummary[]>(() => {
    const list = this.searchedEmployees();
    switch (this.quickFilter()) {
      case 'issue':
        return list.filter((e) => this.hasIssue(e));
      case 'hasWork':
        return list.filter((e) => e.presentDays > 0 || e.wfhDays > 0);
      case 'late':
        return list.filter((e) => e.lateDays > 0);
      case 'leave':
        return list.filter((e) => e.days.some((d) => d.status === 'OnLeave'));
      case 'absent':
        return list.filter((e) => e.days.some((d) => d.status === 'Absent'));
      default:
        return list;
    }
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredEmployees().length / this.pageSize()))
  );

  readonly paginatedEmployees = computed(() => {
    const page = Math.min(this.currentPage(), this.totalPages());
    const start = (page - 1) * this.pageSize();
    return this.filteredEmployees().slice(start, start + this.pageSize());
  });

  ngOnInit(): void {
    this.coreHrService.getDepartments().subscribe((r) => r.success && this.departments.set(r.data));
    this.loadSummary();
  }

  loadSummary(): void {
    this.loading.set(true);
    this.currentPage.set(1);
    this.attendanceService.getAttendanceSummary(this.selectedMonth, this.selectedYear, this.selectedDepartmentId).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.summary.set(res.data);
      },
      error: () => this.loading.set(false)
    });
  }

  shiftMonth(delta: number): void {
    const d = new Date(this.selectedYear, this.selectedMonth - 1 + delta, 1);
    this.selectedMonth = d.getMonth() + 1;
    this.selectedYear = d.getFullYear();
    this.loadSummary();
  }

  goToCurrentMonth(): void {
    const today = new Date();
    this.selectedMonth = today.getMonth() + 1;
    this.selectedYear = today.getFullYear();
    this.loadSummary();
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.currentPage.set(1);
  }

  setQuickFilter(key: QuickFilter): void {
    this.quickFilter.set(key);
    this.currentPage.set(1);
  }

  onPageSizeChange(size: number): void {
    this.pageSize.set(Number(size));
    this.currentPage.set(1);
  }

  isWeekendDay(day: number): boolean {
    const dow = new Date(this.selectedYear, this.selectedMonth - 1, day).getDay();
    return dow === 0 || dow === 6;
  }

  isToday(day: number): boolean {
    return (
      this.selectedYear === this.now.getFullYear() &&
      this.selectedMonth === this.now.getMonth() + 1 &&
      day === this.now.getDate()
    );
  }

  weekdayLabel(day: number): string {
    const labels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    return labels[new Date(this.selectedYear, this.selectedMonth - 1, day).getDay()];
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  cellTooltip(cell: AttendanceDayCell): string {
    if (cell.status === 'None') return `Ngày ${cell.day}/${this.selectedMonth}: Chưa có dữ liệu`;
    const inStr = cell.checkInTime ? new Date(cell.checkInTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—';
    const outStr = cell.checkOutTime ? new Date(cell.checkOutTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—';
    return `${this.statusLabel(cell.status)} | Vào: ${inStr} | Ra: ${outStr} | Công: ${cell.workHours}h | Muộn: ${cell.lateMinutes}p`;
  }

  openCellEdit(emp: EmployeeAttendanceSummary, cell: AttendanceDayCell): void {
    const workDate = `${this.selectedYear}-${String(this.selectedMonth).padStart(2, '0')}-${String(cell.day).padStart(2, '0')}`;
    this.editForm = {
      checkInTime: cell.checkInTime ? new Date(cell.checkInTime).toTimeString().slice(0, 5) : '08:30',
      checkOutTime: cell.checkOutTime ? new Date(cell.checkOutTime).toTimeString().slice(0, 5) : '17:30',
      status: cell.status === 'None' ? 'Present' : cell.status
    };
    this.editingCell.set({
      employeeId: emp.employeeId,
      employeeName: emp.fullName,
      workDate,
      originalStatus: cell.status,
      workHours: cell.workHours,
      lateMinutes: cell.lateMinutes,
      checkInPhotoUrl: cell.checkInPhotoUrl,
      checkOutPhotoUrl: cell.checkOutPhotoUrl,
      faceMatchScore: cell.faceMatchScore,
      checkInIp: cell.checkInIp,
      wifiLabel: cell.wifiLabel
    });
  }

  saveCellEdit(): void {
    const target = this.editingCell();
    if (!target) return;
    this.savingCell.set(true);
    this.attendanceService
      .upsertManualLog({
        employeeId: target.employeeId,
        workDate: target.workDate,
        checkInTime: this.editForm.checkInTime,
        checkOutTime: this.editForm.checkOutTime,
        status: this.editForm.status
      })
      .subscribe({
        next: (res) => {
          this.savingCell.set(false);
          if (res.success) {
            this.editingCell.set(null);
            this.toastService.show('Thành công', res.message, 'success');
            this.loadSummary();
          }
        },
        error: (err) => {
          this.savingCell.set(false);
          this.toastService.show('Không thể sửa công', err?.error?.message || 'Kỳ lương đã chốt.', 'danger');
        }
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

  cellSymbol(status: string): string {
    switch (status) {
      case 'Present': return '✓';
      case 'Late':
      case 'EarlyLeave': return 'M';
      case 'OnLeave': return 'P';
      case 'WFH': return 'W';
      case 'Holiday': return 'L';
      case 'Absent': return '!';
      default: return '·';
    }
  }

  cellClass(status: string): string {
    switch (status) {
      case 'Present': return 'bg-lark-successBg text-lark-success';
      case 'Late':
      case 'EarlyLeave': return 'bg-lark-warningBg text-lark-warning';
      case 'OnLeave': return 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300';
      case 'WFH': return 'bg-lark-infoBg text-lark-primary';
      case 'Holiday': return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300';
      case 'Absent': return 'bg-lark-dangerBg text-lark-danger';
      default: return 'text-lark-muted/45';
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'Present': return 'Đủ công';
      case 'Late': return 'Đi muộn';
      case 'EarlyLeave': return 'Về sớm';
      case 'OnLeave': return 'Nghỉ phép';
      case 'WFH': return 'Làm từ xa';
      case 'Holiday': return 'Ngày lễ';
      case 'Absent': return 'Thiếu công';
      default: return 'Chưa có dữ liệu';
    }
  }

  statusBadgeVariant(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
    switch (status) {
      case 'Present': return 'success';
      case 'Late':
      case 'EarlyLeave': return 'warning';
      case 'Absent': return 'danger';
      case 'WFH':
      case 'OnLeave': return 'info';
      default: return 'neutral';
    }
  }
}
