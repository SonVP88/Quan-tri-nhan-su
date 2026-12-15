import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileCheck2,
  GitBranch,
  Info,
  LucideAngularModule,
  Plus,
  Search,
  Send,
  Timer,
  XCircle
} from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { ApprovalService } from '../../core/services/approval.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import { ApprovalCenterResponse, ApprovalRequestItem } from '../../core/models/approval.model';
import { LeaveBalanceItem, LeaveTypeItem } from '../../core/models/attendance-leave.model';
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';

type ApprovalTab = 'pending' | 'my' | 'processed';
type TypeFilter = 'ALL' | 'Leave' | 'OT' | 'Fix';

@Component({
  selector: 'app-approvals',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    ConfirmModalComponent,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-4">
      <!-- 1. Header & "+ Tạo đơn mới" Dropdown -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Trung tâm Phê duyệt (Lark Approval)</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Xử lý đơn từ đa cấp, theo dõi tiến trình và tự động đồng bộ công &amp; quỹ phép
          </p>
        </div>

        <div class="relative">
          <lark-button variant="primary" (click)="showCreateMenu.set(!showCreateMenu())">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Tạo đơn mới
            <lucide-icon [img]="ChevronDownIcon" class="w-3.5 h-3.5"></lucide-icon>
          </lark-button>

          @if (showCreateMenu()) {
            <div class="absolute right-0 mt-2 w-60 bg-lark-surface border border-lark-border rounded-[8px] shadow-sm z-40 py-1.5">
              <button
                type="button"
                (click)="openCreateDrawer('Leave')"
                class="w-full px-3.5 py-2.5 text-left text-[13px] hover:bg-lark-rowHover flex items-center gap-2.5"
              >
                <span class="w-7 h-7 rounded-[6px] bg-lark-infoBg text-lark-primary flex items-center justify-center shrink-0">
                  <lucide-icon [img]="CalendarPlusIcon" class="w-4 h-4"></lucide-icon>
                </span>
                <span>Xin nghỉ phép</span>
              </button>
              <button
                type="button"
                (click)="openCreateDrawer('OT')"
                class="w-full px-3.5 py-2.5 text-left text-[13px] hover:bg-lark-rowHover flex items-center gap-2.5"
              >
                <span class="w-7 h-7 rounded-[6px] bg-lark-warningBg text-lark-warning flex items-center justify-center shrink-0">
                  <lucide-icon [img]="TimerIcon" class="w-4 h-4"></lucide-icon>
                </span>
                <span>Đăng ký tăng ca (OT)</span>
              </button>
              <button
                type="button"
                (click)="openCreateDrawer('LateEarly')"
                class="w-full px-3.5 py-2.5 text-left text-[13px] hover:bg-lark-rowHover flex items-center gap-2.5"
              >
                <span class="w-7 h-7 rounded-[6px] bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                  <lucide-icon [img]="ClockIcon" class="w-4 h-4"></lucide-icon>
                </span>
                <span>Đi muộn / Về sớm</span>
              </button>
              <button
                type="button"
                (click)="openCreateDrawer('AttendanceFix')"
                class="w-full px-3.5 py-2.5 text-left text-[13px] hover:bg-lark-rowHover flex items-center gap-2.5"
              >
                <span class="w-7 h-7 rounded-[6px] bg-lark-successBg text-lark-success flex items-center justify-center shrink-0">
                  <lucide-icon [img]="FileCheckIcon" class="w-4 h-4"></lucide-icon>
                </span>
                <span>Giải trình quên chấm công</span>
              </button>
            </div>
          }
        </div>
      </div>

      <!-- 2. Master-Detail Split-View -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden flex flex-col lg:flex-row min-h-[600px] lg:h-[calc(100vh-195px)]">
        <!-- LEFT COLUMN (380px, independent scroll) -->
        <div class="w-full lg:w-[380px] border-b lg:border-b-0 lg:border-r border-lark-border flex flex-col shrink-0">
          <!-- 3 Horizontal Tabs -->
          <div class="px-3 border-b border-lark-border flex items-center gap-1">
            <button
              type="button"
              (click)="switchTab('pending')"
              class="px-2.5 py-3 text-[12.5px] font-medium border-b-2 flex items-center gap-1.5 whitespace-nowrap"
              [ngClass]="activeTab() === 'pending' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext hover:text-lark-text'"
            >
              Chờ tôi duyệt
              @if ((center()?.pendingApprovalCount || 0) > 0) {
                <span class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-lark-danger text-white leading-none">
                  {{ center()!.pendingApprovalCount }}
                </span>
              }
            </button>
            <button
              type="button"
              (click)="switchTab('my')"
              class="px-2.5 py-3 text-[12.5px] font-medium border-b-2 whitespace-nowrap"
              [ngClass]="activeTab() === 'my' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext hover:text-lark-text'"
            >
              Tôi gửi đi ({{ center()?.myRequests?.length || 0 }})
            </button>
            <button
              type="button"
              (click)="switchTab('processed')"
              class="px-2.5 py-3 text-[12.5px] font-medium border-b-2 whitespace-nowrap"
              [ngClass]="activeTab() === 'processed' ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext hover:text-lark-text'"
            >
              Đã xử lý ({{ center()?.processedByMe?.length || 0 }})
            </button>
          </div>

          <!-- Search + Filter Chips -->
          <div class="p-3 border-b border-lark-border space-y-2.5 bg-lark-canvas/40">
            <div class="relative">
              <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted absolute left-3 top-1/2 -translate-y-1/2"></lucide-icon>
              <input
                type="text"
                [(ngModel)]="searchText"
                placeholder="Tìm mã đơn, tên người gửi..."
                class="w-full h-[32px] pl-8 pr-3 text-[12.5px] bg-white border border-lark-border rounded-[6px] focus:outline-none focus:border-lark-primary"
              />
            </div>
            <div class="flex flex-wrap gap-1.5 text-[11.5px]">
              @for (chip of filterChips; track chip.key) {
                <button
                  type="button"
                  (click)="typeFilter.set(chip.key)"
                  class="px-2.5 py-1 rounded-[5px] font-medium transition-colors"
                  [ngClass]="typeFilter() === chip.key ? 'bg-lark-primary text-white' : 'bg-white border border-lark-border text-lark-subtext hover:bg-lark-rowHover'"
                >
                  {{ chip.label }}
                </button>
              }
            </div>
          </div>

          <!-- Request Cards List -->
          <div class="flex-1 overflow-y-auto divide-y divide-lark-border">
            @if (loading()) {
              <lark-skeleton [rows]="5"></lark-skeleton>
            } @else if (filteredList().length === 0) {
              <lark-empty-state
                title="Không có đơn nào"
                description="Chưa có yêu cầu phê duyệt nào trong mục này."
              ></lark-empty-state>
            } @else {
              @for (item of filteredList(); track item.id) {
                <div
                  (click)="selectRequest(item)"
                  class="p-3.5 cursor-pointer transition-colors border-l-[3px]"
                  [ngClass]="selectedRequest()?.id === item.id
                    ? 'bg-[#F0F5FF] border-l-lark-primary'
                    : 'bg-white border-l-transparent hover:bg-lark-rowHover/60'"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <div class="w-7 h-7 rounded-full bg-lark-primary/15 text-lark-primary text-[11px] font-semibold flex items-center justify-center shrink-0">
                        {{ getInitials(item.requesterName) }}
                      </div>
                      <div class="min-w-0">
                        <div class="text-[13px] font-semibold text-lark-text truncate">{{ item.requesterName }}</div>
                        <div class="text-[11px] text-lark-primary font-medium">{{ typeLabel(item.requestType) }}</div>
                      </div>
                    </div>
                    <lark-badge [variant]="statusVariant(item.status)">{{ statusLabel(item.status) }}</lark-badge>
                  </div>
                  <div class="mt-2 text-[12.5px] font-medium text-lark-text truncate">{{ item.title }}</div>
                  <div class="mt-1 flex items-center justify-between text-[11.5px] text-lark-muted">
                    <span class="truncate max-w-[210px]">{{ item.reason || 'Không có ghi chú' }}</span>
                    <span>{{ item.submittedAt | date:'dd/MM' }}</span>
                  </div>
                </div>
              }
            }
          </div>
        </div>

        <!-- RIGHT COLUMN: Request Detail + Timeline + Sticky Footer -->
        <div class="flex-1 flex flex-col min-w-0 bg-white">
          @if (!selectedRequest()) {
            <div class="flex-1 flex items-center justify-center">
              <lark-empty-state
                title="Chọn một đơn để xem chi tiết"
                description="Nhấp vào thẻ đơn ở danh sách bên trái để xem nội dung và tiến trình phê duyệt."
              ></lark-empty-state>
            </div>
          } @else {
            <!-- Detail Scrollable Body -->
            <div class="flex-1 overflow-y-auto p-6 space-y-6">
              <!-- Detail Header -->
              <div class="pb-4 border-b border-lark-border flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div class="text-[12px] text-lark-muted font-medium">#{{ selectedRequest()!.requestCode }}</div>
                  <h2 class="text-[18px] font-semibold text-lark-text mt-0.5">{{ selectedRequest()!.title }}</h2>
                  <div class="flex items-center gap-2.5 mt-2.5 text-[12.5px] text-lark-subtext">
                    <span class="w-6 h-6 rounded-full bg-lark-primary text-white text-[10px] font-semibold flex items-center justify-center">
                      {{ getInitials(selectedRequest()!.requesterName) }}
                    </span>
                    <strong class="text-lark-text">{{ selectedRequest()!.requesterName }}</strong>
                    <span>· {{ selectedRequest()!.departmentName }}</span>
                    <span>· Gửi lúc {{ selectedRequest()!.submittedAt | date:'dd/MM/yyyy HH:mm' }}</span>
                  </div>
                </div>
                <lark-badge [variant]="statusVariant(selectedRequest()!.status)">
                  {{ statusLabel(selectedRequest()!.status) }}
                </lark-badge>
              </div>

              <!-- Content Block (Label - Value) -->
              <div class="p-4 rounded-[8px] border border-lark-border bg-lark-canvas/40 space-y-2.5 text-[13px]">
                <div class="text-[12px] font-semibold uppercase tracking-wider text-lark-muted mb-1">Nội dung đơn</div>
                @for (entry of parsedPayloadEntries(); track entry.label) {
                  <div class="grid grid-cols-3 gap-3">
                    <span class="text-lark-subtext">{{ entry.label }}</span>
                    <span class="col-span-2 font-medium text-lark-text">{{ entry.value }}</span>
                  </div>
                }
                <div class="grid grid-cols-3 gap-3">
                  <span class="text-lark-subtext">Lý do</span>
                  <span class="col-span-2 text-lark-text">{{ selectedRequest()!.reason || '—' }}</span>
                </div>
              </div>

              <!-- Vertical Approval Timeline -->
              <div>
                <h3 class="text-[13.5px] font-semibold text-lark-text mb-4">Tiến trình phê duyệt (Approval Flow)</h3>
                <div class="space-y-5 pl-2">
                  @for (step of selectedRequest()!.steps; track step.id) {
                    <div
                      class="relative pl-6 border-l-2"
                      [ngClass]="step.status === 'Approved' ? 'border-lark-success' : step.status === 'Rejected' ? 'border-lark-danger' : 'border-lark-border'"
                    >
                      <span
                        class="absolute -left-[9px] top-0.5 w-4 h-4 rounded-full border-2 border-white"
                        [ngClass]="step.status === 'Approved' ? 'bg-lark-success' : step.status === 'Rejected' ? 'bg-lark-danger' : step.status === 'Pending' ? 'bg-lark-primary animate-pulse' : 'bg-lark-muted'"
                      ></span>

                      <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2">
                          <span class="w-6 h-6 rounded-full bg-lark-canvas border border-lark-border text-[10px] font-semibold flex items-center justify-center text-lark-text">
                            {{ getInitials(step.approverName) }}
                          </span>
                          <span class="text-[13px] font-semibold text-lark-text">{{ step.approverName }}</span>
                          <span class="text-[12px] text-lark-muted">({{ step.stepRole }})</span>
                        </div>
                        <lark-badge [variant]="step.status === 'Approved' ? 'success' : step.status === 'Rejected' ? 'danger' : step.status === 'Pending' ? 'info' : 'neutral'">
                          {{ step.status }}
                        </lark-badge>
                      </div>

                      @if (step.actionAt) {
                        <div class="text-[11.5px] text-lark-muted mt-1">{{ step.actionAt | date:'dd/MM/yyyy HH:mm' }}</div>
                      }

                      @if (step.comment) {
                        <div class="mt-2 p-2.5 rounded-[6px] bg-lark-canvas border-l-2 border-lark-primary/50 text-[12.5px] text-lark-subtext italic">
                          "{{ step.comment }}"
                        </div>
                      }
                    </div>
                  }
                </div>
              </div>
            </div>

            <!-- Sticky Action Footer -->
            @if (canActOnSelected() || canCancelSelected()) {
              <div class="p-4 border-t border-lark-border bg-lark-canvas/50 space-y-3 shrink-0">
                @if (drawerError()) {
                  <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ drawerError() }}</div>
                }
                <input
                  type="text"
                  [(ngModel)]="actionComment"
                  placeholder="Nhập ghi chú phê duyệt / lý do..."
                  class="w-full px-3 bg-white border border-lark-border"
                />
                <div class="flex items-center gap-3">
                  @if (canActOnSelected()) {
                    <button
                      type="button"
                      [disabled]="acting()"
                      (click)="showRejectConfirm.set(true)"
                      class="flex-1 h-[38px] rounded-[6px] border border-lark-danger text-lark-danger hover:bg-lark-dangerBg/50 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <lucide-icon [img]="RejectIcon" class="w-4 h-4"></lucide-icon>
                      Từ chối
                    </button>
                    <button
                      type="button"
                      [disabled]="acting()"
                      (click)="handleApprove()"
                      class="flex-1 h-[38px] rounded-[6px] bg-[#00B42A] hover:opacity-90 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <lucide-icon [img]="ApproveIcon" class="w-4 h-4"></lucide-icon>
                      Phê duyệt
                    </button>
                  }
                  @if (canCancelSelected()) {
                    <button
                      type="button"
                      [disabled]="acting()"
                      (click)="handleCancel()"
                      class="flex-1 h-[38px] rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-lark-subtext text-[13px] font-semibold"
                    >
                      Thu hồi đơn
                    </button>
                  }
                </div>
              </div>
            }
          }
        </div>
      </div>

      <!-- 3. LarkDrawer Tạo đơn mới (520px) -->
      <lark-drawer
        [open]="showCreateDrawer()"
        [title]="'Tạo đơn: ' + typeLabel(form.requestType)"
        subtitle="Điền thông tin chi tiết để gửi phê duyệt"
        size="520px"
        (closed)="showCreateDrawer.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          @if (modalError()) {
            <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12.5px]">{{ modalError() }}</div>
          }

          <!-- Leave Balance Info Box -->
          @if (form.requestType === 'Leave' && annualBalance()) {
            <div class="p-3 rounded-[6px] bg-lark-infoBg text-lark-primary flex items-center gap-2 text-[12.5px]">
              <lucide-icon [img]="InfoIcon" class="w-4 h-4 shrink-0"></lucide-icon>
              <span>Số phép năm còn lại của bạn: <strong>{{ annualBalance()!.remainingDays }} ngày</strong></span>
            </div>
          }

          <div>
            <label class="block font-medium mb-1">Tiêu đề đơn *</label>
            <input [(ngModel)]="form.title" placeholder="VD: Xin nghỉ phép năm" class="w-full px-3 border border-lark-border" />
          </div>

          @if (form.requestType === 'Leave') {
            <div class="grid grid-cols-2 gap-3">
              <div class="col-span-2">
                <label class="block font-medium mb-1">Loại phép *</label>
                <select [(ngModel)]="form.leaveTypeId" class="w-full px-3 border border-lark-border">
                  @for (lt of leaveTypes(); track lt.id) {
                    <option [ngValue]="lt.id">{{ lt.leaveTypeName }} ({{ lt.leaveTypeCode }})</option>
                  }
                </select>
              </div>
              <div>
                <label class="block font-medium mb-1">Từ ngày *</label>
                <input type="date" [(ngModel)]="form.startDate" (change)="recalculateLeaveDays()" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Đến ngày *</label>
                <input type="date" [(ngModel)]="form.endDate" (change)="recalculateLeaveDays()" class="w-full px-3 border border-lark-border" />
              </div>
              <div class="col-span-2">
                <label class="block font-medium mb-1">Số ngày nghỉ *</label>
                <input type="number" [(ngModel)]="form.totalDays" step="0.5" min="0.5" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          @if (form.requestType === 'OT') {
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-medium mb-1">Ngày tăng ca *</label>
                <input type="date" [(ngModel)]="form.workDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Số giờ OT *</label>
                <input type="number" [(ngModel)]="form.otHours" step="0.5" min="0.5" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Từ giờ</label>
                <input type="time" [(ngModel)]="form.startTime" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Đến giờ</label>
                <input type="time" [(ngModel)]="form.endTime" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          @if (form.requestType === 'LateEarly') {
            <div class="grid grid-cols-3 gap-3">
              <div>
                <label class="block font-medium mb-1">Ngày *</label>
                <input type="date" [(ngModel)]="form.workDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Loại</label>
                <select [(ngModel)]="form.subType" class="w-full px-3 border border-lark-border">
                  <option value="Late">Đi muộn</option>
                  <option value="EarlyLeave">Về sớm</option>
                </select>
              </div>
              <div>
                <label class="block font-medium mb-1">Số phút *</label>
                <input type="number" [(ngModel)]="form.minutes" min="5" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          @if (form.requestType === 'AttendanceFix') {
            <div class="grid grid-cols-3 gap-3">
              <div>
                <label class="block font-medium mb-1">Ngày *</label>
                <input type="date" [(ngModel)]="form.workDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Giờ vào *</label>
                <input type="time" [(ngModel)]="form.startTime" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Giờ ra *</label>
                <input type="time" [(ngModel)]="form.endTime" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          <div>
            <label class="block font-medium mb-1">Lý do</label>
            <textarea [(ngModel)]="form.reason" rows="2" placeholder="Nhập lý do chi tiết..." class="w-full p-3 border border-lark-border rounded-[6px]"></textarea>
          </div>

          <!-- Auto-Routing Preview -->
          <div class="p-3.5 rounded-[8px] border border-lark-border bg-lark-canvas/60 space-y-2">
            <div class="flex items-center gap-1.5 text-[12px] font-semibold text-lark-text">
              <lucide-icon [img]="GitBranchIcon" class="w-3.5 h-3.5 text-lark-primary"></lucide-icon>
              Xem trước luồng duyệt (Auto-Routing)
            </div>
            <div class="flex items-center gap-2 text-[12px] text-lark-subtext flex-wrap">
              <span class="px-2 py-0.5 rounded bg-white border border-lark-border font-medium text-lark-text">Bước 1: Quản lý trực tiếp</span>
              @if (needsSecondStepPreview()) {
                <span>→</span>
                <span class="px-2 py-0.5 rounded bg-lark-infoBg text-lark-primary font-medium">Bước 2: Phòng Nhân sự (HR)</span>
              }
            </div>
          </div>
        </div>

        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showCreateDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" (click)="submitRequest()">
            <lucide-icon [img]="SendIcon" class="w-3.5 h-3.5"></lucide-icon>
            Gửi phê duyệt
          </lark-button>
        </div>
      </lark-drawer>

      <!-- Confirm Reject Modal -->
      <app-confirm-modal
        [open]="showRejectConfirm()"
        title="Xác nhận từ chối đơn?"
        message="Bạn có chắc chắn muốn từ chối yêu cầu phê duyệt này?"
        confirmLabel="Từ chối đơn"
        [danger]="true"
        (confirmed)="handleReject()"
        (cancelled)="showRejectConfirm.set(false)"
      ></app-confirm-modal>
    </div>
  `
})
export class ApprovalsComponent implements OnInit {
  private readonly approvalService = inject(ApprovalService);
  private readonly leaveService = inject(AttendanceLeaveService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  readonly PlusIcon = Plus;
  readonly ChevronDownIcon = ChevronDown;
  readonly CalendarPlusIcon = CalendarPlus;
  readonly TimerIcon = Timer;
  readonly ClockIcon = Clock;
  readonly FileCheckIcon = FileCheck2;
  readonly SearchIcon = Search;
  readonly ApproveIcon = CheckCircle2;
  readonly RejectIcon = XCircle;
  readonly CheckIcon = Check;
  readonly SendIcon = Send;
  readonly InfoIcon = Info;
  readonly GitBranchIcon = GitBranch;

  readonly activeTab = signal<ApprovalTab>('pending');
  readonly typeFilter = signal<TypeFilter>('ALL');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly acting = signal(false);
  readonly showCreateMenu = signal(false);
  readonly showCreateDrawer = signal(false);
  readonly showRejectConfirm = signal(false);
  readonly modalError = signal<string | null>(null);
  readonly drawerError = signal<string | null>(null);
  readonly center = signal<ApprovalCenterResponse | null>(null);
  readonly selectedRequest = signal<ApprovalRequestItem | null>(null);
  readonly leaveTypes = signal<LeaveTypeItem[]>([]);
  readonly leaveBalances = signal<LeaveBalanceItem[]>([]);

  searchText = '';
  actionComment = '';

  readonly filterChips: { key: TypeFilter; label: string }[] = [
    { key: 'ALL', label: 'Tất cả' },
    { key: 'Leave', label: 'Nghỉ phép' },
    { key: 'OT', label: 'OT' },
    { key: 'Fix', label: 'Giải trình' }
  ];

  form = {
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
    otHours: 2,
    subType: 'Late',
    minutes: 30
  };

  readonly annualBalance = computed(() =>
    this.leaveBalances().find((b) => b.leaveTypeCode === 'ANNUAL') ?? null
  );

  readonly filteredList = computed(() => {
    const c = this.center();
    if (!c) return [];
    let list = this.activeTab() === 'pending'
      ? c.pendingMyApproval
      : this.activeTab() === 'my'
        ? c.myRequests
        : c.processedByMe;

    const tf = this.typeFilter();
    if (tf === 'Leave') list = list.filter((x) => x.requestType === 'Leave' || x.requestType === 'LEAVE');
    else if (tf === 'OT') list = list.filter((x) => x.requestType === 'OT' || x.requestType === 'OVERTIME');
    else if (tf === 'Fix') list = list.filter((x) => x.requestType === 'AttendanceFix' || x.requestType === 'LateEarly' || x.requestType === 'ATTENDANCE_EXPLANATION');

    const q = this.searchText.trim().toLowerCase();
    if (q) {
      list = list.filter((x) =>
        x.requestCode.toLowerCase().includes(q) ||
        x.requesterName.toLowerCase().includes(q) ||
        x.title.toLowerCase().includes(q));
    }
    return list;
  });

  readonly canActOnSelected = computed(() => {
    const req = this.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || req.status !== 'Pending' || !myEmpId) return false;
    if (req.requesterId === myEmpId) return false;
    return req.steps.some((s) => s.status === 'Pending' && (s.approverId === myEmpId || this.authService.userRole() === 'SuperAdmin'));
  });

  readonly canCancelSelected = computed(() => {
    const req = this.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId) return false;
    return req.requesterId === myEmpId && (req.status === 'Pending' || req.status === 'Approved');
  });

  readonly parsedPayloadEntries = computed(() => {
    const req = this.selectedRequest();
    if (!req) return [];
    const labelMap: Record<string, string> = {
      leaveTypeName: 'Loại phép',
      startDate: 'Từ ngày',
      endDate: 'Đến ngày',
      totalDays: 'Số ngày nghỉ',
      workDate: 'Ngày áp dụng',
      startTime: 'Giờ bắt đầu',
      endTime: 'Giờ kết thúc',
      otHours: 'Số giờ OT',
      checkInTime: 'Giờ vào',
      checkOutTime: 'Giờ ra',
      minutes: 'Số phút'
    };
    try {
      const obj = JSON.parse(req.payloadJson) as Record<string, unknown>;
      return Object.entries(obj)
        .filter(([k]) => labelMap[k] !== undefined)
        .map(([k, val]) => ({ label: labelMap[k], value: String(val) }));
    } catch {
      return [];
    }
  });

  ngOnInit(): void {
    this.loadCenter();
  }

  switchTab(tab: ApprovalTab): void {
    this.activeTab.set(tab);
    const first = this.filteredList()[0] ?? null;
    this.selectedRequest.set(first);
  }

  loadCenter(): void {
    this.loading.set(true);
    this.approvalService.getCenter().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) {
          this.center.set(res.data);
          if (!this.selectedRequest()) {
            this.selectedRequest.set(this.filteredList()[0] ?? null);
          }
        }
      },
      error: () => this.loading.set(false)
    });
  }

  selectRequest(item: ApprovalRequestItem): void {
    this.actionComment = '';
    this.drawerError.set(null);
    this.selectedRequest.set(item);
  }

  openCreateDrawer(type: string): void {
    this.showCreateMenu.set(false);
    this.modalError.set(null);
    this.form.requestType = type;
    this.form.title = '';
    this.form.reason = '';
    this.showCreateDrawer.set(true);

    if (type === 'Leave') {
      if (this.leaveTypes().length === 0) {
        this.leaveService.getLeaveTypes().subscribe((r) => {
          if (r.success && r.data.length > 0) {
            this.leaveTypes.set(r.data);
            this.form.leaveTypeId = r.data[0].id;
          }
        });
      }
      this.leaveService.getLeaveBalances(new Date().getFullYear()).subscribe((r) => {
        if (r.success) this.leaveBalances.set(r.data);
      });
    }
  }

  recalculateLeaveDays(): void {
    if (!this.form.startDate || !this.form.endDate) return;
    const s = new Date(this.form.startDate).getTime();
    const e = new Date(this.form.endDate).getTime();
    if (e >= s) {
      this.form.totalDays = Math.floor((e - s) / (1000 * 60 * 60 * 24)) + 1;
    }
  }

  needsSecondStepPreview(): boolean {
    return (this.form.requestType === 'Leave' && this.form.totalDays > 3) ||
           (this.form.requestType === 'OT' && this.form.otHours > 4);
  }

  submitRequest(): void {
    if (!this.form.title.trim()) {
      this.modalError.set('Vui lòng nhập tiêu đề đơn.');
      return;
    }
    this.saving.set(true);
    this.modalError.set(null);
    this.approvalService.createRequest({ ...this.form }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.showCreateDrawer.set(false);
          this.toastService.show('Thành công', res.message, 'success');
          this.activeTab.set('my');
          this.selectedRequest.set(res.data);
          this.loadCenter();
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err?.error?.message || 'Không thể gửi đơn phê duyệt.');
      }
    });
  }

  handleApprove(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.acting.set(true);
    this.approvalService.approve(req.id, this.actionComment).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.selectedRequest.set(res.data);
          this.toastService.show('Đã phê duyệt', res.message, 'success');
          this.loadCenter();
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.drawerError.set(err?.error?.message || 'Không thể phê duyệt.');
      }
    });
  }

  handleReject(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.showRejectConfirm.set(false);
    this.acting.set(true);
    this.approvalService.reject(req.id, this.actionComment).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.selectedRequest.set(res.data);
          this.toastService.show('Đã từ chối', res.message, 'warning');
          this.loadCenter();
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.drawerError.set(err?.error?.message || 'Không thể từ chối.');
      }
    });
  }

  handleCancel(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.acting.set(true);
    this.drawerError.set(null);
    this.approvalService.cancel(req.id, this.actionComment).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.selectedRequest.set(res.data);
          this.toastService.show('Đã thu hồi đơn', res.message, 'info');
          this.loadCenter();
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.drawerError.set(err?.error?.message || 'Không thể thu hồi đơn.');
      }
    });
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/);
    return parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  }

  typeLabel(type: string): string {
    switch (type) {
      case 'Leave': case 'LEAVE': return 'Xin nghỉ phép';
      case 'OT': case 'OVERTIME': return 'Đăng ký tăng ca (OT)';
      case 'LateEarly': return 'Đi muộn / Về sớm';
      case 'AttendanceFix': case 'ATTENDANCE_EXPLANATION': return 'Giải trình chấm công';
      default: return type;
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'Pending': return 'Chờ duyệt';
      case 'Approved': return 'Đã duyệt';
      case 'Rejected': return 'Từ chối';
      case 'Cancelled': return 'Đã hủy';
      default: return status;
    }
  }

  statusVariant(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
    switch (status) {
      case 'Approved': return 'success';
      case 'Pending': return 'warning';
      case 'Rejected': return 'danger';
      default: return 'neutral';
    }
  }
}
