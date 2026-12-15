import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CalendarClock, Clock, Edit3, LucideAngularModule, Plus, Trash2, Wifi } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import { LeaveBalanceItem, OfficeLocationItem } from '../../core/models/attendance-leave.model';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkModalComponent } from '../../shared/lark-ui';

interface WorkShiftItem {
  id: number;
  shiftCode: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  breakStartTime?: string;
  breakEndTime?: string;
  workingHours: number;
  graceMinutes: number;
  isFlexible: boolean;
  isActive: boolean;
}

@Component({
  selector: 'app-attendance-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent, LarkModalComponent],
  template: `
    <div class="space-y-5">
      <div>
        <h1 class="text-[18px] font-semibold text-lark-text">Ca làm việc &amp; Quỹ phép</h1>
        <p class="text-[13px] text-lark-subtext mt-0.5">
          Quản lý cấu hình ca làm việc và theo dõi/điều chỉnh quỹ phép năm toàn công ty
        </p>
      </div>

      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        <!-- 2 Tabs -->
        <div class="px-5 border-b border-lark-border flex items-center justify-between">
          <div class="flex gap-6">
            <button
              type="button"
              (click)="activeTab.set('shifts')"
              class="py-3.5 text-[13.5px] font-medium border-b-2 flex items-center gap-2"
              [ngClass]="activeTab() === 'shifts' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext'"
            >
              <lucide-icon [img]="ClockIcon" class="w-4 h-4"></lucide-icon>
              Ca làm việc
            </button>
            <button
              type="button"
              (click)="switchToBalances()"
              class="py-3.5 text-[13.5px] font-medium border-b-2 flex items-center gap-2"
              [ngClass]="activeTab() === 'balances' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext'"
            >
              <lucide-icon [img]="CalendarClockIcon" class="w-4 h-4"></lucide-icon>
              Quản lý Quỹ phép
            </button>
            <button
              type="button"
              (click)="switchToOffices()"
              class="py-3.5 text-[13.5px] font-medium border-b-2 flex items-center gap-2"
              [ngClass]="activeTab() === 'offices' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext'"
            >
              <lucide-icon [img]="WifiIcon" class="w-4 h-4"></lucide-icon>
              Văn phòng &amp; Wi-Fi
            </button>
          </div>

          @if (activeTab() === 'shifts' && canManage()) {
            <lark-button variant="primary" (click)="openAddShift()">
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
              Thêm ca
            </lark-button>
          }
          @if (activeTab() === 'offices' && canManage()) {
            <lark-button variant="primary" (click)="openAddOffice()">
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
              Thêm văn phòng / Wi-Fi
            </lark-button>
          }
        </div>

        <!-- Tab 1: Ca làm việc -->
        @if (activeTab() === 'shifts') {
          <div class="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            @for (s of shifts(); track s.id) {
              <div class="p-4 rounded-[8px] border border-lark-border bg-white flex items-start justify-between gap-4">
                <div class="space-y-1.5 text-[13px]">
                  <div class="flex items-center gap-2">
                    <span class="font-semibold text-lark-text">{{ s.shiftName }}</span>
                    <lark-badge [variant]="s.isFlexible ? 'info' : 'success'">
                      {{ s.isFlexible ? 'Linh hoạt' : 'Cố định' }}
                    </lark-badge>
                  </div>
                  <div class="text-lark-subtext">
                    Giờ làm: <strong>{{ s.startTime }} – {{ s.endTime }}</strong> ({{ s.workingHours }}h/ngày)
                  </div>
                  <div class="text-[12px] text-lark-muted">
                    Nghỉ trưa: {{ s.breakStartTime || '—' }} – {{ s.breakEndTime || '—' }} · Ân hạn đi muộn: {{ s.graceMinutes }} phút
                  </div>
                </div>
                @if (canManage()) {
                  <button
                    type="button"
                    (click)="openEditShift(s)"
                    class="p-1.5 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-lark-subtext"
                    title="Sửa ca"
                  >
                    <lucide-icon [img]="EditIcon" class="w-4 h-4"></lucide-icon>
                  </button>
                }
              </div>
            }
          </div>
        }

        <!-- Tab 2: Quản lý Quỹ phép -->
        @if (activeTab() === 'balances') {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th class="py-3 px-4">Nhân viên</th>
                  <th class="py-3 px-4">Loại phép</th>
                  <th class="py-3 px-4 text-right">Tổng phép</th>
                  <th class="py-3 px-4 text-right">Đã dùng</th>
                  <th class="py-3 px-4 text-right">Còn lại</th>
                  @if (canManage()) {
                    <th class="py-3 px-4 text-right">Thao tác</th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (b of balances(); track b.id) {
                  <tr class="h-[48px] hover:bg-[#F7F8FA]">
                    <td class="py-2 px-4 font-medium text-lark-text">{{ b.employeeCode }} - {{ b.employeeName }}</td>
                    <td class="py-2 px-4 text-lark-subtext">{{ b.leaveTypeName }}</td>
                    <td class="py-2 px-4 text-right">{{ b.totalDays }}</td>
                    <td class="py-2 px-4 text-right text-lark-warning">{{ b.usedDays }}</td>
                    <td class="py-2 px-4 text-right font-semibold text-lark-primary">{{ b.remainingDays }}</td>
                    @if (canManage()) {
                      <td class="py-2 px-4 text-right">
                        <button
                          type="button"
                          (click)="openAdjustBalance(b)"
                          class="text-[12.5px] text-lark-primary hover:underline font-medium"
                        >
                          Điều chỉnh
                        </button>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <!-- Tab 3: Văn phòng & Wi-Fi (IP) -->
        @if (activeTab() === 'offices') {
          <div class="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            @for (o of offices(); track o.id) {
              <div class="p-4 rounded-[8px] border border-lark-border bg-white flex items-start justify-between gap-4">
                <div class="space-y-1.5 text-[13px]">
                  <div class="flex items-center gap-2">
                    <span class="font-semibold text-lark-text">{{ o.name }}</span>
                    <lark-badge [variant]="o.isActive ? 'success' : 'neutral'">
                      {{ o.isActive ? 'Đang bật' : 'Tạm tắt' }}
                    </lark-badge>
                  </div>
                  <div class="text-lark-subtext">Tên Wi-Fi: <strong>{{ o.wifiLabel || '—' }}</strong></div>
                  <div class="text-[12px] text-lark-muted">
                    IP / CIDR cho phép: <span class="font-mono text-lark-text">{{ o.allowedIps.join(', ') || 'Chưa cấu hình' }}</span>
                  </div>
                  <div class="text-[12px] text-lark-muted">
                    Xác thực khuôn mặt: <strong>{{ o.requireFaceMatch ? ('Bắt buộc (≥ ' + o.faceMatchThreshold + '%)') : 'Không bắt buộc' }}</strong>
                  </div>
                </div>
                @if (canManage()) {
                  <div class="flex items-center gap-1">
                    <button type="button" (click)="openEditOffice(o)" class="p-2 rounded-[6px] text-lark-subtext hover:bg-lark-rowHover hover:text-lark-primary">
                      <lucide-icon [img]="EditIcon" class="w-4 h-4"></lucide-icon>
                    </button>
                    <button type="button" (click)="deleteOffice(o.id)" class="p-2 rounded-[6px] text-lark-subtext hover:bg-lark-dangerBg hover:text-lark-danger">
                      <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                    </button>
                  </div>
                }
              </div>
            }
          </div>
        }
      </div>

      <!-- Office Location Drawer -->
      <lark-drawer
        [open]="showOfficeDrawer()"
        [title]="isEditOffice() ? 'Chỉnh sửa Văn phòng & Wi-Fi' : 'Thêm Văn phòng & Wi-Fi'"
        size="520px"
        (closed)="showOfficeDrawer.set(false)"
      >
        <div class="space-y-3.5 text-[13px]">
          <div>
            <label class="block font-medium mb-1">Tên văn phòng *</label>
            <input [(ngModel)]="officeForm.name" placeholder="Trụ sở chính Hà Nội" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Tên Wi-Fi hiển thị (SSID)</label>
            <input [(ngModel)]="officeForm.wifiLabel" placeholder="QTNSHRM_Office_5G" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-medium">Danh sách Public IP / CIDR (cách nhau bởi dấu phẩy) *</label>
              <button type="button" (click)="fillCurrentIp()" class="text-[12px] font-medium text-lark-primary hover:underline">
                + Lấy IP hiện tại
              </button>
            </div>
            <textarea [(ngModel)]="officeForm.allowedIpsText" rows="2" placeholder="127.0.0.1, 14.232.10.5, 192.168.1.0/24" class="w-full p-2.5 border border-lark-border rounded-[6px] font-mono text-[12.5px]"></textarea>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Ngưỡng khớp khuôn mặt (%)</label>
              <input type="number" [(ngModel)]="officeForm.faceMatchThreshold" min="50" max="99" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="flex flex-col justify-end gap-2 pb-1">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="officeForm.requireFaceMatch" class="rounded border-lark-border text-lark-primary" />
                Bắt buộc Face Verification
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="officeForm.isActive" class="rounded border-lark-border text-lark-primary" />
                Đang hoạt động
              </label>
            </div>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showOfficeDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" (click)="saveOffice()">Lưu cấu hình</lark-button>
        </div>
      </lark-drawer>

      <!-- Shift Drawer -->
      <lark-drawer
        [open]="showShiftDrawer()"
        [title]="isEditShift() ? 'Chỉnh sửa ca làm việc' : 'Thêm ca làm việc'"
        size="520px"
        (closed)="showShiftDrawer.set(false)"
      >
        <div class="space-y-3.5 text-[13px]">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Mã ca *</label>
              <input [(ngModel)]="shiftForm.shiftCode" [disabled]="isEditShift()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Tên ca *</label>
              <input [(ngModel)]="shiftForm.shiftName" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Giờ vào *</label>
              <input type="time" [(ngModel)]="shiftForm.startTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Giờ ra *</label>
              <input type="time" [(ngModel)]="shiftForm.endTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Nghỉ trưa từ</label>
              <input type="time" [(ngModel)]="shiftForm.breakStartTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Nghỉ trưa đến</label>
              <input type="time" [(ngModel)]="shiftForm.breakEndTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Giờ công chuẩn</label>
              <input type="number" [(ngModel)]="shiftForm.workingHours" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Phút ân hạn đi muộn</label>
              <input type="number" [(ngModel)]="shiftForm.graceMinutes" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <label class="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" [(ngModel)]="shiftForm.isFlexible" class="rounded border-lark-border text-lark-primary" />
            Ca làm việc linh hoạt
          </label>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showShiftDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" (click)="saveShift()">Lưu ca làm việc</lark-button>
        </div>
      </lark-drawer>

      <!-- Adjust Leave Balance Modal -->
      <lark-modal
        [open]="!!adjustingBalance()"
        title="Điều chỉnh quỹ phép năm"
        maxWidth="400px"
        (closed)="adjustingBalance.set(null)"
      >
        @if (adjustingBalance()) {
          <div class="space-y-3.5 text-[13px]">
            <div>
              Nhân viên: <strong>{{ adjustingBalance()!.employeeName }}</strong> ({{ adjustingBalance()!.leaveTypeName }})
            </div>
            <div>
              <label class="block font-medium mb-1">Tổng số ngày phép năm</label>
              <input type="number" [(ngModel)]="adjustTotalDays" step="0.5" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="pt-2 flex justify-end gap-2">
              <lark-button variant="secondary" (click)="adjustingBalance.set(null)">Hủy</lark-button>
              <lark-button variant="primary" (click)="saveAdjustBalance()">Cập nhật</lark-button>
            </div>
          </div>
        }
      </lark-modal>
    </div>
  `
})
export class AttendanceSettingsComponent implements OnInit {
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  readonly ClockIcon = Clock;
  readonly CalendarClockIcon = CalendarClock;
  readonly PlusIcon = Plus;
  readonly EditIcon = Edit3;
  readonly WifiIcon = Wifi;
  readonly TrashIcon = Trash2;

  readonly activeTab = signal<'shifts' | 'balances' | 'offices'>('shifts');
  readonly shifts = signal<WorkShiftItem[]>([]);
  readonly balances = signal<LeaveBalanceItem[]>([]);
  readonly offices = signal<OfficeLocationItem[]>([]);
  readonly showShiftDrawer = signal(false);
  readonly isEditShift = signal(false);
  readonly showOfficeDrawer = signal(false);
  readonly isEditOffice = signal(false);
  readonly adjustingBalance = signal<LeaveBalanceItem | null>(null);
  adjustTotalDays = 12;

  officeForm = {
    id: 0,
    name: '',
    wifiLabel: '',
    allowedIpsText: '127.0.0.1, ::1',
    requireFaceMatch: true,
    faceMatchThreshold: 80,
    isActive: true
  };

  readonly canManage = computed(() => this.authService.hasPermission('employees.manage'));

  shiftForm = {
    id: 0,
    shiftCode: '',
    shiftName: '',
    startTime: '08:30',
    endTime: '17:30',
    breakStartTime: '12:00',
    breakEndTime: '13:00',
    workingHours: 8,
    graceMinutes: 15,
    isFlexible: false
  };

  ngOnInit(): void {
    this.loadShifts();
  }

  loadShifts(): void {
    this.attendanceService.getWorkShifts().subscribe((res) => {
      if (res.success) this.shifts.set(res.data);
    });
  }

  switchToBalances(): void {
    this.activeTab.set('balances');
    const year = new Date().getFullYear();
    const obs$ = this.canManage()
      ? this.attendanceService.getAllLeaveBalances(year)
      : this.attendanceService.getLeaveBalances(year);
    obs$.subscribe((res) => {
      if (res.success) this.balances.set(res.data);
    });
  }

  switchToOffices(): void {
    this.activeTab.set('offices');
    this.loadOffices();
  }

  loadOffices(): void {
    this.attendanceService.getOfficeLocations().subscribe((res) => {
      if (res.success) this.offices.set(res.data);
    });
  }

  openAddOffice(): void {
    this.isEditOffice.set(false);
    this.officeForm = { id: 0, name: '', wifiLabel: '', allowedIpsText: '127.0.0.1, ::1', requireFaceMatch: true, faceMatchThreshold: 80, isActive: true };
    this.showOfficeDrawer.set(true);
  }

  openEditOffice(o: OfficeLocationItem): void {
    this.isEditOffice.set(true);
    this.officeForm = {
      id: o.id,
      name: o.name,
      wifiLabel: o.wifiLabel ?? '',
      allowedIpsText: o.allowedIps.join(', '),
      requireFaceMatch: o.requireFaceMatch,
      faceMatchThreshold: o.faceMatchThreshold,
      isActive: o.isActive
    };
    this.showOfficeDrawer.set(true);
  }

  fillCurrentIp(): void {
    this.attendanceService.getCurrentIp().subscribe((res) => {
      if (res.success && res.data?.ip) {
        const list = this.officeForm.allowedIpsText.split(',').map((x) => x.trim()).filter(Boolean);
        if (!list.includes(res.data.ip)) {
          list.push(res.data.ip);
          this.officeForm.allowedIpsText = list.join(', ');
        }
        this.toastService.show('Đã lấy IP', `IP hiện tại: ${res.data.ip}`, 'info');
      }
    });
  }

  saveOffice(): void {
    const allowedIps = this.officeForm.allowedIpsText.split(',').map((x) => x.trim()).filter(Boolean);
    const payload = {
      name: this.officeForm.name,
      wifiLabel: this.officeForm.wifiLabel || null,
      allowedIps,
      requireFaceMatch: this.officeForm.requireFaceMatch,
      faceMatchThreshold: this.officeForm.faceMatchThreshold,
      isActive: this.officeForm.isActive
    };
    const obs = this.isEditOffice()
      ? this.attendanceService.updateOfficeLocation(this.officeForm.id, payload)
      : this.attendanceService.createOfficeLocation(payload);
    obs.subscribe((res) => {
      if (res.success) {
        this.showOfficeDrawer.set(false);
        this.toastService.show('Thành công', res.message, 'success');
        this.loadOffices();
      }
    });
  }

  deleteOffice(id: number): void {
    this.attendanceService.deleteOfficeLocation(id).subscribe((res) => {
      if (res.success) {
        this.toastService.show('Đã xóa', res.message, 'info');
        this.loadOffices();
      }
    });
  }

  openAddShift(): void {
    this.isEditShift.set(false);
    this.shiftForm = {
      id: 0, shiftCode: '', shiftName: '', startTime: '08:30', endTime: '17:30',
      breakStartTime: '12:00', breakEndTime: '13:00', workingHours: 8, graceMinutes: 15, isFlexible: false
    };
    this.showShiftDrawer.set(true);
  }

  openEditShift(s: WorkShiftItem): void {
    this.isEditShift.set(true);
    this.shiftForm = {
      id: s.id, shiftCode: s.shiftCode, shiftName: s.shiftName, startTime: s.startTime, endTime: s.endTime,
      breakStartTime: s.breakStartTime ?? '12:00', breakEndTime: s.breakEndTime ?? '13:00',
      workingHours: s.workingHours, graceMinutes: s.graceMinutes, isFlexible: s.isFlexible
    };
    this.showShiftDrawer.set(true);
  }

  saveShift(): void {
    const obs$ = this.isEditShift()
      ? this.attendanceService.updateWorkShift(this.shiftForm.id, this.shiftForm)
      : this.attendanceService.createWorkShift(this.shiftForm);

    obs$.subscribe({
      next: (res) => {
        if (res.success) {
          this.showShiftDrawer.set(false);
          this.toastService.show('Thành công', res.message, 'success');
          this.loadShifts();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể lưu ca làm việc.', 'danger')
    });
  }

  openAdjustBalance(b: LeaveBalanceItem): void {
    this.adjustTotalDays = b.totalDays;
    this.adjustingBalance.set(b);
  }

  saveAdjustBalance(): void {
    const b = this.adjustingBalance();
    if (!b) return;
    this.attendanceService.adjustLeaveBalance({
      employeeId: b.employeeId,
      leaveTypeId: b.leaveTypeId,
      year: b.year,
      totalDays: this.adjustTotalDays
    }).subscribe({
      next: (res) => {
        if (res.success) {
          this.adjustingBalance.set(null);
          this.toastService.show('Thành công', res.message, 'success');
          this.switchToBalances();
        }
      }
    });
  }
}

