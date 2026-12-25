import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CalendarClock, Clock, Edit3, LucideAngularModule, Plus, Trash2, Users, Wifi } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AttendanceAnomalyItem,
  AttendanceGroupItem,
  LeaveBalanceItem,
  OfficeLocationItem
} from '../../core/models/attendance-leave.model';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkModalComponent } from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { LeaveRolloverComponent } from './leave-rollover.component';
import { SortHeaderComponent, SortState, sortRows } from '../../shared/components/sort-header.component';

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
  imports: [SortHeaderComponent, LeaveRolloverComponent, StatusTranslatePipe, VnDatePipe, CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent, LarkModalComponent],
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
            <button
              type="button"
              (click)="switchToGroups()"
              class="py-3.5 text-[13.5px] font-medium border-b-2 flex items-center gap-2"
              [ngClass]="activeTab() === 'groups' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext'"
            >
              <lucide-icon [img]="UsersIcon" class="w-4 h-4"></lucide-icon>
              Nhóm chấm công
            </button>
            <button
              type="button"
              (click)="switchToPolicies()"
              class="py-3.5 text-[13.5px] font-medium border-b-2 flex items-center gap-2"
              [ngClass]="activeTab() === 'policies' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext'"
            >
              <lucide-icon [img]="CalendarClockIcon" class="w-4 h-4"></lucide-icon>
              Chính sách &amp; Sổ phép
            </button>
            <button
              type="button"
              (click)="switchToHolidays()"
              class="py-3.5 text-[13.5px] font-medium border-b-2 flex items-center gap-2"
              [ngClass]="activeTab() === 'holidays' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext'"
            >
              <lucide-icon [img]="CalendarClockIcon" class="w-4 h-4"></lucide-icon>
              Lịch nghỉ lễ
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
          @if (activeTab() === 'groups' && canManage()) {
            <lark-button variant="primary" (click)="openAddGroup()">
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
              Thêm nhóm chấm công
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
          @if (canRollover()) {
            <app-leave-rollover (done)="switchToBalances()" />
          }
          <div class="overflow-x-auto">
            <table class="card-table w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th appSort="employeeCode" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4">Nhân viên</th>
                  <th class="py-3 px-4">Loại phép</th>
                  <th class="py-3 px-4 text-right">Định mức cả năm</th>
                  <th class="py-3 px-4 text-right">Phép tích luỹ (đến tháng này)</th>
                  <th class="py-3 px-4 text-right">Chuyển năm trước</th>
                  <th appSort="usedDays" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4 text-right">Đã dùng</th>
                  <th appSort="remainingDays" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4 text-right">Còn lại</th>
                  @if (canManage()) {
                    <th class="py-3 px-4 text-right">Thao tác</th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (b of sortedBalances(); track b.id) {
                  <tr class="h-[48px] hover:bg-[#F7F8FA]">
                    <td class="card-title py-2 px-4 font-medium text-lark-text">{{ b.employeeCode }} - {{ b.employeeName }}</td>
                    <td data-label="Loại phép" class="py-2 px-4 text-lark-subtext">{{ b.leaveTypeName }}</td>
                    <td data-label="Định mức cả năm" class="py-2 px-4 text-right">{{ b.annualQuotaDays }}</td>
                    <td data-label="Tích luỹ đến tháng này" class="py-2 px-4 text-right">{{ b.totalDays }}</td>
                    <td data-label="Chuyển năm trước" class="py-2 px-4 text-right">{{ b.carriedOverDays }}</td>
                    <td data-label="Đã dùng" class="py-2 px-4 text-right text-lark-warning">{{ b.usedDays }}</td>
                    <td data-label="Còn lại" class="py-2 px-4 text-right font-semibold text-lark-primary">{{ b.remainingDays }}</td>
                    @if (canManage()) {
                      <td class="card-full py-2 px-4 text-right">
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
          <div class="px-5 pt-5">
            <div class="p-3 rounded-[6px] bg-lark-canvas border border-lark-border text-[12.5px] text-lark-subtext">
              Xác thực khuôn mặt được bật/tắt duy nhất tại
              <strong>Cài đặt &amp; Phân quyền → Chấm công, Lễ &amp; Wi-Fi</strong> và áp dụng cho toàn công ty.
            </div>
          </div>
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
                    Dải IP cho phép: <span class="font-mono text-lark-text">{{ o.allowedIps.join(', ') || 'Chưa cấu hình' }}</span>
                  </div>
                  @if (o.wifiBssids && o.wifiBssids.length > 0) {
                    <div class="text-[12px] text-lark-muted">
                      BSSID Wi-Fi: <span class="font-mono text-lark-text">{{ o.wifiBssids.join(', ') }}</span>
                    </div>
                  }
                  @if (o.latitude && o.longitude) {
                    <div class="text-[12px] text-lark-muted">
                      Vị trí: {{ o.latitude }}, {{ o.longitude }} · bán kính {{ o.radiusMeters }}m
                    </div>
                  }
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

        <!-- Tab 4: Nhóm chấm công -->
        @if (activeTab() === 'groups') {
          <div class="p-5 space-y-4">
            <div class="p-3.5 rounded-[8px] border border-lark-border bg-lark-canvas/40">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div class="text-[13px] font-semibold text-lark-text">Nhóm chấm công &amp; phát hiện bất thường</div>
                  <div class="text-[12px] text-lark-subtext mt-0.5">
                    Mỗi nhân viên thuộc tối đa một nhóm; nhóm có ca riêng, phương thức chấm công riêng và cho phép nhiều phiên chấm công vào/ra trong ngày.
                  </div>
                </div>
                <lark-button variant="secondary" (click)="loadAnomalies()">Kiểm tra bất thường tháng này</lark-button>
              </div>
              @if (anomaliesLoaded()) {
                <div class="mt-3">
                  @if (anomalies().length === 0) {
                    <div class="text-[12.5px] text-lark-success">Không phát hiện bất thường chấm công trong tháng.</div>
                  } @else {
                    <div class="text-[12px] text-lark-warning font-medium mb-2">Phát hiện {{ anomalies().length }} bất thường</div>
                    <div class="max-h-48 overflow-auto rounded-[6px] border border-lark-border bg-white">
                      <table class="w-full text-left text-[12px]">
                        <thead class="bg-lark-canvas text-lark-muted">
                          <tr>
                            <th class="px-2.5 py-2">Ngày</th>
                            <th class="px-2.5 py-2">Nhân viên</th>
                            <th class="px-2.5 py-2">Loại</th>
                            <th class="px-2.5 py-2">Chi tiết</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-lark-border">
                          @for (a of anomalies(); track a.employeeId + '-' + a.workDate + '-' + a.type) {
                            <tr>
                              <td class="px-2.5 py-1.5">{{ a.workDate | vnDate }}</td>
                              <td class="px-2.5 py-1.5">{{ a.fullName }} ({{ a.employeeCode }})</td>
                              <td class="px-2.5 py-1.5">{{ a.type | statusTranslate: 'ANOMALY' }}</td>
                              <td class="px-2.5 py-1.5 text-lark-subtext">{{ a.detail }}</td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </div>
              }
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
              @for (g of groups(); track g.id) {
                <div class="p-4 rounded-[8px] border border-lark-border bg-white flex flex-col gap-2.5">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2">
                        <span class="font-semibold text-lark-text">{{ g.groupName }}</span>
                        <lark-badge [variant]="g.isActive ? 'success' : 'neutral'">{{ g.isActive ? 'Đang bật' : 'Tạm tắt' }}</lark-badge>
                      </div>
                      <div class="text-[12px] text-lark-muted">{{ g.groupCode }} · {{ g.timezone }}</div>
                    </div>
                    @if (canManage()) {
                      <div class="flex items-center gap-1">
                        <button type="button" (click)="openEditGroup(g)" class="p-1.5 rounded-[6px] border border-lark-border text-lark-subtext hover:bg-lark-rowHover" title="Sửa nhóm">
                          <lucide-icon [img]="EditIcon" class="w-4 h-4"></lucide-icon>
                        </button>
                        <button type="button" (click)="deleteGroup(g.id)" class="p-1.5 rounded-[6px] border border-lark-border text-lark-subtext hover:bg-lark-dangerBg hover:text-lark-danger" title="Xóa nhóm">
                          <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                        </button>
                      </div>
                    }
                  </div>
                  <div class="text-[12.5px] text-lark-subtext">
                    <span class="font-medium text-lark-text">Ca:</span>
                    @for (s of g.shifts; track s.id) {
                      <span class="inline-flex items-center gap-1 mr-2">
                        {{ s.shiftName }} ({{ s.startTime }}–{{ s.endTime }}){{ s.isDefault ? ' · mặc định' : '' }}
                      </span>
                    }
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                    <span class="px-2 py-0.5 rounded-full" [ngClass]="g.requireFaceMatch === false ? 'bg-lark-canvas text-lark-muted' : 'bg-lark-successBg text-lark-success'">
                      Khuôn mặt: {{ g.requireFaceMatch === false ? 'Tắt' : 'Bật' }}
                    </span>
                    <span class="px-2 py-0.5 rounded-full" [ngClass]="g.requireOfficeNetwork === false ? 'bg-lark-canvas text-lark-muted' : 'bg-[#EBF2FF] text-lark-primary'">
                      Mạng văn phòng: {{ g.requireOfficeNetwork === false ? 'Tắt' : 'Bật' }}
                    </span>
                    <span class="px-2 py-0.5 rounded-full" [ngClass]="g.allowMultiplePunches ? 'bg-lark-successBg text-lark-success' : 'bg-lark-canvas text-lark-muted'">
                      Nhiều lượt chấm công: {{ g.allowMultiplePunches ? 'Bật' : 'Tắt' }}
                    </span>
                    <span class="px-2 py-0.5 rounded-full" [ngClass]="g.requireOvertimeApproval ? 'bg-[#EBF2FF] text-lark-primary' : 'bg-lark-canvas text-lark-muted'">
                      Làm thêm giờ cần duyệt: {{ g.requireOvertimeApproval ? 'Bật' : 'Tắt' }}
                    </span>
                    <span class="px-2 py-0.5 rounded-full bg-lark-canvas text-lark-subtext">
                      {{ g.members.length }} thành viên
                    </span>
                  </div>
                </div>
              } @empty {
                <div class="text-[13px] text-lark-muted">Chưa có nhóm chấm công. Thêm nhóm đầu tiên để bắt đầu.</div>
              }
            </div>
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
              <label class="font-medium">Danh sách IP công khai / dải IP (cách nhau bởi dấu phẩy) *</label>
              <button type="button" (click)="fillCurrentIp()" class="text-[12px] font-medium text-lark-primary hover:underline">
                + Lấy IP hiện tại
              </button>
            </div>
            <textarea [(ngModel)]="officeForm.allowedIpsText" rows="2" placeholder="127.0.0.1, 14.232.10.5, 192.168.1.0/24" class="w-full p-2.5 border border-lark-border rounded-[6px] font-mono text-[12.5px]"></textarea>
          </div>
          <div>
            <label class="block font-medium mb-1">Mã nhận dạng bộ phát Wi-Fi (BSSID, cách nhau bởi dấu phẩy)</label>
            <textarea [(ngModel)]="officeForm.wifiBssidsText" rows="2" placeholder="AA:BB:CC:DD:EE:FF, 11:22:33:44:55:66" class="w-full p-2.5 border border-lark-border rounded-[6px] font-mono text-[12.5px]"></textarea>
            <p class="text-[11.5px] text-lark-muted mt-1">Dùng khi thiết bị gửi kèm mã bộ phát Wi-Fi; hệ thống đối chiếu mã này cùng danh sách IP cho phép.</p>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <div>
              <label class="block font-medium mb-1">Vĩ độ</label>
              <input type="number" step="0.000001" [(ngModel)]="officeForm.latitude" class="w-full px-2.5 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Kinh độ</label>
              <input type="number" step="0.000001" [(ngModel)]="officeForm.longitude" class="w-full px-2.5 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Bán kính (m)</label>
              <input type="number" [(ngModel)]="officeForm.radiusMeters" class="w-full px-2.5 border border-lark-border" />
            </div>
          </div>
          <div class="flex flex-col gap-2 pb-1">
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" [(ngModel)]="officeForm.isActive" class="rounded border-lark-border text-lark-primary" />
              Đang hoạt động
            </label>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showOfficeDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" (click)="saveOffice()">Lưu cấu hình</lark-button>
        </div>
      </lark-drawer>

      <!-- Attendance Group Drawer -->
      <lark-drawer
        [open]="showGroupDrawer()"
        [title]="isEditGroup() ? 'Chỉnh sửa nhóm chấm công' : 'Thêm nhóm chấm công'"
        size="720px"
        (closed)="showGroupDrawer.set(false)"
      >
        <div class="space-y-3.5 text-[13px]">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Mã nhóm *</label>
              <input [(ngModel)]="groupForm.groupCode" placeholder="OFFICE_HN" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Tên nhóm *</label>
              <input [(ngModel)]="groupForm.groupName" placeholder="Nhóm văn phòng Hà Nội" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Múi giờ</label>
              <input [(ngModel)]="groupForm.timezone" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Ngưỡng khuôn mặt (%)</label>
              <input type="number" [(ngModel)]="groupForm.faceMatchThreshold" min="0" max="100" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <div>
            <label class="block font-medium mb-1">Mô tả</label>
            <textarea [(ngModel)]="groupForm.description" rows="2" class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
          </div>

          <div class="p-3 rounded-[8px] border border-lark-border space-y-2">
            <div class="font-semibold text-lark-text">Phương thức &amp; quy tắc chấm công</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="groupForm.requireFaceMatch" class="rounded border-lark-border text-lark-primary" />
                Bắt buộc xác thực khuôn mặt
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="groupForm.requireOfficeNetwork" class="rounded border-lark-border text-lark-primary" />
                Yêu cầu mạng Wi-Fi/IP văn phòng
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="groupForm.allowWfhBypassNetwork" class="rounded border-lark-border text-lark-primary" />
                Cho phép Làm từ xa/Công tác bỏ qua mạng văn phòng
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="groupForm.allowGps" class="rounded border-lark-border text-lark-primary" />
                Cho phép ghi nhận GPS
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="groupForm.allowWifi" class="rounded border-lark-border text-lark-primary" />
                Cho phép chấm công bằng Wi-Fi/IP
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="groupForm.allowMultiplePunches" class="rounded border-lark-border text-lark-primary" />
                Cho phép nhiều phiên chấm công vào/ra trong ngày
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="groupForm.requireOvertimeApproval" class="rounded border-lark-border text-lark-primary" />
                Làm thêm giờ phải được phê duyệt mới tính giờ làm thêm
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="groupForm.isActive" class="rounded border-lark-border text-lark-primary" />
                Nhóm đang hoạt động
              </label>
            </div>
          </div>

          <div class="p-3 rounded-[8px] border border-lark-border space-y-2">
            <div class="font-semibold text-lark-text">Ca làm việc của nhóm *</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              @for (s of shifts(); track s.id) {
                <label class="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    [checked]="groupForm.shiftIds.includes(s.id)"
                    (change)="toggleGroupShift(s.id)"
                    class="rounded border-lark-border text-lark-primary"
                  />
                  <span>{{ s.shiftName }} ({{ s.startTime }}–{{ s.endTime }})</span>
                </label>
              }
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">Ca mặc định</label>
              <select [(ngModel)]="groupForm.defaultShiftId" class="w-full h-[34px] px-2 border border-lark-border rounded-[6px] bg-white">
                @for (s of shifts(); track s.id) {
                  @if (groupForm.shiftIds.includes(s.id)) {
                    <option [ngValue]="s.id">{{ s.shiftName }} ({{ s.startTime }}–{{ s.endTime }})</option>
                  }
                }
              </select>
            </div>
          </div>

          <div class="p-3 rounded-[8px] border border-lark-border space-y-2">
            <div class="font-semibold text-lark-text">Lịch phân ca theo tuần</div>
            <p class="text-[11.5px] text-lark-muted">
              Nếu bật lịch, nhân viên chỉ chấm công vào theo đúng ca được phân cho ngày hôm đó; bỏ chọn ngày nghỉ sẽ chặn chấm công vào.
            </p>
            <div class="space-y-1.5">
              @for (day of groupForm.schedule; track day.dayOfWeek) {
                <div class="flex items-center gap-2">
                  <label class="w-24 inline-flex items-center gap-2 cursor-pointer text-[12.5px]">
                    <input
                      type="checkbox"
                      [checked]="day.isWorkingDay"
                      (change)="toggleGroupScheduleDay(day)"
                      class="rounded border-lark-border text-lark-primary"
                    />
                    {{ weekDayLabel(day.dayOfWeek) }}
                  </label>
                  @if (day.isWorkingDay) {
                    <select
                      [ngModel]="day.workShiftId"
                      (ngModelChange)="updateGroupScheduleShift(day, $event)"
                      class="flex-1 h-[30px] px-2 text-[12px] rounded-[5px] border border-lark-border bg-white"
                    >
                      <option [ngValue]="null">Chọn ca</option>
                      @for (s of shifts(); track s.id) {
                        @if (groupForm.shiftIds.includes(s.id)) {
                          <option [ngValue]="s.id">{{ s.shiftName }} ({{ s.startTime }}–{{ s.endTime }})</option>
                        }
                      }
                    </select>
                  } @else {
                    <span class="text-[12px] text-lark-muted">Nghỉ</span>
                  }
                </div>
              }
            </div>
          </div>

          <div class="p-3 rounded-[8px] border border-lark-border">
            <label class="block font-medium mb-1">Thành viên nhóm (giữ Ctrl/Cmd để chọn nhiều)</label>
            <select
              multiple
              [(ngModel)]="groupForm.employeeIds"
              size="7"
              class="w-full p-2 border border-lark-border rounded-[6px] bg-white font-sans text-[12.5px]"
            >
              @for (e of employeeCandidates(); track e.id) {
                <option [ngValue]="e.id">{{ e.employeeCode }} - {{ e.fullName }} ({{ e.departmentName }})</option>
              }
            </select>
            <p class="text-[11.5px] text-lark-muted mt-1">Mỗi nhân viên chỉ thuộc một nhóm; chọn nhân viên ở nhóm mới sẽ tự động chuyển khỏi nhóm cũ.</p>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showGroupDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" (click)="saveGroup()">Lưu nhóm chấm công</lark-button>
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

      <!-- Tab: Chính sách & Sổ phép (P1.3) -->
      @if (activeTab() === 'policies') {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-6">
          <div class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-[14px] font-semibold text-lark-text">Chính sách phép theo đối tượng</h3>
              @if (canManage()) {
                <div class="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <input type="text" [(ngModel)]="newPolicy.policyName" placeholder="Tên chính sách..." class="h-[32px] px-2.5 border border-lark-border rounded-[6px]" />
                  <select [(ngModel)]="newPolicy.targetEmploymentType" class="h-[32px] px-2 border border-lark-border rounded-[6px]">
                    <option value="Official">Chính thức</option>
                    <option value="Probation">Thử việc</option>
                    <option value="">Tất cả</option>
                  </select>
                  <input type="number" [(ngModel)]="newPolicy.annualQuotaDays" placeholder="Ngày/năm" class="w-24 h-[32px] px-2 border border-lark-border rounded-[6px]" />
                  <lark-button variant="primary" (click)="addLeavePolicy()">+ Thêm chính sách</lark-button>
                </div>
              }
            </div>
            <div class="overflow-x-auto border border-lark-border rounded-[6px]">
              <table class="w-full text-left border-collapse text-[13px]">
                <thead class="bg-lark-canvas text-lark-subtext">
                  <tr>
                    <th class="px-3.5 py-2.5 font-medium">Chính sách</th>
                    <th class="px-3.5 py-2.5 font-medium">Đối tượng</th>
                    <th class="px-3.5 py-2.5 font-medium">Loại phép</th>
                    <th class="px-3.5 py-2.5 font-medium">Định mức/năm</th>
                    <th class="px-3.5 py-2.5 font-medium">Thâm niên</th>
                    <th class="px-3.5 py-2.5 font-medium text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-lark-border">
                  @for (p of leavePolicies(); track p.id) {
                    <tr>
                      <td class="px-3.5 py-2.5 font-medium text-lark-text">{{ p.policyName }}</td>
                      <td class="px-3.5 py-2.5">{{ (p.targetEmploymentType | statusTranslate) || 'Tất cả' }}</td>
                      <td class="px-3.5 py-2.5">{{ p.leaveTypeName }}</td>
                      <td class="px-3.5 py-2.5">{{ p.annualQuotaDays }} ngày</td>
                      <td class="px-3.5 py-2.5">+{{ p.seniorityBonusDays }} ngày / {{ p.seniorityBonusEveryYears }} năm</td>
                      <td class="px-3.5 py-2.5 text-right">
                        @if (canManage()) {
                          <button type="button" (click)="deleteLeavePolicy(p.id)" class="text-lark-danger text-[12px] hover:underline">Xóa</button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>

          <div class="space-y-3">
            <h3 class="text-[14px] font-semibold text-lark-text">Sổ phép chi tiết</h3>
            <div class="overflow-x-auto border border-lark-border rounded-[6px]">
              <table class="w-full text-left border-collapse text-[12.5px]">
                <thead class="bg-lark-canvas text-lark-subtext">
                  <tr>
                    <th class="px-3 py-2 font-medium">Thời gian</th>
                    <th class="px-3 py-2 font-medium">Nhân viên</th>
                    <th class="px-3 py-2 font-medium">Loại phép</th>
                    <th class="px-3 py-2 font-medium">Giao dịch</th>
                    <th class="px-3 py-2 font-medium">Biến động</th>
                    <th class="px-3 py-2 font-medium">Số dư sau</th>
                    <th class="px-3 py-2 font-medium">Ghi chú</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-lark-border">
                  @for (l of leaveLedger(); track l.id) {
                    <tr>
                      <td class="px-3 py-2 text-lark-muted">{{ l.createdAt | date:'dd/MM/yyyy HH:mm' }}</td>
                      <td class="px-3 py-2 font-medium">{{ l.employeeCode }} - {{ l.employeeName }}</td>
                      <td class="px-3 py-2">{{ l.leaveTypeName }}</td>
                      <td class="px-3 py-2"><span class="px-2 py-0.5 rounded bg-lark-canvas">{{ l.transactionType | statusTranslate: 'LEDGER' }}</span></td>
                      <td class="px-3 py-2 font-semibold" [ngClass]="l.deltaDays >= 0 ? 'text-lark-success' : 'text-lark-danger'">
                        {{ l.deltaDays >= 0 ? '+' : '' }}{{ l.deltaDays }}
                      </td>
                      <td class="px-3 py-2 font-medium">{{ l.balanceAfter }}</td>
                      <td class="px-3 py-2 text-lark-subtext">{{ l.note || '-' }}</td>
                    </tr>
                  }
                  @if (leaveLedger().length === 0) {
                    <tr><td colspan="7" class="px-3 py-6 text-center text-lark-muted">Chưa có giao dịch sổ phép nào.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

      <!-- Tab: Lịch nghỉ lễ (P1.3) -->
      @if (activeTab() === 'holidays') {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-[14px] font-semibold text-lark-text">Lịch nghỉ lễ công ty</h3>
            @if (canManage()) {
              <div class="flex flex-wrap items-center gap-2 text-[12.5px]">
                <input type="date" [(ngModel)]="newHoliday.date" class="h-[32px] px-2.5 border border-lark-border rounded-[6px]" />
                <input type="text" [(ngModel)]="newHoliday.name" placeholder="Tên ngày lễ..." class="h-[32px] px-2.5 border border-lark-border rounded-[6px]" />
                <lark-button variant="primary" (click)="addHoliday()">+ Thêm ngày lễ</lark-button>
              </div>
            }
          </div>
          <div class="overflow-x-auto border border-lark-border rounded-[6px]">
            <table class="w-full text-left border-collapse text-[13px]">
              <thead class="bg-lark-canvas text-lark-subtext">
                <tr>
                  <th class="px-3.5 py-2.5 font-medium">Ngày</th>
                  <th class="px-3.5 py-2.5 font-medium">Tên ngày lễ</th>
                  <th class="px-3.5 py-2.5 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (h of holidays(); track h.date) {
                  <tr>
                    <td class="px-3.5 py-2.5 font-medium text-lark-text">{{ h.date | vnDate }}</td>
                    <td class="px-3.5 py-2.5">{{ h.name }}</td>
                    <td class="px-3.5 py-2.5 text-right">
                      @if (canManage()) {
                        <button type="button" (click)="removeHoliday(h.date)" class="text-lark-danger text-[12px] hover:underline">Xóa</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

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
              <label class="block font-medium mb-1">Định mức phép cả năm (ngày/năm)</label>
              <input type="number" [(ngModel)]="adjustTotalDays" step="0.5" class="w-full px-3 border border-lark-border" />
              <p class="text-[11.5px] text-lark-muted mt-1">
                Nhập định mức cả năm (VD: 12 ngày/năm). Hệ thống tự tích luỹ 1/12 mỗi tháng và cộng dồn nếu chưa dùng.
              </p>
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
  readonly UsersIcon = Users;
  readonly TrashIcon = Trash2;

  readonly activeTab = signal<'shifts' | 'balances' | 'offices' | 'groups' | 'policies' | 'holidays'>('shifts');
  readonly shifts = signal<WorkShiftItem[]>([]);
  readonly balances = signal<LeaveBalanceItem[]>([]);
  readonly sort = signal<SortState>({ by: 'employeeCode', desc: false });
  readonly sortedBalances = computed(() => sortRows(this.balances(), this.sort()));
  setSort(sort: SortState): void { this.sort.set(sort); }
  readonly offices = signal<OfficeLocationItem[]>([]);
  readonly groups = signal<AttendanceGroupItem[]>([]);
  readonly leavePolicies = signal<any[]>([]);
  readonly leaveLedger = signal<any[]>([]);
  readonly holidays = signal<{ date: string; name: string }[]>([]);
  newPolicy = { policyName: '', targetEmploymentType: 'Official', annualQuotaDays: 12 };
  newHoliday = { date: '', name: '' };
  readonly anomalies = signal<AttendanceAnomalyItem[]>([]);
  readonly anomaliesLoaded = signal(false);
  readonly employeeCandidates = signal<{ id: number; employeeCode: string; fullName: string; departmentName: string }[]>([]);
  readonly showShiftDrawer = signal(false);
  readonly isEditShift = signal(false);
  readonly showOfficeDrawer = signal(false);
  readonly isEditOffice = signal(false);
  readonly showGroupDrawer = signal(false);
  readonly isEditGroup = signal(false);
  readonly adjustingBalance = signal<LeaveBalanceItem | null>(null);
  adjustTotalDays = 12;

  officeForm = {
    id: 0,
    name: '',
    wifiLabel: '',
    allowedIpsText: '127.0.0.1, ::1',
    wifiBssidsText: '',
    latitude: null as number | null,
    longitude: null as number | null,
    radiusMeters: 200,
    isActive: true
  };

  groupForm = {
    id: 0,
    groupCode: '',
    groupName: '',
    description: '',
    timezone: 'Asia/Ho_Chi_Minh',
    requireFaceMatch: true,
    faceMatchThreshold: 80,
    requireOfficeNetwork: true,
    allowWfhBypassNetwork: true,
    allowGps: true,
    allowWifi: true,
    allowMultiplePunches: true,
    requireOvertimeApproval: true,
    isActive: true,
    shiftIds: [] as number[],
    defaultShiftId: null as number | null,
    employeeIds: [] as number[],
    schedule: [] as { dayOfWeek: number; isWorkingDay: boolean; workShiftId: number | null }[]
  };

  readonly weekDays = [
    { value: 1, label: 'Thứ 2' },
    { value: 2, label: 'Thứ 3' },
    { value: 3, label: 'Thứ 4' },
    { value: 4, label: 'Thứ 5' },
    { value: 5, label: 'Thứ 6' },
    { value: 6, label: 'Thứ 7' },
    { value: 0, label: 'Chủ nhật' }
  ];

  readonly canRollover = computed(() => this.authService.hasPermission('employees.manage'));
  readonly canManage = computed(() =>
    this.authService.hasPermission('attendance.manage') || this.authService.hasPermission('employees.manage'));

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
      if (res.success) {
        this.balances.set(res.data.filter((b) => b.leaveTypeCode === 'ANNUAL'));
      }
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

  switchToGroups(): void {
    this.activeTab.set('groups');
    this.loadGroups();
    if (this.canManage() && this.employeeCandidates().length === 0) {
      this.attendanceService.getGroupEmployeeCandidates().subscribe((res) => {
        if (res.success) this.employeeCandidates.set(res.data);
      });
    }
  }

  loadGroups(): void {
    this.attendanceService.getAttendanceGroups().subscribe((res) => {
      if (res.success) this.groups.set(res.data);
    });
  }

  loadAnomalies(): void {
    const now = new Date();
    this.attendanceService.getAttendanceAnomalies(now.getMonth() + 1, now.getFullYear()).subscribe({
      next: (res) => {
        if (res.success) {
          this.anomalies.set(res.data);
          this.anomaliesLoaded.set(true);
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải bất thường chấm công.', 'danger')
    });
  }

  openAddGroup(): void {
    this.isEditGroup.set(false);
    this.groupForm = {
      id: 0,
      groupCode: '',
      groupName: '',
      description: '',
      timezone: 'Asia/Ho_Chi_Minh',
      requireFaceMatch: true,
      faceMatchThreshold: 80,
      requireOfficeNetwork: true,
      allowWfhBypassNetwork: true,
      allowGps: true,
      allowWifi: true,
      allowMultiplePunches: true,
      requireOvertimeApproval: true,
      isActive: true,
      shiftIds: [],
      defaultShiftId: null,
      employeeIds: [],
      schedule: this.weekDays.map((d) => ({
        dayOfWeek: d.value,
        isWorkingDay: d.value !== 0 && d.value !== 6,
        workShiftId: null as number | null
      }))
    };
    this.showGroupDrawer.set(true);
  }

  openEditGroup(g: AttendanceGroupItem): void {
    this.isEditGroup.set(true);
    this.groupForm = {
      id: g.id,
      groupCode: g.groupCode,
      groupName: g.groupName,
      description: g.description ?? '',
      timezone: g.timezone,
      requireFaceMatch: g.requireFaceMatch ?? true,
      faceMatchThreshold: g.faceMatchThreshold ?? 80,
      requireOfficeNetwork: g.requireOfficeNetwork ?? true,
      allowWfhBypassNetwork: g.allowWfhBypassNetwork ?? true,
      allowGps: g.allowGps ?? true,
      allowWifi: g.allowWifi ?? true,
      allowMultiplePunches: g.allowMultiplePunches,
      requireOvertimeApproval: g.requireOvertimeApproval ?? true,
      isActive: g.isActive,
      shiftIds: g.shifts.map((s) => s.workShiftId),
      defaultShiftId: g.shifts.find((s) => s.isDefault)?.workShiftId ?? g.shifts[0]?.workShiftId ?? null,
      employeeIds: g.members.map((m) => m.employeeId),
      schedule: this.weekDays.map((d) => {
        const row = g.schedule?.find((s) => s.dayOfWeek === d.value);
        return {
          dayOfWeek: d.value,
          isWorkingDay: row ? row.isWorkingDay : (d.value !== 0 && d.value !== 6),
          workShiftId: row?.workShiftId ?? (row ? null : (g.shifts.find((s) => s.isDefault)?.workShiftId ?? g.shifts[0]?.workShiftId ?? null))
        };
      })
    };
    this.showGroupDrawer.set(true);
  }

  toggleGroupShift(shiftId: number): void {
    const ids = this.groupForm.shiftIds;
    this.groupForm.shiftIds = ids.includes(shiftId) ? ids.filter((id) => id !== shiftId) : [...ids, shiftId];
    if (this.groupForm.defaultShiftId && !this.groupForm.shiftIds.includes(this.groupForm.defaultShiftId)) {
      this.groupForm.defaultShiftId = this.groupForm.shiftIds[0] ?? null;
    }
    if (!this.groupForm.defaultShiftId && this.groupForm.shiftIds.length > 0) {
      this.groupForm.defaultShiftId = this.groupForm.shiftIds[0];
    }
  }

  saveGroup(): void {
    if (!this.groupForm.groupName.trim() || !this.groupForm.groupCode.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập mã và tên nhóm chấm công.', 'warning');
      return;
    }
    if (this.groupForm.shiftIds.length === 0) {
      this.toastService.show('Thiếu ca làm việc', 'Chọn ít nhất một ca làm việc cho nhóm.', 'warning');
      return;
    }
    const payload = {
      groupCode: this.groupForm.groupCode.trim(),
      groupName: this.groupForm.groupName.trim(),
      description: this.groupForm.description || null,
      timezone: this.groupForm.timezone,
      requireFaceMatch: this.groupForm.requireFaceMatch,
      faceMatchThreshold: this.groupForm.faceMatchThreshold,
      requireOfficeNetwork: this.groupForm.requireOfficeNetwork,
      allowWfhBypassNetwork: this.groupForm.allowWfhBypassNetwork,
      allowGps: this.groupForm.allowGps,
      allowWifi: this.groupForm.allowWifi,
      allowMultiplePunches: this.groupForm.allowMultiplePunches,
      requireOvertimeApproval: this.groupForm.requireOvertimeApproval,
      isActive: this.groupForm.isActive,
      shiftIds: this.groupForm.shiftIds,
      defaultShiftId: this.groupForm.defaultShiftId,
      employeeIds: this.groupForm.employeeIds,
      schedule: this.groupForm.schedule.map((d) => ({
        dayOfWeek: d.dayOfWeek,
        isWorkingDay: d.isWorkingDay,
        workShiftId: d.isWorkingDay ? (d.workShiftId ?? this.groupForm.defaultShiftId) : null
      }))
    };
    const obs$ = this.isEditGroup()
      ? this.attendanceService.updateAttendanceGroup(this.groupForm.id, payload)
      : this.attendanceService.createAttendanceGroup(payload);
    obs$.subscribe({
      next: (res) => {
        if (res.success) {
          this.showGroupDrawer.set(false);
          this.toastService.show('Thành công', res.message, 'success');
          this.loadGroups();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể lưu nhóm chấm công.', 'danger')
    });
  }

  deleteGroup(id: number): void {
    this.attendanceService.deleteAttendanceGroup(id).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã xóa', res.message, 'info');
          this.loadGroups();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể xóa nhóm chấm công.', 'danger')
    });
  }

  weekDayLabel(dayOfWeek: number): string {
    return this.weekDays.find((d) => d.value === dayOfWeek)?.label ?? '';
  }

  toggleGroupScheduleDay(day: { dayOfWeek: number; isWorkingDay: boolean; workShiftId: number | null }): void {
    day.isWorkingDay = !day.isWorkingDay;
    if (day.isWorkingDay && !day.workShiftId) {
      day.workShiftId = this.groupForm.defaultShiftId ?? this.groupForm.shiftIds[0] ?? null;
    }
    if (!day.isWorkingDay) day.workShiftId = null;
  }

  updateGroupScheduleShift(day: { workShiftId: number | null }, shiftId: number | null): void {
    day.workShiftId = shiftId;
  }

  openAddOffice(): void {
    this.isEditOffice.set(false);
    this.officeForm = {
      id: 0, name: '', wifiLabel: '', allowedIpsText: '127.0.0.1, ::1',
      wifiBssidsText: '', latitude: null, longitude: null, radiusMeters: 200, isActive: true
    };
    this.showOfficeDrawer.set(true);
  }

  openEditOffice(o: OfficeLocationItem): void {
    this.isEditOffice.set(true);
    this.officeForm = {
      id: o.id,
      name: o.name,
      wifiLabel: o.wifiLabel ?? '',
      allowedIpsText: o.allowedIps.join(', '),
      wifiBssidsText: (o.wifiBssids ?? []).join(', '),
      latitude: o.latitude ?? null,
      longitude: o.longitude ?? null,
      radiusMeters: o.radiusMeters ?? 200,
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
    const wifiBssids = this.officeForm.wifiBssidsText.split(',').map((x) => x.trim()).filter(Boolean);
    const payload = {
      name: this.officeForm.name,
      wifiLabel: this.officeForm.wifiLabel || null,
      allowedIps,
      wifiBssids,
      latitude: this.officeForm.latitude,
      longitude: this.officeForm.longitude,
      radiusMeters: this.officeForm.radiusMeters,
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
    this.adjustTotalDays = b.annualQuotaDays;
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

  switchToPolicies(): void {
    this.activeTab.set('policies');
    this.attendanceService.getLeavePolicies().subscribe({
      next: (res) => { if (res.success && res.data) this.leavePolicies.set(res.data); }
    });
    this.attendanceService.getLeaveLedger().subscribe({
      next: (res) => { if (res.success && res.data) this.leaveLedger.set(res.data); }
    });
  }

  switchToHolidays(): void {
    this.activeTab.set('holidays');
    this.attendanceService.getHolidays().subscribe({
      next: (res) => { if (res.success && res.data) this.holidays.set(res.data); }
    });
  }

  addLeavePolicy(): void {
    if (!this.newPolicy.policyName.trim()) return;
    this.attendanceService.getLeaveTypes().subscribe({
      next: (typesRes) => {
        const annual = (typesRes.data || []).find((t) => t.leaveTypeCode === 'ANNUAL') ?? (typesRes.data || [])[0];
        if (!annual) return;
        this.attendanceService.createLeavePolicy({
          policyName: this.newPolicy.policyName.trim(),
          targetEmploymentType: this.newPolicy.targetEmploymentType || null,
          targetDepartmentId: null,
          leaveTypeId: annual.id,
          annualQuotaDays: this.newPolicy.annualQuotaDays || 12,
          monthlyAccrualDays: Math.round(((this.newPolicy.annualQuotaDays || 12) / 12) * 100) / 100,
          seniorityBonusEveryYears: 5,
          seniorityBonusDays: 1,
          allowProbationUse: this.newPolicy.targetEmploymentType !== 'Probation',
          isActive: true
        }).subscribe({
          next: (res) => {
            if (res.success) {
              this.newPolicy.policyName = '';
              this.toastService.show('Thành công', res.message, 'success');
              this.switchToPolicies();
            }
          }
        });
      }
    });
  }

  deleteLeavePolicy(id: number): void {
    this.attendanceService.deleteLeavePolicy(id).subscribe({
      next: () => this.switchToPolicies()
    });
  }

  addHoliday(): void {
    if (!this.newHoliday.date || !this.newHoliday.name.trim()) return;
    this.attendanceService.upsertHoliday({ date: this.newHoliday.date, name: this.newHoliday.name.trim() }).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.holidays.set(res.data);
          this.newHoliday = { date: '', name: '' };
          this.toastService.show('Thành công', res.message, 'success');
        }
      }
    });
  }

  removeHoliday(date: string): void {
    this.attendanceService.deleteHoliday(date).subscribe({
      next: (res) => {
        if (res.success && res.data) this.holidays.set(res.data);
      }
    });
  }
}
