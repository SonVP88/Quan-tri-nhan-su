import { Component, inject, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Trash2, LucideAngularModule } from 'lucide-angular';
import { OfficeLocationItem } from '../../core/models/attendance-leave.model';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import type { SystemSettingsComponent } from './system-settings.component';

const MONTH_ENDS = ['01-31', '02-29', '03-31', '04-30', '05-31', '06-30', '07-31', '08-31', '09-30', '10-31', '11-30', '12-31']
  .map((value, i) => ({ value, label: `Đến hết tháng ${i + 1} năm sau` }));

/** Cài đặt: chấm công, ngày lễ và địa điểm. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-attendance',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  host: { class: 'contents' },
  template: `
    <!-- TAB 3: Chấm công, Ngày lễ & Wi-Fi/Face -->
    @if (host.activeTab() === 'attendance') {
      <div class="space-y-6 max-w-4xl text-[13px]">
        <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
          <h3 class="text-[14px] font-semibold text-lark-text">1. Quy tắc xác thực khuôn mặt &amp; Wi-Fi Văn phòng</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="space-y-2.5">
              <label class="inline-flex items-center gap-2 font-medium cursor-pointer">
                <input type="checkbox" [(ngModel)]="host.attendance.requireFaceMatch" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                Bắt buộc chấm công bằng khuôn mặt (áp dụng toàn công ty)
              </label>
              <label class="inline-flex items-center gap-2 font-medium cursor-pointer block">
                <input type="checkbox" [(ngModel)]="host.attendance.requireLivenessCheck" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                Bật kiểm tra người thật (một động tác ngẫu nhiên)
              </label>
              <div>
                <div class="flex justify-between text-[12px] text-lark-subtext mb-1">
                  <span>Ngưỡng độ khớp khuôn mặt</span>
                  <strong class="text-lark-primary">{{ host.attendance.faceMatchThreshold }}%</strong>
                </div>
                <input type="range" min="60" max="95" step="1" [(ngModel)]="host.attendance.faceMatchThreshold" (input)="host.markDirty()" class="w-full accent-[#3370FF]" />
              </div>
              <p class="text-[12px] text-lark-muted">
                Đây là cấu hình khuôn mặt duy nhất của hệ thống, áp dụng cho tất cả văn phòng và chấm công vào/ra.
              </p>
            </div>
            <div class="space-y-2.5">
              <label class="inline-flex items-center gap-2 font-medium cursor-pointer">
                <input type="checkbox" [(ngModel)]="host.attendance.requireOfficeWifi" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                Bắt buộc kết nối Wi-Fi văn phòng
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer block">
                <input type="checkbox" [(ngModel)]="host.attendance.allowWfhBypassWifi" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                Cho phép đơn Làm từ xa / Công tác bỏ qua kiểm tra IP
              </label>
              <div class="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label class="block text-[12px] mb-1">Giờ làm chuẩn / ngày</label>
                  <input type="number" [(ngModel)]="host.attendance.standardHoursPerDay" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
                </div>
                <div>
                  <label class="block text-[12px] mb-1">Thâm niên +1 phép (năm)</label>
                  <input type="number" [(ngModel)]="host.attendance.annualLeaveSeniorityYears" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Phép năm chưa dùng hết -->
        <div class="p-5 rounded-[8px] border border-lark-border space-y-3" data-testid="carry-over">
          <h3 class="text-[14px] font-semibold text-lark-text">2. Phép năm chưa dùng hết</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="carry-mode" class="block text-[12px] mb-1">Khi sang năm mới</label>
              <select id="carry-mode" [(ngModel)]="host.attendance.leaveCarryOverMode" (change)="host.markDirty()" class="w-full px-3 border border-lark-border">
                <option value="All">Chuyển hết (gộp tối đa 3 năm)</option>
                <option value="Limited">Chuyển có giới hạn</option>
                <option value="None">Không chuyển</option>
              </select>
            </div>
            @if (host.attendance.leaveCarryOverMode === 'Limited') {
              <div>
                <label for="carry-max" class="block text-[12px] mb-1">Chuyển tối đa (ngày)</label>
                <input id="carry-max" type="number" min="0.5" max="60" step="0.5" [(ngModel)]="host.attendance.maxLeaveCarryOverDays" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
              </div>
            }
            @if (host.attendance.leaveCarryOverMode !== 'None') {
              <div>
                <label for="carry-expiry" class="block text-[12px] mb-1">Hạn dùng phép đã chuyển</label>
                <select id="carry-expiry" [ngModel]="carryExpiry" (ngModelChange)="setCarryExpiry($event)" class="w-full px-3 border border-lark-border">
                  <option value="">Không có hạn</option>
                  @for (o of carryExpiryOptions; track o.value) { <option [value]="o.value">{{ o.label }}</option> }
                </select>
              </div>
            }
          </div>
          <p class="text-[13px]" [class]="losesDays ? 'text-lark-warning' : 'text-lark-muted'">
            @if (losesDays) {
              Với lựa chọn này nhân viên có thể mất ngày phép. Công ty nên ghi rõ trong nội quy và báo trước cho nhân viên.
            } @else {
              Nhân viên không mất ngày phép nào khi sang năm, trừ phần vượt quá 3 năm.
            }
            Thay đổi có hiệu lực ở lần chuyển phép tiếp theo.
          </p>
        </div>

        <!-- Office Locations Table -->
        <div class="p-5 rounded-[8px] border border-lark-border space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-[14px] font-semibold text-lark-text">3. Danh sách Văn phòng &amp; IP công khai</h3>
            <button type="button" (click)="addQuickOffice()" class="text-[13px] font-medium text-lark-primary hover:underline">+ Thêm văn phòng</button>
          </div>
          <div class="space-y-2">
            @for (o of host.offices(); track o.id) {
              <div class="p-3 rounded-[6px] border border-lark-border bg-lark-canvas/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div class="font-semibold text-lark-text">{{ o.name }} · <span class="text-lark-primary">{{ o.wifiLabel || 'Chưa có tên Wi-Fi' }}</span></div>
                  <div class="text-[12px] font-mono text-lark-subtext">IPs: {{ o.allowedIps.join(', ') }}</div>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" (click)="appendMyIpToOffice(o)" class="h-[28px] px-2.5 rounded border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-primary">
                    Lấy IP hiện tại của tôi
                  </button>
                  <button type="button" (click)="deleteOffice(o.id)" class="p-1.5 text-lark-muted hover:text-lark-danger">
                    <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                  </button>
                </div>
              </div>
            }
          </div>
        </div>

        <!-- Holidays Table -->
        <div class="p-5 rounded-[8px] border border-lark-border space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-[14px] font-semibold text-lark-text">4. Lịch nghỉ lễ trong năm (Tính làm thêm giờ 300%)</h3>
            <button type="button" (click)="addHolidayRow()" class="text-[13px] font-medium text-lark-primary hover:underline">+ Thêm ngày lễ</button>
          </div>
          <div class="space-y-2">
            @for (h of host.attendance.holidays; track $index) {
              <div class="flex items-center gap-2.5">
                <input type="date" [(ngModel)]="h.date" (change)="host.markDirty()" class="px-3 border border-lark-border" />
                <input [(ngModel)]="h.name" (input)="host.markDirty()" placeholder="Tên ngày lễ" class="flex-1 px-3 border border-lark-border" />
                <button type="button" (click)="removeHolidayRow($index)" class="p-1.5 text-lark-muted hover:text-lark-danger">
                  <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                </button>
              </div>
            }
          </div>
        </div>
      </div>
    }
  `
})
export class SettingsAttendanceComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly toastService = inject(ToastService);
  readonly TrashIcon = Trash2;

  addQuickOffice(): void {
    this.attendanceService.getCurrentIp().subscribe((ipRes) => {
      const ip = ipRes.data?.ip || '127.0.0.1';
      this.attendanceService.createOfficeLocation({
        name: 'Văn phòng mới',
        wifiLabel: 'Office_WiFi',
        allowedIps: [ip],
        isActive: true
      }).subscribe((res) => {
        if (res.success) {
          this.toastService.show('Đã thêm', res.message, 'success');
          this.host.loadOffices();
        }
      });
    });
  }

  appendMyIpToOffice(o: OfficeLocationItem): void {
    this.attendanceService.getCurrentIp().subscribe((ipRes) => {
      const ip = ipRes.data?.ip;
      if (!ip) return;
      const ips = o.allowedIps.includes(ip) ? o.allowedIps : [...o.allowedIps, ip];
      this.attendanceService.updateOfficeLocation(o.id, {
        name: o.name,
        wifiLabel: o.wifiLabel ?? null,
        allowedIps: ips,
        latitude: o.latitude ?? null,
        longitude: o.longitude ?? null,
        radiusMeters: o.radiusMeters,
        isActive: o.isActive
      }).subscribe((res) => {
        if (res.success) {
          this.toastService.show('Đã cập nhật IP', `Đã thêm IP ${ip}`, 'success');
          this.host.loadOffices();
        }
      });
    });
  }

  get losesDays(): boolean {
    return this.host.attendance.leaveCarryOverMode !== 'All' || this.host.attendance.carryOverExpiry === 'Date';
  }

  get carryExpiry(): string {
    return this.host.attendance.carryOverExpiry === 'Date' ? this.host.attendance.carryOverExpireMonthDay : '';
  }

  /** Cuối mỗi tháng; ngày khác đã lưu từ trước vẫn được giữ trong danh sách. */
  get carryExpiryOptions(): { value: string; label: string }[] {
    const current = this.carryExpiry;
    return !current || MONTH_ENDS.some((m) => m.value === current)
      ? MONTH_ENDS
      : [{ value: current, label: `Đến hết ${current.split('-').reverse().join('/')}` }, ...MONTH_ENDS];
  }

  setCarryExpiry(value: string): void {
    this.host.attendance.carryOverExpiry = value ? 'Date' : 'Never';
    if (value) this.host.attendance.carryOverExpireMonthDay = value;
    this.host.markDirty();
  }

  deleteOffice(id: number): void {
    this.attendanceService.deleteOfficeLocation(id).subscribe(() => this.host.loadOffices());
  }

  addHolidayRow(): void {
    this.host.attendance.holidays = [...this.host.attendance.holidays, { date: new Date().toISOString().slice(0, 10), name: '' }];
    this.host.markDirty();
  }

  removeHolidayRow(idx: number): void {
    this.host.attendance.holidays = this.host.attendance.holidays.filter((_, i) => i !== idx);
    this.host.markDirty();
  }
}
