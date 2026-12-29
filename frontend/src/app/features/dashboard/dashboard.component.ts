import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect, inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Chart, registerables } from 'chart.js';
import {
  CalendarPlus,
  Camera,
  Check,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Download,
  FileCheck2,
  LogIn,
  LogOut,
  LucideAngularModule,
  MapPin,
  Megaphone,
  Plus,
  Timer,
  Wallet,
  Wifi,
  X
} from 'lucide-angular';
import { ThemeService } from '../../core/services/theme.service';
import { applyChartTheme } from '../../shared/utils/chart-theme';
import { AuthService } from '../../core/services/auth.service';
import { ChatTaskService } from '../../core/services/chat-task.service';
import { ChatTask } from '../../core/models/chat-task.model';
import { ProbationReviewService } from '../../core/services/probation-review.service';
import { ProbationReview } from '../../core/models/probation-review.model';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ApprovalService } from '../../core/services/approval.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { FaceVerificationService } from '../../core/services/face-verification.service';
import { AdminSettingsService } from '../../core/services/admin-settings.service';
import { AnnouncementService, CompanyAnnouncement } from '../../core/services/announcement.service';
import { ToastService } from '../../core/services/toast.service';
import { AttendanceLogItem, LeaveBalanceItem, LeaveTypeItem, NetworkCheckItem } from '../../core/models/attendance-leave.model';
import { ApprovalRequestItem } from '../../core/models/approval.model';
import { DashboardOverview, DashboardService } from '../../core/services/dashboard.service';
import { HrAnalyticsDashboard } from '../../core/models/analytics.model';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkModalComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';
import { RoleOverviewComponent } from './role-overview.component';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';

Chart.register(...registerables);

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    StatusTranslatePipe,
    RoleOverviewComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    TranslateModule,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkModalComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-5">
      <!-- 1. Header chào mừng theo khung giờ -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">
            {{ greetingText() }}, {{ user()?.fullName || 'Thành viên' }} 👋
          </h1>
          <p class="text-[13px] text-lark-subtext mt-1">
            {{ liveDate() }} · {{ user()?.positionName || user()?.roleName }} · {{ user()?.departmentName || 'QTNSHRM' }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <lark-badge variant="info">{{ user()?.roleName }}</lark-badge>
          <span class="text-[12px] text-lark-muted">{{ user()?.employeeCode || '' }}</span>
        </div>
      </div>

      <!-- Banner tự đánh giá thử việc (ESS) -->
      @if (pendingSelfProbation(); as prv) {
        <div class="p-4 rounded-[8px] bg-[#EBF2FF] border border-[#3370FF]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-start sm:items-center gap-3">
            <div class="w-9 h-9 rounded-[8px] bg-lark-primary text-white flex items-center justify-center shrink-0">
              <lucide-icon [img]="ClipboardCheckIcon" class="w-5 h-5"></lucide-icon>
            </div>
            <div class="text-[13px] text-[#1F2329]">
              {{ 'DASHBOARD.PROBATION_BANNER' | translate }}
              <strong class="text-lark-primary">{{ prv.probationEndDate | date:'dd/MM/yyyy' }}</strong>.
            </div>
          </div>
          <lark-button variant="primary" (click)="openSelfProbationDrawer()">
            {{ 'DASHBOARD.SELF_REVIEW_NOW' | translate }}
          </lark-button>
        </div>
      }

      <!-- 2. Bố cục lưới 2 cột (Trái 65% / Phải 35%) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- CỘT TRÁI (8/12 ~ 66%) -->
        <div class="lg:col-span-8 space-y-5">
          <!-- Card Chấm công nhanh -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-lark-border">
              <div class="flex items-center gap-3.5">
                <div class="w-11 h-11 rounded-[8px] bg-lark-light text-lark-primary flex items-center justify-center shrink-0">
                  <lucide-icon [img]="ClockIcon" class="w-5 h-5"></lucide-icon>
                </div>
                <div>
                  <div class="text-[12px] text-lark-muted flex items-center gap-2 flex-wrap">
                    <span>Ca làm việc hôm nay: <span class="font-medium text-lark-text">Hành chính (08:30 - 17:30)</span></span>
                    @if (networkStatus()) {
                      <span
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] font-medium"
                        [ngClass]="
                          networkStatus()!.isOfficeWifi
                            ? 'bg-lark-successBg text-lark-success'
                            : networkStatus()!.hasApprovedRemoteToday
                              ? 'bg-lark-infoBg text-lark-primary'
                              : 'bg-lark-warningBg text-lark-warning'
                        "
                      >
                        <lucide-icon [img]="WifiIcon" class="w-3 h-3"></lucide-icon>
                        {{
                          networkStatus()!.isOfficeWifi
                            ? ('Wi-Fi hợp lệ: ' + (networkStatus()!.wifiLabel || networkStatus()!.officeName || networkStatus()!.clientIp))
                            : networkStatus()!.hasApprovedRemoteToday
                              ? 'Làm từ xa / Công tác đã duyệt'
                              : ('Ngoại mạng (' + networkStatus()!.clientIp + ')')
                        }}
                      </span>
                    }
                  </div>
                  <div class="text-[28px] font-bold text-lark-text tabular-nums leading-tight mt-0.5">{{ liveTime() }}</div>
                </div>
              </div>

              <div class="flex items-center gap-3">
                @if (!todayLog()) {
                  <label class="inline-flex items-center gap-1.5 text-[13px] text-lark-subtext cursor-pointer select-none whitespace-nowrap">
                    <input type="checkbox" [(ngModel)]="isWfh" class="rounded border-lark-border text-lark-primary focus:ring-lark-primary" />
                    Làm từ xa
                  </label>
                  <button
                    type="button"
                    [disabled]="submitting()"
                    (click)="handleCheckIn()"
                    class="h-[40px] px-5 shrink-0 whitespace-nowrap rounded-full bg-lark-primary hover:bg-lark-hover disabled:opacity-50 text-white text-[14px] font-medium inline-flex items-center gap-2 transition-colors"
                  >
                    <lucide-icon [img]="LogInIcon" class="w-4 h-4"></lucide-icon>
                    {{ submitting() ? 'Đang xử lý...' : 'Chấm công vào' }}
                  </button>
                } @else if (!todayLog()!.checkOutTime) {
                  <button
                    type="button"
                    [disabled]="submitting()"
                    (click)="handleCheckOut()"
                    class="h-[40px] px-5 shrink-0 whitespace-nowrap rounded-full bg-lark-warning hover:opacity-90 disabled:opacity-50 text-white text-[14px] font-medium inline-flex items-center gap-2 transition-colors"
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
                  <div class="text-[12px] text-lark-muted">Giờ vào</div>
                  <div class="text-[16px] font-semibold text-lark-text mt-0.5 tabular-nums">
                    {{ todayLog()?.checkInTime ? (todayLog()!.checkInTime | date:'HH:mm:ss') : 'Chưa chấm công' }}
                  </div>
                  @if (todayLog()?.checkInSource) {
                    <div class="text-[12px] text-lark-subtext flex items-center gap-1 mt-1">
                      <lucide-icon [img]="MapPinIcon" class="w-3 h-3"></lucide-icon>
                      {{ todayLog()!.checkInSource | statusTranslate: 'SOURCE' }}
                      @if (todayLog()?.faceMatchScore) {
                        <span class="text-lark-success font-medium">· Khuôn mặt khớp {{ todayLog()!.faceMatchScore }}%</span>
                      }
                    </div>
                  }
                </div>
                @if (todayLog()) {
                  @if (todayLog()!.status === 'WFH') {
                    <lark-badge variant="info">Làm từ xa</lark-badge>
                  } @else if (todayLog()!.lateMinutes > 0) {
                    <lark-badge variant="warning">Đi muộn {{ todayLog()!.lateMinutes }}p</lark-badge>
                  } @else {
                    <lark-badge variant="success">Đúng giờ</lark-badge>
                  }
                }
              </div>

              <div class="p-3.5 rounded-[6px] bg-lark-canvas border border-lark-border/70 flex items-center justify-between">
                <div>
                  <div class="text-[12px] text-lark-muted">Giờ ra</div>
                  <div class="text-[16px] font-semibold text-lark-text mt-0.5 tabular-nums">
                    {{ todayLog()?.checkOutTime ? (todayLog()!.checkOutTime | date:'HH:mm:ss') : 'Chưa chấm ra' }}
                  </div>
                  @if (todayLog()?.checkOutSource) {
                    <div class="text-[12px] text-lark-subtext flex items-center gap-1 mt-1">
                      <lucide-icon [img]="MapPinIcon" class="w-3 h-3"></lucide-icon>
                      {{ todayLog()!.checkOutSource | statusTranslate: 'SOURCE' }}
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
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4" data-testid="quick-actions">
            <h2 class="text-[14px] font-semibold text-lark-text mb-3">Thao tác nhanh</h2>
            <div class="grid grid-cols-2 xl:grid-cols-4 gap-2.5">
              <button
                type="button"
                (click)="openQuickRequest('Leave')"
                class="px-3 py-2.5 rounded-[8px] border border-lark-border hover:border-lark-primary/50 hover:bg-lark-rowHover/50 text-left transition-colors group flex items-center gap-2.5"
              >
                <span class="w-8 h-8 rounded-[6px] bg-lark-infoBg text-lark-primary flex items-center justify-center shrink-0">
                  <lucide-icon [img]="CalendarPlusIcon" class="w-4 h-4"></lucide-icon>
                </span>
                <span class="min-w-0">
                  <span class="block text-[13px] font-medium text-lark-text group-hover:text-lark-primary">Xin nghỉ phép</span>
                  <span class="block text-[12px] text-lark-muted">Phép năm, ốm</span>
                </span>
              </button>
              <button
                type="button"
                (click)="openQuickRequest('OT')"
                class="px-3 py-2.5 rounded-[8px] border border-lark-border hover:border-lark-primary/50 hover:bg-lark-rowHover/50 text-left transition-colors group flex items-center gap-2.5"
              >
                <span class="w-8 h-8 rounded-[6px] bg-lark-warningBg text-lark-warning flex items-center justify-center shrink-0">
                  <lucide-icon [img]="TimerIcon" class="w-4 h-4"></lucide-icon>
                </span>
                <span class="min-w-0">
                  <span class="block text-[13px] font-medium text-lark-text group-hover:text-lark-primary">Làm thêm giờ</span>
                  <span class="block text-[12px] text-lark-muted">Đăng ký trước</span>
                </span>
              </button>
              <button
                type="button"
                (click)="openQuickRequest('AttendanceFix')"
                class="px-3 py-2.5 rounded-[8px] border border-lark-border hover:border-lark-primary/50 hover:bg-lark-rowHover/50 text-left transition-colors group flex items-center gap-2.5"
              >
                <span class="w-8 h-8 rounded-[6px] bg-lark-successBg text-lark-success flex items-center justify-center shrink-0">
                  <lucide-icon [img]="FileCheckIcon" class="w-4 h-4"></lucide-icon>
                </span>
                <span class="min-w-0">
                  <span class="block text-[13px] font-medium text-lark-text group-hover:text-lark-primary">Giải trình công</span>
                  <span class="block text-[12px] text-lark-muted">Bổ sung giờ</span>
                </span>
              </button>
              <a
                routerLink="/my-payslips"
                class="px-3 py-2.5 rounded-[8px] border border-lark-border hover:border-lark-primary/50 hover:bg-lark-rowHover/50 text-left transition-colors group flex items-center gap-2.5"
              >
                <span class="w-8 h-8 rounded-[6px] bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                  <lucide-icon [img]="WalletIcon" class="w-4 h-4"></lucide-icon>
                </span>
                <span class="min-w-0">
                  <span class="block text-[13px] font-medium text-lark-text group-hover:text-lark-primary">Phiếu lương</span>
                  <span class="block text-[12px] text-lark-muted">Chi tiết thu nhập</span>
                </span>
              </a>
            </div>
          </div>

          <!-- Phần riêng theo vai trò: đội, hồ sơ sắp hạn, tình hình công ty -->
          @if (overview(); as ov) {
            <app-role-overview [data]="ov" class="block space-y-5" />
          }

          <!-- Card Đơn từ gần đây của tôi (5 dòng mới nhất) -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
            <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
              <h2 class="text-[14px] font-semibold text-lark-text">Đơn từ gần đây của tôi</h2>
              <a routerLink="/approvals" class="text-[13px] text-lark-primary hover:underline">Xem tất cả →</a>
            </div>

            @if (loadingCenter()) {
              <lark-skeleton [rows]="3"></lark-skeleton>
            } @else if (recentRequests().length === 0) {
              <lark-empty-state
                title="Bạn chưa gửi đơn nào"
                description="Sử dụng các phím tắt ở trên để tạo đơn nghỉ phép, làm thêm giờ hoặc giải trình công."
              ></lark-empty-state>
            } @else {
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="border-b border-lark-border bg-lark-canvas/60 text-[12px] font-semibold text-lark-muted uppercase">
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
                          <a routerLink="/approvals" class="text-[13px] text-lark-primary hover:underline font-medium">Xem</a>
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
        <div class="lg:col-span-4 flex flex-col gap-5">
          <!-- Card Công việc sắp đến hạn -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
            <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
              <div class="flex items-center gap-2">
                <lucide-icon [img]="CheckSquareIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                <h2 class="text-[14px] font-semibold text-lark-text">Công việc sắp đến hạn</h2>
              </div>
              <a routerLink="/tasks" class="text-[12px] font-medium text-lark-primary hover:underline">
                Xem tất cả →
              </a>
            </div>
            @if (upcomingTasks().length === 0) {
              <div class="px-5 py-6 text-center text-[13px] text-lark-muted">
                Bạn không có công việc nào sắp đến hạn.
              </div>
            } @else {
              <div class="divide-y divide-lark-border/70">
                @for (t of upcomingTasks(); track t.id) {
                  <div class="px-4 py-2.5 flex items-start gap-2.5 hover:bg-lark-rowHover/60 transition-colors">
                    <button
                      type="button"
                      (click)="completeDashboardTask(t)"
                      class="w-4 h-4 mt-0.5 rounded-full border border-slate-300 hover:border-lark-primary flex items-center justify-center shrink-0"
                      title="Đánh dấu hoàn thành"
                    ></button>
                    <div class="min-w-0 flex-1">
                      <a [routerLink]="['/tasks']" [queryParams]="{ taskId: t.id }" class="text-[13px] font-medium text-lark-text hover:text-lark-primary line-clamp-1">
                        {{ t.title }}
                      </a>
                      <div class="text-[12px] mt-0.5" [ngClass]="t.isOverdue ? 'text-lark-danger font-semibold' : 'text-lark-muted'">
                        {{ t.dueDate ? (t.dueDate | date:'dd/MM HH:mm') : 'Không có hạn' }}
                        @if (t.isOverdue) { · Quá hạn }
                      </div>
                    </div>
                  </div>
                }
              </div>
            }
          </div>

          <!-- Card Thông báo & Quy chế công ty -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
            <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
              <div class="flex items-center gap-2">
                <lucide-icon [img]="MegaphoneIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                <h2 class="text-[14px] font-semibold text-lark-text">Thông báo &amp; Quy chế</h2>
              </div>
              @if (isHrOrAdmin()) {
                <button type="button" (click)="openCreateAnnouncement()" class="text-[12px] font-medium text-lark-primary hover:underline flex items-center gap-1">
                  <lucide-icon [img]="PlusIcon" class="w-3.5 h-3.5"></lucide-icon> Đăng bài
                </button>
              }
            </div>
            <div class="divide-y divide-lark-border">
              @if (announcements().length === 0) {
                <div class="p-5 text-center text-[13px] text-lark-muted">Chưa có thông báo nội bộ.</div>
              } @else {
                @for (ann of announcements().slice(0, 4); track ann.id) {
                  <button
                    type="button"
                    (click)="selectedAnnouncement.set(ann)"
                    class="w-full text-left p-4 hover:bg-lark-rowHover transition-colors block"
                  >
                    <div class="flex items-start justify-between gap-2">
                      <div class="text-[13px] font-medium text-lark-text line-clamp-1">{{ ann.title }}</div>
                      @if (ann.isPinned) {
                        <lark-badge variant="info">Ghim</lark-badge>
                      }
                    </div>
                    <div class="text-[12px] text-lark-subtext mt-1 line-clamp-2">{{ ann.content }}</div>
                    <div class="text-[12px] text-lark-muted mt-1.5">{{ ann.createdByName }} · {{ ann.createdAt | date:'dd/MM/yyyy' }}</div>
                  </button>
                }
              }
            </div>
          </div>

          <!-- Card Quỹ phép của tôi -->
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="text-[14px] font-semibold text-lark-text">Quỹ phép năm {{ currentYear }}</h2>
              <a routerLink="/leaves" class="text-[12px] text-lark-primary hover:underline">Chi tiết</a>
            </div>

            @if (annualLeave()) {
              <div>
                <div class="flex items-baseline gap-2">
                  <span class="text-[28px] font-bold text-lark-primary leading-none">{{ annualLeave()!.remainingDays }}</span>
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
              <div class="text-[13px] text-lark-muted">Đang thử việc hoặc chưa khởi tạo phép năm.</div>
            }
          </div>

          <!-- Card Cần tôi xử lý (To-Do / Chờ duyệt): đưa lên đầu khi có đơn chờ -->
          <div data-testid="pending-approvals" [class.order-first]="pendingApprovals().length > 0" class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
            <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
              <h2 class="text-[14px] font-semibold text-lark-text">Cần tôi xử lý</h2>
              @if (pendingApprovals().length > 0) {
                <lark-badge variant="danger">{{ pendingApprovals().length }} chờ duyệt</lark-badge>
              }
            </div>

            <div class="divide-y divide-lark-border">
              @if (pendingApprovals().length === 0) {
                <div class="p-6 text-center text-[13px] text-lark-muted">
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

        </div>
      </div>

      <!-- HR Analytics Overview (Chart.js for HR/Manager/CB/Admin) -->
      @if (canViewAnalytics()) {
        <div class="pt-2 space-y-4">
          <h2 class="text-[16px] font-semibold text-lark-text">Tổng quan phân tích nhân sự</h2>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
              <h3 class="text-[14px] font-semibold text-lark-text mb-3">Cơ cấu nhân sự theo phòng ban</h3>
              <div class="h-56"><canvas #deptChartCanvas></canvas></div>
            </div>
            <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5">
              <h3 class="text-[14px] font-semibold text-lark-text mb-3">Biến động nhân sự 6 tháng gần nhất</h3>
              <div class="h-56"><canvas #trendChartCanvas></canvas></div>
            </div>
          </div>
        </div>
      }

      <!-- Drawer tạo đơn nhanh từ Quick Actions -->
      <lark-drawer
        [open]="drawerOpen()"
        [title]="drawerTitle()"
        subtitle="Gửi yêu cầu phê duyệt"
        size="520px"
        (closed)="drawerOpen.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          @if (drawerError()) {
            <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[13px]">{{ drawerError() }}</div>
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
                <label class="block font-medium mb-1">Số giờ làm thêm *</label>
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

      <!-- Webcam Face Verification Modal -->
      <lark-modal
        [open]="showFaceModal()"
        [title]="faceMode() === 'in' ? 'Xác thực khuôn mặt — Chấm công vào' : 'Xác thực khuôn mặt — Chấm công ra'"
        (closed)="closeFaceModal()"
      >
        <div class="space-y-4 text-[13px]">
          @if (networkStatus()) {
            <div class="p-2.5 rounded-[6px] bg-lark-canvas border border-lark-border flex items-center justify-between text-[12px]">
              <span class="text-lark-subtext flex items-center gap-1.5">
                <lucide-icon [img]="WifiIcon" class="w-3.5 h-3.5 text-lark-primary"></lucide-icon>
                IP: <strong>{{ networkStatus()!.clientIp }}</strong>
              </span>
              <lark-badge [variant]="networkStatus()!.isOfficeWifi || networkStatus()!.hasApprovedRemoteToday || isWfh ? 'success' : 'warning'">
                {{ networkStatus()!.isOfficeWifi ? 'Wi-Fi Văn phòng hợp lệ' : (isWfh || networkStatus()!.hasApprovedRemoteToday ? 'Làm từ xa / Công tác' : 'Ngoại mạng') }}
              </lark-badge>
            </div>
          }

          @if (faceModalError()) {
            <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[13px]">{{ faceModalError() }}</div>
          }

          <div class="relative mx-auto w-full max-w-[380px] aspect-[4/3] rounded-[10px] overflow-hidden bg-black border border-lark-border">
            <video #checkinVideo autoplay muted playsinline class="w-full h-full object-cover"></video>
            <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div
                class="w-44 h-56 rounded-full border-2 border-dashed shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] transition-colors"
                [ngClass]="!requireLivenessCheck() || livenessVerified() ? 'border-[#00B42A]' : 'border-amber-400'"
              ></div>
            </div>
            <div class="absolute bottom-2 inset-x-0 text-center text-[12px] font-medium px-2">
              @if (!requireLivenessCheck() || livenessVerified()) {
                <span class="px-2.5 py-1 rounded-full bg-emerald-600/90 text-white">
                  {{ requireLivenessCheck() ? 'Đã xác thực người thật ✓ — Sẵn sàng chụp' : 'Đưa khuôn mặt vào chính giữa khung hình bầu dục' }}
                </span>
              } @else {
                <span class="px-2.5 py-1 rounded-full bg-amber-500/95 text-white animate-pulse">
                  Vui lòng chớp mắt để xác thực người thật
                </span>
              }
            </div>
          </div>
        </div>
        <div modal-footer class="px-5 py-3 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="closeFaceModal()">Hủy</lark-button>
          <lark-button
            variant="primary"
            [loading]="submitting()"
            [disabled]="requireLivenessCheck() && !livenessVerified()"
            (click)="captureAndSubmitAttendance()"
          >
            <lucide-icon [img]="CameraIcon" class="w-4 h-4"></lucide-icon>
            Chụp &amp; {{ faceMode() === 'in' ? 'Check-in' : 'Check-out' }}
          </lark-button>
        </div>
      </lark-modal>

      <!-- Announcement Detail Drawer -->
      <lark-drawer
        [open]="!!selectedAnnouncement()"
        [title]="selectedAnnouncement()?.title || 'Thông báo nội bộ'"
        (closed)="selectedAnnouncement.set(null)"
      >
        @if (selectedAnnouncement(); as ann) {
          <div class="space-y-4 text-[13px]">
            <div class="flex items-center justify-between text-[12px] text-lark-subtext pb-3 border-b border-lark-border">
              <span>Đăng bởi <strong class="text-lark-text">{{ ann.createdByName }}</strong> · {{ ann.createdAt | date:'dd/MM/yyyy HH:mm' }}</span>
              @if (ann.isPinned) { <lark-badge variant="info">Đã ghim</lark-badge> }
            </div>
            <div class="whitespace-pre-line text-lark-text leading-relaxed">{{ ann.content }}</div>
            @if (ann.attachmentUrl) {
              <div class="pt-3 border-t border-lark-border">
                <a
                  [href]="ann.attachmentUrl"
                  target="_blank"
                  class="inline-flex items-center gap-2 px-3 py-2 rounded-[6px] border border-lark-border bg-lark-canvas hover:bg-lark-rowHover text-lark-primary font-medium"
                >
                  <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
                  Tải tài liệu / Quy chế đính kèm
                </a>
              </div>
            }
          </div>
        }
      </lark-drawer>

      <!-- Create Announcement Modal (HR/SuperAdmin) -->
      <lark-modal [open]="showAnnouncementModal()" title="Đăng thông báo & Quy chế nội bộ" (closed)="showAnnouncementModal.set(false)">
        <div class="space-y-3 text-[13px]">
          <div>
            <label class="block text-[12px] font-medium mb-1">Tiêu đề *</label>
            <input [(ngModel)]="annForm.title" class="w-full px-3 border border-lark-border" placeholder="VD: Quy chế làm việc mới" />
          </div>
          <div>
            <label class="block text-[12px] font-medium mb-1">Nội dung *</label>
            <textarea [(ngModel)]="annForm.content" rows="4" class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
          </div>
          <div class="flex items-center justify-between">
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" [(ngModel)]="annForm.isPinned" class="rounded border-lark-border text-lark-primary" />
              Ghim lên đầu bảng tin
            </label>
            <label class="text-[12px] text-lark-primary font-medium cursor-pointer hover:underline">
              {{ annUploading() ? 'Đang tải...' : '+ Đính kèm PDF' }}
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" class="hidden" (change)="onAnnouncementFile($event)" />
            </label>
          </div>
          @if (annForm.attachmentUrl) {
            <div class="text-[12px] text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded">Đã đính kèm: {{ annForm.attachmentUrl }}</div>
          }
        </div>
        <div modal-footer class="px-5 py-3 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showAnnouncementModal.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="submitting()" (click)="saveAnnouncement()">Đăng thông báo</lark-button>
        </div>
      </lark-modal>

      <!-- Drawer Tự đánh giá thử việc (ESS) -->
      <lark-drawer
        [open]="showSelfProbationDrawer()"
        title="Tự đánh giá kết thúc thử việc"
        [subtitle]="pendingSelfProbation() ? ('Hạn hoàn thành: ' + pendingSelfProbation()!.probationEndDate) : ''"
        size="640px"
        (closed)="showSelfProbationDrawer.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          <div>
            <label class="block font-medium mb-1">1. Thành tích nổi bật trong thời gian thử việc *</label>
            <textarea rows="3" [(ngModel)]="selfProbationForm.achievements" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]" placeholder="Các công việc, kết quả đã hoàn thành..."></textarea>
          </div>
          <div>
            <label class="block font-medium mb-1">2. Khó khăn &amp; Đề xuất hỗ trợ</label>
            <textarea rows="2" [(ngModel)]="selfProbationForm.challenges" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]" placeholder="Những điểm cần cải thiện hoặc hỗ trợ từ nhóm..."></textarea>
          </div>
          <div>
            <label class="block font-medium mb-1">3. Mục tiêu nếu lên nhân viên chính thức</label>
            <textarea rows="2" [(ngModel)]="selfProbationForm.expectations" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]" placeholder="Kế hoạch phát triển trong 6 tháng tới..."></textarea>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showSelfProbationDrawer.set(false)">Đóng</lark-button>
          <lark-button variant="primary" [loading]="selfProbationSaving()" (click)="submitSelfProbationFromDashboard()">Gửi quản lý đánh giá</lark-button>
        </div>
      </lark-drawer>
    </div>
  `
})
export class DashboardComponent implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly chatTaskService = inject(ChatTaskService);
  private readonly probationReviewService = inject(ProbationReviewService);
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly approvalService = inject(ApprovalService);
  private readonly dashboardService = inject(DashboardService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly adminSettingsService = inject(AdminSettingsService);
  private readonly announcementService = inject(AnnouncementService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);

  @ViewChild('deptChartCanvas') deptChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('trendChartCanvas') trendChartCanvas?: ElementRef<HTMLCanvasElement>;

  readonly ClockIcon = Clock;
  readonly LogInIcon = LogIn;
  readonly MegaphoneIcon = Megaphone;
  readonly PlusIcon = Plus;
  readonly DownloadIcon = Download;
  readonly LogOutIcon = LogOut;
  readonly MapPinIcon = MapPin;
  readonly CalendarPlusIcon = CalendarPlus;
  readonly TimerIcon = Timer;
  readonly FileCheckIcon = FileCheck2;
  readonly WalletIcon = Wallet;
  readonly CheckIcon = Check;
  readonly XIcon = X;
  readonly WifiIcon = Wifi;
  readonly CameraIcon = Camera;

  @ViewChild('checkinVideo') checkinVideoRef?: ElementRef<HTMLVideoElement>;
  private readonly faceService = inject(FaceVerificationService);

  readonly user = this.authService.currentUser;
  readonly currentYear = new Date().getFullYear();
  readonly liveTime = signal('');
  readonly liveDate = signal('');
  readonly greetingText = signal('Chào buổi sáng');

  readonly todayLog = signal<AttendanceLogItem | null>(null);
  readonly networkStatus = signal<NetworkCheckItem | null>(null);
  readonly showFaceModal = signal(false);
  readonly faceMode = signal<'in' | 'out'>('in');
  readonly faceModalError = signal<string | null>(null);
  private faceStream: MediaStream | null = null;
  readonly submitting = signal(false);
  readonly loadingCenter = signal(true);
  readonly recentRequests = signal<ApprovalRequestItem[]>([]);
  readonly pendingApprovals = signal<ApprovalRequestItem[]>([]);
  readonly leaveBalances = signal<LeaveBalanceItem[]>([]);
  readonly leaveTypes = signal<LeaveTypeItem[]>([]);
  readonly overview = signal<DashboardOverview | null>(null);

  readonly drawerOpen = signal(false);
  readonly drawerSaving = signal(false);
  readonly drawerError = signal<string | null>(null);

  readonly isHrOrAdmin = computed(() => this.authService.hasPermission('employees.manage'));
  readonly canViewAnalytics = computed(() => this.authService.hasPermission('analytics.view'));

  readonly annualLeave = computed(() =>
    this.leaveBalances().find((b) => b.leaveTypeCode === 'ANNUAL') ?? this.leaveBalances()[0] ?? null
  );
  readonly leaveUsedPercent = computed(() => {
    const b = this.annualLeave();
    if (!b || b.totalDays <= 0) return 0;
    return Math.min(100, Math.round(((b.usedDays + b.pendingDays) / b.totalDays) * 100));
  });

  drawerTitle(): string {
    switch (this.quickForm.requestType) {
      case 'OT': return 'Đăng ký làm thêm giờ';
      case 'AttendanceFix': return 'Giải trình quên chấm công';
      default: return 'Tạo đơn xin nghỉ phép';
    }
  }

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
  private livenessTimerId?: ReturnType<typeof setInterval>;
  private charts: Chart[] = [];
  private readonly themeService = inject(ThemeService);
  private chartData: HrAnalyticsDashboard | null = null;
  /** Đổi nền sáng/tối thì vẽ lại biểu đồ theo màu mới. */
  private readonly redrawOnTheme = effect(() => {
    this.themeService.theme();
    if (this.chartData && this.charts.length > 0) this.renderCharts(this.chartData);
  });

  readonly announcements = signal<CompanyAnnouncement[]>([]);
  readonly upcomingTasks = signal<ChatTask[]>([]);
  readonly pendingSelfProbation = signal<ProbationReview | null>(null);
  readonly showSelfProbationDrawer = signal(false);
  readonly selfProbationSaving = signal(false);
  selfProbationForm = { achievements: '', challenges: '', expectations: '' };
  readonly CheckSquareIcon = CheckSquare;
  readonly ClipboardCheckIcon = ClipboardCheck;
  readonly selectedAnnouncement = signal<CompanyAnnouncement | null>(null);
  readonly showAnnouncementModal = signal(false);
  readonly annUploading = signal(false);
  annForm = { title: '', content: '', isPinned: true, attachmentUrl: '' };

  readonly requireLivenessCheck = signal(true);
  readonly livenessVerified = signal(false);

  ngOnInit(): void {
    this.updateClock();
    this.timerId = setInterval(() => this.updateClock(), 1000);
    this.loadTodayTimesheet();
    this.loadNetworkStatus();
    this.loadLeaveBalance();
    this.loadApprovalCenter();
    this.loadUpcomingTasks();
    this.loadPendingSelfProbation();
    this.announcementService.getAll().subscribe((r) => r.success && this.announcements.set(r.data));
    this.adminSettingsService.getPublicSettings().subscribe((r) => {
      if (r.success && r.data) {
        this.requireLivenessCheck.set(r.data.requireLivenessCheck ?? true);
      }
    });
    if (this.authService.hasRole(['Manager', 'Leader']) || this.authService.hasPermission('employees.manage') || this.authService.hasPermission('payroll.approve')) {
      this.dashboardService.getOverview().subscribe({
        next: (r) => { if (r.success) this.overview.set(r.data); },
        error: () => {}
      });
    }
    if (this.canViewAnalytics()) {
      this.analyticsService.getDashboard().subscribe((r) => {
        if (r.success && r.data) setTimeout(() => this.renderCharts(r.data), 0);
      });
    }
  }

  private loadUpcomingTasks(): void {
    this.chatTaskService.getTasks({ scope: 'assigned_to_me' }).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          const open = res.data.items
            .filter((t) => t.status === 'Todo' || t.status === 'InProgress')
            .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
            .slice(0, 5);
          this.upcomingTasks.set(open);
        }
      }
    });
  }

  private loadPendingSelfProbation(): void {
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!myEmpId) return;
    this.probationReviewService.getAll({ status: 'PendingSelfReview' }).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          const mine = res.data.find((r) => r.employeeId === myEmpId) ?? null;
          this.pendingSelfProbation.set(mine);
        }
      }
    });
  }

  openSelfProbationDrawer(): void {
    this.selfProbationForm = { achievements: '', challenges: '', expectations: '' };
    this.showSelfProbationDrawer.set(true);
  }

  submitSelfProbationFromDashboard(): void {
    const prv = this.pendingSelfProbation();
    if (!prv || !this.selfProbationForm.achievements.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập thành tích nổi bật.', 'warning');
      return;
    }
    this.selfProbationSaving.set(true);
    this.probationReviewService.submitSelfReview(prv.id, this.selfProbationForm).subscribe({
      next: (res) => {
        this.selfProbationSaving.set(false);
        if (res.success) {
          this.showSelfProbationDrawer.set(false);
          this.pendingSelfProbation.set(null);
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => {
        this.selfProbationSaving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể gửi tự đánh giá.', 'danger');
      }
    });
  }

  completeDashboardTask(t: ChatTask): void {
    this.chatTaskService.updateStatus(t.id, 'Done').subscribe({
      next: (res) => {
        if (res.success) {
          this.upcomingTasks.update((list) => list.filter((x) => x.id !== t.id));
          this.toastService.show('Hoàn thành', `Đã hoàn thành "${t.title}".`, 'success');
        }
      }
    });
  }

  ngOnDestroy(): void {
    if (this.timerId) clearInterval(this.timerId);
    this.stopFaceStream();
    this.charts.forEach((c) => c.destroy());
  }

  private loadNetworkStatus(): void {
    this.attendanceService.getNetworkStatus().subscribe({
      next: (res) => res.success && this.networkStatus.set(res.data)
    });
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
    this.approvalService.approve(id, 'Duyệt nhanh từ trang chủ').subscribe({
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
    this.approvalService.reject(id, 'Từ chối từ trang chủ').subscribe({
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
    this.startAttendance('in');
  }

  handleCheckOut(): void {
    this.startAttendance('out');
  }

  private startAttendance(mode: 'in' | 'out'): void {
    const net = this.networkStatus();
    if (!net) {
      this.attendanceService.getNetworkStatus().subscribe({
        next: (res) => {
          if (res.success) {
            this.networkStatus.set(res.data);
            this.startAttendance(mode);
          } else {
            this.submitAttendanceDirect(mode);
          }
        },
        error: () => this.submitAttendanceDirect(mode)
      });
      return;
    }

    if (net.requireFaceMatch) {
      if (!net.hasRegisteredFace) {
        this.toastService.show(
          'Chưa đăng ký khuôn mặt',
          'Bạn cần đăng ký khuôn mặt trước khi chấm công. Đang chuyển đến trang cấu hình khuôn mặt...',
          'warning'
        );
        this.router.navigate(['/profile'], { fragment: 'face-registration' });
        return;
      }
      this.openFaceModal(mode);
      return;
    }

    this.submitAttendanceDirect(mode);
  }

  private submitAttendanceDirect(mode: 'in' | 'out'): void {
    if (mode === 'in') this.submitCheckIn();
    else this.submitCheckOut();
  }

  private redirectToFaceRegistrationIfNeeded(message: string): boolean {
    if (!message.toLowerCase().includes('chưa đăng ký khuôn mặt')) return false;
    this.closeFaceModal();
    this.toastService.show('Chưa đăng ký khuôn mặt', message, 'warning');
    this.router.navigate(['/profile'], { fragment: 'face-registration' });
    return true;
  }

  async openFaceModal(mode: 'in' | 'out'): Promise<void> {
    this.faceMode.set(mode);
    this.faceModalError.set(null);
    this.livenessVerified.set(!this.requireLivenessCheck());
    this.showFaceModal.set(true);
    try {
      this.faceStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 480, height: 360 } });
      setTimeout(() => {
        if (this.checkinVideoRef?.nativeElement && this.faceStream) {
          this.checkinVideoRef.nativeElement.srcObject = this.faceStream;
          if (this.requireLivenessCheck()) {
            this.startLivenessMonitor();
          }
        }
      });
    } catch {
      this.faceModalError.set('Không thể mở máy ảnh. Vui lòng cấp quyền máy ảnh hoặc thử lại.');
    }
  }

  private startLivenessMonitor(): void {
    this.stopLivenessMonitor();
    let sawOpenEye = false;
    let busy = false;
    this.livenessTimerId = setInterval(async () => {
      if (busy || this.livenessVerified() || !this.showFaceModal()) return;
      const video = this.checkinVideoRef?.nativeElement;
      if (!video) return;
      busy = true;
      try {
        const ear = await this.faceService.detectEyeAspectRatio(video);
        if (ear !== null) {
          if (ear >= 0.24) sawOpenEye = true;
          if (sawOpenEye && ear < 0.22) {
            this.livenessVerified.set(true);
            this.stopLivenessMonitor();
          }
        }
      } catch {
        // ignore transient frame error
      } finally {
        busy = false;
      }
    }, 260);
  }

  private stopLivenessMonitor(): void {
    if (this.livenessTimerId) {
      clearInterval(this.livenessTimerId);
      this.livenessTimerId = undefined;
    }
  }

  closeFaceModal(): void {
    this.stopLivenessMonitor();
    this.stopFaceStream();
    this.showFaceModal.set(false);
  }

  private stopFaceStream(): void {
    this.stopLivenessMonitor();
    this.faceStream?.getTracks().forEach((t) => t.stop());
    this.faceStream = null;
  }

  openCreateAnnouncement(): void {
    this.annForm = { title: '', content: '', isPinned: true, attachmentUrl: '' };
    this.showAnnouncementModal.set(true);
  }

  onAnnouncementFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.annUploading.set(true);
    this.announcementService.uploadAttachment(file).subscribe({
      next: (r) => {
        this.annUploading.set(false);
        if (r.success && r.data) this.annForm.attachmentUrl = r.data.fileUrl;
      },
      error: () => this.annUploading.set(false)
    });
  }

  saveAnnouncement(): void {
    if (!this.annForm.title.trim() || !this.annForm.content.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập tiêu đề và nội dung.', 'warning');
      return;
    }
    this.submitting.set(true);
    this.announcementService.create({
      title: this.annForm.title,
      content: this.annForm.content,
      isPinned: this.annForm.isPinned,
      attachmentUrl: this.annForm.attachmentUrl || null
    }).subscribe({
      next: (r) => {
        this.submitting.set(false);
        if (r.success) {
          this.showAnnouncementModal.set(false);
          this.announcements.update((list) => [r.data, ...list]);
          this.toastService.show('Thành công', 'Đã đăng thông báo nội bộ.', 'success');
        }
      },
      error: () => this.submitting.set(false)
    });
  }

  async captureAndSubmitAttendance(): Promise<void> {
    const video = this.checkinVideoRef?.nativeElement;
    if (!video) return;
    this.submitting.set(true);
    this.faceModalError.set(null);
    try {
      const face = await this.faceService.extractFromVideo(video);
      if (this.faceMode() === 'in') {
        this.submitCheckIn(face.photoBase64, face.descriptor);
      } else {
        this.submitCheckOut(face.photoBase64, face.descriptor);
      }
    } catch (e: unknown) {
      this.submitting.set(false);
      this.faceModalError.set(e instanceof Error ? e.message : 'Không thể nhận diện khuôn mặt.');
    }
  }

  private submitCheckIn(photoBase64?: string, faceDescriptor?: number[]): void {
    this.submitting.set(true);
    this.getCoordinates().then((coords) => {
      this.attendanceService.checkIn({
        isWfh: this.isWfh,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        photoBase64,
        faceDescriptor
      }).subscribe({
        next: (res) => {
          this.submitting.set(false);
          if (res.success) {
            this.closeFaceModal();
            this.todayLog.set(res.data);
            const scoreMsg = res.data.faceMatchScore ? ` (Khớp ${res.data.faceMatchScore}%)` : '';
            this.toastService.show('Chấm công vào thành công', `Trạng thái: ${res.data.status}${scoreMsg}`, 'success');
          }
        },
        error: (err) => {
          this.submitting.set(false);
          const msg = err?.error?.message || 'Không thể chấm công.';
          if (this.redirectToFaceRegistrationIfNeeded(msg)) return;
          this.faceModalError.set(msg);
          this.toastService.show('Lỗi chấm công vào', msg, 'danger');
        }
      });
    });
  }

  private submitCheckOut(photoBase64?: string, faceDescriptor?: number[]): void {
    this.submitting.set(true);
    this.getCoordinates().then((coords) => {
      this.attendanceService.checkOut({
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        photoBase64,
        faceDescriptor
      }).subscribe({
        next: (res) => {
          this.submitting.set(false);
          if (res.success) {
            this.closeFaceModal();
            this.todayLog.set(res.data);
            this.toastService.show('Chấm công ra thành công', `Tổng giờ công: ${res.data.workHours}h`, 'success');
          }
        },
        error: (err) => {
          this.submitting.set(false);
          const msg = err?.error?.message || 'Không thể chấm ra.';
          if (this.redirectToFaceRegistrationIfNeeded(msg)) return;
          this.faceModalError.set(msg);
          this.toastService.show('Lỗi chấm công ra', msg, 'danger');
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
      case 'Cancelled':
      case 'Revoked': return 'Đã hủy';
      default: return status;
    }
  }

  private renderCharts(data: HrAnalyticsDashboard): void {
    this.chartData = data;
    applyChartTheme();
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
