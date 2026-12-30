import { PeopleSelectComponent } from '../../shared/components/people-select/people-select.component';
import { ApprovalFlowComponent } from '../../shared/components/approval-flow/approval-flow.component';
import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  Banknote,
  Briefcase,
  CalendarPlus,
  Clock,
  CreditCard,
  FileCheck2,
  GitBranch,
  Home,
  Info,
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
  X,
  LucideAngularModule
} from 'lucide-angular';
import { ApprovalService } from '../../core/services/approval.service';
import { ApprovalFormFieldRule } from '../../core/services/admin-settings.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent, LarkDrawerComponent, LarkModalComponent } from '../../shared/lark-ui';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { ApprovalRequestItem, ExpenseLineItem } from '../../core/models/approval.model';
import type { ApprovalsComponent } from './approvals.component';
import { ApprovalTemplate, REQUEST_TYPE_LABELS } from './approvals.shared';

/** Phê duyệt: chọn mẫu đơn và biểu mẫu tạo đơn. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-approval-create',
  standalone: true,
  imports: [
    ApprovalFlowComponent,
    PeopleSelectComponent,
    StatusTranslatePipe,
    CommonModule,
    FormsModule,
    TranslateModule,
    LucideAngularModule,
    LarkButtonComponent,
    LarkDrawerComponent,
    LarkModalComponent
  ],
  host: { class: 'contents' },
  template: `
    <!-- Template Gallery Modal -->
    <lark-modal
      [open]="host.showTemplateGallery()"
      title="Chọn mẫu đơn phê duyệt"
      (closed)="host.showTemplateGallery.set(false)"
    >
      <div class="space-y-4">
        <div class="lark-search-box flex items-center gap-2 h-[36px] px-3 border border-lark-border bg-white rounded-[6px] focus-within:border-lark-primary transition-colors">
          <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted shrink-0"></lucide-icon>
          <input
            type="text"
            [(ngModel)]="host.templateSearch"
            placeholder="Tìm nhanh mẫu đơn (Nghỉ phép, Hoàn ứng, Thanh toán, Mua sắm...)"
            class="lark-search-input flex-1 min-w-0 !h-full !border-0 !bg-transparent !p-0 text-[13px] text-lark-text placeholder:text-lark-muted focus:outline-none"
          />
          @if (host.templateSearch) {
            <button
              type="button"
              (click)="host.templateSearch = ''"
              class="text-lark-muted hover:text-lark-text shrink-0 p-0.5 rounded"
              aria-label="Xóa tìm kiếm"
            >
              <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
            </button>
          }
        </div>

        <div class="max-h-[60vh] overflow-y-auto space-y-5 pr-1">
          @for (group of filteredTemplateGroups(); track group.category) {
            <div>
              <div class="text-[12px] font-semibold uppercase tracking-wider text-lark-muted mb-2.5">{{ group.label }}</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                @for (tpl of group.items; track tpl.type) {
                  <button
                    type="button"
                    (click)="host.openCreateDrawer(tpl.type)"
                    class="p-3 rounded-[8px] border border-lark-border hover:border-lark-primary hover:bg-lark-infoBg/30 text-left flex items-start gap-3 transition-colors"
                  >
                    <span class="w-9 h-9 rounded-[8px] flex items-center justify-center shrink-0" [ngClass]="tpl.iconBg">
                      <lucide-icon [img]="tpl.icon" class="w-4.5 h-4.5" [ngClass]="tpl.iconColor"></lucide-icon>
                    </span>
                    <div class="min-w-0">
                      <div class="text-[13px] font-semibold text-lark-text">{{ tpl.title }}</div>
                      <div class="text-[12px] text-lark-subtext mt-0.5 line-clamp-1">{{ tpl.desc }}</div>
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
      [open]="host.showCreateDrawer()"
      [title]="(host.form.modifyOfRequestId ? 'Sửa đơn đã duyệt: ' : host.form.resubmitRequestId ? 'Sửa và gửi lại: ' : 'Tạo đơn: ') + host.typeLabel(host.form.requestType)"
      [subtitle]="host.form.modifyOfRequestId ? 'Đơn sửa được duyệt lại từ đầu; duyệt xong sẽ thay đơn cũ. Mỗi đơn chỉ sửa được một lần.' : 'Điền thông tin chi tiết để gửi phê duyệt'"
      [size]="isWideDrawer() ? '640px' : '520px'"
      (closed)="host.showCreateDrawer.set(false)"
    >
      <div class="space-y-4 text-[13px]">

        @if (host.form.requestType === 'Leave' && annualBalance()) {
          <div class="p-3 rounded-[6px] bg-lark-infoBg text-lark-primary flex items-center gap-2 text-[13px]">
            <lucide-icon [img]="InfoIcon" class="w-4 h-4 shrink-0"></lucide-icon>
            <span>Số phép năm còn lại của bạn: <strong>{{ annualBalance()!.remainingDays }} ngày</strong></span>
          </div>
        }

        <div>
          <label class="block font-medium mb-1">Tiêu đề đơn *</label>
          <input [(ngModel)]="host.form.title" placeholder="VD: Đề nghị thanh toán / Xin nghỉ phép..." class="w-full px-3 border border-lark-border" />
        </div>

        <!-- Leave -->
        @if (host.form.requestType === 'Leave') {
          <div class="space-y-3">
            @if (host.attendanceLeaveContext(); as ctx) {
              @if (ctx.blockReason || ctx.allowedSessions.length === 0) {
                <div class="p-3 rounded-[6px] bg-red-50 border border-red-200 text-red-700 text-[13px] font-medium">
                  {{ ctx.blockReason || ('SMART_LEAVE.FULL_ATTENDANCE_BANNER' | translate) }}
                </div>
              } @else if (ctx.hasCheckedIn && !ctx.hasCheckedOut && !ctx.allowedSessions.includes('FullDay')) {
                <div class="p-3 rounded-[6px] bg-[#EBF2FF] border border-lark-primary/30 text-lark-primary text-[13px]">
                  {{ 'SMART_LEAVE.CHECKED_IN_MORNING_BANNER' | translate:{ date: formatShortDate(host.form.startDate) } }}
                </div>
              }
            }

            <div class="grid grid-cols-2 gap-3">
              <div class="col-span-2">
                <label class="block font-medium mb-1">Loại phép *</label>
                <select
                  [(ngModel)]="host.form.leaveTypeCode"
                  (ngModelChange)="onAvailableLeaveTypeChange($event)"
                  [disabled]="!!host.form.modifyOfRequestId"
                  class="w-full px-3 border border-lark-border bg-white rounded-[6px] h-[36px]"
                >
                  @for (lt of host.availableLeaveTypes(); track lt.code) {
                    <option
                      [value]="lt.code"
                      [disabled]="host.isLeaveTypeDisabledByAttendance(lt)"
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
                      @if (host.isLeaveTypeDisabledByAttendance(lt)) {
                        — {{ 'SMART_LEAVE.FULL_DAY_ONLY_HINT' | translate }}
                      }
                    </option>
                  }
                </select>
                @if (selectedAvailableLeaveType(); as slt) {
                  <div class="flex flex-wrap items-center gap-1.5 mt-1.5 text-[12px]">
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
                <input type="date" [(ngModel)]="host.form.startDate" (change)="onLeaveStartDateChanged()" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Đến ngày *</label>
                <input
                  type="date"
                  [(ngModel)]="host.form.endDate"
                  [min]="host.form.startDate"
                  [disabled]="host.form.session === 'Morning' || host.form.session === 'Afternoon' || host.form.session === 'Hourly'"
                  (change)="host.recalculateLeaveDays()"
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
                        class="px-3 py-1.5 rounded-[6px] border text-[13px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        [ngClass]="host.form.session === 'FullDay' ? 'bg-lark-primary text-white border-lark-primary' : 'bg-white border-lark-border text-lark-text hover:bg-lark-canvas'"
                      >
                        {{ 'SMART_LEAVE.SESSION_FULL' | translate }}
                      </button>
                      <button
                        type="button"
                        [disabled]="!isSessionAllowed('Morning')"
                        (click)="selectLeaveSession('Morning')"
                        class="px-3 py-1.5 rounded-[6px] border text-[13px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        [ngClass]="host.form.session === 'Morning' ? 'bg-lark-primary text-white border-lark-primary' : 'bg-white border-lark-border text-lark-text hover:bg-lark-canvas'"
                      >
                        {{ 'SMART_LEAVE.SESSION_MORNING' | translate }}
                      </button>
                      <button
                        type="button"
                        [disabled]="!isSessionAllowed('Afternoon')"
                        (click)="selectLeaveSession('Afternoon')"
                        class="px-3 py-1.5 rounded-[6px] border text-[13px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        [ngClass]="host.form.session === 'Afternoon' ? 'bg-lark-primary text-white border-lark-primary' : 'bg-white border-lark-border text-lark-text hover:bg-lark-canvas'"
                      >
                        {{ 'SMART_LEAVE.SESSION_AFTERNOON' | translate }}
                      </button>
                      @if (slt.minUnit === 'Hour') {
                        <button
                          type="button"
                          [disabled]="!isSessionAllowed('Hourly')"
                          (click)="selectLeaveSession('Hourly')"
                          class="px-3 py-1.5 rounded-[6px] border text-[13px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          [ngClass]="host.form.session === 'Hourly' ? 'bg-lark-primary text-white border-lark-primary' : 'bg-white border-lark-border text-lark-text hover:bg-lark-canvas'"
                        >
                          {{ 'SMART_LEAVE.SESSION_HOURLY' | translate }}
                        </button>
                      }
                    </div>
                  </div>
                }
              }

              @if (host.form.session === 'Hourly') {
                <div>
                  <label class="block font-medium mb-1">{{ 'SMART_LEAVE.START_TIME' | translate }} *</label>
                  <input type="time" [(ngModel)]="host.form.leaveStartTime" (change)="host.recalculateLeaveDays()" class="w-full px-3 border border-lark-border" />
                </div>
                <div>
                  <label class="block font-medium mb-1">{{ 'SMART_LEAVE.END_TIME' | translate }} *</label>
                  <input type="time" [(ngModel)]="host.form.leaveEndTime" (change)="host.recalculateLeaveDays()" class="w-full px-3 border border-lark-border" />
                </div>
              }

              @if (host.calculatedLeaveDuration(); as dur) {
                <div class="col-span-2 p-2.5 rounded-[6px] bg-[#EBF2FF] text-lark-primary text-[13px] font-medium">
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
        @if (host.form.requestType === 'OT') {
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Ngày tăng ca *</label>
              <input type="date" [(ngModel)]="host.form.workDate" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Số giờ làm thêm *</label>
              <input type="number" [(ngModel)]="host.form.otHours" (change)="host.refreshPreviewFlow()" step="0.5" min="0.5" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Từ giờ</label>
              <input type="time" [(ngModel)]="host.form.startTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Đến giờ</label>
              <input type="time" [(ngModel)]="host.form.endTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="col-span-2">
              <label class="block font-medium mb-1">Hình thức quy đổi làm thêm giờ</label>
              <select [(ngModel)]="host.form.compensationType" class="w-full px-3 border border-lark-border">
                <option value="Paid">Tính lương làm thêm giờ</option>
                <option value="CompOff">Quy đổi ngày nghỉ bù</option>
              </select>
            </div>
          </div>
        }

        <!-- LateEarly -->
        @if (host.form.requestType === 'LateEarly') {
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block font-medium mb-1">Ngày *</label>
              <input type="date" [(ngModel)]="host.form.workDate" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Loại</label>
              <select [(ngModel)]="host.form.subType" class="w-full px-3 border border-lark-border">
                <option value="Late">Đi muộn</option>
                <option value="EarlyLeave">Về sớm</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Số phút *</label>
              <input type="number" [(ngModel)]="host.form.minutes" min="5" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
        }

        <!-- AttendanceFix -->
        @if (host.form.requestType === 'AttendanceFix') {
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block font-medium mb-1">Ngày *</label>
              <input type="date" [(ngModel)]="host.form.workDate" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Giờ vào *</label>
              <input type="time" [(ngModel)]="host.form.startTime" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Giờ ra *</label>
              <input type="time" [(ngModel)]="host.form.endTime" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
        }

        <!-- WFH -->
        @if (host.form.requestType === 'WFH') {
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Từ ngày *</label>
              <input type="date" [(ngModel)]="host.form.startDate" (change)="host.refreshPreviewFlow()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Đến ngày *</label>
              <input type="date" [(ngModel)]="host.form.endDate" (change)="host.refreshPreviewFlow()" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
        }

        <!-- BusinessTrip -->
        @if (host.form.requestType === 'BusinessTrip') {
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Từ ngày *</label>
              <input type="date" [(ngModel)]="host.form.startDate" (change)="host.refreshPreviewFlow()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Đến ngày *</label>
              <input type="date" [(ngModel)]="host.form.endDate" (change)="host.refreshPreviewFlow()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Địa điểm công tác *</label>
              <input [(ngModel)]="host.form.destination" placeholder="VD: Hà Nội / Đà Nẵng" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Dự trù kinh phí (VNĐ)</label>
              <input type="number" [(ngModel)]="host.form.totalAmount" (input)="host.refreshPreviewFlow()" min="0" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
        }

        <!-- Payment / CashAdvance -->
        @if (host.form.requestType === 'Payment' || host.form.requestType === 'CashAdvance') {
          <div class="grid grid-cols-2 gap-3">
            @if (host.form.requestType === 'Payment') {
              <div>
                <label class="block font-medium mb-1">Nhà cung cấp</label>
                <input [(ngModel)]="host.form.vendorName" placeholder="VD: Công ty TNHH Cloud VN" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Số hóa đơn</label>
                <input [(ngModel)]="host.form.invoiceNumber" placeholder="INV-2026-001" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Hạn thanh toán</label>
                <input type="date" [(ngModel)]="host.form.dueDate" class="w-full px-3 border border-lark-border" />
              </div>
            } @else {
              <div>
                <label class="block font-medium mb-1">Hạn hoàn ứng *</label>
                <input type="date" [min]="todayText" [(ngModel)]="host.form.expectedDate" class="w-full px-3 border border-lark-border" />
              </div>
            }
            <div>
              <label class="block font-medium mb-1">Số tiền (VNĐ) *</label>
              <input type="number" [(ngModel)]="host.form.totalAmount" (input)="host.refreshPreviewFlow()" min="1000" class="w-full px-3 border border-lark-border font-semibold" />
            </div>
          </div>
        }

        <!-- Hoàn ứng: chọn khoản tạm ứng cần quyết toán -->
        @if (host.form.requestType === 'Reimbursement' && host.myOpenAdvances().length > 0) {
          <div class="space-y-2">
            <label for="advance-select" class="block font-medium">Khoản tạm ứng cần hoàn</label>
            <select id="advance-select" [(ngModel)]="host.form.advanceRequestId" class="w-full px-3 border border-lark-border">
              <option [ngValue]="null">Không có tạm ứng, tôi đã tự chi trước</option>
              @for (adv of host.myOpenAdvances(); track adv.id) {
                <option [ngValue]="adv.id">{{ adv.title }} – {{ adv.totalAmount | number:'1.0-0' }} ₫</option>
              }
            </select>
            @if (selectedAdvance(); as adv) {
              <div data-testid="settle-preview" class="p-3 rounded-[8px] border border-lark-border bg-lark-canvas/40 grid grid-cols-3 gap-3 text-[13px]">
                <div><div class="text-[12px] text-lark-subtext">Đã tạm ứng</div><div class="font-semibold tabular-nums">{{ adv.totalAmount | number:'1.0-0' }} ₫</div></div>
                <div><div class="text-[12px] text-lark-subtext">Thực chi</div><div class="font-semibold tabular-nums">{{ host.form.totalAmount | number:'1.0-0' }} ₫</div></div>
                <div>
                  <div class="text-[12px] text-lark-subtext">{{ settleNet(adv) > 0 ? 'Công ty chi thêm' : settleNet(adv) < 0 ? 'Bạn trả lại' : 'Chênh lệch' }}</div>
                  <div class="font-semibold tabular-nums" [ngClass]="settleNet(adv) < 0 ? 'text-lark-warning' : 'text-lark-text'">{{ abs(settleNet(adv)) | number:'1.0-0' }} ₫</div>
                </div>
              </div>
              @if (!(host.form.totalAmount > 0)) {
                <p class="text-[12px] text-lark-subtext">Không dùng đến tiền tạm ứng thì để trống bảng kê, bạn sẽ trả lại toàn bộ.</p>
              }
            }
          </div>
        }

        <!-- Dynamic Expense Table (Reimbursement & Purchase) -->
        @if (host.form.requestType === 'Reimbursement' || host.form.requestType === 'Purchase') {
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
              <table class="card-table w-full text-left border-collapse text-[13px]">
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
                  @for (row of host.form.items; track $index) {
                    <tr>
                      <td class="p-1.5" data-label="Mô tả">
                        <input [(ngModel)]="row.description" placeholder="Tên chi phí / thiết bị" class="w-full h-[32px] px-2 border border-lark-border rounded text-[13px]" />
                      </td>
                      <td class="p-1.5" data-label="Số lượng">
                        <input type="number" [(ngModel)]="row.quantity" (input)="host.recalculateExpenseTotal()" min="1" class="w-full h-[32px] px-2 border border-lark-border rounded text-right text-[13px]" />
                      </td>
                      <td class="p-1.5" data-label="Đơn giá">
                        <input type="number" [(ngModel)]="row.unitPrice" (input)="host.recalculateExpenseTotal()" min="0" class="w-full h-[32px] px-2 border border-lark-border rounded text-right text-[13px]" />
                      </td>
                      <td class="p-1.5 text-right font-medium tabular-nums" data-label="Thành tiền">{{ row.amount | number:'1.0-0' }} ₫</td>
                      <td class="p-1.5 text-center">
                        @if (host.form.items.length > 1) {
                          <button type="button" (click)="removeExpenseRow($index)" class="text-lark-muted hover:text-lark-danger" aria-label="Xóa dòng">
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
                <span class="text-[14px] font-bold text-lark-primary tabular-nums">{{ host.form.totalAmount | number:'1.0-0' }} ₫</span>
              </div>
            </div>
            @if (host.form.requestType === 'Purchase') {
              <div>
                <label class="block font-medium mb-1">Ngày cần bàn giao dự kiến</label>
                <input type="date" [(ngModel)]="host.form.expectedDate" class="w-full px-3 border border-lark-border" />
              </div>
            }
          </div>
        }

        <!-- Bank Info for Finance types -->
        @if (host.form.requestType === 'Payment' || host.form.requestType === 'Reimbursement' || host.form.requestType === 'CashAdvance') {
          <div class="p-3 rounded-[8px] border border-lark-border bg-lark-canvas/30 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label class="block text-[12px] font-medium mb-1">Ngân hàng</label>
              <input [(ngModel)]="host.form.bankName" placeholder="Vietcombank" class="w-full px-2.5 border border-lark-border bg-white text-[13px]" />
            </div>
            <div>
              <label class="block text-[12px] font-medium mb-1">Số tài khoản</label>
              <input [(ngModel)]="host.form.bankAccountNo" placeholder="007100..." class="w-full px-2.5 border border-lark-border bg-white text-[13px]" />
            </div>
            <div>
              <label class="block text-[12px] font-medium mb-1">Chủ tài khoản</label>
              <input [(ngModel)]="host.form.accountHolder" placeholder="NGUYEN VAN A" class="w-full px-2.5 border border-lark-border bg-white text-[13px]" />
            </div>
          </div>
        }

        <!-- Recruitment -->
        @if (host.form.requestType === 'Recruitment') {
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Vị trí tuyển dụng *</label>
              <input [(ngModel)]="host.form.positionTitle" placeholder="VD: Kỹ sư phần mềm" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Số lượng *</label>
              <input type="number" [(ngModel)]="host.form.headcount" min="1" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="col-span-2">
              <label class="block font-medium mb-1">Thời gian dự kiến nhận việc</label>
              <input type="date" [(ngModel)]="host.form.expectedOnboardDate" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
        }

        <!-- Resignation -->
        @if (host.form.requestType === 'Resignation') {
          <div class="space-y-3">
            <div>
              <label class="block font-medium mb-1">Ngày làm việc cuối cùng *</label>
              <input type="date" [(ngModel)]="host.form.lastWorkingDate" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Kế hoạch bàn giao công việc</label>
              <textarea [(ngModel)]="host.form.handoverNote" rows="2" placeholder="Liệt kê đầu việc và người nhận bàn giao..." class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
            </div>
          </div>
        }

        <div>
          <label class="block font-medium mb-1">Lý do</label>
          <textarea [(ngModel)]="host.form.reason" rows="2" placeholder="Nhập lý do chi tiết..." class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
        </div>

        @if (getCustomFormFields().length > 0) {
          <div class="space-y-3 p-3.5 rounded-[8px] border border-lark-border bg-lark-canvas/30">
            <div class="text-[13px] font-semibold text-lark-text">Thông tin bổ sung</div>
            @for (field of getCustomFormFields(); track field.key) {
              <div>
                <label class="block text-[13px] font-medium mb-1">
                  {{ field.label || field.key }}
                  @if (field.required) { <span class="text-lark-danger">*</span> }
                </label>
                @switch (field.fieldType) {
                  @case ('textarea') {
                    <textarea
                      [ngModel]="host.form.extraFields[field.key]"
                      (ngModelChange)="setExtraField(field.key, $event)"
                      rows="2"
                      class="w-full p-2.5 border border-lark-border rounded-[6px] text-[13px]"
                    ></textarea>
                  }
                  @case ('select') {
                    <select
                      [ngModel]="host.form.extraFields[field.key]"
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
                        [ngModel]="host.form.extraFields[field.key] === 'true'"
                        (ngModelChange)="setExtraField(field.key, $event ? 'true' : 'false')"
                        class="rounded border-lark-border text-lark-primary"
                      />
                      Có
                    </label>
                  }
                  @case ('number') {
                    <input
                      type="number"
                      [ngModel]="host.form.extraFields[field.key]"
                      (ngModelChange)="setExtraField(field.key, $event)"
                      class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px]"
                    />
                  }
                  @case ('date') {
                    <input
                      type="date"
                      [ngModel]="host.form.extraFields[field.key]"
                      (ngModelChange)="setExtraField(field.key, $event)"
                      class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px]"
                    />
                  }
                  @default {
                    <input
                      type="text"
                      [ngModel]="host.form.extraFields[field.key]"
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
            <label class="block font-medium">Tệp đính kèm (PDF, ảnh, Excel, Word, tối đa 10 MB)</label>
            @if (host.form.requestType === 'Leave' && host.calculatedLeaveDuration()?.requireDocument) {
              <span class="text-[12px] font-semibold text-lark-danger">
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
            <span class="text-[13px] text-lark-text font-medium">
              {{ uploading() ? 'Đang tải tệp lên...' : 'Kéo thả tệp vào đây hoặc bấm để chọn nhiều tệp' }}
            </span>
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx" class="hidden" (change)="onFileSelected($event)" />
          </label>
          @if (host.form.attachments.length > 0) {
            <div class="space-y-1.5">
              @for (att of host.form.attachments; track att.fileUrl; let idx = $index) {
                <div class="px-3 py-1.5 rounded-[6px] border border-lark-border bg-white flex items-center justify-between gap-2 text-[12px]">
                  <span class="truncate text-lark-text font-medium">{{ att.fileName }} ({{ host.formatFileSize(att.fileSize) }})</span>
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
            Đơn này sẽ được duyệt như sau
          </div>
          @if (host.previewFlow(); as flow) {
            @for (choice of flow.choices ?? []; track choice.nodeId) {
              <div data-testid="approver-choice" class="space-y-1.5 pb-1">
                <span class="block text-[13px] font-medium text-lark-text">Chọn người duyệt cho bước {{ choice.stepNumber }} *</span>
                <app-people-select [options]="approverOptions()" [ngModel]="host.form.chosenApprovers[choice.nodeId]" (ngModelChange)="chooseApprovers(choice.nodeId, $event)" />
              </div>
            }
            <app-approval-flow class="pt-1" requesterName="Bạn" [steps]="flow.steps" [ccNames]="ccNames(flow.ccUsers)" [notes]="flow.notes" data-testid="create-flow"></app-approval-flow>
          } @else {
            <div class="text-[12px] text-lark-muted">Đang tính toán luồng duyệt...</div>
          }
        </div>
      </div>

      <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex flex-wrap items-center justify-end gap-2">
        @if (host.modalError()) {
          <div role="alert" class="basis-full p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[13px]">{{ host.modalError() }}</div>
        }
        @if (missing(); as text) { <span data-testid="missing" class="basis-full sm:basis-0 sm:flex-1 text-[12px] text-lark-subtext">{{ text }}</span> }
        <lark-button variant="secondary" (click)="host.showCreateDrawer.set(false)">Hủy</lark-button>
        <lark-button variant="primary" [loading]="saving()" [disabled]="saving() || !!missing()" (click)="submitRequest()">
          <lucide-icon [img]="SendIcon" class="w-4 h-4"></lucide-icon>
          Gửi phê duyệt
        </lark-button>
      </div>
    </lark-drawer>
  `
})
export class ApprovalCreateComponent {
  @Input({ required: true }) host!: ApprovalsComponent;

  ccNames(users: { fullName: string }[]): string[] {
    return users.map((u) => u.fullName);
  }

  private readonly approvalService = inject(ApprovalService);
  private readonly auth = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly translate = inject(TranslateService);
  readonly PlusIcon = Plus;
  readonly SearchIcon = Search;
  readonly SendIcon = Send;
  readonly InfoIcon = Info;
  readonly GitBranchIcon = GitBranch;
  readonly UploadIcon = Upload;
  readonly TrashIcon = Trash2;
  readonly XIcon = X;

  readonly templates: ApprovalTemplate[] = [
    { type: 'Leave', category: 'Attendance', title: REQUEST_TYPE_LABELS['Leave'], desc: 'Nghỉ phép năm, nghỉ ốm, nghỉ không lương', icon: CalendarPlus, iconBg: 'bg-blue-50', iconColor: 'text-blue-600' },
    { type: 'OT', category: 'Attendance', title: REQUEST_TYPE_LABELS['OT'], desc: 'Đăng ký làm thêm giờ ngày thường/cuối tuần', icon: Timer, iconBg: 'bg-indigo-50', iconColor: 'text-indigo-600' },
    { type: 'LateEarly', category: 'Attendance', title: REQUEST_TYPE_LABELS['LateEarly'], desc: 'Xin phép đến muộn hoặc về sớm trong ngày', icon: Clock, iconBg: 'bg-amber-50', iconColor: 'text-amber-600' },
    { type: 'AttendanceFix', category: 'Attendance', title: REQUEST_TYPE_LABELS['AttendanceFix'], desc: 'Bổ sung hoặc xin sửa giờ vào/ra khi quên chấm công, đi muộn', icon: FileCheck2, iconBg: 'bg-sky-50', iconColor: 'text-sky-600' },
    { type: 'WFH', category: 'Attendance', title: REQUEST_TYPE_LABELS['WFH'], desc: 'Đăng ký làm việc tại nhà theo ngày', icon: Home, iconBg: 'bg-teal-50', iconColor: 'text-teal-600' },
    { type: 'BusinessTrip', category: 'Attendance', title: REQUEST_TYPE_LABELS['BusinessTrip'], desc: 'Lịch trình công tác & dự trù kinh phí', icon: Plane, iconBg: 'bg-cyan-50', iconColor: 'text-cyan-600' },
    { type: 'Payment', category: 'Finance', title: REQUEST_TYPE_LABELS['Payment'], desc: 'Thanh toán hóa đơn nhà cung cấp / đối tác', icon: CreditCard, iconBg: 'bg-emerald-50', iconColor: 'text-emerald-600' },
    { type: 'Reimbursement', category: 'Finance', title: REQUEST_TYPE_LABELS['Reimbursement'], desc: 'Hoàn ứng chi phí công tác, tiếp khách theo bảng kê', icon: Receipt, iconBg: 'bg-green-50', iconColor: 'text-green-600' },
    { type: 'CashAdvance', category: 'Finance', title: REQUEST_TYPE_LABELS['CashAdvance'], desc: 'Tạm ứng tiền triển khai công việc / sự kiện', icon: Banknote, iconBg: 'bg-lime-50', iconColor: 'text-lime-700' },
    { type: 'Recruitment', category: 'HR', title: REQUEST_TYPE_LABELS['Recruitment'], desc: 'Đề nghị mở vị trí tuyển dụng nhân sự mới', icon: UserPlus, iconBg: 'bg-purple-50', iconColor: 'text-purple-600' },
    { type: 'Resignation', category: 'HR', title: REQUEST_TYPE_LABELS['Resignation'], desc: 'Thông báo nghỉ việc & bàn giao công việc', icon: UserMinus, iconBg: 'bg-rose-50', iconColor: 'text-rose-600' },
    { type: 'Purchase', category: 'Admin', title: REQUEST_TYPE_LABELS['Purchase'], desc: 'Mua sắm thiết bị IT, văn phòng phẩm', icon: ShoppingCart, iconBg: 'bg-orange-50', iconColor: 'text-orange-600' },
    { type: 'General', category: 'Admin', title: REQUEST_TYPE_LABELS['General'], desc: 'Các đề xuất hành chính / phê duyệt khác', icon: Briefcase, iconBg: 'bg-slate-100', iconColor: 'text-slate-600' }
  ];
  readonly saving = signal(false);
  readonly uploading = signal(false);
  readonly selectedAvailableLeaveType = computed(() =>
    this.host.availableLeaveTypes().find((lt) => lt.code === this.host.selectedLeaveTypeCode()) ?? null
  );
  readonly currentLang = computed(() => this.translate.currentLang || 'vi');

  readonly isWideDrawer = computed(() =>
    ['Reimbursement', 'Purchase', 'Payment', 'CashAdvance', 'BusinessTrip'].includes(this.host.form.requestType)
  );

  readonly filteredTemplateGroups = computed(() => {
    const q = this.host.templateSearch.trim().toLowerCase();
    const allowed = new Set(this.host.templates().filter((t) => t.canSubmit).map((t) => t.requestType));
    const groups: { category: string; label: string; items: ApprovalTemplate[] }[] = [
      { category: 'Attendance', label: 'Chấm công & Nghỉ phép', items: [] },
      { category: 'Finance', label: 'Tài chính & Thanh toán', items: [] },
      { category: 'HR', label: 'Nhân sự', items: [] },
      { category: 'Admin', label: 'Hành chính & Mua sắm', items: [] }
    ];
    for (const tpl of this.templates) {
      if (!allowed.has(tpl.type)) continue;
      if (q && !tpl.title.toLowerCase().includes(q) && !tpl.desc.toLowerCase().includes(q)) continue;
      groups.find((g) => g.category === tpl.category)?.items.push(tpl);
    }
    return groups.filter((g) => g.items.length > 0);
  });

  readonly annualBalance = computed(() =>
    this.host.leaveBalances().find((b) => b.leaveTypeCode === 'ANNUAL') ?? null
  );

  getCustomFormFields(): ApprovalFormFieldRule[] {
    return this.host.templates()
      .find((tpl) => tpl.requestType === this.host.form.requestType)?.formFields ?? [];
  }

  setExtraField(key: string, value: string): void {
    this.host.form.extraFields = { ...this.host.form.extraFields, [key]: value === null || value === undefined ? '' : String(value) };
    this.host.refreshPreviewFlow();
  }

  formatShortDate(isoDate: string): string {
    if (!isoDate || isoDate.length < 10) return isoDate;
    return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
  }

  isSessionAllowed(session: string): boolean {
    const ctx = this.host.attendanceLeaveContext();
    if (!ctx) return true;
    return ctx.allowedSessions.includes(session);
  }

  onLeaveStartDateChanged(): void {
    if (this.host.form.session === 'Morning' || this.host.form.session === 'Afternoon' || this.host.form.session === 'Hourly') {
      this.host.form.endDate = this.host.form.startDate;
    }
    this.host.loadAvailableLeaveTypesForDate(this.host.form.startDate);
  }

  onAvailableLeaveTypeChange(code: string): void {
    this.host.form.leaveTypeCode = code;
    this.host.selectedLeaveTypeCode.set(code);
    this.host.syncLegacyLeaveTypeId(code);
    const lt = this.selectedAvailableLeaveType();
    if (lt?.minUnit === 'Day') {
      this.host.form.session = 'FullDay';
    } else if (lt?.minUnit === 'HalfDay' && this.host.form.session === 'Hourly') {
      this.host.form.session = this.isSessionAllowed('Afternoon') ? 'Afternoon' : 'FullDay';
    }
    this.host.recalculateLeaveDays();
  }

  selectLeaveSession(session: string): void {
    if (!this.isSessionAllowed(session)) return;
    this.host.form.session = session;
    if (session === 'Morning' || session === 'Afternoon' || session === 'Hourly') {
      this.host.form.endDate = this.host.form.startDate;
    }
    this.host.recalculateLeaveDays();
  }

  readonly todayText = new Date().toLocaleDateString('sv-SE');
  readonly abs = Math.abs;

  selectedAdvance(): ApprovalRequestItem | null {
    return this.host.myOpenAdvances().find((a) => a.id === this.host.form.advanceRequestId) ?? null;
  }

  settleNet(advance: ApprovalRequestItem): number {
    return (this.host.form.totalAmount || 0) - (advance.totalAmount ?? 0);
  }

  /** Thanh toán và tạm ứng chỉ nhập tổng tiền, máy chủ cần dưới dạng một dòng chi. */
  private submitItems(): ExpenseLineItem[] {
    const { requestType, items, title, totalAmount } = this.host.form;
    if (requestType === 'Payment' || requestType === 'CashAdvance') {
      return [{ description: title.trim(), quantity: 1, unitPrice: totalAmount, amount: totalAmount }];
    }
    return items.filter((i) => i.description.trim() || Number(i.amount) > 0);
  }

  addExpenseRow(): void {
    this.host.form.items = [...this.host.form.items, { description: '', quantity: 1, unitPrice: 0, amount: 0 }];
  }

  readonly approverOptions = computed(() => {
    const me = this.auth.currentUser()?.employeeId;
    return this.host.candidateOptions().filter((o) => o.id !== me);
  });

  chooseApprovers(nodeId: string, ids: number[]): void {
    this.host.form.chosenApprovers = { ...this.host.form.chosenApprovers, [nodeId]: ids };
    this.host.refreshPreviewFlow();
  }

  /** Điều còn thiếu để gửi được đơn, hiện ngay cạnh nút gửi; trống là gửi được. */
  missing(): string {
    const f = this.host.form;
    if (!f.title.trim()) return 'Hãy nhập tiêu đề đơn.';
    if (f.requestType === 'Leave') {
      const ctx = this.host.attendanceLeaveContext();
      if (!f.modifyOfRequestId && ctx && (ctx.blockReason || ctx.allowedSessions.length === 0)) return 'Ngày này không xin nghỉ được, hãy chọn ngày khác.';
      if (f.totalDays <= 0) return 'Khoảng thời gian này không có ngày làm việc nào.';
      const slt = this.selectedAvailableLeaveType();
      if (!f.modifyOfRequestId && slt?.deductsLeaveBalance && slt.availableDays !== null && slt.availableDays !== undefined && f.totalDays > slt.availableDays)
        return `Chỉ còn ${slt.availableDays} ngày phép.`;
      if (this.host.calculatedLeaveDuration()?.requireDocument && f.attachments.length === 0) return 'Loại nghỉ này cần đính kèm giấy tờ.';
    }
    if ((f.requestType === 'Payment' || f.requestType === 'CashAdvance') && !(f.totalAmount > 0)) return 'Hãy nhập số tiền.';
    if (f.requestType === 'CashAdvance' && !(f.expectedDate >= this.todayText)) return 'Hãy chọn hạn hoàn ứng từ hôm nay trở đi.';
    if (f.requestType === 'Reimbursement') {
      const hasItem = f.items.some((i) => Number(i.amount) > 0);
      if (!hasItem && !f.advanceRequestId) return 'Hãy nhập ít nhất một khoản chi.';
      if (hasItem && f.attachments.length === 0) return 'Hãy đính kèm chứng từ chi phí.';
    }
    const field = this.getCustomFormFields().find((x) => x.required && !f.extraFields[x.key]);
    if (field) return `Hãy nhập "${field.label}".`;
    const choice = (this.host.previewFlow()?.choices ?? []).find((c) => !f.chosenApprovers[c.nodeId]?.length);
    return choice ? `Hãy chọn người duyệt cho bước ${choice.stepNumber}.` : '';
  }

  removeExpenseRow(index: number): void {
    this.host.form.items = this.host.form.items.filter((_, idx) => idx !== index);
    this.host.recalculateExpenseTotal();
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
            this.host.form.attachments = [...this.host.form.attachments, res.data];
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
    this.host.form.attachments = this.host.form.attachments.filter((_, idx) => idx !== index);
  }

  submitRequest(): void {
    if (this.host.form.requestType === 'Reimbursement' && this.host.form.items.some((i) => Number(i.amount) > 0 && !i.description.trim())) {
      this.host.modalError.set('Vui lòng nhập mô tả cho từng dòng chi.');
      return;
    }
    if (!this.host.form.title.trim()) {
      this.host.modalError.set('Vui lòng nhập tiêu đề đơn.');
      return;
    }
    this.saving.set(true);
    this.host.modalError.set(null);
    this.approvalService.createRequest({
      ...this.host.form,
      items: this.submitItems(),
      advanceRequestId: this.host.form.requestType === 'Reimbursement' ? this.host.form.advanceRequestId : null,
      leaveTypeCode: this.host.form.requestType === 'Leave' ? this.host.form.leaveTypeCode : null,
      leaveStartTime: this.host.form.requestType === 'Leave' && this.host.form.session === 'Hourly' ? this.host.form.leaveStartTime : null,
      leaveEndTime: this.host.form.requestType === 'Leave' && this.host.form.session === 'Hourly' ? this.host.form.leaveEndTime : null,
      totalAmount: this.host.form.totalAmount > 0 ? this.host.form.totalAmount : null
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.host.showCreateDrawer.set(false);
          this.toastService.show('Thành công', res.message, 'success');
          this.host.activeTab.set('my');
          this.host.selectedRequest.set(res.data);
          this.host.loadCenter();
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.host.modalError.set(err?.error?.message || 'Không thể gửi đơn phê duyệt.');
      }
    });
  }
}
