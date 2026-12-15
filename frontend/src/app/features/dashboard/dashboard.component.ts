import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  Clock,
  FileCheck2,
  LogIn,
  LogOut,
  LucideAngularModule,
  MapPin,
  Timer,
  Wallet,
  X
} from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ApprovalService } from '../../core/services/approval.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { ToastService } from '../../core/services/toast.service';
import { AttendanceLogItem, LeaveBalanceItem, LeaveTypeItem } from '../../core/models/attendance-leave.model';
import { ApprovalRequestItem } from '../../core/models/approval.model';
import { ContractItem } from '../../core/models/core-hr.model';
import { HrAnalyticsDashboard } from '../../core/models/analytics.model';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';

Chart.register(...registerables);

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-5">
      <!-- 1. Header chào mừng theo khung giờ -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-[20px] font-semibold text-lark-text">
            {{ greetingText() }}, {{ user()?.fullName || 'Thành viên' }} 👋
          </h1>
          <p class="text-[13px] text-lark-subtext mt-1">
            {{ liveDate() }} · {{ user()?.positionName || user()?.roleName }} · {{ user()?.departmentName || 'QTNSHRM' }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <lark-badge variant="info">{{ user()?.role }}</lark-badge>
          <span class="text-[12px] text-lark-muted">{{ user()?.employeeCode || '' }}</span>
        </div>
      </div>

      <!-- 2. Bố cục lưới 2 cột (Trái 65% / Phải 35%) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- CỘT TRÁI (8/12 ~ 66%) -->
        <div class="lg:col-span-8 space-y-5">
          <!-- Card Chấm công nhanh (Lark Attendance Widget) -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-lark-border">
              <div class="flex items-center gap-3.5">
                <div class="w-11 h-11 rounded-[8px] bg-lark-light text-lark-primary flex items-center justify-center shrink-0">
                  <lucide-icon [img]="ClockIcon" class="w-5 h-5"></lucide-icon>
                </div>
                <div>
                  <div class="text-[12px] text-lark-muted">Ca làm việc hôm nay: <span class="font-medium text-lark-text">Hành chính (08:30 - 17:30)</span></div>
                  <div class="text-[26px] font-bold text-lark-text tabular-nums leading-tight mt-0.5">{{ liveTime() }}</div>
                </div>
              </div>

              <div class="flex items-center gap-3">
                @if (!todayLog()) {
                  <label class="inline-flex items-center gap-1.5 text-[12.5px] text-lark-subtext cursor-pointer select-none">
                    <input type="checkbox" [(ngModel)]="isWfh" class="rounded border-lark-border text-lark-primary focus:ring-lark-primary" />
                    WFH
                  </label>
                  <button
                    type="button"
                    [disabled]="submitting()"
                    (click)="handleCheckIn()"
                    class="h-[40px] px-5 rounded-full bg-lark-primary hover:bg-lark-hover disabled:opacity-50 text-white text-[13.5px] font-medium inline-flex items-center gap-2 transition-colors"
                  >
                    <lucide-icon [img]="LogInIcon" class="w-4 h-4"></lucide-icon>
                    {{ submitting() ? 'Đang xử lý...' : 'Chấm công vào' }}
                  </button>
                } @else if (!todayLog()!.checkOutTime) {
                  <button
                    type="button"
                    [disabled]="submitting()"
                    (click)="handleCheckOut()"
                    class="h-[40px] px-5 rounded-full bg-lark-warning hover:opacity-90 disabled:opacity-50 text-white text-[13.5px] font-medium inline-flex items-center gap-2 transition-colors"
                  >
                    <lucide-icon [img]="LogOutIcon" class="w-4 h-4"></lucide-icon>
                    {{ submitting() ? 'Đang xử lý...' : 'Chấm công ra' }}
                  </button>
                } @else {
                  <lark-badge variant="success">✓ Đã hoàn thành công hôm nay ({{ todayLog()!.workHours }}h)</lark-badge>
                }
              </div>
            </div>

            <!-- 2 mốc Check-in & Check-out dạng thẻ ngang -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-4">
              <div class="p-3.5 rounded-[6px] bg-lark-canvas border border-lark-border/70 flex items-center justify-between">
                <div>
                  <div class="text-[11.5px] text-lark-muted">Check-in</div>
                  <div class="text-[16px] font-semibold text-lark-text mt-0.5 tabular-nums">
                    {{ todayLog()?.checkInTime ? (todayLog()!.checkInTime | date:'HH:mm:ss') : 'Chưa chấm công' }}
                  </div>
                  @if (todayLog()?.checkInSource) {
                    <div class="text-[11px] text-lark-subtext flex items-center gap-1 mt-1">
                      <lucide-icon [img]="MapPinIcon" class="w-3 h-3"></lucide-icon>
                      {{ todayLog()!.checkInSource }}
                    </div>
                  }
                </div>
                @if (todayLog()) {
                  @if (todayLog()!.status === 'WFH') {
                    <lark-badge variant="info">WFH</lark-badge>
                  } @else if (todayLog()!.lateMinutes > 0) {
                    <lark-badge variant="warning">Đi muộn {{ todayLog()!.lateMinutes }}p</lark-badge>
                  } @else {
                    <lark-badge variant="success">Đúng giờ</lark-badge>
                  }
                }
              </div>

              <div class="p-3.5 rounded-[6px] bg-lark-canvas border border-lark-border/70 flex items-center justify-between">
                <div>
                  <div class="text-[11.5px] text-lark-muted">Check-out</div>
                  <div class="text-[16px] font-semibold text-lark-text mt-0.5 tabular-nums">
                    {{ todayLog()?.checkOutTime ? (todayLog()!.checkOutTime | date:'HH:mm:ss') : 'Chưa chấm ra' }}
                  </div>
                  @if (todayLog()?.checkOutSource) {
                    <div class="text-[11px] text-lark-subtext flex items-center gap-1 mt-1">
                      <lucide-icon [img]="MapPinIcon" class="w-3 h-3"></lucide-icon>
                      {{ todayLog()!.checkOutSource }}
                    </div>
                  }
                </div>
                @if (todayLog()?.checkOutTime) {
                  <lark-badge variant="success">{{ todayLog()!.workHours }} giờ công</lark-badge>
                }
              </div>
            </div>
          </div>

          <!-- Card Phím tắt thao tác nhanh (Quick Actions) -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
            <h2 class="text-[14px] font-semibold text-lark-text mb-3.5">Thao tác nhanh</h2>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button
                type="button"
                (click)="openQuickRequest('Leave')"
                class="p-3.5 rounded-[8px] border border-lark-border hover:border-lark-primary/50 hover:bg-lark-rowHover/50 text-left transition-colors group"
              >
                <div class="w-9 h-9 rounded-[6px] bg-lark-infoBg text-lark-primary flex items-center justify-center mb-2.5">
                  <lucide-icon [img]="CalendarPlusIcon" class="w-4 h-4"></lucide-icon>
                </div>
                <div class="text-[13px] font-medium text-lark-text group-hover:text-lark-primary">Xin nghỉ phép</div>
                <div class="text-[11.5px] text-lark-muted mt-0.5">Phép năm, nghỉ ốm</div>
              </button>

              <button
                type="button"
                (click)="openQuickRequest('OT')"
                class="p-3.5 rounded-[8px] border border-lark-border hover:border-lark-primary/50 hover:bg-lark-rowHover/50 text-left transition-colors group"
              >
                <div class="w-9 h-9 rounded-[6px] bg-lark-warningBg text-lark-warning flex items-center justify-center mb-2.5">
                  <lucide-icon [img]="TimerIcon" class="w-4 h-4"></lucide-icon>
                </div>
                <div class="text-[13px] font-medium text-lark-text group-hover:text-lark-primary">Đăng ký OT</div>
                <div class="text-[11.5px] text-lark-muted mt-0.5">Làm thêm giờ</div>
              </button>

              <button
                type="button"
                (click)="openQuickRequest('AttendanceFix')"
                class="p-3.5 rounded-[8px] border border-lark-border hover:border-lark-primary/50 hover:bg-lark-rowHover/50 text-left transition-colors group"
              >
                <div class="w-9 h-9 rounded-[6px] bg-lark-successBg text-lark-success flex items-center justify-center mb-2.5">
                  <lucide-icon [img]="FileCheckIcon" class="w-4 h-4"></lucide-icon>
                </div>
                <div class="text-[13px] font-medium text-lark-text group-hover:text-lark-primary">Giải trình công</div>
                <div class="text-[11.5px] text-lark-muted mt-0.5">Bổ sung giờ vào/ra</div>
              </button>

              <a
                routerLink="/my-payslips"
                class="p-3.5 rounded-[8px] border border-lark-border hover:border-lark-primary/50 hover:bg-lark-rowHover/50 text-left transition-colors group"
              >
                <div class="w-9 h-9 rounded-[6px] bg-purple-50 text-purple-600 flex items-center justify-center mb-2.5">
                  <lucide-icon [img]="WalletIcon" class="w-4 h-4"></lucide-icon>
                </div>
                <div class="text-[13px] font-medium text-lark-text group-hover:text-lark-primary">Xem phiếu lương</div>
                <div class="text-[11.5px] text-lark-muted mt-0.5">Chi tiết thu nhập</div>
              </a>
            </div>
          </div>

          <!-- Card Đơn từ gần đây của tôi (5 dòng mới nhất) -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
            <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
              <h2 class="text-[14px] font-semibold text-lark-text">Đơn từ gần đây của tôi</h2>
              <a routerLink="/approvals" class="text-[12.5px] text-lark-primary hover:underline">Xem tất cả →</a>
            </div>

            @if (loadingCenter()) {
              <lark-skeleton [rows]="3"></lark-skeleton>
            } @else if (recentRequests().length === 0) {
              <lark-empty-state
                title="Bạn chưa gửi đơn nào"
                description="Sử dụng các phím tắt ở trên để tạo đơn nghỉ phép, OT hoặc giải trình công."
              ></lark-empty-state>
            } @else {
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="border-b border-lark-border bg-lark-canvas/60 text-[11.5px] font-semibold text-lark-muted uppercase">
                      <th class="py-2.5 px-4">Mã đơn</th>
                      <th class="py-2.5 px-4">Loại đơn</th>
                      <th class="py-2.5 px-4">Thời gian gửi</th>
                      <th class="py-2.5 px-4">Trạng thái</th>
                      <th class="py-2.5 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-lark-border">
                    @for (req of recentRequests(); track req.id) {
                      <tr class="hover:bg-lark-rowHover transition-colors">
                        <td class="py-2.5 px-4 font-medium text-lark-text">{{ req.requestCode }}</td>
                        <td class="py-2.5 px-4 text-lark-subtext">{{ req.title }}</td>
                        <td class="py-2.5 px-4 text-lark-muted">{{ req.submittedAt | date:'dd/MM HH:mm' }}</td>
                        <td class="py-2.5 px-4">
                          <lark-badge [variant]="statusVariant(req.status)">
                            {{ statusLabel(req.status) }}
                          </lark-badge>
                        </td>
                        <td class="py-2.5 px-4 text-right">
                          <a routerLink="/approvals" class="text-[12.5px] text-lark-primary hover:underline font-medium">Xem</a>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        </div>

        <!-- CỘT PHẢI (4/12 ~ 33%) -->
        <div class="lg:col-span-4 space-y-5">
          <!-- Card Quỹ phép của tôi -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="text-[14px] font-semibold text-lark-text">Quỹ phép năm {{ currentYear }}</h2>
              <a routerLink="/leaves" class="text-[12px] text-lark-primary hover:underline">Chi tiết</a>
            </div>

            @if (annualLeave()) {
              <div>
                <div class="flex items-baseline gap-2">
                  <span class="text-[32px] font-bold text-lark-primary leading-none">{{ annualLeave()!.remainingDays }}</span>
                  <span class="text-[13px] text-lark-subtext">ngày còn lại</span>
                </div>

                <!-- Progress Bar -->
                <div class="mt-3 w-full h-2 rounded-full bg-lark-canvas overflow-hidden">
                  <div
                    class="h-full rounded-full bg-lark-primary transition-all"
                    [style.width.%]="leaveUsedPercent()"
                  ></div>
                </div>

                <div class="mt-2.5 flex items-center justify-between text-[12px] text-lark-subtext">
                  <span>Đã dùng: <strong class="text-lark-text">{{ annualLeave()!.usedDays }}</strong> ngày</span>
                  <span>Tổng quỹ: <strong class="text-lark-text">{{ annualLeave()!.totalDays }}</strong> ngày</span>
                </div>
              </div>
            } @else {
              <div class="text-[12.5px] text-lark-muted">Đang thử việc hoặc chưa khởi tạo phép năm.</div>
            }
          </div>

          <!-- Card Cần tôi xử lý (To-Do / Chờ duyệt) -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
            <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
              <h2 class="text-[14px] font-semibold text-lark-text">Cần tôi xử lý</h2>
              @if (pendingApprovals().length > 0) {
                <lark-badge variant="danger">{{ pendingApprovals().length }} chờ duyệt</lark-badge>
              }
            </div>

            <div class="divide-y divide-lark-border">
              @if (pendingApprovals().length === 0) {
                <div class="p-6 text-center text-[12.5px] text-lark-muted">
                  Không có đơn nào đang chờ bạn phê duyệt.
                </div>
              } @else {
                @for (item of pendingApprovals().slice(0, 4); track item.id) {
                  <div class="p-4 space-y-2.5">
                    <div>
                      <div class="text-[13px] font-medium text-lark-text">{{ item.title }}</div>
                      <div class="text-[12px] text-lark-subtext mt-0.5">
                        {{ item.requesterName }} · {{ item.departmentName }}
                      </div>
                    </div>
                    <div class="flex items-center gap-2">
                      <button
                        type="button"
                        (click)="quickApprove(item.id)"
                        class="flex-1 h-[30px] rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[12px] font-medium inline-flex items-center justify-center gap-1"
                      >
                        <lucide-icon [img]="CheckIcon" class="w-3.5 h-3.5"></lucide-icon>
                        Duyệt
                      </button>
                      <button
                        type="button"
                        (click)="quickReject(item.id)"
                        class="flex-1 h-[30px] rounded-[6px] border border-lark-danger text-lark-danger hover:bg-lark-dangerBg/50 text-[12px] font-medium inline-flex items-center justify-center gap-1"
                      >
                        <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
                        Từ chối
                      </button>
                    </div>
                  </div>
                }
              }
            </div>
          </div>

          <!-- Cảnh báo hợp đồng sắp hết hạn (HR / SuperAdmin) -->
          @if (isHrOrAdmin() && expiringContracts().length > 0) {
            <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2 text-[13.5px] font-semibold text-lark-danger">
                  <lucide-icon [img]="AlertIcon" class="w-4 h-4"></lucide-icon>
                  Hợp đồng sắp hết hạn
                </div>
                <a routerLink="/contracts" class="text-[12px] text-lark-primary hover:underline">Xem</a>
              </div>
              <div class="space-y-2">
                @for (c of expiringContracts().slice(0, 3); track c.id) {
                  <div class="p-2.5 rounded-[6px] bg-lark-dangerBg/40 text-[12px] flex items-center justify-between">
                    <span class="font-medium text-lark-text truncate">{{ c.employeeName }}</span>
                    <lark-badge variant="danger">Còn {{ c.daysRemaining }} ngày</lark-badge>
                  </div>
                }
              </div>
            </div>
          }
        </div>
      </div>

      <!-- HR Analytics Overview (Chart.js for HR/Manager/CB/Admin) -->
      @if (canViewAnalytics()) {
        <div class="pt-2 space-y-4">
          <h2 class="text-[15px] font-semibold text-lark-text">Tổng quan phân tích nhân sự (HR Analytics)</h2>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
              <h3 class="text-[13.5px] font-semibold text-lark-text mb-3">Cơ cấu nhân sự theo phòng ban</h3>
              <div class="h-56"><canvas #deptChartCanvas></canvas></div>
            </div>
            <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
              <h3 class="text-[13.5px] font-semibold text-lark-text mb-3">Biến động nhân sự 6 tháng gần nhất</h3>
              <div class="h-56"><canvas #trendChartCanvas></canvas></div>
            </div>
          </div>
        </div>
      }

      <!-- LarkDrawer tạo đơn nhanh từ Quick Actions -->
      <lark-drawer
        [open]="drawerOpen()"
        [title]="drawerTitle()"
        subtitle="Gửi yêu cầu phê duyệt"
        size="520px"
        (closed)="drawerOpen.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          @if (drawerError()) {
            <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12.5px]">{{ drawerError() }}</div>
          }

          <div>
            <label class="block font-medium mb-1">Tiêu đề đơn *</label>
            <input [(ngModel)]="quickForm.title" placeholder="Nhập tiêu đề..." class="w-full px-3 border border-lark-border" />
          </div>

          @if (quickForm.requestType === 'Leave') {
            <div class="grid grid-cols-2 gap-3">
              <div class="col-span-2">
                <label class="block font-medium mb-1">Loại phép *</label>
                <select [(ngModel)]="quickForm.leaveTypeId" class="w-full px-3 border border-lark-border">
                  @for (lt of leaveTypes(); track lt.id) {
                    <option [ngValue]="lt.id">{{ lt.leaveTypeName }}</option>
                  }
                </select>
              </div>
              <div>
                <label class="block font-medium mb-1">Từ ngày *</label>
                <input type="date" [(ngModel)]="quickForm.startDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Đến ngày *</label>
                <input type="date" [(ngModel)]="quickForm.endDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div class="col-span-2">
                <label class="block font-medium mb-1">Số ngày nghỉ *</label>
                <input type="number" [(ngModel)]="quickForm.totalDays" step="0.5" min="0.5" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          @if (quickForm.requestType === 'OT') {
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-medium mb-1">Ngày tăng ca *</label>
                <input type="date" [(ngModel)]="quickForm.workDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Số giờ OT *</label>
                <input type="number" [(ngModel)]="quickForm.otHours" step="0.5" min="0.5" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          @if (quickForm.requestType === 'AttendanceFix') {
            <div class="grid grid-cols-3 gap-3">
              <div>
                <label class="block font-medium mb-1">Ngày *</label>
                <input type="date" [(ngModel)]="quickForm.workDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Giờ vào *</label>
                <input type="time" [(ngModel)]="quickForm.startTime" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Giờ ra *</label>
                <input type="time" [(ngModel)]="quickForm.endTime" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          <div>
            <label class="block font-medium mb-1">Lý do</label>
            <textarea [(ngModel)]="quickForm.reason" rows="3" class="w-full p-3 border border-lark-border rounded-[6px]"></textarea>
          </div>
        </div>

        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="drawerOpen.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="drawerSaving()" (click)="submitQuickRequest()">Gửi phê duyệt</lark-button>
        </div>
      </lark-drawer>
    </div>
  `
})
export class DashboardComponent implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly approvalService = inject(ApprovalService);
  private readonly coreHrService = inject(CoreHrService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly toastService = inject(ToastService);

  @ViewChild('deptChartCanvas') deptChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('trendChartCanvas') trendChartCanvas?: ElementRef<HTMLCanvasElement>;

  readonly ClockIcon = Clock;
  readonly LogInIcon = LogIn;
  readonly LogOutIcon = LogOut;
  readonly MapPinIcon = MapPin;
  readonly CalendarPlusIcon = CalendarPlus;
  readonly TimerIcon = Timer;
  readonly FileCheckIcon = FileCheck2;
  readonly WalletIcon = Wallet;
  readonly CheckIcon = Check;
  readonly XIcon = X;
  readonly AlertIcon = AlertTriangle;

  readonly user = this.authService.currentUser;
  readonly currentYear = new Date().getFullYear();
  readonly liveTime = signal('');
  readonly liveDate = signal('');
  readonly greetingText = signal('Chào buổi sáng');

  readonly todayLog = signal<AttendanceLogItem | null>(null);
  readonly submitting = signal(false);
  readonly loadingCenter = signal(true);
  readonly recentRequests = signal<ApprovalRequestItem[]>([]);
  readonly pendingApprovals = signal<ApprovalRequestItem[]>([]);
  readonly leaveBalances = signal<LeaveBalanceItem[]>([]);
  readonly leaveTypes = signal<LeaveTypeItem[]>([]);
  readonly expiringContracts = signal<ContractItem[]>([]);

  readonly drawerOpen = signal(false);
  readonly drawerSaving = signal(false);
  readonly drawerError = signal<string | null>(null);

  readonly isHrOrAdmin = computed(() => this.authService.hasRole(['SuperAdmin', 'HR']));
  readonly canViewAnalytics = computed(() => this.authService.hasRole(['SuperAdmin', 'HR', 'CB', 'Manager']));

  readonly annualLeave = computed(() =>
    this.leaveBalances().find((b) => b.leaveTypeCode === 'ANNUAL') ?? this.leaveBalances()[0] ?? null
  );
  readonly leaveUsedPercent = computed(() => {
    const b = this.annualLeave();
    if (!b || b.totalDays <= 0) return 0;
    return Math.min(100, Math.round(((b.usedDays + b.pendingDays) / b.totalDays) * 100));
  });

  readonly drawerTitle = computed(() => {
    switch (this.quickForm.requestType) {
      case 'OT': return 'Đăng ký làm thêm giờ (OT)';
      case 'AttendanceFix': return 'Giải trình quên chấm công';
      default: return 'Tạo đơn xin nghỉ phép';
    }
  });

  isWfh = false;
  quickForm = {
    requestType: 'Leave',
    title: '',
    reason: '',
    leaveTypeId: 1,
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    totalDays: 1,
    workDate: new Date().toISOString().slice(0, 10),
    startTime: '08:30',
    endTime: '17:30',
    otHours: 2
  };

  private timerId?: ReturnType<typeof setInterval>;
  private charts: Chart[] = [];

  ngOnInit(): void {
    this.updateClock();
    this.timerId = setInterval(() => this.updateClock(), 1000);
    this.loadTodayTimesheet();
    this.loadLeaveBalance();
    this.loadApprovalCenter();
    if (this.isHrOrAdmin()) {
      this.coreHrService.getExpiringContracts(30).subscribe((r) => r.success && this.expiringContracts.set(r.data));
    }
    if (this.canViewAnalytics()) {
      this.analyticsService.getDashboard().subscribe((r) => {
        if (r.success && r.data) setTimeout(() => this.renderCharts(r.data), 0);
      });
    }
  }

  ngOnDestroy(): void {
    if (this.timerId) clearInterval(this.timerId);
    this.charts.forEach((c) => c.destroy());
  }

  private updateClock(): void {
    const now = new Date();
    const hour = now.getHours();
    this.greetingText.set(hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối');
    this.liveTime.set(now.toLocaleTimeString('vi-VN', { hour12: false }));
    this.liveDate.set(now.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }));
  }

  private loadTodayTimesheet(): void {
    const now = new Date();
    this.attendanceService.getMyTimesheet(now.getMonth() + 1, now.getFullYear()).subscribe({
      next: (res) => res.success && this.todayLog.set(res.data?.todayLog ?? null)
    });
  }

  private loadLeaveBalance(): void {
    this.attendanceService.getLeaveBalances(this.currentYear).subscribe({
      next: (res) => res.success && this.leaveBalances.set(res.data)
    });
  }

  private loadApprovalCenter(): void {
    this.loadingCenter.set(true);
    this.approvalService.getCenter().subscribe({
      next: (res) => {
        this.loadingCenter.set(false);
        if (res.success) {
          this.recentRequests.set(res.data.myRequests.slice(0, 5));
          this.pendingApprovals.set(res.data.pendingMyApproval);
        }
      },
      error: () => this.loadingCenter.set(false)
    });
  }

  openQuickRequest(type: 'Leave' | 'OT' | 'AttendanceFix'): void {
    this.drawerError.set(null);
    this.quickForm.requestType = type;
    this.quickForm.title = '';
    this.quickForm.reason = '';
    this.drawerOpen.set(true);

    if (type === 'Leave' && this.leaveTypes().length === 0) {
      this.attendanceService.getLeaveTypes().subscribe((r) => {
        if (r.success && r.data.length > 0) {
          this.leaveTypes.set(r.data);
          this.quickForm.leaveTypeId = r.data[0].id;
        }
      });
    }
  }

  submitQuickRequest(): void {
    if (!this.quickForm.title.trim()) {
      this.drawerError.set('Vui lòng nhập tiêu đề đơn.');
      return;
    }
    this.drawerSaving.set(true);
    this.drawerError.set(null);

    this.approvalService.createRequest({ ...this.quickForm }).subscribe({
      next: (res) => {
        this.drawerSaving.set(false);
        if (res.success) {
          this.drawerOpen.set(false);
          this.toastService.show('Đã gửi đơn', res.message, 'success');
          this.loadApprovalCenter();
          this.loadLeaveBalance();
        }
      },
      error: (err) => {
        this.drawerSaving.set(false);
        this.drawerError.set(err?.error?.message || 'Không thể gửi đơn.');
      }
    });
  }

  quickApprove(id: number): void {
    this.approvalService.approve(id, 'Duyệt nhanh từ Workplace').subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã phê duyệt', res.message, 'success');
          this.loadApprovalCenter();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể duyệt.', 'danger')
    });
  }

  quickReject(id: number): void {
    this.approvalService.reject(id, 'Từ chối từ Workplace').subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã từ chối', res.message, 'warning');
          this.loadApprovalCenter();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể từ chối.', 'danger')
    });
  }

  handleCheckIn(): void {
    this.submitting.set(true);
    this.getCoordinates().then((coords) => {
      this.attendanceService.checkIn({
        isWfh: this.isWfh,
        latitude: coords?.latitude,
        longitude: coords?.longitude
      }).subscribe({
        next: (res) => {
          this.submitting.set(false);
          if (res.success) {
            this.todayLog.set(res.data);
            this.toastService.show('Check-in thành công', `Trạng thái: ${res.data.status}`, 'success');
          }
        },
        error: (err) => {
          this.submitting.set(false);
          this.toastService.show('Lỗi Check-in', err?.error?.message || 'Không thể chấm công.', 'danger');
        }
      });
    });
  }

  handleCheckOut(): void {
    this.submitting.set(true);
    this.getCoordinates().then((coords) => {
      this.attendanceService.checkOut({
        latitude: coords?.latitude,
        longitude: coords?.longitude
      }).subscribe({
        next: (res) => {
          this.submitting.set(false);
          if (res.success) {
            this.todayLog.set(res.data);
            this.toastService.show('Check-out thành công', `Tổng giờ công: ${res.data.workHours}h`, 'success');
          }
        },
        error: (err) => {
          this.submitting.set(false);
          this.toastService.show('Lỗi Check-out', err?.error?.message || 'Không thể chấm ra.', 'danger');
        }
      });
    });
  }

  statusVariant(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
    switch (status) {
      case 'Approved': return 'success';
      case 'Pending': return 'warning';
      case 'Rejected': return 'danger';
      default: return 'neutral';
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'Approved': return 'Đã duyệt';
      case 'Pending': return 'Chờ duyệt';
      case 'Rejected': return 'Từ chối';
      case 'Cancelled': return 'Đã hủy';
      default: return status;
    }
  }

  private renderCharts(data: HrAnalyticsDashboard): void {
    this.charts.forEach((c) => c.destroy());
    this.charts = [];

    if (this.deptChartCanvas) {
      this.charts.push(new Chart(this.deptChartCanvas.nativeElement, {
        type: 'bar',
        data: {
          labels: data.departmentDistribution.map((d) => d.departmentName),
          datasets: [{ label: 'Nhân sự', data: data.departmentDistribution.map((d) => d.employeeCount), backgroundColor: '#3370FF', borderRadius: 6 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
      }));
    }

    if (this.trendChartCanvas) {
      this.charts.push(new Chart(this.trendChartCanvas.nativeElement, {
        type: 'line',
        data: {
          labels: data.headcountTrend.map((t) => t.monthLabel),
          datasets: [
            { label: 'Tuyển mới', data: data.headcountTrend.map((t) => t.newHires), borderColor: '#00B42A', tension: 0.35 },
            { label: 'Nghỉ việc', data: data.headcountTrend.map((t) => t.resignations), borderColor: '#F54A45', tension: 0.35 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false }
      }));
    }
  }

  private getCoordinates(): Promise<{ latitude: number; longitude: number } | null> {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        () => resolve(null),
        { timeout: 2500 }
      );
    });
  }
}
