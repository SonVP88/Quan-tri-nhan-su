import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  Banknote,
  Briefcase,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Home,
  Info,
  Laptop,
  MessageSquare,
  Paperclip,
  Plane,
  Plus,
  Receipt,
  Search,
  Send,
  ShoppingCart,
  Timer,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  Wallet,
  X,
  XCircle,
  LucideAngularModule
} from 'lucide-angular';
import {
  ApprovalCenterResponse,
  ApprovalRequestItem,
  ApproverCandidateItem,
  AttachmentItem,
  ExpenseLineItem,
  PreviewApprovalFlowResponse
} from '../../core/models/approval.model';
import {
  AttendanceLeaveContext,
  AvailableLeaveTypeItem,
  CalculateLeaveDurationResponse,
  LeaveBalanceItem,
  LeaveTypeItem
} from '../../core/models/attendance-leave.model';
import { ApprovalService } from '../../core/services/approval.service';
import {
  AdminSettingsService,
  ApprovalFormFieldRule,
  ApprovalTemplateRuleItem
} from '../../core/services/admin-settings.service';
import { AuthService } from '../../core/services/auth.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkModalComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';

type ApprovalTab = 'pending' | 'my' | 'processed' | 'waitingPayment';
type CategoryFilter = 'ALL' | 'Attendance' | 'Finance' | 'HR' | 'Admin';

interface ApprovalTemplate {
  type: string;
  category: 'Attendance' | 'Finance' | 'HR' | 'Admin';
  title: string;
  desc: string;
  icon: typeof Plus;
  iconBg: string;
  iconColor: string;
}

@Component({
  selector: 'app-approvals',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    LucideAngularModule,
    ConfirmModalComponent,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkModalComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-4">
      <!-- Top Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Trung tâm Phê duyệt</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Hỗ trợ đầy đủ đơn Chấm công, Tài chính/Thanh toán, Nhân sự và Hành chính với định tuyến tự động
          </p>
        </div>

        <div class="flex items-center gap-2">
          @if (canHandoverApprovals()) {
            <lark-button variant="secondary" (click)="openHandoverModal()">Bàn giao đơn</lark-button>
          }
          <lark-button variant="primary" (click)="openTemplateGallery()">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Tạo đơn mới
          </lark-button>
        </div>
      </div>

      <!-- Master-Detail 2-Column Split-View -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden grid grid-cols-1 lg:grid-cols-[400px_1fr] min-h-[660px] lg:h-[calc(100vh-175px)]">
        <!-- 1. Left Column: Tabs + Filters + Cards -->
        <div class="border-b lg:border-b-0 lg:border-r border-lark-border flex flex-col min-h-0">
          <!-- Tabs -->
          <div class="grid border-b border-lark-border bg-lark-canvas/40 shrink-0" [ngClass]="isFinancePayer() ? 'grid-cols-4' : 'grid-cols-3'">
            <button
              type="button"
              (click)="switchTab('pending')"
              class="py-3 text-[12px] font-medium border-b-2 transition-colors flex items-center justify-center gap-1"
              [ngClass]="activeTab() === 'pending' ? 'border-lark-primary text-lark-primary bg-white' : 'border-transparent text-lark-subtext hover:text-lark-text'"
            >
              Chờ duyệt
              @if ((center()?.pendingApprovalCount ?? 0) > 0) {
                <span class="px-1.5 py-0.2 rounded-full bg-lark-danger text-white text-[10.5px] font-semibold">
                  {{ center()!.pendingApprovalCount }}
                </span>
              }
            </button>
            <button
              type="button"
              (click)="switchTab('my')"
              class="py-3 text-[12px] font-medium border-b-2 transition-colors"
              [ngClass]="activeTab() === 'my' ? 'border-lark-primary text-lark-primary bg-white' : 'border-transparent text-lark-subtext hover:text-lark-text'"
            >
              Tôi gửi đi
            </button>
            <button
              type="button"
              (click)="switchTab('processed')"
              class="py-3 text-[12px] font-medium border-b-2 transition-colors"
              [ngClass]="activeTab() === 'processed' ? 'border-lark-primary text-lark-primary bg-white' : 'border-transparent text-lark-subtext hover:text-lark-text'"
            >
              Đã xử lý
            </button>
            @if (isFinancePayer()) {
              <button
                type="button"
                (click)="switchTab('waitingPayment')"
                class="py-3 text-[12px] font-medium border-b-2 transition-colors flex items-center justify-center gap-1"
                [ngClass]="activeTab() === 'waitingPayment' ? 'border-lark-primary text-lark-primary bg-white' : 'border-transparent text-lark-subtext hover:text-lark-text'"
              >
                Chờ chi
                @if ((center()?.waitingPayment?.length ?? 0) > 0) {
                  <span class="px-1.5 py-0.2 rounded-full bg-lark-warning text-white text-[10.5px] font-semibold">
                    {{ center()!.waitingPayment.length }}
                  </span>
                }
              </button>
            }
          </div>

          <!-- Search & Category Filter Chips -->
          <div class="p-3 border-b border-lark-border space-y-2.5 shrink-0">
            <div class="relative">
              <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted absolute left-3 top-1/2 -translate-y-1/2"></lucide-icon>
              <input
                type="text"
                [(ngModel)]="searchText"
                placeholder="Tìm mã đơn, tiêu đề, người gửi..."
                class="w-full h-[34px] pl-9 pr-3 border border-lark-border rounded-[6px] text-[13px]"
              />
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              @for (chip of categoryChips; track chip.key) {
                <button
                  type="button"
                  (click)="categoryFilter.set(chip.key)"
                  class="px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors"
                  [ngClass]="
                    categoryFilter() === chip.key
                      ? 'bg-lark-primary text-white'
                      : 'bg-lark-canvas text-lark-subtext hover:bg-lark-rowHover'
                  "
                >
                  {{ chip.label }}
                </button>
              }
            </div>
          </div>

          <!-- Request Cards List -->
          <div class="flex-1 overflow-y-auto divide-y divide-lark-border">
            @if (loading()) {
              <div class="p-4"><lark-skeleton [rows]="4"></lark-skeleton></div>
            } @else if (filteredList().length === 0) {
              <div class="p-8">
                <lark-empty-state
                  title="Không có đơn nào"
                  description="Chưa có yêu cầu nào trong danh mục này."
                ></lark-empty-state>
              </div>
            } @else {
              @for (item of filteredList(); track item.id) {
                <button
                  type="button"
                  (click)="selectRequest(item)"
                  class="w-full text-left p-3.5 transition-colors border-l-[3px]"
                  [ngClass]="
                    selectedRequest()?.id === item.id
                      ? 'bg-[#F0F5FF] border-l-lark-primary'
                      : 'bg-white border-l-transparent hover:bg-lark-rowHover/60'
                  "
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      @if (activeTab() === 'pending') {
                        <input
                          type="checkbox"
                          [checked]="isBatchSelected(item.id)"
                          (click)="$event.stopPropagation()"
                          (change)="toggleBatchSelect(item.id)"
                          class="rounded border-lark-border text-lark-primary shrink-0"
                        />
                      }
                      <span class="w-7 h-7 rounded-full bg-lark-light text-lark-primary text-[11px] font-semibold flex items-center justify-center shrink-0">
                        {{ getInitials(item.requesterName) }}
                      </span>
                      <div class="min-w-0">
                        <div class="text-[13px] font-semibold text-lark-text truncate">{{ item.requesterName }}</div>
                        <div class="text-[11.5px] text-lark-muted truncate">{{ typeLabel(item.requestType) }} · {{ categoryLabel(item.category) }}</div>
                      </div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      @if (isOverdue(item)) {
                        <lark-badge variant="danger">Quá hạn</lark-badge>
                      }
                      @if (item.paymentStatus === 'Unpaid' && item.status === 'Approved') {
                        <lark-badge variant="warning">Chờ chi</lark-badge>
                      } @else if (item.paymentStatus === 'Paid') {
                        <lark-badge variant="success">Đã chi</lark-badge>
                      }
                      <lark-badge [variant]="statusVariant(item.status)">{{ statusLabel(item.status) }}</lark-badge>
                    </div>
                  </div>
                  <div class="text-[12.5px] font-medium text-lark-text mt-2 truncate">{{ item.title }}</div>
                  <div class="flex items-center justify-between gap-2 mt-1">
                    <span class="text-[11.5px] text-lark-subtext truncate">{{ item.requestCode }} · {{ item.submittedAt | date:'dd/MM HH:mm' }}</span>
                    @if (item.totalAmount && item.totalAmount > 0) {
                      <span class="text-[12.5px] font-bold text-lark-text tabular-nums shrink-0">{{ item.totalAmount | number:'1.0-0' }} ₫</span>
                    }
                  </div>
                </button>
              }
            }
          </div>

          @if (activeTab() === 'pending' && selectedBatchIds().length > 0) {
            <div class="p-3 border-t border-lark-border bg-white shadow-[0_-2px_8px_rgba(0,0,0,0.06)] flex items-center justify-between gap-2 shrink-0">
              <div class="text-[12px] font-medium text-lark-text">
                Đã chọn <strong class="text-lark-primary">{{ selectedBatchIds().length }}</strong> đơn
                <button type="button" (click)="selectedBatchIds.set([])" class="ml-2 text-lark-muted hover:underline">Bỏ chọn</button>
              </div>
              <div class="flex items-center gap-1.5">
                <lark-button variant="danger" size="sm" [loading]="acting()" (click)="handleBatchAction('Reject')">Từ chối hàng loạt</lark-button>
                <lark-button variant="primary" size="sm" [loading]="acting()" (click)="handleBatchAction('Approve')">Duyệt hàng loạt</lark-button>
              </div>
            </div>
          }
        </div>

        <!-- 2. Right Column: Request Detail & Timeline -->
        <div class="flex flex-col min-h-0 bg-white">
          @if (!selectedRequest()) {
            <div class="flex-1 flex items-center justify-center p-8">
              <lark-empty-state
                title="Chọn một đơn để xem chi tiết"
                description="Bấm vào thẻ đơn ở danh sách bên trái để xem nội dung, chứng từ và tiến trình phê duyệt."
              ></lark-empty-state>
            </div>
          } @else {
            <div class="flex-1 overflow-y-auto p-6 space-y-6">
              <!-- Detail Header -->
              <div class="pb-4 border-b border-lark-border flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div class="flex items-center gap-2 text-[12px] text-lark-muted font-medium">
                    <span>#{{ selectedRequest()!.requestCode }}</span>
                    <span>·</span>
                    <span class="px-2 py-0.5 rounded bg-lark-canvas text-lark-subtext">{{ categoryLabel(selectedRequest()!.category) }}</span>
                    <span>·</span>
                    <span>{{ typeLabel(selectedRequest()!.requestType) }}</span>
                  </div>
                  <h2 class="text-[18px] font-semibold text-lark-text mt-1">{{ selectedRequest()!.title }}</h2>
                  <div class="flex items-center gap-2.5 mt-2.5 text-[12.5px] text-lark-subtext flex-wrap">
                    <span class="w-6 h-6 rounded-full bg-lark-primary text-white text-[10px] font-semibold flex items-center justify-center">
                      {{ getInitials(selectedRequest()!.requesterName) }}
                    </span>
                    <strong class="text-lark-text">{{ selectedRequest()!.requesterName }}</strong>
                    <span>· {{ selectedRequest()!.departmentName }}</span>
                    <span>· Gửi lúc {{ selectedRequest()!.submittedAt | date:'dd/MM/yyyy HH:mm' }}</span>
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  @if (selectedRequest()!.totalAmount && selectedRequest()!.totalAmount! > 0) {
                    <div class="text-right mr-2">
                      <div class="text-[11px] text-lark-muted">Tổng số tiền</div>
                      <div class="text-[17px] font-bold text-lark-primary tabular-nums">{{ selectedRequest()!.totalAmount | number:'1.0-0' }} ₫</div>
                    </div>
                  }
                  @if (isOverdue(selectedRequest())) {
                    <lark-badge variant="danger">Quá hạn</lark-badge>
                  }
                  <lark-badge [variant]="statusVariant(selectedRequest()!.status)">
                    {{ statusLabel(selectedRequest()!.status) }}
                  </lark-badge>
                  <button
                    type="button"
                    (click)="messageRequester()"
                    class="h-[30px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-text inline-flex items-center gap-1"
                  >
                    <lucide-icon [img]="MessageSquareIcon" class="w-3.5 h-3.5 text-lark-primary"></lucide-icon>
                    Nhắn tin
                  </button>
                  <button
                    type="button"
                    (click)="exportSelectedPdf()"
                    class="h-[30px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-text inline-flex items-center gap-1"
                  >
                    <lucide-icon [img]="DownloadIcon" class="w-3.5 h-3.5"></lucide-icon>
                    Xuất PDF
                  </button>
                </div>
              </div>

              <!-- Payment Confirmed Banner -->
              @if (selectedRequest()!.paymentStatus === 'Paid') {
                <div class="p-3.5 rounded-[8px] bg-lark-successBg border border-lark-success/30 flex items-center justify-between gap-3">
                  <div class="flex items-center gap-2 text-[13px] text-lark-success font-medium">
                    <lucide-icon [img]="ApproveIcon" class="w-4 h-4 shrink-0"></lucide-icon>
                    <span>Khoản chi đã được xác nhận thanh toán lúc {{ selectedRequest()!.paidAt | date:'dd/MM/yyyy HH:mm' }}.</span>
                  </div>
                  @if (selectedRequest()!.paymentProofUrl) {
                    <button
                      type="button"
                      (click)="openPreviewFile(selectedRequest()!.paymentProofUrl!, 'Ủy nhiệm chi')"
                      class="text-[12.5px] font-semibold text-lark-primary hover:underline shrink-0"
                    >
                      Xem ảnh Ủy nhiệm chi
                    </button>
                  }
                </div>
              }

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
                  <span class="text-lark-subtext">Lý do / Mô tả</span>
                  <span class="col-span-2 text-lark-text">{{ selectedRequest()!.reason || '—' }}</span>
                </div>

                @if (selectedRequest()!.ccUsers && selectedRequest()!.ccUsers!.length > 0) {
                  <div class="grid grid-cols-3 gap-3 pt-2 border-t border-lark-border/60">
                    <span class="text-lark-subtext">Người theo dõi (CC)</span>
                    <div class="col-span-2 flex flex-wrap gap-1.5">
                      @for (cc of selectedRequest()!.ccUsers!; track cc.userId) {
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-lark-border text-[12px] text-lark-text">
                          {{ cc.fullName }}
                          @if (cc.roleCode) {
                            <span class="text-[10.5px] text-lark-muted">({{ cc.roleCode }})</span>
                          }
                        </span>
                      }
                    </div>
                  </div>
                }
              </div>

              <!-- Bank Transfer Box (if bankAccountNo present) -->
              @if (parsedBankInfo()) {
                <div class="p-4 rounded-[8px] border border-lark-border bg-[#F8FAFF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div class="space-y-1 text-[13px]">
                    <div class="text-[12px] font-semibold uppercase tracking-wider text-lark-primary flex items-center gap-1.5">
                      <lucide-icon [img]="BanknoteIcon" class="w-4 h-4"></lucide-icon>
                      Thông tin tài khoản nhận tiền
                    </div>
                    <div class="text-lark-text">
                      <strong>{{ parsedBankInfo()!.bankName || 'Ngân hàng' }}</strong> · STK:
                      <span class="font-mono font-semibold text-lark-primary">{{ parsedBankInfo()!.bankAccountNo }}</span>
                    </div>
                    @if (parsedBankInfo()!.accountHolder) {
                      <div class="text-[12px] text-lark-subtext">Chủ tài khoản: {{ parsedBankInfo()!.accountHolder }}</div>
                    }
                  </div>
                  <button
                    type="button"
                    (click)="copyBankAccount(parsedBankInfo()!.bankAccountNo)"
                    class="h-[32px] px-3 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-text inline-flex items-center gap-1.5 shrink-0"
                  >
                    <lucide-icon [img]="CopyIcon" class="w-3.5 h-3.5"></lucide-icon>
                    Copy STK
                  </button>
                </div>
              }

              <!-- Expense Breakdown Table (for Reimbursement / Purchase) -->
              @if (parsedExpenseItems().length > 0) {
                <div class="border border-lark-border rounded-[8px] overflow-hidden">
                  <div class="px-4 py-2.5 bg-lark-canvas border-b border-lark-border text-[12.5px] font-semibold text-lark-text">
                    Bảng kê chi tiết chi phí / hạng mục
                  </div>
                  <div class="overflow-x-auto">
                    <table class="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr class="border-b border-lark-border bg-lark-canvas/50 text-[12px] text-lark-subtext">
                          <th class="py-2 px-4">Hạng mục / Mô tả</th>
                          <th class="py-2 px-3 text-right">SL</th>
                          <th class="py-2 px-3 text-right">Đơn giá</th>
                          <th class="py-2 px-4 text-right">Thành tiền</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-lark-border">
                        @for (row of parsedExpenseItems(); track $index) {
                          <tr>
                            <td class="py-2.5 px-4 text-lark-text">{{ row.description }}</td>
                            <td class="py-2.5 px-3 text-right tabular-nums">{{ row.quantity }}</td>
                            <td class="py-2.5 px-3 text-right tabular-nums">{{ row.unitPrice | number:'1.0-0' }} ₫</td>
                            <td class="py-2.5 px-4 text-right tabular-nums font-medium">{{ row.amount | number:'1.0-0' }} ₫</td>
                          </tr>
                        }
                      </tbody>
                      <tfoot>
                        <tr class="border-t border-lark-border bg-lark-canvas/40 font-semibold">
                          <td colspan="3" class="py-2.5 px-4 text-right text-lark-text">Tổng cộng</td>
                          <td class="py-2.5 px-4 text-right tabular-nums text-lark-primary">
                            {{ (selectedRequest()!.totalAmount ?? 0) | number:'1.0-0' }} ₫
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              }

              <!-- Attachments Section -->
              @if ((selectedRequest()!.attachments?.length ?? 0) > 0) {
                <div class="space-y-2.5">
                  <div class="text-[13px] font-semibold text-lark-text flex items-center gap-1.5">
                    <lucide-icon [img]="PaperclipIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
                    Tài liệu &amp; Chứng từ đính kèm ({{ selectedRequest()!.attachments!.length }})
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    @for (att of selectedRequest()!.attachments!; track att.fileUrl) {
                      <div class="p-3 rounded-[8px] border border-lark-border bg-lark-canvas/30 flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2.5 min-w-0">
                          <lucide-icon [img]="FileTextIcon" class="w-4 h-4 text-lark-primary shrink-0"></lucide-icon>
                          <div class="min-w-0">
                            <div class="text-[12.5px] font-medium text-lark-text truncate">{{ att.fileName }}</div>
                            <div class="text-[11px] text-lark-muted">{{ formatFileSize(att.fileSize) }}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          (click)="openPreviewFile(att.fileUrl, att.fileName, att.contentType)"
                          class="h-[28px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[11.5px] font-medium text-lark-primary shrink-0"
                        >
                          {{ isImageFile(att.fileName, att.contentType) ? 'Xem ảnh' : 'Mở tệp' }}
                        </button>
                      </div>
                    }
                  </div>
                </div>
              }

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
            @if (canActOnSelected() || canRemindSelected() || canWithdrawSelected() || canCancelSelected() || canResubmitSelected() || canMarkPaidSelected()) {
              <div class="p-4 border-t border-lark-border bg-lark-canvas/50 space-y-3 shrink-0">
                @if (drawerError()) {
                  <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ drawerError() }}</div>
                }
                @if (canActOnSelected() || canWithdrawSelected() || canCancelSelected()) {
                  <input
                    type="text"
                    [(ngModel)]="actionComment"
                    placeholder="Nhập ghi chú phê duyệt / lý do..."
                    class="w-full px-3 bg-white border border-lark-border"
                  />
                }
                <div class="flex flex-wrap items-center gap-3">
                  @if (canActOnSelected()) {
                    <button
                      type="button"
                      [disabled]="acting() || actionComment.trim().length < 5"
                      title="Nhập lý do từ chối tối thiểu 5 ký tự"
                      (click)="showRejectConfirm.set(true)"
                      class="flex-1 h-[38px] rounded-[6px] border border-lark-danger text-lark-danger hover:bg-lark-dangerBg/50 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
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
                  @if (canActOnSelected()) {
                    <div class="flex flex-wrap gap-2 w-full pt-1">
                      <button
                        type="button"
                        [disabled]="acting()"
                        (click)="openStepAction('transfer')"
                        class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext"
                      >
                        Chuyển người duyệt
                      </button>
                      <button
                        type="button"
                        [disabled]="acting()"
                        (click)="handleReturnStep()"
                        class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext"
                      >
                        Trả lại bước trước
                      </button>
                      <button
                        type="button"
                        [disabled]="acting()"
                        (click)="openStepAction('add')"
                        class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext"
                      >
                        Thêm người duyệt
                      </button>
                      <button
                        type="button"
                        [disabled]="acting()"
                        (click)="openStepAction('remove')"
                        class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext"
                      >
                        Bỏ người duyệt
                      </button>
                    </div>
                  }
                  @if (canWithdrawSelected()) {
                    <button
                      type="button"
                      [disabled]="acting()"
                      (click)="handleWithdraw()"
                      class="flex-1 h-[38px] rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-lark-subtext text-[13px] font-semibold"
                    >
                      Thu hồi đơn
                    </button>
                  }
                  @if (canRemindSelected()) {
                    <button
                      type="button"
                      [disabled]="acting()"
                      (click)="handleRemind()"
                      class="flex-1 h-[38px] rounded-[6px] border border-lark-primary/50 bg-white hover:bg-lark-light text-lark-primary text-[13px] font-semibold"
                    >
                      Nhắc người duyệt
                    </button>
                  }
                  @if (canCancelSelected()) {
                    <button
                      type="button"
                      [disabled]="acting()"
                      (click)="handleCancel()"
                      class="flex-1 h-[38px] rounded-[6px] border border-lark-danger/50 bg-white hover:bg-lark-dangerBg/40 text-lark-danger text-[13px] font-semibold"
                    >
                      Hủy đơn đã duyệt
                    </button>
                  }
                  @if (canResubmitSelected()) {
                    <button
                      type="button"
                      (click)="resubmitSelected()"
                      class="flex-1 h-[38px] rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[13px] font-semibold"
                    >
                      Chỉnh sửa &amp; Gửi lại
                    </button>
                  }
                  @if (canMarkPaidSelected()) {
                    <button
                      type="button"
                      (click)="openMarkPaidModal()"
                      class="flex-1 h-[38px] rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <lucide-icon [img]="WalletIcon" class="w-4 h-4"></lucide-icon>
                      Xác nhận đã chi tiền
                    </button>
                  }
                </div>
              </div>
            }
          }
        </div>
      </div>

      <!-- Template Gallery Modal -->
      <lark-modal
        [open]="showTemplateGallery()"
        title="Chọn mẫu đơn phê duyệt"
        (closed)="showTemplateGallery.set(false)"
      >
        <div class="space-y-4">
          <div class="relative">
            <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted absolute left-3 top-1/2 -translate-y-1/2"></lucide-icon>
            <input
              type="text"
              [(ngModel)]="templateSearch"
              placeholder="Tìm nhanh mẫu đơn (Nghỉ phép, Hoàn ứng, Thanh toán, Mua sắm...)"
              class="w-full h-[36px] pl-9 pr-3 border border-lark-border rounded-[6px] text-[13px]"
            />
          </div>

          <div class="max-h-[60vh] overflow-y-auto space-y-5 pr-1">
            @for (group of filteredTemplateGroups(); track group.category) {
              <div>
                <div class="text-[11.5px] font-semibold uppercase tracking-wider text-lark-muted mb-2.5">{{ group.label }}</div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  @for (tpl of group.items; track tpl.type) {
                    <button
                      type="button"
                      (click)="openCreateDrawer(tpl.type)"
                      class="p-3 rounded-[8px] border border-lark-border hover:border-lark-primary hover:bg-lark-infoBg/30 text-left flex items-start gap-3 transition-colors"
                    >
                      <span class="w-9 h-9 rounded-[8px] flex items-center justify-center shrink-0" [ngClass]="tpl.iconBg">
                        <lucide-icon [img]="tpl.icon" class="w-4.5 h-4.5" [ngClass]="tpl.iconColor"></lucide-icon>
                      </span>
                      <div class="min-w-0">
                        <div class="text-[13px] font-semibold text-lark-text">{{ tpl.title }}</div>
                        <div class="text-[11.5px] text-lark-subtext mt-0.5 line-clamp-1">{{ tpl.desc }}</div>
                      </div>
                    </button>
                  }
                </div>
              </div>
            }
          </div>
        </div>
      </lark-modal>

      <!-- Dynamic Form Drawer (640px for Finance/Purchase/BusinessTrip, 520px otherwise) -->
      <lark-drawer
        [open]="showCreateDrawer()"
        [title]="'Tạo đơn: ' + typeLabel(form.requestType)"
        subtitle="Điền thông tin chi tiết để gửi phê duyệt"
        [size]="isWideDrawer() ? '640px' : '520px'"
        (closed)="showCreateDrawer.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          @if (modalError()) {
            <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12.5px]">{{ modalError() }}</div>
          }

          @if (form.requestType === 'Leave' && annualBalance()) {
            <div class="p-3 rounded-[6px] bg-lark-infoBg text-lark-primary flex items-center gap-2 text-[12.5px]">
              <lucide-icon [img]="InfoIcon" class="w-4 h-4 shrink-0"></lucide-icon>
              <span>Số phép năm còn lại của bạn: <strong>{{ annualBalance()!.remainingDays }} ngày</strong></span>
            </div>
          }

          <div>
            <label class="block font-medium mb-1">Tiêu đề đơn *</label>
            <input [(ngModel)]="form.title" placeholder="VD: Đề nghị thanh toán / Xin nghỉ phép..." class="w-full px-3 border border-lark-border" />
          </div>

          <!-- Leave -->
          @if (form.requestType === 'Leave') {
            <div class="space-y-3">
              @if (attendanceLeaveContext(); as ctx) {
                @if (ctx.blockReason || ctx.allowedSessions.length === 0) {
                  <div class="p-3 rounded-[6px] bg-red-50 border border-red-200 text-red-700 text-[12.5px] font-medium">
                    {{ ctx.blockReason || ('SMART_LEAVE.FULL_ATTENDANCE_BANNER' | translate) }}
                  </div>
                } @else if (ctx.hasCheckedIn && !ctx.hasCheckedOut && !ctx.allowedSessions.includes('FullDay')) {
                  <div class="p-3 rounded-[6px] bg-[#EBF2FF] border border-lark-primary/30 text-lark-primary text-[12.5px]">
                    {{ 'SMART_LEAVE.CHECKED_IN_MORNING_BANNER' | translate:{ date: formatShortDate(form.startDate) } }}
                  </div>
                }
              }

              <div class="grid grid-cols-2 gap-3">
                <div class="col-span-2">
                  <label class="block font-medium mb-1">Loại phép *</label>
                  <select
                    [(ngModel)]="form.leaveTypeCode"
                    (ngModelChange)="onAvailableLeaveTypeChange($event)"
                    class="w-full px-3 border border-lark-border bg-white rounded-[6px] h-[36px]"
                  >
                    @for (lt of availableLeaveTypes(); track lt.code) {
                      <option
                        [value]="lt.code"
                        [disabled]="isLeaveTypeDisabledByAttendance(lt)"
                      >
                        {{ currentLang() === 'en' ? lt.nameEn : lt.nameVi }}
                        @if (lt.deductsLeaveBalance && lt.availableDays !== null && lt.availableDays !== undefined) {
                          ({{ 'SMART_LEAVE.AVAILABLE_DAYS_TAG' | translate:{ days: lt.availableDays } }})
                        }
                        @if (!lt.isPaid) {
                          — {{ 'SMART_LEAVE.UNPAID_TAG' | translate }}
                        }
                        @if (lt.countMethod === 'CalendarDays') {
                          — {{ 'SMART_LEAVE.CALENDAR_DAYS_TAG' | translate }}
                        }
                        @if (isLeaveTypeDisabledByAttendance(lt)) {
                          — {{ 'SMART_LEAVE.FULL_DAY_ONLY_HINT' | translate }}
                        }
                      </option>
                    }
                  </select>
                  @if (selectedAvailableLeaveType(); as slt) {
                    <div class="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11.5px]">
                      @if (!slt.isPaid) {
                        <span class="px-2 py-0.5 rounded bg-gray-100 text-lark-subtext">{{ 'SMART_LEAVE.UNPAID_TAG' | translate }}</span>
                      }
                      @if (slt.countMethod === 'CalendarDays') {
                        <span class="px-2 py-0.5 rounded bg-amber-50 text-amber-700">{{ 'SMART_LEAVE.CALENDAR_DAYS_TAG' | translate }}</span>
                      }
                      @if (slt.deductsLeaveBalance && slt.availableDays !== null && slt.availableDays !== undefined) {
                        <span class="px-2 py-0.5 rounded bg-[#EBF2FF] text-lark-primary font-medium">
                          {{ 'SMART_LEAVE.AVAILABLE_DAYS_TAG' | translate:{ days: slt.availableDays } }}
                        </span>
                      }
                    </div>
                  }
                </div>

                <div>
                  <label class="block font-medium mb-1">Từ ngày *</label>
                  <input type="date" [(ngModel)]="form.startDate" (change)="onLeaveStartDateChanged()" class="w-full px-3 border border-lark-border" />
                </div>
                <div>
                  <label class="block font-medium mb-1">Đến ngày *</label>
                  <input
                    type="date"
                    [(ngModel)]="form.endDate"
                    [min]="form.startDate"
                    [disabled]="form.session === 'Morning' || form.session === 'Afternoon' || form.session === 'Hourly'"
                    (change)="recalculateLeaveDays()"
                    class="w-full px-3 border border-lark-border disabled:opacity-60"
                  />
                </div>

                @if (selectedAvailableLeaveType(); as slt) {
                  @if (slt.minUnit !== 'Day') {
                    <div class="col-span-2">
                      <label class="block font-medium mb-1.5">Khung thời gian nghỉ *</label>
                      <div class="flex flex-wrap gap-2">
                        <button
                          type="button"
                          [disabled]="!isSessionAllowed('FullDay')"
                          (click)="selectLeaveSession('FullDay')"
                          class="px-3 py-1.5 rounded-[6px] border text-[12.5px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          [ngClass]="form.session === 'FullDay' ? 'bg-lark-primary text-white border-lark-primary' : 'bg-white border-lark-border text-lark-text hover:bg-lark-canvas'"
                        >
                          {{ 'SMART_LEAVE.SESSION_FULL' | translate }}
                        </button>
                        <button
                          type="button"
                          [disabled]="!isSessionAllowed('Morning')"
                          (click)="selectLeaveSession('Morning')"
                          class="px-3 py-1.5 rounded-[6px] border text-[12.5px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          [ngClass]="form.session === 'Morning' ? 'bg-lark-primary text-white border-lark-primary' : 'bg-white border-lark-border text-lark-text hover:bg-lark-canvas'"
                        >
                          {{ 'SMART_LEAVE.SESSION_MORNING' | translate }}
                        </button>
                        <button
                          type="button"
                          [disabled]="!isSessionAllowed('Afternoon')"
                          (click)="selectLeaveSession('Afternoon')"
                          class="px-3 py-1.5 rounded-[6px] border text-[12.5px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          [ngClass]="form.session === 'Afternoon' ? 'bg-lark-primary text-white border-lark-primary' : 'bg-white border-lark-border text-lark-text hover:bg-lark-canvas'"
                        >
                          {{ 'SMART_LEAVE.SESSION_AFTERNOON' | translate }}
                        </button>
                        @if (slt.minUnit === 'Hour') {
                          <button
                            type="button"
                            [disabled]="!isSessionAllowed('Hourly')"
                            (click)="selectLeaveSession('Hourly')"
                            class="px-3 py-1.5 rounded-[6px] border text-[12.5px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            [ngClass]="form.session === 'Hourly' ? 'bg-lark-primary text-white border-lark-primary' : 'bg-white border-lark-border text-lark-text hover:bg-lark-canvas'"
                          >
                            {{ 'SMART_LEAVE.SESSION_HOURLY' | translate }}
                          </button>
                        }
                      </div>
                    </div>
                  }
                }

                @if (form.session === 'Hourly') {
                  <div>
                    <label class="block font-medium mb-1">{{ 'SMART_LEAVE.START_TIME' | translate }} *</label>
                    <input type="time" [(ngModel)]="form.leaveStartTime" (change)="recalculateLeaveDays()" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div>
                    <label class="block font-medium mb-1">{{ 'SMART_LEAVE.END_TIME' | translate }} *</label>
                    <input type="time" [(ngModel)]="form.leaveEndTime" (change)="recalculateLeaveDays()" class="w-full px-3 border border-lark-border" />
                  </div>
                }

                @if (calculatedLeaveDuration(); as dur) {
                  <div class="col-span-2 p-2.5 rounded-[6px] bg-[#EBF2FF] text-lark-primary text-[12.5px] font-medium">
                    {{ 'SMART_LEAVE.DURATION_SUMMARY' | translate:{
                      days: dur.durationDays,
                      hours: dur.durationHours,
                      unit: ((dur.countMethod === 'CalendarDays' ? 'SMART_LEAVE.UNIT_CALENDAR' : 'SMART_LEAVE.UNIT_WORKING') | translate)
                    } }}
                  </div>
                }
              </div>
            </div>
          }

          <!-- OT -->
          @if (form.requestType === 'OT') {
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-medium mb-1">Ngày tăng ca *</label>
                <input type="date" [(ngModel)]="form.workDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Số giờ OT *</label>
                <input type="number" [(ngModel)]="form.otHours" (change)="refreshPreviewFlow()" step="0.5" min="0.5" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Từ giờ</label>
                <input type="time" [(ngModel)]="form.startTime" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Đến giờ</label>
                <input type="time" [(ngModel)]="form.endTime" class="w-full px-3 border border-lark-border" />
              </div>
              <div class="col-span-2">
                <label class="block font-medium mb-1">Hình thức quy đổi OT</label>
                <select [(ngModel)]="form.compensationType" class="w-full px-3 border border-lark-border">
                  <option value="Paid">Tính lương OT (Paid)</option>
                  <option value="CompOff">Quy đổi ngày nghỉ bù (Comp-off)</option>
                </select>
              </div>
            </div>
          }

          <!-- LateEarly -->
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

          <!-- AttendanceFix -->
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

          <!-- WFH -->
          @if (form.requestType === 'WFH') {
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-medium mb-1">Từ ngày *</label>
                <input type="date" [(ngModel)]="form.startDate" (change)="refreshPreviewFlow()" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Đến ngày *</label>
                <input type="date" [(ngModel)]="form.endDate" (change)="refreshPreviewFlow()" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          <!-- BusinessTrip -->
          @if (form.requestType === 'BusinessTrip') {
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-medium mb-1">Từ ngày *</label>
                <input type="date" [(ngModel)]="form.startDate" (change)="refreshPreviewFlow()" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Đến ngày *</label>
                <input type="date" [(ngModel)]="form.endDate" (change)="refreshPreviewFlow()" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Địa điểm công tác *</label>
                <input [(ngModel)]="form.destination" placeholder="VD: Hà Nội / Đà Nẵng" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Dự trù kinh phí (VNĐ)</label>
                <input type="number" [(ngModel)]="form.totalAmount" (input)="refreshPreviewFlow()" min="0" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          <!-- Payment / CashAdvance -->
          @if (form.requestType === 'Payment' || form.requestType === 'CashAdvance') {
            <div class="grid grid-cols-2 gap-3">
              @if (form.requestType === 'Payment') {
                <div>
                  <label class="block font-medium mb-1">Nhà cung cấp</label>
                  <input [(ngModel)]="form.vendorName" placeholder="VD: Công ty TNHH Cloud VN" class="w-full px-3 border border-lark-border" />
                </div>
                <div>
                  <label class="block font-medium mb-1">Số hóa đơn</label>
                  <input [(ngModel)]="form.invoiceNumber" placeholder="INV-2026-001" class="w-full px-3 border border-lark-border" />
                </div>
                <div>
                  <label class="block font-medium mb-1">Hạn thanh toán</label>
                  <input type="date" [(ngModel)]="form.dueDate" class="w-full px-3 border border-lark-border" />
                </div>
              } @else {
                <div>
                  <label class="block font-medium mb-1">Ngày dự kiến hoàn ứng</label>
                  <input type="date" [(ngModel)]="form.expectedDate" class="w-full px-3 border border-lark-border" />
                </div>
              }
              <div>
                <label class="block font-medium mb-1">Số tiền (VNĐ) *</label>
                <input type="number" [(ngModel)]="form.totalAmount" (input)="refreshPreviewFlow()" min="1000" class="w-full px-3 border border-lark-border font-semibold" />
              </div>
            </div>
          }

          <!-- Dynamic Expense Table (Reimbursement & Purchase) -->
          @if (form.requestType === 'Reimbursement' || form.requestType === 'Purchase') {
            <div class="space-y-2.5">
              <div class="flex items-center justify-between">
                <label class="font-semibold text-lark-text">Bảng kê chi tiết hạng mục *</label>
                <button
                  type="button"
                  (click)="addExpenseRow()"
                  class="text-[12px] font-medium text-lark-primary hover:underline inline-flex items-center gap-1"
                >
                  <lucide-icon [img]="PlusIcon" class="w-3.5 h-3.5"></lucide-icon>
                  Thêm dòng
                </button>
              </div>
              <div class="border border-lark-border rounded-[8px] overflow-hidden">
                <table class="w-full text-left border-collapse text-[12.5px]">
                  <thead>
                    <tr class="bg-lark-canvas border-b border-lark-border text-lark-subtext">
                      <th class="py-2 px-2.5">Mô tả</th>
                      <th class="py-2 px-2 w-16 text-right">SL</th>
                      <th class="py-2 px-2 w-28 text-right">Đơn giá</th>
                      <th class="py-2 px-2.5 w-28 text-right">Thành tiền</th>
                      <th class="py-2 px-1.5 w-8"></th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-lark-border">
                    @for (row of form.items; track $index) {
                      <tr>
                        <td class="p-1.5">
                          <input [(ngModel)]="row.description" placeholder="Tên chi phí / thiết bị" class="w-full h-[32px] px-2 border border-lark-border rounded text-[12.5px]" />
                        </td>
                        <td class="p-1.5">
                          <input type="number" [(ngModel)]="row.quantity" (input)="recalculateExpenseTotal()" min="1" class="w-full h-[32px] px-2 border border-lark-border rounded text-right text-[12.5px]" />
                        </td>
                        <td class="p-1.5">
                          <input type="number" [(ngModel)]="row.unitPrice" (input)="recalculateExpenseTotal()" min="0" class="w-full h-[32px] px-2 border border-lark-border rounded text-right text-[12.5px]" />
                        </td>
                        <td class="p-1.5 text-right font-medium tabular-nums">{{ row.amount | number:'1.0-0' }} ₫</td>
                        <td class="p-1.5 text-center">
                          @if (form.items.length > 1) {
                            <button type="button" (click)="removeExpenseRow($index)" class="text-lark-muted hover:text-lark-danger">
                              <lucide-icon [img]="TrashIcon" class="w-3.5 h-3.5"></lucide-icon>
                            </button>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
                <div class="px-3 py-2 bg-lark-canvas/60 border-t border-lark-border flex items-center justify-between">
                  <span class="text-[12px] text-lark-subtext font-medium">Tổng số tiền (VNĐ)</span>
                  <span class="text-[14px] font-bold text-lark-primary tabular-nums">{{ form.totalAmount | number:'1.0-0' }} ₫</span>
                </div>
              </div>
              @if (form.requestType === 'Purchase') {
                <div>
                  <label class="block font-medium mb-1">Ngày cần bàn giao dự kiến</label>
                  <input type="date" [(ngModel)]="form.expectedDate" class="w-full px-3 border border-lark-border" />
                </div>
              }
            </div>
          }

          <!-- Bank Info for Finance types -->
          @if (form.requestType === 'Payment' || form.requestType === 'Reimbursement' || form.requestType === 'CashAdvance') {
            <div class="p-3 rounded-[8px] border border-lark-border bg-lark-canvas/30 grid grid-cols-3 gap-2.5">
              <div>
                <label class="block text-[12px] font-medium mb-1">Ngân hàng</label>
                <input [(ngModel)]="form.bankName" placeholder="Vietcombank" class="w-full px-2.5 border border-lark-border bg-white text-[12.5px]" />
              </div>
              <div>
                <label class="block text-[12px] font-medium mb-1">Số tài khoản</label>
                <input [(ngModel)]="form.bankAccountNo" placeholder="007100..." class="w-full px-2.5 border border-lark-border bg-white text-[12.5px]" />
              </div>
              <div>
                <label class="block text-[12px] font-medium mb-1">Chủ tài khoản</label>
                <input [(ngModel)]="form.accountHolder" placeholder="NGUYEN VAN A" class="w-full px-2.5 border border-lark-border bg-white text-[12.5px]" />
              </div>
            </div>
          }

          <!-- Recruitment -->
          @if (form.requestType === 'Recruitment') {
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-medium mb-1">Vị trí tuyển dụng *</label>
                <input [(ngModel)]="form.positionTitle" placeholder="Senior .NET Engineer" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Số lượng *</label>
                <input type="number" [(ngModel)]="form.headcount" min="1" class="w-full px-3 border border-lark-border" />
              </div>
              <div class="col-span-2">
                <label class="block font-medium mb-1">Thời gian dự kiến onboard</label>
                <input type="date" [(ngModel)]="form.expectedOnboardDate" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          }

          <!-- Resignation -->
          @if (form.requestType === 'Resignation') {
            <div class="space-y-3">
              <div>
                <label class="block font-medium mb-1">Ngày làm việc cuối cùng *</label>
                <input type="date" [(ngModel)]="form.lastWorkingDate" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Kế hoạch bàn giao công việc</label>
                <textarea [(ngModel)]="form.handoverNote" rows="2" placeholder="Liệt kê đầu việc và người nhận bàn giao..." class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
              </div>
            </div>
          }

          <div>
            <label class="block font-medium mb-1">Lý do / Ghi chú chi tiết</label>
            <textarea [(ngModel)]="form.reason" rows="2" placeholder="Nhập lý do chi tiết..." class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
          </div>

          @if (getCustomFormFields().length > 0) {
            <div class="space-y-3 p-3.5 rounded-[8px] border border-lark-border bg-lark-canvas/30">
              <div class="text-[12.5px] font-semibold text-lark-text">Thông tin bổ sung</div>
              @for (field of getCustomFormFields(); track field.key) {
                <div>
                  <label class="block text-[12.5px] font-medium mb-1">
                    {{ field.label || field.key }}
                    @if (field.required) { <span class="text-lark-danger">*</span> }
                  </label>
                  @switch (field.fieldType) {
                    @case ('textarea') {
                      <textarea
                        [ngModel]="form.extraFields[field.key] ?? ''"
                        (ngModelChange)="setExtraField(field.key, $event)"
                        rows="2"
                        class="w-full p-2.5 border border-lark-border rounded-[6px] text-[13px]"
                      ></textarea>
                    }
                    @case ('select') {
                      <select
                        [ngModel]="form.extraFields[field.key] ?? ''"
                        (ngModelChange)="setExtraField(field.key, $event)"
                        class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px] bg-white"
                      >
                        <option value="">-- Chọn --</option>
                        @for (opt of (field.options || []); track opt) {
                          <option [value]="opt">{{ opt }}</option>
                        }
                      </select>
                    }
                    @case ('checkbox') {
                      <label class="inline-flex items-center gap-2 text-[13px] cursor-pointer">
                        <input
                          type="checkbox"
                          [ngModel]="form.extraFields[field.key] === 'true'"
                          (ngModelChange)="setExtraField(field.key, $event ? 'true' : 'false')"
                          class="rounded border-lark-border text-lark-primary"
                        />
                        Có
                      </label>
                    }
                    @case ('number') {
                      <input
                        type="number"
                        [ngModel]="form.extraFields[field.key] ?? ''"
                        (ngModelChange)="setExtraField(field.key, $event)"
                        class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px]"
                      />
                    }
                    @case ('date') {
                      <input
                        type="date"
                        [ngModel]="form.extraFields[field.key] ?? ''"
                        (ngModelChange)="setExtraField(field.key, $event)"
                        class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px]"
                      />
                    }
                    @default {
                      <input
                        type="text"
                        [ngModel]="form.extraFields[field.key] ?? ''"
                        (ngModelChange)="setExtraField(field.key, $event)"
                        class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px]"
                      />
                    }
                  }
                </div>
              }
            </div>
          }

          <!-- Drag & Drop Attachments -->
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="block font-medium">Đính kèm chứng từ / Hóa đơn (PDF, Ảnh, Excel, Word ≤ 10MB)</label>
              @if (form.requestType === 'Leave' && calculatedLeaveDuration()?.requireDocument) {
                <span class="text-[11.5px] font-semibold text-lark-danger">
                  * {{ 'SMART_LEAVE.DOC_REQUIRED_BADGE' | translate }}
                </span>
              }
            </div>
            <label
              (dragover)="onDragOver($event)"
              (drop)="onDrop($event)"
              class="flex flex-col items-center justify-center gap-1 p-4 rounded-[8px] border border-dashed border-lark-border bg-lark-canvas/40 hover:border-lark-primary cursor-pointer transition-colors"
            >
              <lucide-icon [img]="UploadIcon" class="w-5 h-5 text-lark-primary"></lucide-icon>
              <span class="text-[12.5px] text-lark-text font-medium">
                {{ uploading() ? 'Đang tải tệp lên...' : 'Kéo thả tệp vào đây hoặc bấm để chọn nhiều tệp' }}
              </span>
              <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx" class="hidden" (change)="onFileSelected($event)" />
            </label>
            @if (form.attachments.length > 0) {
              <div class="space-y-1.5">
                @for (att of form.attachments; track att.fileUrl; let idx = $index) {
                  <div class="px-3 py-1.5 rounded-[6px] border border-lark-border bg-white flex items-center justify-between gap-2 text-[12px]">
                    <span class="truncate text-lark-text font-medium">{{ att.fileName }} ({{ formatFileSize(att.fileSize) }})</span>
                    <button type="button" (click)="removeAttachment(idx)" class="text-lark-muted hover:text-lark-danger">
                      <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
                    </button>
                  </div>
                }
              </div>
            }
          </div>

          <!-- Real-time Auto-Routing Preview -->
          <div class="p-3.5 rounded-[8px] border border-lark-border bg-lark-canvas/60 space-y-2">
            <div class="flex items-center gap-1.5 text-[12px] font-semibold text-lark-text">
              <lucide-icon [img]="GitBranchIcon" class="w-3.5 h-3.5 text-lark-primary"></lucide-icon>
              Xem trước luồng duyệt (Auto-Routing)
            </div>
            @if (previewFlow()) {
              <div class="flex items-center gap-2 text-[12px] text-lark-subtext flex-wrap">
                @for (step of previewFlow()!.steps; track $index; let last = $last) {
                  <span class="px-2.5 py-1 rounded bg-white border border-lark-border font-medium text-lark-text">
                    Bước {{ step.stepOrder }}: {{ step.approverName }} ({{ step.stepRole }})
                  </span>
                  @if (!last) { <span>→</span> }
                }
              </div>
              @if (previewFlow()!.ccUsers.length > 0) {
                <div class="text-[11.5px] text-lark-muted">
                  Tự động CC:
                  @for (cc of previewFlow()!.ccUsers; track cc.userId; let last = $last) {
                    <strong>{{ cc.fullName }}</strong>{{ last ? '' : ', ' }}
                  }
                </div>
              }
            } @else {
              <div class="text-[12px] text-lark-muted">Đang tính toán luồng duyệt...</div>
            }
          </div>
        </div>

        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showCreateDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" [disabled]="saving() || !canSubmitRequest()" (click)="submitRequest()">
            <lucide-icon [img]="SendIcon" class="w-4 h-4"></lucide-icon>
            Gửi phê duyệt
          </lark-button>
        </div>
      </lark-drawer>

      <!-- Mark Paid Modal (for CB / SuperAdmin) -->
      <lark-modal
        [open]="showMarkPaidModal()"
        title="Xác nhận đã chi tiền"
        (closed)="showMarkPaidModal.set(false)"
      >
        <div class="space-y-3.5 text-[13px]">
          <div class="p-3 rounded-[6px] bg-lark-infoBg text-lark-primary text-[12.5px]">
            Số tiền thanh toán: <strong>{{ (selectedRequest()?.totalAmount ?? 0) | number:'1.0-0' }} ₫</strong>
          </div>
          <div>
            <label class="block font-medium mb-1">Đính kèm ảnh Ủy nhiệm chi (nếu có)</label>
            <input type="file" accept=".jpg,.jpeg,.png,.pdf" (change)="onUncFileSelected($event)" class="text-[12.5px]" />
            @if (markPaidProofUrl()) {
              <div class="text-[12px] text-lark-success mt-1">Đã tải lên: {{ markPaidProofUrl() }}</div>
            }
          </div>
          <div>
            <label class="block font-medium mb-1">Mã giao dịch / Ghi chú kế toán</label>
            <input [(ngModel)]="markPaidNote" placeholder="VD: FT26349001 - Đã chuyển khoản Techcombank" class="w-full px-3 border border-lark-border" />
          </div>
        </div>
        <div modal-footer class="px-5 py-3 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showMarkPaidModal.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="acting()" (click)="submitMarkPaid()">Xác nhận đã chi</lark-button>
        </div>
      </lark-modal>

      <!-- Lightbox / Attachment Preview Modal -->
      <lark-modal
        [open]="!!lightboxUrl()"
        [title]="lightboxTitle()"
        (closed)="lightboxUrl.set(null)"
      >
        <div class="flex flex-col items-center gap-3">
          <img [src]="lightboxUrl()!" [alt]="lightboxTitle()" class="max-h-[70vh] rounded-[6px] border border-lark-border object-contain" />
          <a [href]="lightboxUrl()!" target="_blank" class="text-[12.5px] font-medium text-lark-primary hover:underline inline-flex items-center gap-1">
            <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
            Mở ảnh gốc trong tab mới
          </a>
        </div>
      </lark-modal>

      <!-- Confirm Reject Modal -->
      <lark-modal
        [open]="showHandoverModal()"
        title="Bàn giao đơn phê duyệt đang chờ"
        (closed)="showHandoverModal.set(false)"
      >
        <div class="space-y-3">
          <p class="text-[12.5px] text-lark-subtext">
            Chuyển toàn bộ bước duyệt đang chờ của một nhân viên sang người khác (dùng khi nghỉ việc, thay đổi công việc...).
          </p>
          <div>
            <label class="block text-[12px] font-medium text-lark-subtext mb-1">Từ nhân viên</label>
            <select
              [(ngModel)]="handoverFromEmployeeId"
              class="w-full h-[36px] px-2.5 text-[13px] rounded-[6px] border border-lark-border bg-white"
            >
              <option [ngValue]="null">Chọn người bàn giao</option>
              @for (candidate of approverCandidates(); track candidate.employeeId) {
                <option [ngValue]="candidate.employeeId">
                  {{ candidate.fullName }}{{ candidate.departmentName ? ' · ' + candidate.departmentName : '' }}
                </option>
              }
            </select>
          </div>
          <div>
            <label class="block text-[12px] font-medium text-lark-subtext mb-1">Sang nhân viên</label>
            <select
              [(ngModel)]="handoverToEmployeeId"
              class="w-full h-[36px] px-2.5 text-[13px] rounded-[6px] border border-lark-border bg-white"
            >
              <option [ngValue]="null">Chọn người nhận</option>
              @for (candidate of approverCandidates(); track candidate.employeeId) {
                <option [ngValue]="candidate.employeeId">
                  {{ candidate.fullName }}{{ candidate.departmentName ? ' · ' + candidate.departmentName : '' }}
                </option>
              }
            </select>
          </div>
          @if (handoverError()) {
            <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ handoverError() }}</div>
          }
          <div class="flex justify-end gap-2 pt-2">
            <lark-button variant="secondary" (click)="showHandoverModal.set(false)">Hủy</lark-button>
            <lark-button variant="primary" [loading]="handoverLoading()" (click)="submitHandover()">Bàn giao</lark-button>
          </div>
        </div>
      </lark-modal>

      <lark-modal
        [open]="!!stepActionMode()"
        [title]="stepActionTitle()"
        (closed)="closeStepAction()"
      >
        <div class="space-y-3">
          @if (stepActionMode() === 'remove') {
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">Chọn bước duyệt cần bỏ</label>
              <select
                [(ngModel)]="stepActionRemoveStepId"
                class="w-full h-[36px] px-2.5 text-[13px] rounded-[6px] border border-lark-border bg-white"
              >
                <option [ngValue]="null">Chọn bước duyệt</option>
                @for (step of removableSteps(); track step.id) {
                  <option [ngValue]="step.id">Bước {{ step.stepOrder }} · {{ step.approverName }} ({{ step.status }})</option>
                }
              </select>
            </div>
          } @else {
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">Chọn nhân viên</label>
              <select
                [(ngModel)]="stepActionTargetEmployeeId"
                class="w-full h-[36px] px-2.5 text-[13px] rounded-[6px] border border-lark-border bg-white"
              >
                <option [ngValue]="null">Chọn nhân viên</option>
                @for (candidate of approverCandidates(); track candidate.employeeId) {
                  <option [ngValue]="candidate.employeeId">
                    {{ candidate.fullName }}{{ candidate.departmentName ? ' · ' + candidate.departmentName : '' }}
                  </option>
                }
              </select>
            </div>
          }
          <div>
            <label class="block text-[12px] font-medium text-lark-subtext mb-1">Ghi chú</label>
            <input
              type="text"
              [(ngModel)]="stepActionComment"
              placeholder="Nhập ghi chú (không bắt buộc)..."
              class="w-full h-[36px] px-3 text-[13px] rounded-[6px] border border-lark-border bg-white"
            />
          </div>
          @if (stepActionError()) {
            <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ stepActionError() }}</div>
          }
          <div class="flex justify-end gap-2 pt-2">
            <lark-button variant="secondary" (click)="closeStepAction()">Hủy</lark-button>
            <lark-button variant="primary" [loading]="stepActionLoading()" (click)="submitStepAction()">Xác nhận</lark-button>
          </div>
        </div>
      </lark-modal>

      <app-confirm-modal
        [open]="showRejectConfirm()"
        title="Xác nhận từ chối đơn"
        message="Bạn có chắc chắn muốn từ chối yêu cầu này? Người gửi sẽ nhận được thông báo kèm ghi chú của bạn."
        confirmLabel="Từ chối đơn"
        variant="danger"
        (confirmed)="handleReject()"
        (cancelled)="showRejectConfirm.set(false)"
      ></app-confirm-modal>
    </div>
  `
})
export class ApprovalsComponent implements OnInit {
  private readonly approvalService = inject(ApprovalService);
  private readonly adminSettingsService = inject(AdminSettingsService);
  private readonly leaveService = inject(AttendanceLeaveService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly chatSignalRService = inject(ChatSignalRService);
  private readonly toastService = inject(ToastService);
  private readonly translate = inject(TranslateService);

  readonly PlusIcon = Plus;
  readonly SearchIcon = Search;
  readonly ApproveIcon = CheckCircle2;
  readonly RejectIcon = XCircle;
  readonly CheckIcon = Check;
  readonly SendIcon = Send;
  readonly InfoIcon = Info;
  readonly GitBranchIcon = GitBranch;
  readonly UploadIcon = Upload;
  readonly TrashIcon = Trash2;
  readonly PaperclipIcon = Paperclip;
  readonly FileTextIcon = FileText;
  readonly BanknoteIcon = Banknote;
  readonly CopyIcon = Copy;
  readonly WalletIcon = Wallet;
  readonly DownloadIcon = Download;
  readonly XIcon = X;
  readonly MessageSquareIcon = MessageSquare;

  messageRequester(): void {
    const req = this.selectedRequest();
    if (!req?.requesterId) return;
    this.chatSignalRService.getOrCreateDirectRoomByEmployee(req.requesterId).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.router.navigate(['/messages'], { queryParams: { roomId: res.data.id } });
        }
      },
      error: (err) => {
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể mở hộp thoại.', 'danger');
      }
    });
  }

  readonly templates: ApprovalTemplate[] = [
    { type: 'Leave', category: 'Attendance', title: 'Xin nghỉ phép', desc: 'Nghỉ phép năm, nghỉ ốm, nghỉ không lương', icon: CalendarPlus, iconBg: 'bg-blue-50', iconColor: 'text-blue-600' },
    { type: 'OT', category: 'Attendance', title: 'Đăng ký tăng ca (OT)', desc: 'Đăng ký làm thêm giờ ngày thường/cuối tuần', icon: Timer, iconBg: 'bg-indigo-50', iconColor: 'text-indigo-600' },
    { type: 'LateEarly', category: 'Attendance', title: 'Đi muộn / Về sớm', desc: 'Xin phép đến muộn hoặc về sớm trong ngày', icon: Clock, iconBg: 'bg-amber-50', iconColor: 'text-amber-600' },
    { type: 'AttendanceFix', category: 'Attendance', title: 'Giải trình chấm công', desc: 'Bổ sung giờ vào/ra khi quên chấm công', icon: FileCheck2, iconBg: 'bg-sky-50', iconColor: 'text-sky-600' },
    { type: 'WFH', category: 'Attendance', title: 'Làm việc từ xa (WFH)', desc: 'Đăng ký làm việc tại nhà theo ngày', icon: Home, iconBg: 'bg-teal-50', iconColor: 'text-teal-600' },
    { type: 'BusinessTrip', category: 'Attendance', title: 'Đăng ký công tác', desc: 'Lịch trình công tác & dự trù kinh phí', icon: Plane, iconBg: 'bg-cyan-50', iconColor: 'text-cyan-600' },
    { type: 'Payment', category: 'Finance', title: 'Đề nghị thanh toán', desc: 'Thanh toán hóa đơn nhà cung cấp / đối tác', icon: CreditCard, iconBg: 'bg-emerald-50', iconColor: 'text-emerald-600' },
    { type: 'Reimbursement', category: 'Finance', title: 'Đề nghị hoàn ứng', desc: 'Hoàn ứng chi phí công tác, tiếp khách theo bảng kê', icon: Receipt, iconBg: 'bg-green-50', iconColor: 'text-green-600' },
    { type: 'CashAdvance', category: 'Finance', title: 'Đề nghị tạm ứng', desc: 'Tạm ứng tiền triển khai công việc / sự kiện', icon: Banknote, iconBg: 'bg-lime-50', iconColor: 'text-lime-700' },
    { type: 'Recruitment', category: 'HR', title: 'Đề xuất tuyển dụng', desc: 'Đề nghị mở vị trí tuyển dụng nhân sự mới', icon: UserPlus, iconBg: 'bg-purple-50', iconColor: 'text-purple-600' },
    { type: 'Resignation', category: 'HR', title: 'Đơn xin nghỉ việc', desc: 'Thông báo nghỉ việc & bàn giao công việc', icon: UserMinus, iconBg: 'bg-rose-50', iconColor: 'text-rose-600' },
    { type: 'Purchase', category: 'Admin', title: 'Đề xuất mua sắm', desc: 'Mua sắm thiết bị IT, văn phòng phẩm', icon: ShoppingCart, iconBg: 'bg-orange-50', iconColor: 'text-orange-600' },
    { type: 'General', category: 'Admin', title: 'Phê duyệt chung', desc: 'Các đề xuất hành chính / phê duyệt khác', icon: Briefcase, iconBg: 'bg-slate-100', iconColor: 'text-slate-600' }
  ];

  readonly categoryChips: { key: CategoryFilter; label: string }[] = [
    { key: 'ALL', label: 'Tất cả' },
    { key: 'Attendance', label: 'Chấm công' },
    { key: 'Finance', label: 'Tài chính' },
    { key: 'HR', label: 'Nhân sự' },
    { key: 'Admin', label: 'Hành chính' }
  ];

  readonly activeTab = signal<ApprovalTab>('pending');
  readonly categoryFilter = signal<CategoryFilter>('ALL');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly acting = signal(false);
  readonly uploading = signal(false);
  readonly showTemplateGallery = signal(false);
  readonly showCreateDrawer = signal(false);
  readonly showRejectConfirm = signal(false);
  readonly showMarkPaidModal = signal(false);
  readonly modalError = signal<string | null>(null);
  readonly drawerError = signal<string | null>(null);
  readonly center = signal<ApprovalCenterResponse | null>(null);
  readonly selectedRequest = signal<ApprovalRequestItem | null>(null);
  readonly previewFlow = signal<PreviewApprovalFlowResponse | null>(null);
  readonly leaveTypes = signal<LeaveTypeItem[]>([]);
  readonly leaveBalances = signal<LeaveBalanceItem[]>([]);
  readonly availableLeaveTypes = signal<AvailableLeaveTypeItem[]>([]);
  readonly attendanceLeaveContext = signal<AttendanceLeaveContext | null>(null);
  readonly calculatedLeaveDuration = signal<CalculateLeaveDurationResponse | null>(null);
  readonly selectedLeaveTypeCode = signal<string>('Annual');
  readonly selectedAvailableLeaveType = computed(() =>
    this.availableLeaveTypes().find((lt) => lt.code === this.selectedLeaveTypeCode()) ?? null
  );
  readonly currentLang = computed(() => this.translate.currentLang || 'vi');
  readonly markPaidProofUrl = signal<string | null>(null);
  readonly lightboxUrl = signal<string | null>(null);
  readonly lightboxTitle = signal<string>('');
  readonly stepActionMode = signal<'transfer' | 'add' | 'remove' | null>(null);
  readonly approverCandidates = signal<ApproverCandidateItem[]>([]);
  readonly stepActionError = signal<string | null>(null);
  readonly stepActionLoading = signal(false);
  readonly showHandoverModal = signal(false);
  readonly handoverLoading = signal(false);
  readonly handoverError = signal<string | null>(null);
  readonly stepActionTitle = computed(() => {
    switch (this.stepActionMode()) {
      case 'transfer': return 'Chuyển người duyệt bước hiện tại';
      case 'add': return 'Thêm người duyệt vào quy trình';
      case 'remove': return 'Bỏ người duyệt khỏi quy trình';
      default: return '';
    }
  });
  readonly removableSteps = computed(() =>
    (this.selectedRequest()?.steps ?? []).filter((s) => s.status === 'Pending' || s.status === 'Waiting'));
  readonly canHandoverApprovals = computed(() =>
    this.authService.userRole() === 'SuperAdmin'
    || this.authService.hasPermission('employees.manage')
    || this.authService.hasPermission('system.roles_manage'));

  searchText = '';
  templateSearch = '';
  actionComment = '';
  markPaidNote = '';
  stepActionTargetEmployeeId: number | null = null;
  stepActionRemoveStepId: number | null = null;
  stepActionComment = '';
  handoverFromEmployeeId: number | null = null;
  handoverToEmployeeId: number | null = null;

  form: {
    requestType: string;
    title: string;
    reason: string;
    leaveTypeId: number;
    leaveTypeCode: string;
    leaveStartTime: string;
    leaveEndTime: string;
    startDate: string;
    endDate: string;
    session: string;
    totalDays: number;
    workDate: string;
    startTime: string;
    endTime: string;
    otHours: number;
    compensationType: string;
    subType: string;
    minutes: number;
    totalAmount: number;
    destination: string;
    vendorName: string;
    invoiceNumber: string;
    dueDate: string;
    expectedDate: string;
    bankName: string;
    bankAccountNo: string;
    accountHolder: string;
    positionTitle: string;
    headcount: number;
    expectedOnboardDate: string;
    lastWorkingDate: string;
    handoverNote: string;
    items: ExpenseLineItem[];
    attachments: AttachmentItem[];
    extraFields: Record<string, string>;
  } = this.createDefaultForm();

  readonly isFinancePayer = computed(() => this.authService.hasPermission('payroll.manage'));

  readonly isWideDrawer = computed(() =>
    ['Reimbursement', 'Purchase', 'Payment', 'CashAdvance', 'BusinessTrip'].includes(this.form.requestType)
  );

  readonly disabledTemplateTypes = signal<Set<string>>(new Set());
  readonly approvalTemplateRules = signal<ApprovalTemplateRuleItem[]>([]);

  readonly filteredTemplateGroups = computed(() => {
    const q = this.templateSearch.trim().toLowerCase();
    const disabled = this.disabledTemplateTypes();
    const groups: { category: string; label: string; items: ApprovalTemplate[] }[] = [
      { category: 'Attendance', label: 'Chấm công & Nghỉ phép', items: [] },
      { category: 'Finance', label: 'Tài chính & Thanh toán', items: [] },
      { category: 'HR', label: 'Nhân sự (HR)', items: [] },
      { category: 'Admin', label: 'Hành chính & Mua sắm', items: [] }
    ];
    for (const tpl of this.templates) {
      if (disabled.has(tpl.type)) continue;
      if (q && !tpl.title.toLowerCase().includes(q) && !tpl.desc.toLowerCase().includes(q)) continue;
      groups.find((g) => g.category === tpl.category)?.items.push(tpl);
    }
    return groups.filter((g) => g.items.length > 0);
  });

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
        : this.activeTab() === 'waitingPayment'
          ? (c.waitingPayment ?? [])
          : c.processedByMe;

    const cf = this.categoryFilter();
    if (cf !== 'ALL') {
      list = list.filter((x) => x.category === cf);
    }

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

  readonly canWithdrawSelected = computed(() => {
    const req = this.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId) return false;
    return req.requesterId === myEmpId && req.status === 'Pending';
  });

  readonly canRemindSelected = computed(() => {
    const req = this.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId || req.status !== 'Pending') return false;
    return req.requesterId === myEmpId || this.authService.userRole() === 'SuperAdmin';
  });

  readonly canCancelSelected = computed(() => {
    const req = this.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId) return false;
    return req.requesterId === myEmpId && req.status === 'Approved';
  });

  readonly canResubmitSelected = computed(() => {
    const req = this.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId) return false;
    return req.requesterId === myEmpId && req.status === 'Rejected';
  });

  readonly canMarkPaidSelected = computed(() => {
    const req = this.selectedRequest();
    if (!req || !this.isFinancePayer()) return false;
    return req.category === 'Finance' && req.status === 'Approved' && req.paymentStatus === 'Unpaid';
  });

  readonly parsedPayloadEntries = computed(() => {
    const req = this.selectedRequest();
    if (!req) return [];
    const labelMap: Record<string, string> = {
      leaveTypeName: 'Loại phép',
      startDate: 'Từ ngày',
      endDate: 'Đến ngày',
      session: 'Buổi nghỉ',
      totalDays: 'Số ngày',
      workDate: 'Ngày áp dụng',
      startTime: 'Giờ bắt đầu',
      endTime: 'Giờ kết thúc',
      otHours: 'Số giờ OT',
      subType: 'Phân loại',
      checkInTime: 'Giờ vào',
      checkOutTime: 'Giờ ra',
      minutes: 'Số phút',
      destination: 'Địa điểm công tác',
      vendorName: 'Nhà cung cấp',
      invoiceNumber: 'Số hóa đơn',
      dueDate: 'Hạn thanh toán',
      expectedDate: 'Ngày dự kiến',
      positionTitle: 'Vị trí tuyển dụng',
      headcount: 'Số lượng',
      expectedOnboardDate: 'Ngày dự kiến onboard',
      lastWorkingDate: 'Ngày làm việc cuối',
      handoverNote: 'Bàn giao công việc',
      changes: 'Thay đổi hồ sơ',
      details: 'Chi tiết'
    };
    try {
      const obj = JSON.parse(req.payloadJson) as Record<string, unknown>;
      const baseEntries = Object.entries(obj)
        .filter(([k, val]) => labelMap[k] !== undefined && val !== '' && val !== null)
        .map(([k, val]) => {
          if (k === 'changes' && Array.isArray(val)) {
            const text = (val as { label?: string; oldValue?: string | null; newValue?: string | null }[])
              .map((c) => `${c.label ?? ''}: ${c.oldValue ?? '—'} → ${c.newValue ?? '—'}`)
              .join('; ');
            return { label: labelMap[k], value: text };
          }
          return { label: labelMap[k], value: String(val) };
        });
      const extraFields = obj['extraFields'];
      const extraLabels = (obj['extraFieldLabels'] ?? {}) as Record<string, string>;
      const extraEntries = extraFields && typeof extraFields === 'object'
        ? Object.entries(extraFields as Record<string, unknown>)
            .filter(([, val]) => val !== '' && val !== null && val !== undefined)
            .map(([k, val]) => ({ label: extraLabels[k] || k, value: String(val) }))
        : [];
      return [...baseEntries, ...extraEntries];
    } catch {
      return [];
    }
  });

  readonly parsedExpenseItems = computed<ExpenseLineItem[]>(() => {
    const req = this.selectedRequest();
    if (!req) return [];
    try {
      const obj = JSON.parse(req.payloadJson) as { items?: ExpenseLineItem[] };
      return Array.isArray(obj.items) ? obj.items : [];
    } catch {
      return [];
    }
  });

  readonly parsedBankInfo = computed<{ bankName?: string; bankAccountNo: string; accountHolder?: string } | null>(() => {
    const req = this.selectedRequest();
    if (!req) return null;
    try {
      const obj = JSON.parse(req.payloadJson) as { bankName?: string; bankAccountNo?: string; accountHolder?: string };
      if (!obj.bankAccountNo) return null;
      return { bankName: obj.bankName, bankAccountNo: obj.bankAccountNo, accountHolder: obj.accountHolder };
    } catch {
      return null;
    }
  });

  ngOnInit(): void {
    this.loadCenter();
    this.adminSettingsService.getPublicSettings().subscribe({
      next: (res) => {
        if (res.success && res.data?.approvalTemplates) {
          const disabled = new Set(res.data.approvalTemplates.filter((t) => !t.isEnabled).map((t) => t.requestType));
          this.disabledTemplateTypes.set(disabled);
          this.approvalTemplateRules.set(res.data.approvalTemplates);
        }
      }
    });
  }

  private createDefaultForm() {
    const today = new Date().toISOString().slice(0, 10);
    return {
      requestType: 'Leave',
      title: '',
      reason: '',
      leaveTypeId: 1,
      leaveTypeCode: 'Annual',
      leaveStartTime: '13:30',
      leaveEndTime: '17:30',
      startDate: today,
      endDate: today,
      session: 'FullDay',
      totalDays: 1,
      workDate: today,
      startTime: '08:30',
      endTime: '17:30',
      otHours: 2,
      compensationType: 'Paid',
      subType: 'Late',
      minutes: 30,
      totalAmount: 0,
      destination: '',
      vendorName: '',
      invoiceNumber: '',
      dueDate: today,
      expectedDate: today,
      bankName: '',
      bankAccountNo: '',
      accountHolder: '',
      positionTitle: '',
      headcount: 1,
      expectedOnboardDate: today,
      lastWorkingDate: today,
      handoverNote: '',
      items: [{ description: '', quantity: 1, unitPrice: 0, amount: 0 }],
      attachments: [],
      extraFields: {}
    };
  }

  getCustomFormFields(): ApprovalFormFieldRule[] {
    return this.approvalTemplateRules()
      .find((tpl) => tpl.requestType === this.form.requestType)?.formFields ?? [];
  }

  setExtraField(key: string, value: string): void {
    this.form.extraFields = { ...this.form.extraFields, [key]: value };
  }

  switchTab(tab: ApprovalTab): void {
    this.activeTab.set(tab);
    this.selectedRequest.set(this.filteredList()[0] ?? null);
  }

  loadCenter(): void {
    this.loading.set(true);
    this.approvalService.getCenter().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) {
          this.center.set(res.data);
          const qReqId = Number(this.route.snapshot.queryParamMap.get('requestId'));
          if (qReqId) {
            const pending = res.data.pendingMyApproval.find((x) => x.id === qReqId);
            const my = res.data.myRequests.find((x) => x.id === qReqId);
            const processed = res.data.processedByMe.find((x) => x.id === qReqId);
            const waiting = (res.data.waitingPayment ?? []).find((x) => x.id === qReqId);
            if (pending) { this.activeTab.set('pending'); this.selectRequest(pending); }
            else if (my) { this.activeTab.set('my'); this.selectRequest(my); }
            else if (processed) { this.activeTab.set('processed'); this.selectRequest(processed); }
            else if (waiting) { this.activeTab.set('waitingPayment'); this.selectRequest(waiting); }
          } else if (!this.selectedRequest()) {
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

  openTemplateGallery(): void {
    this.templateSearch = '';
    this.showTemplateGallery.set(true);
  }

  openCreateDrawer(type: string): void {
    this.showTemplateGallery.set(false);
    this.modalError.set(null);
    this.form = this.createDefaultForm();
    this.form.requestType = type;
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
      this.loadAvailableLeaveTypesForDate(this.form.startDate);
    }

    this.refreshPreviewFlow();
  }

  formatShortDate(isoDate: string): string {
    if (!isoDate || isoDate.length < 10) return isoDate;
    return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
  }

  isLeaveTypeDisabledByAttendance(lt: AvailableLeaveTypeItem): boolean {
    const ctx = this.attendanceLeaveContext();
    if (!ctx) return false;
    if (ctx.allowedSessions.length === 0) return true;
    return lt.minUnit === 'Day' && !ctx.allowedSessions.includes('FullDay');
  }

  isSessionAllowed(session: string): boolean {
    const ctx = this.attendanceLeaveContext();
    if (!ctx) return true;
    return ctx.allowedSessions.includes(session);
  }

  onLeaveStartDateChanged(): void {
    if (this.form.session === 'Morning' || this.form.session === 'Afternoon' || this.form.session === 'Hourly') {
      this.form.endDate = this.form.startDate;
    }
    this.loadAvailableLeaveTypesForDate(this.form.startDate);
  }

  loadAvailableLeaveTypesForDate(date: string): void {
    this.leaveService.getAvailableLeaveTypes(date).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.availableLeaveTypes.set(res.data.leaveTypes);
          this.attendanceLeaveContext.set(res.data.attendanceContext);
          const ctx = res.data.attendanceContext;

          const currentValid = res.data.leaveTypes.find(
            (x) => x.code === this.form.leaveTypeCode && !this.isLeaveTypeDisabledByAttendance(x)
          );
          const fallback = res.data.leaveTypes.find((x) => !this.isLeaveTypeDisabledByAttendance(x)) ?? res.data.leaveTypes[0];
          if (!currentValid && fallback) {
            this.form.leaveTypeCode = fallback.code;
            this.selectedLeaveTypeCode.set(fallback.code);
            this.syncLegacyLeaveTypeId(fallback.code);
          } else {
            this.selectedLeaveTypeCode.set(this.form.leaveTypeCode);
          }

          if (ctx.hasCheckedIn && !ctx.hasCheckedOut && !ctx.allowedSessions.includes('FullDay')) {
            if (this.form.session === 'FullDay' || this.form.session === 'Morning') {
              this.form.session = 'Afternoon';
              this.form.endDate = this.form.startDate;
            }
          }
          this.recalculateLeaveDays();
        }
      }
    });
  }

  onAvailableLeaveTypeChange(code: string): void {
    this.form.leaveTypeCode = code;
    this.selectedLeaveTypeCode.set(code);
    this.syncLegacyLeaveTypeId(code);
    const lt = this.selectedAvailableLeaveType();
    if (lt?.minUnit === 'Day') {
      this.form.session = 'FullDay';
    } else if (lt?.minUnit === 'HalfDay' && this.form.session === 'Hourly') {
      this.form.session = this.isSessionAllowed('Afternoon') ? 'Afternoon' : 'FullDay';
    }
    this.recalculateLeaveDays();
  }

  private syncLegacyLeaveTypeId(code: string): void {
    const legacy = this.leaveTypes().find((x) => x.leaveTypeCode.toLowerCase() === code.toLowerCase());
    if (legacy) this.form.leaveTypeId = legacy.id;
  }

  selectLeaveSession(session: string): void {
    if (!this.isSessionAllowed(session)) return;
    this.form.session = session;
    if (session === 'Morning' || session === 'Afternoon' || session === 'Hourly') {
      this.form.endDate = this.form.startDate;
    }
    this.recalculateLeaveDays();
  }

  recalculateLeaveDays(): void {
    if (this.form.session === 'Morning' || this.form.session === 'Afternoon' || this.form.session === 'Hourly') {
      this.form.endDate = this.form.startDate;
    }
    if (!this.form.startDate || !this.form.endDate) return;
    const s = new Date(this.form.startDate + 'T00:00:00');
    const e = new Date(this.form.endDate + 'T00:00:00');
    if (e < s) {
      this.form.totalDays = 0;
      this.calculatedLeaveDuration.set(null);
      this.refreshPreviewFlow();
      return;
    }

    if (this.form.leaveTypeCode) {
      this.leaveService.calculateLeaveDuration({
        leaveTypeCode: this.form.leaveTypeCode,
        startDate: this.form.startDate,
        endDate: this.form.endDate,
        leaveSession: this.form.session,
        startTime: this.form.session === 'Hourly' ? this.form.leaveStartTime : null,
        endTime: this.form.session === 'Hourly' ? this.form.leaveEndTime : null
      }).subscribe({
        next: (res) => {
          if (res.success && res.data) {
            this.calculatedLeaveDuration.set(res.data);
            this.form.totalDays = res.data.durationDays;
            this.refreshPreviewFlow();
          }
        },
        error: () => {
          this.calculatedLeaveDuration.set(null);
        }
      });
      return;
    }

    let count = 0;
    const cursor = new Date(s);
    while (cursor <= e) {
      const day = cursor.getDay();
      if (day !== 0 && day !== 6) count += 1;
      cursor.setDate(cursor.getDate() + 1);
    }
    this.form.totalDays = count;
    this.refreshPreviewFlow();
  }

  addExpenseRow(): void {
    this.form.items = [...this.form.items, { description: '', quantity: 1, unitPrice: 0, amount: 0 }];
  }

  canSubmitRequest(): boolean {
    if (this.form.requestType === 'Leave') {
      const ctx = this.attendanceLeaveContext();
      if (ctx && (ctx.blockReason || ctx.allowedSessions.length === 0)) {
        return false;
      }
      const dur = this.calculatedLeaveDuration();
      if (dur?.requireDocument && this.form.attachments.length === 0) {
        return false;
      }
      const slt = this.selectedAvailableLeaveType();
      if (slt?.deductsLeaveBalance && slt.availableDays !== null && slt.availableDays !== undefined && this.form.totalDays > slt.availableDays) {
        return false;
      }
      if (this.form.totalDays <= 0) return false;
    }
    if (this.form.requestType === 'Reimbursement') {
      const hasValidItem = this.form.items.some((i) => Number(i.amount) > 0);
      if (!hasValidItem || this.form.attachments.length === 0) return false;
    }
    return true;
  }

  removeExpenseRow(index: number): void {
    this.form.items = this.form.items.filter((_, idx) => idx !== index);
    this.recalculateExpenseTotal();
  }

  recalculateExpenseTotal(): void {
    let total = 0;
    for (const row of this.form.items) {
      row.amount = Math.round((Number(row.quantity) || 0) * (Number(row.unitPrice) || 0));
      total += row.amount;
    }
    this.form.totalAmount = total;
    this.refreshPreviewFlow();
  }

  refreshPreviewFlow(): void {
    this.approvalService.previewFlow({
      requestType: this.form.requestType,
      totalAmount: this.form.totalAmount || null,
      startDate: this.form.startDate || null,
      endDate: this.form.endDate || null,
      session: this.form.session,
      otHours: this.form.otHours || null
    }).subscribe({
      next: (res) => {
        if (res.success) this.previewFlow.set(res.data);
      },
      error: () => this.previewFlow.set(null)
    });
  }

  onDragOver(e: DragEvent): void {
    e.preventDefault();
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) this.uploadFiles(files);
  }

  onFileSelected(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.uploadFiles(input.files);
      input.value = '';
    }
  }

  private uploadFiles(files: FileList): void {
    this.uploading.set(true);
    let pending = files.length;
    for (let i = 0; i < files.length; i++) {
      this.approvalService.uploadAttachment(files[i]).subscribe({
        next: (res) => {
          pending--;
          if (pending <= 0) this.uploading.set(false);
          if (res.success) {
            this.form.attachments = [...this.form.attachments, res.data];
          }
        },
        error: () => {
          pending--;
          if (pending <= 0) this.uploading.set(false);
        }
      });
    }
  }

  removeAttachment(index: number): void {
    this.form.attachments = this.form.attachments.filter((_, idx) => idx !== index);
  }

  submitRequest(): void {
    if (!this.form.title.trim()) {
      this.modalError.set('Vui lòng nhập tiêu đề đơn.');
      return;
    }
    this.saving.set(true);
    this.modalError.set(null);
    this.approvalService.createRequest({
      ...this.form,
      leaveTypeCode: this.form.requestType === 'Leave' ? this.form.leaveTypeCode : null,
      leaveStartTime: this.form.requestType === 'Leave' && this.form.session === 'Hourly' ? this.form.leaveStartTime : null,
      leaveEndTime: this.form.requestType === 'Leave' && this.form.session === 'Hourly' ? this.form.leaveEndTime : null,
      totalAmount: this.form.totalAmount > 0 ? this.form.totalAmount : null
    }).subscribe({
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

  readonly selectedBatchIds = signal<number[]>([]);

  isBatchSelected(id: number): boolean {
    return this.selectedBatchIds().includes(id);
  }

  toggleBatchSelect(id: number): void {
    this.selectedBatchIds.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    );
  }

  handleBatchAction(action: 'Approve' | 'Reject'): void {
    const ids = this.selectedBatchIds();
    if (ids.length === 0) return;
    this.acting.set(true);
    this.approvalService.batchAction(ids, action, action === 'Approve' ? 'Duyệt hàng loạt' : 'Từ chối hàng loạt').subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success && res.data) {
          this.selectedBatchIds.set([]);
          this.toastService.show(
            'Hoàn tất xử lý hàng loạt',
            `Thành công: ${res.data.successCount}/${res.data.totalRequested} đơn.`,
            res.data.failedCount > 0 ? 'warning' : 'success'
          );
          this.loadCenter();
        }
      },
      error: () => this.acting.set(false)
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

  handleRemind(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.acting.set(true);
    this.drawerError.set(null);
    this.approvalService.remind(req.id).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.toastService.show('Đã nhắc người duyệt', res.message, 'success');
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.drawerError.set(err?.error?.message || 'Không thể gửi nhắc nhở.');
      }
    });
  }

  isOverdue(req: ApprovalRequestItem | null | undefined): boolean {
    if (!req || req.status !== 'Pending' || !req.submittedAt) return false;
    return Date.now() - new Date(req.submittedAt).getTime() > 24 * 60 * 60 * 1000;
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

  handleWithdraw(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.acting.set(true);
    this.drawerError.set(null);
    this.approvalService.withdraw(req.id, this.actionComment).subscribe({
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
          this.toastService.show('Đã hủy đơn', res.message, 'info');
          this.loadCenter();
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.drawerError.set(err?.error?.message || 'Không thể hủy đơn.');
      }
    });
  }

  openStepAction(mode: 'transfer' | 'add' | 'remove'): void {
    this.stepActionMode.set(mode);
    this.stepActionError.set(null);
    this.stepActionTargetEmployeeId = null;
    this.stepActionRemoveStepId = null;
    this.stepActionComment = '';
    if (mode !== 'remove' && this.approverCandidates().length === 0) {
      this.approvalService.getApproverCandidates().subscribe({
        next: (res) => {
          if (res.success && res.data) this.approverCandidates.set(res.data);
        },
        error: (err) => this.stepActionError.set(err?.error?.message || 'Không tải được danh sách người duyệt.')
      });
    }
  }

  closeStepAction(): void {
    this.stepActionMode.set(null);
    this.stepActionError.set(null);
  }

  submitStepAction(): void {
    const req = this.selectedRequest();
    const mode = this.stepActionMode();
    if (!req || !mode) return;
    if (mode !== 'remove' && !this.stepActionTargetEmployeeId) {
      this.stepActionError.set('Vui lòng chọn nhân viên.');
      return;
    }
    if (mode === 'remove' && !this.stepActionRemoveStepId) {
      this.stepActionError.set('Vui lòng chọn bước duyệt cần bỏ.');
      return;
    }

    this.stepActionLoading.set(true);
    this.stepActionError.set(null);
    const activeStep = req.steps.find((s) => s.status === 'Pending');
    const request$ = mode === 'transfer'
      ? this.approvalService.transferStep(req.id, this.stepActionTargetEmployeeId!, this.stepActionComment)
      : mode === 'add'
        ? this.approvalService.addApprover(req.id, this.stepActionTargetEmployeeId!, activeStep?.stepOrder, undefined, this.stepActionComment)
        : this.approvalService.removeApprover(req.id, this.stepActionRemoveStepId!, this.stepActionComment);

    request$.subscribe({
      next: (res) => {
        this.stepActionLoading.set(false);
        if (res.success) {
          this.selectedRequest.set(res.data);
          this.closeStepAction();
          this.toastService.show('Thành công', res.message, 'success');
          this.loadCenter();
        }
      },
      error: (err) => {
        this.stepActionLoading.set(false);
        this.stepActionError.set(err?.error?.message || 'Không thể cập nhật người duyệt.');
      }
    });
  }

  handleReturnStep(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.acting.set(true);
    this.drawerError.set(null);
    this.approvalService.returnStep(req.id, undefined, this.actionComment).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.selectedRequest.set(res.data);
          this.toastService.show('Đã trả lại bước trước', res.message, 'info');
          this.loadCenter();
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.drawerError.set(err?.error?.message || 'Không thể trả lại bước duyệt.');
      }
    });
  }

  openHandoverModal(): void {
    this.showHandoverModal.set(true);
    this.handoverError.set(null);
    this.handoverFromEmployeeId = null;
    this.handoverToEmployeeId = null;
    if (this.approverCandidates().length === 0) {
      this.approvalService.getApproverCandidates().subscribe({
        next: (res) => {
          if (res.success && res.data) this.approverCandidates.set(res.data);
        },
        error: (err) => this.handoverError.set(err?.error?.message || 'Không tải được danh sách nhân viên.')
      });
    }
  }

  submitHandover(): void {
    if (!this.handoverFromEmployeeId || !this.handoverToEmployeeId) {
      this.handoverError.set('Vui lòng chọn đủ nhân viên bàn giao và nhân viên nhận.');
      return;
    }
    if (this.handoverFromEmployeeId === this.handoverToEmployeeId) {
      this.handoverError.set('Người nhận bàn giao phải khác người bàn giao.');
      return;
    }
    this.handoverLoading.set(true);
    this.handoverError.set(null);
    this.approvalService.handoverApprovals(this.handoverFromEmployeeId, this.handoverToEmployeeId).subscribe({
      next: (res) => {
        this.handoverLoading.set(false);
        if (res.success && res.data) {
          this.showHandoverModal.set(false);
          this.toastService.show(
            'Đã bàn giao đơn',
            `Đã chuyển ${res.data.transferredSteps} bước duyệt thuộc ${res.data.affectedRequests} đơn.`,
            'success'
          );
          this.loadCenter();
        }
      },
      error: (err) => {
        this.handoverLoading.set(false);
        this.handoverError.set(err?.error?.message || 'Không thể bàn giao đơn.');
      }
    });
  }

  openMarkPaidModal(): void {
    this.markPaidProofUrl.set(null);
    this.markPaidNote = '';
    this.showMarkPaidModal.set(true);
  }

  onUncFileSelected(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.approvalService.uploadAttachment(file).subscribe((res) => {
      if (res.success) {
        this.markPaidProofUrl.set(res.data.fileUrl);
      }
    });
  }

  submitMarkPaid(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.acting.set(true);
    this.approvalService.markPaid(req.id, this.markPaidProofUrl() ?? undefined, this.markPaidNote).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.showMarkPaidModal.set(false);
          this.selectedRequest.set(res.data);
          this.toastService.show('Thành công', res.message, 'success');
          this.loadCenter();
        }
      },
      error: () => this.acting.set(false)
    });
  }

  resubmitSelected(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.openCreateDrawer(req.requestType);
    this.form.title = req.title;
    this.form.reason = req.reason ?? '';
    this.form.totalAmount = req.totalAmount ?? 0;
    this.form.attachments = [...(req.attachments ?? [])];
    try {
      const payload = JSON.parse(req.payloadJson) as Record<string, unknown>;
      if (payload['leaveTypeId']) this.form.leaveTypeId = Number(payload['leaveTypeId']);
      if (payload['startDate']) this.form.startDate = String(payload['startDate']);
      if (payload['endDate']) this.form.endDate = String(payload['endDate']);
      if (payload['session']) this.form.session = String(payload['session']);
      if (payload['totalDays']) this.form.totalDays = Number(payload['totalDays']);
      if (payload['workDate']) this.form.workDate = String(payload['workDate']);
      if (payload['startTime']) this.form.startTime = String(payload['startTime']);
      if (payload['endTime']) this.form.endTime = String(payload['endTime']);
      if (payload['otHours']) this.form.otHours = Number(payload['otHours']);
      if (payload['destination']) this.form.destination = String(payload['destination']);
      if (payload['vendorName']) this.form.vendorName = String(payload['vendorName']);
      if (payload['invoiceNumber']) this.form.invoiceNumber = String(payload['invoiceNumber']);
      if (payload['bankName']) this.form.bankName = String(payload['bankName']);
      if (payload['bankAccountNo']) this.form.bankAccountNo = String(payload['bankAccountNo']);
      if (payload['accountHolder']) this.form.accountHolder = String(payload['accountHolder']);
      if (Array.isArray(payload['items']) && payload['items'].length > 0) {
        this.form.items = payload['items'] as ExpenseLineItem[];
        this.recalculateExpenseTotal();
      }
    } catch { /* ignore malformed payload */ }
    this.refreshPreviewFlow();
  }

  exportSelectedPdf(): void {
    const req = this.selectedRequest();
    if (!req) return;
    this.approvalService.exportPdf(req.id).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PhieuPheDuyet_${req.requestCode}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  copyBankAccount(accountNo: string): void {
    navigator.clipboard?.writeText(accountNo);
    this.toastService.show('Đã sao chép', `Đã copy số tài khoản ${accountNo}`, 'info');
  }

  isImageFile(fileName: string, contentType?: string): boolean {
    if (contentType?.startsWith('image/')) return true;
    return /\.(jpg|jpeg|png|webp|gif)$/i.test(fileName);
  }

  openPreviewFile(fileUrl: string, title: string, contentType?: string): void {
    if (this.isImageFile(fileUrl, contentType) || this.isImageFile(title, contentType)) {
      this.lightboxTitle.set(title);
      this.lightboxUrl.set(fileUrl);
    } else {
      window.open(fileUrl, '_blank');
    }
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/);
    return parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  }

  categoryLabel(category: string): string {
    switch (category) {
      case 'Attendance': return 'Chấm công';
      case 'Finance': return 'Tài chính';
      case 'HR': return 'Nhân sự';
      case 'Admin': return 'Hành chính';
      default: return category;
    }
  }

  typeLabel(type: string): string {
    switch (type) {
      case 'Leave': case 'LEAVE': return 'Xin nghỉ phép';
      case 'OT': case 'OVERTIME': return 'Đăng ký tăng ca (OT)';
      case 'LateEarly': return 'Đi muộn / Về sớm';
      case 'AttendanceFix': case 'ATTENDANCE_EXPLANATION': return 'Giải trình chấm công';
      case 'WFH': return 'Làm việc từ xa (WFH)';
      case 'BusinessTrip': case 'BUSINESS_TRIP': return 'Đăng ký công tác';
      case 'Payment': return 'Đề nghị thanh toán';
      case 'Reimbursement': return 'Đề nghị hoàn ứng';
      case 'CashAdvance': return 'Đề nghị tạm ứng';
      case 'Recruitment': return 'Đề xuất tuyển dụng';
      case 'Resignation': return 'Đơn xin nghỉ việc';
      case 'ProfileUpdate': case 'EMPLOYEE_PROFILE_UPDATE': return 'Cập nhật hồ sơ cá nhân';
      case 'Purchase': return 'Đề xuất mua sắm';
      case 'General': return 'Phê duyệt chung';
      default: return type;
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'Pending': return 'Chờ duyệt';
      case 'Approved': return 'Đã duyệt';
      case 'Rejected': return 'Từ chối';
      case 'Withdrawn': return 'Đã thu hồi';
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
