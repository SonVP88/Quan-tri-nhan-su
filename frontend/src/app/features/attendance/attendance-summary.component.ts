import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Download, LucideAngularModule, Search } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import { Department } from '../../core/models/core-hr.model';
import { AttendanceDayCell, AttendanceSummaryResponse, EmployeeAttendanceSummary } from '../../core/models/attendance-leave.model';
import { LarkButtonComponent, LarkModalComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

@Component({
  selector: 'app-attendance-summary',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkModalComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-4">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Bảng công tổng hợp (Attendance Matrix)</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Ma trận công 01–31 theo phòng ban; hover để xem chi tiết hoặc click ô để sửa log công
          </p>
        </div>
        <button
          type="button"
          (click)="exportExcel()"
          class="h-[36px] px-3.5 rounded-[6px] bg-white border border-lark-border hover:bg-lark-rowHover text-[13px] font-medium text-lark-text inline-flex items-center gap-1.5"
        >
          <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
          Xuất bảng công (.xlsx)
        </button>
      </div>

      <!-- Filter Bar -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3.5 flex flex-wrap items-center gap-3">
        <select [(ngModel)]="selectedMonth" (change)="loadSummary()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
          @for (m of months; track m) {
            <option [ngValue]="m">Tháng {{ m }}</option>
          }
        </select>
        <select [(ngModel)]="selectedYear" (change)="loadSummary()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
          <option [ngValue]="2025">2025</option>
          <option [ngValue]="2026">2026</option>
        </select>
        <select [(ngModel)]="selectedDepartmentId" (change)="loadSummary()" class="h-[36px] px-3 border border-lark-border bg-white text-[13px]">
          <option [ngValue]="null">Tất cả phòng ban</option>
          @for (d of departments(); track d.id) {
            <option [ngValue]="d.id">{{ d.departmentName }}</option>
          }
        </select>
        <div class="relative flex-1 min-w-[200px]">
          <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted absolute left-3 top-1/2 -translate-y-1/2"></lucide-icon>
          <input
            type="text"
            [(ngModel)]="searchText"
            placeholder="Tìm nhanh nhân viên..."
            class="w-full h-[36px] pl-9 pr-3 text-[13px] bg-lark-canvas border border-transparent rounded-[6px] focus:bg-white focus:border-lark-primary focus:outline-none"
          />
        </div>
      </div>

      <!-- Legend -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-2.5 flex flex-wrap items-center gap-5 text-[12px] text-lark-subtext">
        <span class="font-semibold text-lark-text">Ký hiệu:</span>
        <span><strong class="text-lark-success">✓</strong> Đủ công</span>
        <span><strong class="text-lark-warning">M</strong> Đi muộn</span>
        <span><strong class="text-purple-600">P</strong> Nghỉ phép</span>
        <span><strong class="text-lark-primary">OT</strong> WFH / Tăng ca</span>
        <span><strong class="text-lark-danger">!</strong> Thiếu chấm công</span>
      </div>

      <!-- Attendance Matrix Table with 2 Sticky Left Columns -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        @if (loading()) {
          <lark-skeleton [rows]="6"></lark-skeleton>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-lark-subtext font-semibold">
                  <th class="py-2.5 px-3 sticky left-0 bg-lark-canvas z-20 min-w-[190px] border-r border-lark-border">Nhân viên</th>
                  <th class="py-2.5 px-2.5 sticky left-[190px] bg-lark-canvas z-20 min-w-[82px] text-center border-r border-lark-border">Tổng công</th>
                  @for (d of dayHeaders(); track d) {
                    <th
                      class="py-2.5 px-1 text-center min-w-[32px]"
                      [class.bg-[#F5F6F7]]="isWeekendDay(d)"
                    >
                      {{ d < 10 ? '0' + d : d }}
                    </th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (emp of filteredEmployees(); track emp.employeeId) {
                  <tr class="hover:bg-[#F7F8FA]">
                    <td class="py-2 px-3 sticky left-0 bg-white z-10 border-r border-lark-border">
                      <div class="font-medium text-lark-text truncate max-w-[170px]">{{ emp.fullName }}</div>
                      <div class="text-[11px] text-lark-muted">{{ emp.employeeCode }} · {{ emp.departmentName }}</div>
                    </td>
                    <td class="py-2 px-2.5 sticky left-[190px] bg-white z-10 text-center font-semibold text-lark-primary border-r border-lark-border">
                      {{ emp.presentDays }}
                    </td>
                    @for (cell of emp.days; track cell.day) {
                      <td
                        (click)="openCellEdit(emp, cell)"
                        [title]="cellTooltip(cell)"
                        class="py-1.5 px-0.5 text-center cursor-pointer"
                        [class.bg-[#F5F6F7]]="isWeekendDay(cell.day)"
                      >
                        <span
                          class="w-6 h-6 mx-auto rounded-[4px] flex items-center justify-center font-semibold text-[11px]"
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
        }
      </div>

      <!-- Cell Edit Modal -->
      <lark-modal
        [open]="!!editingCell()"
        [title]="'Chi tiết công ngày ' + (editingCell()?.workDate || '')"
        maxWidth="440px"
        (closed)="editingCell.set(null)"
      >
        @if (editingCell()) {
          <div class="space-y-3.5 text-[13px]">
            <div class="text-[12.5px] text-lark-subtext">
              Nhân viên: <strong class="text-lark-text">{{ editingCell()!.employeeName }}</strong>
            </div>

            @if (editingCell()!.wifiLabel || editingCell()!.checkInIp || editingCell()!.faceMatchScore) {
              <div class="p-2.5 rounded-[6px] bg-lark-canvas border border-lark-border text-[12px] space-y-1">
                @if (editingCell()!.wifiLabel || editingCell()!.checkInIp) {
                  <div>Wi-Fi / IP: <strong>{{ editingCell()!.wifiLabel || '—' }}</strong> ({{ editingCell()!.checkInIp || '—' }})</div>
                }
                @if (editingCell()!.faceMatchScore) {
                  <div>Độ khớp khuôn mặt: <strong class="text-lark-success">{{ editingCell()!.faceMatchScore }}%</strong></div>
                }
              </div>
            }

            @if (editingCell()!.checkInPhotoUrl || editingCell()!.checkOutPhotoUrl) {
              <div class="grid grid-cols-2 gap-2.5">
                @if (editingCell()!.checkInPhotoUrl) {
                  <div>
                    <div class="text-[11px] text-lark-muted mb-1">Ảnh Check-in</div>
                    <img [src]="editingCell()!.checkInPhotoUrl!" alt="Check-in" class="w-full h-28 object-cover rounded-[6px] border border-lark-border" />
                  </div>
                }
                @if (editingCell()!.checkOutPhotoUrl) {
                  <div>
                    <div class="text-[11px] text-lark-muted mb-1">Ảnh Check-out</div>
                    <img [src]="editingCell()!.checkOutPhotoUrl!" alt="Check-out" class="w-full h-28 object-cover rounded-[6px] border border-lark-border" />
                  </div>
                }
              </div>
            }
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-medium mb-1">Giờ vào</label>
                <input type="time" [(ngModel)]="editForm.checkInTime" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Giờ ra</label>
                <input type="time" [(ngModel)]="editForm.checkOutTime" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
            <div>
              <label class="block font-medium mb-1">Trạng thái</label>
              <select [(ngModel)]="editForm.status" class="w-full px-3 border border-lark-border">
                <option value="Present">Đủ công (Present)</option>
                <option value="Late">Đi muộn (Late)</option>
                <option value="WFH">WFH</option>
                <option value="OnLeave">Nghỉ phép (OnLeave)</option>
                <option value="Absent">Vắng mặt (Absent)</option>
              </select>
            </div>
            @if (canManageAttendance()) {
              <div class="pt-2 flex justify-end gap-2">
                <lark-button variant="secondary" (click)="editingCell.set(null)">Đóng</lark-button>
                <lark-button variant="primary" (click)="saveCellEdit()">Lưu log công</lark-button>
              </div>
            }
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

  readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();
  selectedDepartmentId: number | null = null;
  searchText = '';

  readonly loading = signal(true);
  readonly summary = signal<AttendanceSummaryResponse | null>(null);
  readonly departments = signal<Department[]>([]);
  readonly editingCell = signal<{
    employeeId: number;
    employeeName: string;
    workDate: string;
    checkInPhotoUrl?: string;
    checkOutPhotoUrl?: string;
    faceMatchScore?: number;
    checkInIp?: string;
    wifiLabel?: string;
  } | null>(null);
  editForm = { checkInTime: '08:30', checkOutTime: '17:30', status: 'Present' };

  readonly canManageAttendance = computed(() => this.authService.hasPermission('attendance.manage'));
  readonly dayHeaders = computed(() => {
    const count = this.summary()?.daysInMonth ?? 31;
    return Array.from({ length: count }, (_, i) => i + 1);
  });

  readonly filteredEmployees = computed<EmployeeAttendanceSummary[]>(() => {
    const list = this.summary()?.employees ?? [];
    const q = this.searchText.trim().toLowerCase();
    if (!q) return list;
    return list.filter((e) => e.fullName.toLowerCase().includes(q) || e.employeeCode.toLowerCase().includes(q));
  });

  ngOnInit(): void {
    this.coreHrService.getDepartments().subscribe((r) => r.success && this.departments.set(r.data));
    this.loadSummary();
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

  isWeekendDay(day: number): boolean {
    const dow = new Date(this.selectedYear, this.selectedMonth - 1, day).getDay();
    return dow === 0 || dow === 6;
  }

  cellTooltip(cell: AttendanceDayCell): string {
    if (cell.status === 'None') return `Ngày ${cell.day}: Chưa có dữ liệu`;
    const inStr = cell.checkInTime ? new Date(cell.checkInTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—';
    const outStr = cell.checkOutTime ? new Date(cell.checkOutTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—';
    return `Trạng thái: ${cell.status} | Vào: ${inStr} | Ra: ${outStr} | Muộn: ${cell.lateMinutes}p`;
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
    this.attendanceService.upsertManualLog({
      employeeId: target.employeeId,
      workDate: target.workDate,
      checkInTime: this.editForm.checkInTime,
      checkOutTime: this.editForm.checkOutTime,
      status: this.editForm.status
    }).subscribe({
      next: (res) => {
        if (res.success) {
          this.editingCell.set(null);
          this.toastService.show('Thành công', res.message, 'success');
          this.loadSummary();
        }
      },
      error: (err) => this.toastService.show('Không thể sửa công', err?.error?.message || 'Kỳ lương đã chốt.', 'danger')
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
      case 'WFH': return 'OT';
      case 'Absent': return '!';
      default: return '·';
    }
  }

  cellClass(status: string): string {
    switch (status) {
      case 'Present': return 'bg-lark-successBg text-lark-success';
      case 'Late':
      case 'EarlyLeave': return 'bg-lark-warningBg text-lark-warning';
      case 'OnLeave': return 'bg-purple-100 text-purple-700';
      case 'WFH': return 'bg-lark-infoBg text-lark-primary';
      case 'Absent': return 'bg-lark-dangerBg text-lark-danger';
      default: return 'text-lark-muted/50';
    }
  }
}

