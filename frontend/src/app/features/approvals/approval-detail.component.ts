import { ApprovalFlowComponent, ApprovalProgressComponent } from '../../shared/components/approval-flow/approval-flow.component';
import { CommonModule } from '@angular/common';
import { Component, computed, inject, Input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  MessageSquare,
  Paperclip,
  Wallet,
  XCircle,
  LucideAngularModule
} from 'lucide-angular';
import { Observable } from 'rxjs';
import { settlementOf } from './approvals.shared';
import { ApiResponse } from '../../core/models/auth.model';
import { ApprovalRequestItem, ExpenseLineItem } from '../../core/models/approval.model';
import { ApprovalService } from '../../core/services/approval.service';
import { AuthService } from '../../core/services/auth.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkAvatarComponent, LarkBadgeComponent, LarkEmptyStateComponent } from '../../shared/lark-ui';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import type { ApprovalsComponent } from './approvals.component';

interface LateEarlyPayload {
  subType: 'Late' | 'EarlyLeave';
  minutes: number;
  approvedMinutes?: number;
  actualTime?: string | null;
  actualMinutes?: number | null;
}

interface AttendanceFixPayload {
  workDate: string;
  checkInTime: string;
  checkOutTime: string;
  actualCheckIn?: string | null;
  actualCheckOut?: string | null;
  actualLateMinutes?: number;
  expectedStart?: string;
  graceMinutes?: number;
  approvedCheckIn?: string;
  approvedCheckOut?: string;
  approvedLateMinutes?: number;
  /** Tên trường ở các đơn cũ. */
  recordedCheckIn?: string;
  expectedCheckIn?: string;
  lateMinutes?: number;
}

/** Phê duyệt: nội dung đơn, tiến trình duyệt và các nút xử lý. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-approval-detail',
  standalone: true,
  imports: [
    ApprovalFlowComponent,
    ApprovalProgressComponent,
    LarkAvatarComponent,
    StatusTranslatePipe,
    CommonModule,
    FormsModule,
    LucideAngularModule,
    LarkBadgeComponent,
    LarkEmptyStateComponent
  ],
  host: { class: 'contents' },
  template: `
    <!-- 2. Right Column: Request Detail & Timeline -->
    <div class="flex flex-col min-h-0 bg-white" [ngClass]="host.detailOpen() ? 'max-lg:fixed max-lg:inset-0 max-lg:z-40' : 'max-lg:hidden'" data-testid="approval-detail">
      <button type="button" (click)="host.detailOpen.set(false)" class="lg:hidden shrink-0 h-[48px] px-3 border-b border-lark-border flex items-center gap-2 text-[14px] font-medium text-lark-text">
        <lucide-icon [img]="BackIcon" class="w-5 h-5"></lucide-icon>
        Danh sách đơn
      </button>
      <!-- Máy xoay ngang thì cuộn cả phần nút bấm, nếu không sẽ hết chỗ đọc nội dung. -->
      <div class="flex-1 min-h-0 flex flex-col [@media(max-height:500px)]:block [@media(max-height:500px)]:overflow-y-auto">
      @if (!host.selectedRequest()) {
        <div class="flex-1 flex items-center justify-center p-8">
          <lark-empty-state
            title="Chọn một đơn để xem chi tiết"
            description="Bấm vào thẻ đơn ở danh sách bên trái để xem nội dung, chứng từ và tiến trình phê duyệt."
          ></lark-empty-state>
        </div>
      } @else {
        <div class="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6">
          <!-- Detail Header -->
          <div class="pb-4 border-b border-lark-border flex flex-col 2xl:flex-row 2xl:items-start justify-between gap-3">
            <div>
              <div class="flex items-center gap-2 text-[12px] text-lark-muted font-medium">
                <span>#{{ host.selectedRequest()!.requestCode }}</span>
                <span>·</span>
                <span class="px-2 py-0.5 rounded bg-lark-canvas text-lark-subtext">{{ host.categoryLabel(host.selectedRequest()!.category) }}</span>
                <span>·</span>
                <span>{{ host.typeLabel(host.selectedRequest()!.requestType) }}</span>
              </div>
              <h2 class="text-[18px] font-semibold text-lark-text mt-1">{{ host.selectedRequest()!.title }}</h2>
              <div class="flex items-center gap-2.5 mt-2.5 text-[13px] text-lark-subtext flex-wrap">
                <lark-avatar [name]="host.selectedRequest()!.requesterName" [url]="host.selectedRequest()!.requesterAvatarUrl" [size]="24"></lark-avatar>
                <strong class="text-lark-text">{{ host.selectedRequest()!.requesterName }}</strong>
                <span>· {{ host.selectedRequest()!.departmentName }}</span>
                <span>· Gửi lúc {{ host.selectedRequest()!.submittedAt | date:'dd/MM/yyyy HH:mm' }}</span>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              @if (host.selectedRequest()!.totalAmount && host.selectedRequest()!.totalAmount! > 0) {
                <div class="2xl:text-right mr-2">
                  <div class="text-[12px] text-lark-muted">Tổng số tiền</div>
                  <div class="text-[18px] font-bold text-lark-primary tabular-nums">{{ host.selectedRequest()!.totalAmount | number:'1.0-0' }} ₫</div>
                </div>
              }
              @if (host.isOverdue(host.selectedRequest())) {
                <lark-badge variant="danger">Quá hạn</lark-badge>
              }
              <lark-badge [variant]="host.statusVariant(host.selectedRequest()!.status)">
                {{ host.statusLabel(host.selectedRequest()!.status) }}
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

          @if (revokeInfo(); as rv) {
            <div data-testid="revoke-info" class="p-3.5 rounded-[8px] border text-[13px] space-y-1" [ngClass]="rv.waiting ? 'border-lark-warning/50 bg-lark-warningBg/40' : 'border-lark-border bg-lark-canvas'">
              <div class="font-semibold text-lark-text">{{ rv.title }}</div>
              @if (rv.reason) { <div class="text-lark-subtext">Lý do xin hủy: {{ rv.reason }}</div> }
              @if (rv.note) { <div class="text-lark-subtext">Người xử lý ghi: {{ rv.note }}</div> }
              @if (rv.waiting && canProcessRevoke()) { <div class="text-lark-text">Đồng ý thì: {{ undoEffect() }}</div> }
            </div>
          }

          <app-approval-progress
            [wide]="true"
            data-testid="detail-progress"
            [steps]="host.selectedRequest()!.steps"
            [status]="host.selectedRequest()!.status"
            [submittedAt]="host.selectedRequest()!.submittedAt"
          ></app-approval-progress>

          @if (host.selectedRequest()!.advance; as adv) {
            <div data-testid="advance-panel" class="p-3.5 rounded-[8px] border border-lark-border bg-lark-surface text-[13px] flex flex-col sm:flex-row sm:items-center gap-3">
              <div class="flex-1 min-w-0 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-semibold text-lark-text">Quyết toán tạm ứng</span>
                  <lark-badge [variant]="host.advanceLabel(adv).variant">{{ host.advanceLabel(adv).text }}</lark-badge>
                </div>
                <div class="text-lark-subtext">
                  @if (adv.state === 'Open') {
                    {{ adv.dueDate ? 'Hạn hoàn ứng: ' + (adv.dueDate | date:'dd/MM/yyyy') : 'Chưa đặt hạn hoàn ứng' }}
                  } @else {
                    Thực chi {{ adv.spentAmount | number:'1.0-0' }} ₫ ·
                    {{ netText(adv.netAmount ?? 0) }} · Đơn {{ adv.settlementCode }}
                  }
                </div>
              </div>
              @if (adv.state === 'Open' && isMine()) {
                <button type="button" (click)="host.openSettlement(host.selectedRequest()!)" class="h-[34px] px-3.5 rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[13px] font-semibold shrink-0">Gửi đơn hoàn ứng</button>
              }
            </div>
          }

          @if (settlement(); as st) {
            <div data-testid="settlement-panel" class="rounded-[8px] border border-lark-border overflow-hidden text-[13px]">
              <div class="px-4 py-2.5 bg-lark-canvas border-b border-lark-border text-lark-subtext truncate">Hoàn ứng cho: <strong class="text-lark-text">{{ st.advanceTitle }}</strong> · {{ st.advanceRequestCode }}</div>
              <div class="grid grid-cols-3 divide-x divide-lark-border">
                <div class="px-4 py-3"><div class="text-[12px] text-lark-subtext">Đã tạm ứng</div><div class="mt-0.5 font-semibold tabular-nums">{{ st.advanceAmount | number:'1.0-0' }} ₫</div></div>
                <div class="px-4 py-3"><div class="text-[12px] text-lark-subtext">Thực chi</div><div class="mt-0.5 font-semibold tabular-nums">{{ (st.advanceAmount + st.netAmount) | number:'1.0-0' }} ₫</div></div>
                <div class="px-4 py-3">
                  <div class="text-[12px] text-lark-subtext">{{ st.netAmount < 0 ? 'Nhân viên trả lại' : st.netAmount > 0 ? 'Công ty chi thêm' : 'Chênh lệch' }}</div>
                  <div class="mt-0.5 font-semibold tabular-nums" [ngClass]="st.netAmount < 0 ? 'text-lark-warning' : 'text-lark-text'">{{ abs(st.netAmount) | number:'1.0-0' }} ₫</div>
                </div>
              </div>
            </div>
          }

          <!-- Payment Confirmed Banner -->
          @if (host.selectedRequest()!.paymentStatus === 'Paid') {
            <div class="p-3.5 rounded-[8px] bg-lark-successBg border border-lark-success/30 flex items-center justify-between gap-3">
              <div class="flex items-center gap-2 text-[13px] text-lark-success font-medium">
                <lucide-icon [img]="ApproveIcon" class="w-4 h-4 shrink-0"></lucide-icon>
                <span>{{ (settlement()?.netAmount ?? 0) < 0 ? 'Đã thu lại tiền tạm ứng thừa lúc' : 'Khoản chi đã được xác nhận thanh toán lúc' }} {{ host.selectedRequest()!.paidAt | date:'dd/MM/yyyy HH:mm' }}.</span>
              </div>
              @if (host.selectedRequest()!.paymentProofUrl) {
                <button
                  type="button"
                  (click)="openPreviewFile(host.selectedRequest()!.paymentProofUrl!, 'Ủy nhiệm chi')"
                  class="text-[13px] font-semibold text-lark-primary hover:underline shrink-0"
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
              <span class="col-span-2 text-lark-text">{{ host.selectedRequest()!.reason || '—' }}</span>
            </div>

            @if (host.selectedRequest()!.ccUsers && host.selectedRequest()!.ccUsers!.length > 0) {
              <div class="grid grid-cols-3 gap-3 pt-2 border-t border-lark-border/60">
                <span class="text-lark-subtext">Người theo dõi</span>
                <div class="col-span-2 flex flex-wrap gap-1.5">
                  @for (cc of host.selectedRequest()!.ccUsers!; track cc.userId) {
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-lark-border text-[12px] text-lark-text">
                      {{ cc.fullName }}
                      @if (cc.roleCode) {
                        <span class="text-[12px] text-lark-muted">({{ cc.roleCode | statusTranslate: 'ROLE' }})</span>
                      }
                    </span>
                  }
                </div>
              </div>
            }
          </div>

          <!-- Đơn sửa công: đối chiếu giờ thực tế, giờ xin sửa và giờ do người duyệt chốt -->
          @if (attendanceFix(); as fix) {
            <div class="rounded-[8px] border border-lark-border overflow-hidden text-[13px]">
              <table class="w-full text-left">
                <thead>
                  <tr class="bg-lark-canvas text-[12px] text-lark-subtext">
                    <th class="py-2 px-4 font-medium">Giờ công</th>
                    <th class="py-2 px-3 font-medium">Giờ vào</th>
                    <th class="py-2 px-3 font-medium">Giờ ra</th>
                    <th class="py-2 px-4 font-medium text-right">Đi muộn</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-lark-border tabular-nums">
                  <tr>
                    <td class="py-2 px-4 text-lark-subtext">Chấm công thực tế</td>
                    <td class="py-2 px-3">{{ fix.actualCheckIn || '—' }}</td>
                    <td class="py-2 px-3">{{ fix.actualCheckOut || '—' }}</td>
                    <td class="py-2 px-4 text-right">{{ fix.actualCheckIn ? lateText(fix.actualLateMinutes ?? 0) : '—' }}</td>
                  </tr>
                  <tr>
                    <td class="py-2 px-4 text-lark-subtext">Nhân viên xin sửa</td>
                    <td class="py-2 px-3 font-medium">{{ fix.checkInTime }}</td>
                    <td class="py-2 px-3 font-medium">{{ fix.checkOutTime }}</td>
                    <td class="py-2 px-4 text-right">{{ lateText(lateMinutesAt(fix.checkInTime)) }}</td>
                  </tr>
                  @if (fix.approvedCheckIn) {
                    <tr class="bg-lark-light/30">
                      <td class="py-2 px-4 font-medium text-lark-text">
                        {{ host.selectedRequest()!.status === 'Pending' ? 'Người duyệt trước chốt' : 'Được duyệt' }}
                      </td>
                      <td class="py-2 px-3 font-semibold text-lark-primary">{{ fix.approvedCheckIn }}</td>
                      <td class="py-2 px-3 font-semibold text-lark-primary">{{ fix.approvedCheckOut }}</td>
                      <td class="py-2 px-4 text-right">{{ lateText(fix.approvedLateMinutes ?? lateMinutesAt(fix.approvedCheckIn)) }}</td>
                    </tr>
                  }
                </tbody>
              </table>

              @if (canActOnSelected()) {
                <div class="p-4 border-t border-lark-border space-y-3">
                  <div class="font-semibold text-lark-text">Mức bạn duyệt</div>
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label class="block">
                      <span class="block text-[12px] text-lark-subtext mb-1">Giờ vào được duyệt</span>
                      <input type="time" [ngModel]="decision().checkIn" (ngModelChange)="setDecision({ checkIn: $event })" class="w-full px-3 border border-lark-border" />
                    </label>
                    <label class="block">
                      <span class="block text-[12px] text-lark-subtext mb-1">Giờ ra được duyệt</span>
                      <input type="time" [ngModel]="decision().checkOut" (ngModelChange)="setDecision({ checkOut: $event })" class="w-full px-3 border border-lark-border" />
                    </label>
                    @if (fix.actualCheckIn && (fix.actualLateMinutes ?? 0) > 0) {
                      <label class="block">
                        <span class="block text-[12px] text-lark-subtext mb-1">Số phút muộn được duyệt</span>
                        <input type="number" min="0" step="5" [ngModel]="forgivenMinutes()" (ngModelChange)="setForgivenMinutes($event)" class="w-full px-3 border border-lark-border" />
                      </label>
                    }
                  </div>
                  <div class="text-[12px] text-lark-subtext">
                    @if (decisionError()) {
                      <span class="text-lark-danger">{{ decisionError() }}</span>
                    } @else {
                      Kết quả nếu duyệt: <strong class="text-lark-text">{{ lateText(lateMinutesAt(decision().checkIn)) }}</strong>.
                      Bảng công chỉ thay đổi sau khi người duyệt cuối cùng đồng ý.
                    }
                  </div>
                </div>
              } @else if (host.selectedRequest()!.status === 'Pending') {
                <div class="px-4 py-2.5 border-t border-lark-border text-[12px] text-lark-subtext">
                  Đơn chưa được duyệt xong nên bảng công của ngày này vẫn giữ nguyên.
                </div>
              }
            </div>
          }

          <!-- Đơn đi muộn/về sớm: mức xin, giờ chấm công và mức người duyệt chốt -->
          @if (lateEarly(); as le) {
            <div data-testid="late-early" class="rounded-[8px] border border-lark-border overflow-hidden text-[13px]">
              <dl class="divide-y divide-lark-border">
                <div class="flex justify-between gap-3 px-4 py-2.5"><dt class="text-lark-subtext">Xin {{ le.noun }}</dt><dd class="font-medium tabular-nums">{{ le.minutes }} phút</dd></div>
                <div class="flex justify-between gap-3 px-4 py-2.5">
                  <dt class="text-lark-subtext">{{ le.subType === 'EarlyLeave' ? 'Giờ ra' : 'Giờ vào' }} thực tế lúc gửi đơn</dt>
                  <dd class="tabular-nums">{{ le.actualTime ? le.actualTime + ((le.actualMinutes ?? 0) > 0 ? ' · ' + le.noun + ' ' + le.actualMinutes + ' phút' : '') : 'Chưa chấm công' }}</dd>
                </div>
                @if (le.approvedMinutes || host.selectedRequest()!.status === 'Approved') {
                  <div class="flex justify-between gap-3 px-4 py-2.5 bg-lark-light/30"><dt class="font-medium text-lark-text">{{ host.selectedRequest()!.status === 'Pending' ? 'Người duyệt trước chốt' : 'Được duyệt' }}</dt><dd class="font-semibold text-lark-primary tabular-nums">{{ le.approvedMinutes ?? le.minutes }} phút</dd></div>
                }
              </dl>
              @if (canActOnSelected()) {
                <div class="p-4 border-t border-lark-border">
                  <label class="block max-w-[220px]">
                    <span class="block font-semibold text-lark-text mb-1">Số phút bạn duyệt</span>
                    <input type="number" min="1" max="480" step="5" [ngModel]="grantedMinutes()" (ngModelChange)="setGrantedMinutes($event)" class="w-full px-3 border border-lark-border" />
                  </label>
                  <div class="mt-2 text-[12px]" [ngClass]="decisionError() ? 'text-lark-danger' : 'text-lark-subtext'">
                    {{ decisionError() || 'Trong mức này ngày công được tính đủ, phần vượt vẫn ghi ' + le.noun + '. Bảng công chỉ thay đổi sau khi người duyệt cuối cùng đồng ý.' }}
                  </div>
                </div>
              } @else if (host.selectedRequest()!.status === 'Pending') {
                <div class="px-4 py-2.5 border-t border-lark-border text-[12px] text-lark-subtext">Đơn chưa được duyệt xong nên bảng công của ngày này vẫn giữ nguyên.</div>
              }
            </div>
          }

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
                Sao chép số tài khoản
              </button>
            </div>
          }

          <!-- Expense Breakdown Table (for Reimbursement / Purchase) -->
          @if (parsedExpenseItems().length > 0) {
            <div class="border border-lark-border rounded-[8px] overflow-hidden">
              <div class="px-4 py-2.5 bg-lark-canvas border-b border-lark-border text-[13px] font-semibold text-lark-text">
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
                        {{ (host.selectedRequest()!.totalAmount ?? 0) | number:'1.0-0' }} ₫
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          }

          <!-- Attachments Section -->
          @if ((host.selectedRequest()!.attachments?.length ?? 0) > 0) {
            <div class="space-y-2.5">
              <div class="text-[13px] font-semibold text-lark-text flex items-center gap-1.5">
                <lucide-icon [img]="PaperclipIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
                Tài liệu &amp; Chứng từ đính kèm ({{ host.selectedRequest()!.attachments!.length }})
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                @for (att of host.selectedRequest()!.attachments!; track att.fileUrl) {
                  <div class="p-3 rounded-[8px] border border-lark-border bg-lark-canvas/30 flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <lucide-icon [img]="FileTextIcon" class="w-4 h-4 text-lark-primary shrink-0"></lucide-icon>
                      <div class="min-w-0">
                        <div class="text-[13px] font-medium text-lark-text truncate">{{ att.fileName }}</div>
                        <div class="text-[12px] text-lark-muted">{{ host.formatFileSize(att.fileSize) }}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      (click)="openPreviewFile(att.fileUrl, att.fileName, att.contentType)"
                      class="h-[28px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-primary shrink-0"
                    >
                      {{ isImageFile(att.fileName, att.contentType) ? 'Xem ảnh' : 'Mở tệp' }}
                    </button>
                  </div>
                }
              </div>
            </div>
          }

          <div>
            <h3 class="text-[14px] font-semibold text-lark-text mb-4">Tiến trình phê duyệt</h3>
            <app-approval-flow
              [requesterName]="host.selectedRequest()!.requesterName"
              [submittedAt]="host.selectedRequest()!.submittedAt"
              [completedAt]="host.selectedRequest()!.completedAt"
              [status]="host.selectedRequest()!.status"
              [steps]="host.selectedRequest()!.steps"
            ></app-approval-flow>
          </div>
        </div>

        <!-- Sticky Action Footer -->
        @if (canActOnSelected() || canRemindSelected() || canWithdrawSelected() || canCancelSelected() || canProcessRevoke() || canResubmitSelected() || canMarkPaidSelected()) {
          <div class="p-4 border-t border-lark-border bg-lark-canvas/50 space-y-3 shrink-0">
            @if (host.drawerError()) {
              <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ host.drawerError() }}</div>
            }
            @if (canActOnSelected() || canWithdrawSelected() || canCancelSelected() || canProcessRevoke()) {
              <input
                type="text"
                [(ngModel)]="host.actionComment"
                [placeholder]="canActOnSelected() ? 'Ghi chú khi duyệt, hoặc lý do từ chối (ít nhất 5 ký tự)' : canProcessRevoke() ? 'Ghi chú cho người gửi (không bắt buộc)' : canCancelSelected() ? 'Lý do xin hủy (ít nhất 5 ký tự)' : 'Lý do (không bắt buộc)'"
                class="w-full px-3 bg-white border border-lark-border"
              />
            }
            <div class="flex flex-wrap items-center gap-3">
              @if (canActOnSelected()) {
                <button
                  type="button"
                  [disabled]="host.acting() || host.actionComment.trim().length < 5"
                  title="Nhập lý do từ chối tối thiểu 5 ký tự"
                  (click)="host.showRejectConfirm.set(true)"
                  class="flex-1 h-[38px] rounded-[6px] border border-lark-danger text-lark-danger hover:bg-lark-dangerBg/50 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <lucide-icon [img]="RejectIcon" class="w-4 h-4"></lucide-icon>
                  Từ chối
                </button>
                <button
                  type="button"
                  [disabled]="host.acting() || !!decisionError()"
                  (click)="handleApprove()"
                  class="flex-1 h-[38px] rounded-[6px] bg-[#00B42A] hover:opacity-90 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <lucide-icon [img]="ApproveIcon" class="w-4 h-4"></lucide-icon>
                  Phê duyệt
                </button>
              }
              @if (canActOnSelected()) {
                <div class="flex flex-wrap gap-2 w-full pt-1">
                  <button
                    type="button"
                    [disabled]="host.acting()"
                    (click)="openStepAction('transfer')"
                    class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext"
                  >
                    Chuyển người duyệt
                  </button>
                  <button
                    type="button"
                    [disabled]="host.acting()"
                    (click)="handleReturnStep()"
                    class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext"
                  >
                    Trả lại bước trước
                  </button>
                  <button
                    type="button"
                    [disabled]="host.acting()"
                    (click)="openStepAction('add')"
                    class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext"
                  >
                    Thêm người duyệt
                  </button>
                  <button
                    type="button"
                    [disabled]="host.acting()"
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
                  [disabled]="host.acting()"
                  (click)="handleWithdraw()"
                  class="flex-1 h-[38px] rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-lark-subtext text-[13px] font-semibold"
                >
                  Thu hồi đơn
                </button>
              }
              @if (canRemindSelected()) {
                <button
                  type="button"
                  [disabled]="host.acting()"
                  (click)="handleRemind()"
                  class="flex-1 h-[38px] rounded-[6px] border border-lark-primary/50 bg-white hover:bg-lark-light text-lark-primary text-[13px] font-semibold"
                >
                  Nhắc người duyệt
                </button>
              }
              @if (canProcessRevoke()) {
                <button
                  type="button"
                  [disabled]="host.acting()"
                  (click)="handleProcessRevoke(false)"
                  class="flex-1 h-[38px] rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-lark-text text-[13px] font-semibold"
                >
                  Giữ nguyên đơn
                </button>
                <button
                  type="button"
                  [disabled]="host.acting()"
                  (click)="handleProcessRevoke(true)"
                  class="flex-1 h-[38px] rounded-[6px] bg-lark-danger hover:opacity-90 text-white text-[13px] font-semibold"
                >
                  Đồng ý hủy
                </button>
              }
              @if (canCancelSelected()) {
                <button
                  type="button"
                  title="Nhập lý do xin hủy, ít nhất 5 ký tự"
                  [disabled]="host.acting() || host.actionComment.trim().length < 5"
                  (click)="handleCancel()"
                  class="flex-1 h-[38px] rounded-[6px] border border-lark-danger/50 bg-white hover:bg-lark-dangerBg/40 text-lark-danger text-[13px] font-semibold disabled:opacity-50"
                >
                  Xin hủy đơn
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
                  {{ (settlement()?.netAmount ?? 0) < 0 ? 'Xác nhận đã thu lại tiền' : 'Xác nhận đã chi tiền' }}
                </button>
              }
            </div>
          </div>
        }
      }
      </div>
    </div>
  `
})
export class ApprovalDetailComponent {
  @Input({ required: true }) host!: ApprovalsComponent;

  private readonly approvalService = inject(ApprovalService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly chatSignalRService = inject(ChatSignalRService);
  private readonly toastService = inject(ToastService);
  readonly BackIcon = ArrowLeft;
  readonly ApproveIcon = CheckCircle2;
  readonly RejectIcon = XCircle;
  readonly PaperclipIcon = Paperclip;
  readonly FileTextIcon = FileText;
  readonly BanknoteIcon = Banknote;
  readonly CopyIcon = Copy;
  readonly WalletIcon = Wallet;
  readonly DownloadIcon = Download;
  readonly MessageSquareIcon = MessageSquare;

  messageRequester(): void {
    const req = this.host.selectedRequest();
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

  readonly canActOnSelected = computed(() => {
    const req = this.host.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || req.status !== 'Pending' || !myEmpId) return false;
    if (req.requesterId === myEmpId) return false;
    return req.steps.some((s) => s.status === 'Pending' && (s.approverId === myEmpId || this.authService.userRole() === 'SuperAdmin'));
  });

  readonly canWithdrawSelected = computed(() => {
    const req = this.host.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId) return false;
    return req.requesterId === myEmpId && req.status === 'Pending';
  });

  readonly canRemindSelected = computed(() => {
    const req = this.host.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId || req.status !== 'Pending') return false;
    return req.requesterId === myEmpId || this.authService.userRole() === 'SuperAdmin';
  });

  readonly canCancelSelected = computed(() => {
    const req = this.host.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId) return false;
    return req.requesterId === myEmpId && req.status === 'Approved' && req.revokeStatus !== 'PendingRevoke'
      && req.paymentStatus !== 'Paid' && !['ProfileUpdate', 'EMPLOYEE_PROFILE_UPDATE'].includes(req.requestType);
  });

  readonly canProcessRevoke = computed(() => {
    const id = this.host.selectedRequest()?.id;
    return this.host.selectedRequest()?.revokeStatus === 'PendingRevoke'
      && !!this.host.center()?.pendingRevokes?.some((r) => r.id === id);
  });

  readonly revokeInfo = computed(() => {
    const req = this.host.selectedRequest();
    if (!req?.revokeStatus || req.revokeStatus === 'None') return null;
    const waiting = req.revokeStatus === 'PendingRevoke';
    return {
      waiting,
      title: waiting
        ? this.canProcessRevoke() ? `${req.requesterName} xin hủy đơn này` : 'Đang chờ người duyệt đồng ý hủy đơn'
        : req.revokeStatus === 'Revoked' ? 'Đơn đã được hủy theo yêu cầu' : 'Yêu cầu hủy không được đồng ý, đơn vẫn có hiệu lực',
      reason: req.revokeReason,
      note: req.revokeProcessorNote
    };
  });

  undoEffect(): string {
    switch (this.host.selectedRequest()?.requestType.toUpperCase()) {
      case 'LEAVE': return 'ngày phép được hoàn lại và bỏ các ngày nghỉ trên bảng công.';
      case 'WFH':
      case 'BUSINESSTRIP':
      case 'BUSINESS_TRIP': return 'bỏ các ngày công do đơn tạo ra; ngày nào có chấm công thì tính lại theo giờ đã chấm.';
      case 'OT':
      case 'OVERTIME': return 'giờ làm thêm hoặc ngày nghỉ bù từ đơn này bị trừ lại.';
      case 'ATTENDANCEFIX':
      case 'ATTENDANCE_EXPLANATION': return 'bảng công trở về giờ chấm ban đầu.';
      case 'LATEEARLY': return 'ngày công tính lại đi muộn hoặc về sớm theo giờ đã chấm.';
      case 'REIMBURSEMENT': return this.settlement() ? 'khoản tạm ứng trở về trạng thái chưa hoàn ứng.' : 'khoản này không còn chờ chi tiền.';
      case 'RESIGNATION': return 'nhân viên tiếp tục làm việc, bỏ ngày nghỉ việc và các việc bàn giao chưa xong.';
      default: return this.host.selectedRequest()?.category === 'Finance' ? 'khoản này không còn chờ chi tiền.' : 'đơn không còn hiệu lực.';
    }
  }

  readonly canResubmitSelected = computed(() => {
    const req = this.host.selectedRequest();
    const myEmpId = this.authService.currentUser()?.employeeId;
    if (!req || !myEmpId) return false;
    return req.requesterId === myEmpId && req.status === 'Rejected';
  });

  readonly canMarkPaidSelected = computed(() => {
    const req = this.host.selectedRequest();
    if (!req || !this.host.isFinancePayer()) return false;
    return req.category === 'Finance' && req.status === 'Approved' && req.paymentStatus === 'Unpaid' && req.revokeStatus !== 'PendingRevoke';
  });

  readonly abs = Math.abs;
  readonly settlement = computed(() => settlementOf(this.host.selectedRequest()));
  readonly isMine = computed(() => this.host.selectedRequest()?.requesterId === this.authService.currentUser()?.employeeId);

  netText(net: number): string {
    const money = `${Math.abs(net).toLocaleString('vi-VN')} ₫`;
    return net < 0 ? `trả lại ${money}` : net > 0 ? `chi thêm ${money}` : 'không chênh lệch';
  }

  readonly lateEarly = computed(() => {
    const req = this.host.selectedRequest();
    if (req?.requestType !== 'LateEarly') return null;
    const payload = JSON.parse(req.payloadJson) as LateEarlyPayload;
    return { ...payload, noun: payload.subType === 'EarlyLeave' ? 'về sớm' : 'đi muộn' };
  });

  private readonly editedMinutes = signal<{ requestId: number; minutes: number | null } | null>(null);
  readonly grantedMinutes = computed(() => {
    const edited = this.editedMinutes();
    if (edited && edited.requestId === this.host.selectedRequest()?.id) return edited.minutes;
    return this.lateEarly()?.approvedMinutes ?? this.lateEarly()?.minutes ?? null;
  });

  setGrantedMinutes(minutes: number | null): void {
    this.editedMinutes.set({ requestId: this.host.selectedRequest()?.id ?? 0, minutes });
  }

  /** Dữ liệu đơn sửa công; null với các loại đơn khác. */
  readonly attendanceFix = computed<AttendanceFixPayload | null>(() => {
    const req = this.host.selectedRequest();
    if (!req || !['AttendanceFix', 'ATTENDANCE_EXPLANATION'].includes(req.requestType)) return null;
    try {
      const payload = JSON.parse(req.payloadJson) as AttendanceFixPayload;
      if (!payload.checkInTime || !payload.checkOutTime) return null;
      return {
        ...payload,
        actualCheckIn: payload.actualCheckIn ?? payload.recordedCheckIn,
        actualLateMinutes: payload.actualLateMinutes ?? payload.lateMinutes,
        expectedStart: payload.expectedStart ?? payload.expectedCheckIn
      };
    } catch {
      return null;
    }
  });

  private readonly editedDecision = signal<{ requestId: number; checkIn: string; checkOut: string } | null>(null);

  /** Giờ người duyệt đang chọn; mặc định là mức đã chốt trước đó, chưa có thì theo giờ nhân viên xin. */
  readonly decision = computed(() => {
    const edited = this.editedDecision();
    const req = this.host.selectedRequest();
    if (edited && edited.requestId === req?.id) return edited;
    const fix = this.attendanceFix();
    return {
      requestId: req?.id ?? 0,
      checkIn: fix?.approvedCheckIn ?? fix?.checkInTime ?? '',
      checkOut: fix?.approvedCheckOut ?? fix?.checkOutTime ?? ''
    };
  });

  readonly decisionError = computed(() => {
    if (this.lateEarly()) {
      const minutes = this.grantedMinutes();
      return minutes && Number.isInteger(minutes) && minutes >= 1 && minutes <= 480 ? '' : 'Số phút được duyệt phải là số nguyên từ 1 đến 480.';
    }
    if (!this.attendanceFix()) return '';
    const { checkIn, checkOut } = this.decision();
    if (!checkIn || !checkOut) return 'Vui lòng nhập đủ giờ vào và giờ ra được duyệt.';
    return checkOut <= checkIn ? 'Giờ ra được duyệt phải lớn hơn giờ vào được duyệt.' : '';
  });

  readonly forgivenMinutes = computed(() => {
    const actual = this.attendanceFix()?.actualCheckIn;
    const checkIn = this.decision().checkIn;
    return actual && checkIn ? Math.max(0, this.toMinutes(actual) - this.toMinutes(checkIn)) : 0;
  });

  setDecision(change: { checkIn?: string; checkOut?: string }): void {
    this.editedDecision.set({ ...this.decision(), ...change });
  }

  setForgivenMinutes(value: number | null): void {
    const actual = this.attendanceFix()?.actualCheckIn;
    if (!actual) return;
    const minutes = Math.min(this.toMinutes(actual), Math.max(0, Math.round(Number(value) || 0)));
    const start = this.toMinutes(actual) - minutes;
    this.setDecision({ checkIn: `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}` });
  }

  /** Số phút tính muộn nếu vào lúc `clock`; null khi đơn cũ không lưu giờ vào ca. */
  lateMinutesAt(clock: string): number | null {
    const fix = this.attendanceFix();
    if (!fix?.expectedStart || !clock) return null;
    const late = this.toMinutes(clock) - this.toMinutes(fix.expectedStart);
    return late > (fix.graceMinutes ?? 0) ? late : 0;
  }

  lateText(minutes: number | null): string {
    if (minutes === null) return '—';
    return minutes > 0 ? `Muộn ${minutes} phút` : 'Không muộn';
  }

  private toMinutes(clock: string): number {
    const [hours, minutes] = clock.split(':').map(Number);
    return hours * 60 + minutes;
  }

  readonly parsedPayloadEntries = computed(() => {
    const req = this.host.selectedRequest();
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
      otHours: 'Số giờ làm thêm',
      subType: 'Phân loại',
      checkInTime: 'Giờ vào',
      checkOutTime: 'Giờ ra',
      minutes: 'Số phút',
      destination: 'Địa điểm công tác',
      vendorName: 'Nhà cung cấp',
      invoiceNumber: 'Số hóa đơn',
      dueDate: 'Hạn thanh toán',
      expectedDate: 'Ngày dự kiến',
      unsettledAdvanceAmount: 'Tạm ứng trước chưa hoàn',
      positionTitle: 'Vị trí tuyển dụng',
      headcount: 'Số lượng',
      expectedOnboardDate: 'Ngày dự kiến nhận việc',
      lastWorkingDate: 'Ngày làm việc cuối',
      handoverNote: 'Bàn giao công việc',
      changes: 'Thay đổi hồ sơ',
      details: 'Chi tiết'
    };
    try {
      const obj = JSON.parse(req.payloadJson) as Record<string, unknown>;
      const baseEntries = Object.entries(obj)
        .filter(([k, val]) => labelMap[k] !== undefined && val !== '' && val !== null)
        .filter(([k]) => !this.attendanceFix() || (k !== 'checkInTime' && k !== 'checkOutTime'))
        .filter(([k]) => k !== 'minutes' || !this.lateEarly())
        .map(([k, val]) => {
          if (k === 'changes' && Array.isArray(val)) {
            const text = (val as { label?: string; oldValue?: string | null; newValue?: string | null }[])
              .map((c) => `${c.label ?? ''}: ${c.oldValue ?? '—'} → ${c.newValue ?? '—'}`)
              .join('; ');
            return { label: labelMap[k], value: text };
          }
          if (k === 'unsettledAdvanceAmount') return { label: labelMap[k], value: `${Number(val).toLocaleString('vi-VN')} ₫` };
          if (k === 'expectedDate' && req.requestType === 'CashAdvance') return { label: 'Hạn hoàn ứng', value: this.displayValue(val) };
          return { label: labelMap[k], value: this.displayValue(val) };
        });
      const extraFields = obj['extraFields'];
      const extraLabels = (obj['extraFieldLabels'] ?? {}) as Record<string, string>;
      const extraEntries = extraFields && typeof extraFields === 'object'
        ? Object.entries(extraFields as Record<string, unknown>)
            .filter(([, val]) => val !== '' && val !== null && val !== undefined)
            .map(([k, val]) => ({ label: extraLabels[k] || k, value: this.displayValue(val) }))
        : [];
      return [...baseEntries, ...extraEntries];
    } catch {
      return [];
    }
  });

  private displayValue(value: unknown): string {
    const text = String(value);
    const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (date) return `${date[3]}/${date[2]}/${date[1]}`;
    return ({ FullDay: 'Cả ngày', Morning: 'Buổi sáng', Afternoon: 'Buổi chiều', Hourly: 'Theo giờ', Late: 'Đi muộn', EarlyLeave: 'Về sớm', true: 'Có', false: 'Không' } as Record<string, string>)[text] ?? text;
  }

  readonly parsedExpenseItems = computed<ExpenseLineItem[]>(() => {
    const req = this.host.selectedRequest();
    if (!req) return [];
    try {
      const items = (JSON.parse(req.payloadJson) as { items?: Record<string, unknown>[] }).items;
      // Máy chủ lưu tên trường viết hoa chữ đầu, dữ liệu mẫu viết thường.
      return (Array.isArray(items) ? items : []).map((i) => ({
        description: String(i['description'] ?? i['Description'] ?? ''),
        quantity: Number(i['quantity'] ?? i['Quantity'] ?? 1),
        unitPrice: Number(i['unitPrice'] ?? i['UnitPrice'] ?? 0),
        amount: Number(i['amount'] ?? i['Amount'] ?? 0)
      }));
    } catch {
      return [];
    }
  });

  readonly parsedBankInfo = computed<{ bankName?: string; bankAccountNo: string; accountHolder?: string } | null>(() => {
    const req = this.host.selectedRequest();
    if (!req) return null;
    try {
      const obj = JSON.parse(req.payloadJson) as { bankName?: string; bankAccountNo?: string; accountHolder?: string };
      if (!obj.bankAccountNo) return null;
      return { bankName: obj.bankName, bankAccountNo: obj.bankAccountNo, accountHolder: obj.accountHolder };
    } catch {
      return null;
    }
  });

  handleApprove(): void {
    const req = this.host.selectedRequest();
    if (!req) return;
    this.host.acting.set(true);
    this.host.drawerError.set(null);
    const { checkIn, checkOut } = this.decision();
    const approved = this.attendanceFix() ? { approvedCheckIn: checkIn, approvedCheckOut: checkOut }
      : this.lateEarly() ? { approvedMinutes: this.grantedMinutes() ?? undefined } : undefined;
    this.approvalService.approve(req.id, this.host.actionComment, approved).subscribe({
      next: (res) => {
        this.host.acting.set(false);
        if (res.success) {
          this.editedDecision.set(null);
          this.host.selectedRequest.set(res.data);
          this.toastService.show('Đã phê duyệt', res.message, 'success');
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.host.acting.set(false);
        this.host.drawerError.set(err?.error?.message || 'Không thể phê duyệt.');
      }
    });
  }

  handleRemind(): void {
    const req = this.host.selectedRequest();
    if (!req) return;
    this.host.acting.set(true);
    this.host.drawerError.set(null);
    this.approvalService.remind(req.id).subscribe({
      next: (res) => {
        this.host.acting.set(false);
        if (res.success) {
          this.toastService.show('Đã nhắc người duyệt', res.message, 'success');
        }
      },
      error: (err) => {
        this.host.acting.set(false);
        this.host.drawerError.set(err?.error?.message || 'Không thể gửi nhắc nhở.');
      }
    });
  }

  handleWithdraw(): void {
    const req = this.host.selectedRequest();
    if (!req) return;
    this.host.acting.set(true);
    this.host.drawerError.set(null);
    this.approvalService.withdraw(req.id, this.host.actionComment).subscribe({
      next: (res) => {
        this.host.acting.set(false);
        if (res.success) {
          this.host.selectedRequest.set(res.data);
          this.toastService.show('Đã thu hồi đơn', res.message, 'info');
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.host.acting.set(false);
        this.host.drawerError.set(err?.error?.message || 'Không thể thu hồi đơn.');
      }
    });
  }

  handleCancel(): void {
    const req = this.host.selectedRequest();
    if (req) this.finishRevoke(this.approvalService.requestRevoke(req.id, this.host.actionComment.trim()), 'Đã gửi yêu cầu hủy');
  }

  handleProcessRevoke(approved: boolean): void {
    const req = this.host.selectedRequest();
    if (req) this.finishRevoke(
      this.approvalService.processRevoke(req.id, approved, this.host.actionComment.trim() || undefined),
      approved ? 'Đã hủy đơn' : 'Đã giữ nguyên đơn');
  }

  private finishRevoke(call: Observable<ApiResponse<ApprovalRequestItem>>, title: string): void {
    this.host.acting.set(true);
    this.host.drawerError.set(null);
    call.subscribe({
      next: (res) => {
        this.host.acting.set(false);
        if (!res.success) return;
        this.host.actionComment = '';
        this.host.selectedRequest.set(res.data);
        this.toastService.show(title, res.message, 'success');
        this.host.loadCenter();
      },
      error: (err) => {
        this.host.acting.set(false);
        this.host.drawerError.set(err?.error?.message || 'Không thể xử lý yêu cầu hủy đơn.');
      }
    });
  }

  openStepAction(mode: 'transfer' | 'add' | 'remove'): void {
    this.host.stepActionMode.set(mode);
    this.host.stepActionError.set(null);
    this.host.stepActionTargetEmployeeId = null;
    this.host.stepActionRemoveStepId = null;
    this.host.stepActionComment = '';
    if (mode !== 'remove' && this.host.approverCandidates().length === 0) {
      this.approvalService.getApproverCandidates().subscribe({
        next: (res) => {
          if (res.success && res.data) this.host.approverCandidates.set(res.data);
        },
        error: (err) => this.host.stepActionError.set(err?.error?.message || 'Không tải được danh sách người duyệt.')
      });
    }
  }

  handleReturnStep(): void {
    const req = this.host.selectedRequest();
    if (!req) return;
    this.host.acting.set(true);
    this.host.drawerError.set(null);
    this.approvalService.returnStep(req.id, undefined, this.host.actionComment).subscribe({
      next: (res) => {
        this.host.acting.set(false);
        if (res.success) {
          this.host.selectedRequest.set(res.data);
          this.toastService.show('Đã trả lại bước trước', res.message, 'info');
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.host.acting.set(false);
        this.host.drawerError.set(err?.error?.message || 'Không thể trả lại bước duyệt.');
      }
    });
  }

  openMarkPaidModal(): void {
    this.host.markPaidProofUrl.set(null);
    this.host.markPaidNote = '';
    this.host.showMarkPaidModal.set(true);
  }

  resubmitSelected(): void {
    const req = this.host.selectedRequest();
    if (!req) return;
    this.host.openCreateDrawer(req.requestType);
    this.host.form.title = req.title;
    this.host.form.reason = req.reason ?? '';
    this.host.form.totalAmount = req.totalAmount ?? 0;
    this.host.form.attachments = [...(req.attachments ?? [])];
    try {
      const payload = JSON.parse(req.payloadJson) as Record<string, unknown>;
      if (payload['leaveTypeId']) this.host.form.leaveTypeId = Number(payload['leaveTypeId']);
      if (payload['startDate']) this.host.form.startDate = String(payload['startDate']);
      if (payload['endDate']) this.host.form.endDate = String(payload['endDate']);
      if (payload['session']) this.host.form.session = String(payload['session']);
      if (payload['totalDays']) this.host.form.totalDays = Number(payload['totalDays']);
      if (payload['workDate']) this.host.form.workDate = String(payload['workDate']);
      if (payload['startTime']) this.host.form.startTime = String(payload['startTime']);
      if (payload['endTime']) this.host.form.endTime = String(payload['endTime']);
      if (payload['checkInTime']) this.host.form.startTime = String(payload['checkInTime']);
      if (payload['checkOutTime']) this.host.form.endTime = String(payload['checkOutTime']);
      if (payload['otHours']) this.host.form.otHours = Number(payload['otHours']);
      if (payload['subType']) this.host.form.subType = String(payload['subType']);
      if (payload['minutes']) this.host.form.minutes = Number(payload['minutes']);
      if (this.host.myOpenAdvances().some((a) => a.id === payload['advanceRequestId'])) this.host.form.advanceRequestId = Number(payload['advanceRequestId']);
      if (payload['expectedDate'] && String(payload['expectedDate']) >= this.host.form.expectedDate) this.host.form.expectedDate = String(payload['expectedDate']);
      if (payload['destination']) this.host.form.destination = String(payload['destination']);
      if (payload['vendorName']) this.host.form.vendorName = String(payload['vendorName']);
      if (payload['invoiceNumber']) this.host.form.invoiceNumber = String(payload['invoiceNumber']);
      if (payload['bankName']) this.host.form.bankName = String(payload['bankName']);
      if (payload['bankAccountNo']) this.host.form.bankAccountNo = String(payload['bankAccountNo']);
      if (payload['accountHolder']) this.host.form.accountHolder = String(payload['accountHolder']);
      const items = this.parsedExpenseItems();
      if (items.length > 0) {
        this.host.form.items = items;
        this.host.recalculateExpenseTotal();
      }
    } catch { /* ignore malformed payload */ }
    this.host.refreshPreviewFlow();
  }

  exportSelectedPdf(): void {
    const req = this.host.selectedRequest();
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
    this.toastService.show('Đã sao chép', `Đã sao chép số tài khoản ${accountNo}`, 'info');
  }

  isImageFile(fileName: string, contentType?: string): boolean {
    if (contentType?.startsWith('image/')) return true;
    return /\.(jpg|jpeg|png|webp|gif)$/i.test(fileName);
  }

  openPreviewFile(fileUrl: string, title: string, contentType?: string): void {
    if (this.isImageFile(fileUrl, contentType) || this.isImageFile(title, contentType)) {
      this.host.lightboxTitle.set(title);
      this.host.lightboxUrl.set(fileUrl);
    } else {
      window.open(fileUrl, '_blank');
    }
  }
}
