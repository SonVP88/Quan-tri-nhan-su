import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AlertTriangle, ArrowLeft, Calculator, CheckCircle2, Download, LucideAngularModule, MessageSquare, RotateCcw, SendHorizonal } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { PayrollService } from '../../core/services/payroll.service';
import { PreFlightCheckResult, TaxPolicyService } from '../../core/services/tax-policy.service';
import { ToastService } from '../../core/services/toast.service';
import { PayrollPeriodItem, PayslipFeedbackMessage, PayslipItem } from '../../core/models/payroll.model';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkModalComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

@Component({
  selector: 'app-payroll-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent, LarkModalComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="space-y-1">
          <a routerLink="/payroll/periods" class="inline-flex items-center gap-1.5 text-[12.5px] text-lark-subtext hover:text-lark-primary">
            <lucide-icon [img]="ArrowLeftIcon" class="w-4 h-4"></lucide-icon>
            Danh sách kỳ lương
          </a>
          <h1 class="text-[18px] font-semibold text-lark-text">
            Chi tiết bảng lương {{ period() ? ('Tháng ' + period()!.month + '/' + period()!.year) : '' }}
          </h1>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          @if (openFeedbackCount() > 0) {
            <span class="px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-lark-danger text-[12px] font-semibold inline-flex items-center gap-1.5">
              <lucide-icon [img]="ChatIcon" class="w-3.5 h-3.5"></lucide-icon>
              {{ openFeedbackCount() }} thắc mắc chưa giải đáp
            </span>
          }
          @if (isAccountingTeam() && (period()?.status === 'Approved' || period()?.status === 'Paid' || period()?.status === 'TaxFiled')) {
            <lark-button variant="secondary" (click)="exportAccountingBankTransfer()">
              <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
              Xuất File Ngân hàng
            </lark-button>
          }
          @if (isAccountingTeam() && (period()?.status === 'Paid' || period()?.status === 'TaxFiled')) {
            <lark-button variant="secondary" (click)="exportTaxDeclaration()">
              <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
              Xuất Bảng kê Thuế TNCN
            </lark-button>
            <lark-button variant="secondary" (click)="exportInsuranceSummary()">
              <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
              Xuất Tổng hợp BHXH
            </lark-button>
          }
          <lark-button variant="secondary" [disabled]="payslips().length === 0" (click)="exportExcel()">
            <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
            Xuất Excel (.xlsx)
          </lark-button>
          @if (isAccountingTeam() && !isLocked()) {
            <lark-button variant="secondary" [loading]="calculating()" (click)="recalculateAll()">
              <lucide-icon [img]="CalcIcon" class="w-4 h-4"></lucide-icon>
              Tính lại toàn bộ
            </lark-button>
          }
          @if (isAccountingTeam() && period()?.status === 'Calculated' && payslips().length > 0) {
            <lark-button variant="primary" [loading]="acting()" [disabled]="acting() || !!(preFlight() && !preFlight()!.canSubmit)" (click)="submitForApproval()">
              <lucide-icon [img]="SubmitIcon" class="w-4 h-4"></lucide-icon>
              Trình duyệt
            </lark-button>
          }
          @if (period()?.status === 'PendingApproval' && !canApprovePayroll()) {
            <lark-badge variant="warning">Đang chờ Giám đốc phê duyệt</lark-badge>
          }
          @if (canApprovePayroll() && period()?.status === 'PendingApproval') {
            <lark-button variant="danger" [loading]="acting()" (click)="openRejectModal()">
              <lucide-icon [img]="RejectIcon" class="w-4 h-4"></lucide-icon>
              Từ chối / Trả lại Kế toán
            </lark-button>
            <lark-button variant="primary" [loading]="acting()" (click)="openApproveModal()">
              <lucide-icon [img]="ApproveIcon" class="w-4 h-4"></lucide-icon>
              Phê duyệt kỳ lương
            </lark-button>
          }
          @if (isAccountingTeam() && (period()?.status === 'Approved' || period()?.status === 'Locked')) {
            <lark-button variant="primary" [loading]="acting()" (click)="markPaid()">
              Xác nhận Đã chi trả (Paid)
            </lark-button>
          }
          @if (isAccountingTeam() && period()?.status === 'Paid') {
            <lark-button variant="primary" [loading]="acting()" (click)="markTaxFiled()">
              Chốt Đã nộp tờ khai thuế (TaxFiled)
            </lark-button>
          }
          @if (isSuperAdmin() && (period()?.status === 'Approved' || period()?.status === 'Paid' || period()?.status === 'TaxFiled')) {
            <lark-button variant="danger" [loading]="acting()" (click)="openEmergencyUnlockModal()">
              Mở khóa khẩn cấp
            </lark-button>
          }
        </div>
      </div>

      <!-- 6-step Payroll Workflow Stepper -->
      @if (period()) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] px-5 py-4 overflow-x-auto">
          <div class="flex items-center justify-between min-w-[640px] gap-2">
            @for (step of workflowSteps; track step.key; let idx = $index) {
              <div class="flex items-center flex-1 last:flex-none">
                <div class="flex items-center gap-2">
                  <span
                    class="w-6 h-6 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0"
                    [ngClass]="
                      currentStepIndex() > idx
                        ? 'bg-lark-success text-white'
                        : currentStepIndex() === idx
                          ? 'bg-lark-primary text-white'
                          : 'bg-lark-canvas border border-lark-border text-lark-muted'
                    "
                  >
                    {{ idx + 1 }}
                  </span>
                  <span
                    class="text-[12.5px] whitespace-nowrap"
                    [ngClass]="currentStepIndex() >= idx ? 'font-semibold text-lark-text' : 'text-lark-muted'"
                  >
                    {{ step.label }}
                  </span>
                </div>
                @if (idx < workflowSteps.length - 1) {
                  <div
                    class="h-[2px] flex-1 mx-3 rounded"
                    [ngClass]="currentStepIndex() > idx ? 'bg-lark-success' : 'bg-lark-border'"
                  ></div>
                }
              </div>
            }
          </div>
        </div>
      }

      <!-- Pre-Flight Check Panel -->
      @if (preFlight(); as pf) {
        @if (pf.blockingErrors.length > 0 || pf.warnings.length > 0) {
          <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-2 text-[12.5px]">
            <div class="font-semibold text-lark-text">Kiểm tra trước trình duyệt (Pre-Flight Check)</div>
            @if (pf.blockingErrors.length > 0) {
              <div class="p-2.5 rounded-[6px] bg-red-50 border border-red-200 text-red-700 space-y-1">
                <div class="font-semibold">Lỗi chặn trình duyệt ({{ pf.blockingErrors.length }}):</div>
                @for (err of pf.blockingErrors; track $index) {
                  <div>• {{ err }}</div>
                }
              </div>
            }
            @if (pf.warnings.length > 0) {
              <div class="p-2.5 rounded-[6px] bg-amber-50 border border-amber-200 text-amber-800 space-y-1">
                <div class="font-semibold">Cảnh báo kiểm tra ({{ pf.warnings.length }}):</div>
                @for (w of pf.warnings; track $index) {
                  <div>• {{ w }}</div>
                }
              </div>
            }
          </div>
        }
      }

      <!-- Rejection Reason Banner -->
      @if (period()?.approvalComment && period()?.status === 'Calculated') {
        <div class="px-4 py-3 rounded-[8px] bg-lark-dangerBg border border-lark-danger/30 text-lark-danger text-[13px] flex items-start gap-2">
          <lucide-icon [img]="AlertIcon" class="w-4 h-4 shrink-0 mt-0.5"></lucide-icon>
          <div>
            <strong>Bảng lương bị trả lại chỉnh sửa:</strong> {{ period()!.approvalComment }}
          </div>
        </div>
      }

      <!-- Locked Warning Banner -->
      @if (isLocked()) {
        <div class="px-4 py-3 rounded-[8px] bg-lark-warningBg border border-lark-warning/30 text-lark-warning text-[13px] font-medium flex items-center gap-2">
          <lucide-icon [img]="AlertIcon" class="w-4 h-4 shrink-0"></lucide-icon>
          @if (period()?.status === 'PendingApproval') {
            Bảng lương đang chờ Giám đốc phê duyệt — tạm khóa chỉnh sửa
          } @else {
            Kỳ lương đã duyệt / khóa — dữ liệu công và lương chỉ được xem
          }
        </div>
      }

      <!-- Top Summary Strip (4 KPIs) -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng lương Gross</div>
          <div class="text-[20px] font-bold text-lark-text tabular-nums mt-1">{{ totalGross() | number:'1.0-0' }} ₫</div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng BHXH / YT / TN</div>
          <div class="text-[20px] font-bold text-lark-subtext tabular-nums mt-1">{{ totalInsurance() | number:'1.0-0' }} ₫</div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng Thuế TNCN</div>
          <div class="text-[20px] font-bold text-lark-warning tabular-nums mt-1">{{ totalPit() | number:'1.0-0' }} ₫</div>
        </div>
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4">
          <div class="text-[12px] text-lark-muted">Tổng thực lĩnh (Net)</div>
          <div class="text-[20px] font-bold text-lark-primary tabular-nums mt-1">{{ totalNet() | number:'1.0-0' }} ₫</div>
        </div>
      </div>

      <!-- Spreadsheet Table with Sticky Left & Sticky Right -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        @if (loading()) {
          <lark-skeleton [rows]="6"></lark-skeleton>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th class="py-3 px-4 sticky left-0 bg-lark-canvas z-20 min-w-[200px] border-r border-lark-border">Nhân viên</th>
                  <th class="py-3 px-3 text-right">Công / OT</th>
                  <th class="py-3 px-3 text-right">Lương cơ bản</th>
                  <th class="py-3 px-3 text-right">Phụ cấp</th>
                  <th class="py-3 px-3 text-right">Tiền OT</th>
                  <th class="py-3 px-3 text-right">Thưởng</th>
                  <th class="py-3 px-3 text-right">Tổng Gross</th>
                  <th class="py-3 px-3 text-right">BH (10.5%)</th>
                  <th class="py-3 px-3 text-right">Thuế TNCN</th>
                  <th class="py-3 px-3 text-right">Khấu trừ khác</th>
                  <th class="py-3 px-4 sticky right-0 bg-lark-canvas z-20 min-w-[160px] text-right border-l border-lark-border">Thực lĩnh (Net)</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (ps of payslips(); track ps.id) {
                  <tr class="h-[52px] hover:bg-[#F7F8FA]">
                    <td class="py-2 px-4 sticky left-0 bg-white z-10 border-r border-lark-border">
                      <div class="font-medium text-lark-text">{{ ps.employeeName }}</div>
                      <div class="text-[11.5px] text-lark-muted">{{ ps.employeeCode }} · {{ ps.departmentName }}</div>
                      <div class="mt-0.5 flex items-center gap-1.5">
                        <span class="px-1.5 py-0.2 rounded bg-lark-canvas border border-lark-border text-[10px] font-medium text-lark-subtext">
                          {{ salaryModeLabel(ps) }}
                        </span>
                        @if (ps.calculationBreakdownJson) {
                          <button type="button" (click)="breakdownSlip.set(ps)" class="text-[10.5px] text-lark-primary hover:underline">
                            Chi tiết cách tính
                          </button>
                        }
                        @if (ps.hasOpenFeedback || ps.feedbackJson) {
                          <button
                            type="button"
                            (click)="openFeedbackDrawer(ps)"
                            class="text-[10.5px] font-semibold hover:underline"
                            [ngClass]="ps.hasOpenFeedback ? 'text-lark-danger' : 'text-lark-subtext'"
                          >
                            {{ ps.hasOpenFeedback ? '● Thắc mắc mới' : 'Trao đổi' }}
                          </button>
                        }
                      </div>
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums text-lark-subtext">
                      {{ ps.actualWorkDays }}/{{ ps.standardWorkDays }}
                      @if (ps.overtimeHours > 0) {
                        <span class="text-[11px] text-lark-primary block">+{{ ps.overtimeHours }}h OT</span>
                      }
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums">{{ ps.baseSalary | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-3 text-right tabular-nums"
                      [class.cursor-pointer]="!isLocked() && isAccountingTeam()"
                      [class.text-lark-primary]="!isLocked() && isAccountingTeam()"
                      [class.underline]="!isLocked() && isAccountingTeam()"
                    >
                      {{ ps.allowances | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums">{{ ps.overtimePay | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-3 text-right tabular-nums"
                      [class.cursor-pointer]="!isLocked() && isAccountingTeam()"
                      [class.text-lark-primary]="!isLocked() && isAccountingTeam()"
                      [class.underline]="!isLocked() && isAccountingTeam()"
                    >
                      {{ ps.bonus | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums font-medium">{{ ps.grossSalary | number:'1.0-0' }} ₫</td>
                    <td class="py-2 px-3 text-right tabular-nums text-lark-subtext">
                      {{ (ps.bhxH_Employee + ps.bhyT_Employee + ps.bhtN_Employee) | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-3 text-right tabular-nums text-lark-warning">{{ ps.piT_Tax | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-3 text-right tabular-nums"
                      [class.cursor-pointer]="!isLocked() && isAccountingTeam()"
                      [class.text-lark-primary]="!isLocked() && isAccountingTeam()"
                      [class.underline]="!isLocked() && isAccountingTeam()"
                    >
                      {{ ps.otherDeductions | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-4 sticky right-0 bg-white z-10 text-right border-l border-lark-border font-bold text-[#3370FF] tabular-nums">
                      {{ ps.netSalary | number:'1.0-0' }} ₫
                      @if (ps.netSalaryOverride != null) {
                        <span class="block text-[10px] font-medium text-lark-warning" [title]="ps.netSalaryOverrideReason || 'Kế toán điều chỉnh thực nhận'">Kế toán điều chỉnh</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <!-- Drawer: Chỉnh sửa Phụ cấp / Thưởng / Khấu trừ -->
      <lark-drawer
        [open]="!!adjustingSlip()"
        title="Điều chỉnh phụ cấp, thưởng &amp; khấu trừ"
        [subtitle]="adjustingSlip() ? (adjustingSlip()!.employeeCode + ' - ' + adjustingSlip()!.employeeName) : ''"
        size="520px"
        (closed)="adjustingSlip.set(null)"
      >
        <div class="space-y-4 text-[13px]">
          <div>
            <label class="block font-medium mb-1">Phụ cấp (VNĐ)</label>
            <input type="number" [(ngModel)]="adjustForm.allowances" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Thưởng (VNĐ)</label>
            <input type="number" [(ngModel)]="adjustForm.bonus" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Khấu trừ khác (VNĐ)</label>
            <input type="number" [(ngModel)]="adjustForm.otherDeductions" class="w-full px-3 border border-lark-border" />
          </div>
          <div class="p-3.5 rounded-[8px] border border-lark-border space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <label class="block font-medium">Kế toán điều chỉnh thực nhận (VNĐ)</label>
              <span class="text-[11px] text-lark-muted">Để trống = tự động</span>
            </div>
            <input type="number" [(ngModel)]="adjustForm.netSalaryOverride" placeholder="Theo công thức thuế / BHXH" class="w-full px-3 border border-lark-border" />
            @if (adjustingSlip()?.autoNetSalary != null) {
              <div class="text-[11.5px] text-lark-muted">
                Tự động gần nhất: {{ adjustingSlip()!.autoNetSalary | number:'1.0-0' }} ₫
              </div>
            }
            @if (adjustForm.netSalaryOverride != null) {
              <div>
                <label class="block text-[12px] font-medium mb-1">Lý do điều chỉnh *</label>
                <input type="text" [(ngModel)]="adjustForm.netSalaryOverrideReason" placeholder="VD: Kế toán điều chỉnh theo bảng lương chốt" class="w-full px-3 border border-lark-border" />
              </div>
            }
          </div>
          <div>
            <label class="block font-medium mb-1">Ghi chú</label>
            <textarea [(ngModel)]="adjustForm.notes" rows="2" class="w-full p-3 border border-lark-border rounded-[6px]"></textarea>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="adjustingSlip.set(null)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="savingAdjust()" (click)="saveAdjustment()">Lưu &amp; Tính lại</lark-button>
        </div>
      </lark-drawer>

      <!-- Reject Payroll Modal -->
      <lark-modal
        [open]="showRejectModal()"
        title="Trả lại bảng lương để chỉnh sửa"
        (closed)="showRejectModal.set(false)"
      >
        <div class="space-y-3 text-[13px]">
          <label class="block font-medium text-lark-text">Lý do trả lại (bắt buộc) *</label>
          <textarea
            [(ngModel)]="rejectComment"
            rows="3"
            placeholder="Nhập lý do chi tiết gửi lại Kế toán..."
            class="w-full p-3 border border-lark-border rounded-[6px]"
          ></textarea>
        </div>
        <div modal-footer class="px-5 py-3 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showRejectModal.set(false)">Hủy</lark-button>
          <lark-button variant="danger" [loading]="acting()" [disabled]="!rejectComment.trim()" (click)="rejectPayroll()">Xác nhận trả lại</lark-button>
        </div>
      </lark-modal>

      <!-- Breakdown Modal -->
      <lark-modal
        [open]="!!breakdownSlip()"
        [title]="'Chi tiết cách tính — ' + (breakdownSlip()?.employeeName || '')"
        maxWidth="540px"
        (closed)="breakdownSlip.set(null)"
      >
        <div class="space-y-2.5 text-[13px]">
          @for (row of breakdownRows(); track $index) {
            <div class="p-2.5 rounded-[6px] border border-lark-border bg-lark-canvas/30 flex items-center justify-between gap-3">
              <div>
                <div class="font-medium text-lark-text">{{ row.label }}</div>
                <div class="text-[11.5px] text-lark-muted">{{ row.formula }}</div>
              </div>
              <div class="font-semibold tabular-nums" [ngClass]="row.amount < 0 ? 'text-lark-danger' : 'text-lark-text'">
                {{ row.amount | number:'1.0-0' }} ₫
              </div>
            </div>
          }
        </div>
      </lark-modal>
      <!-- Drawer: Thắc mắc / Trao đổi phiếu lương -->
      <lark-drawer
        [open]="!!feedbackSlip()"
        title="Trao đổi thắc mắc phiếu lương"
        [subtitle]="feedbackSlip() ? (feedbackSlip()!.employeeCode + ' - ' + feedbackSlip()!.employeeName) : ''"
        size="520px"
        (closed)="feedbackSlip.set(null)"
      >
        <div class="space-y-4 text-[13px]">
          <div class="space-y-2.5 max-h-[380px] overflow-y-auto">
            @for (msg of feedbackMessages(feedbackSlip()); track $index) {
              <div class="p-3 rounded-[8px] border border-lark-border bg-lark-canvas/40">
                <div class="flex items-center justify-between text-[11.5px] text-lark-subtext mb-1">
                  <strong>{{ msg.senderName }} ({{ msg.senderRole }})</strong>
                  <span>{{ msg.createdAt | date:'dd/MM HH:mm' }}</span>
                </div>
                <div class="text-lark-text">{{ msg.message }}</div>
              </div>
            }
          </div>
          @if (canManagePayroll()) {
            <div class="pt-3 border-t border-lark-border space-y-2.5">
              <textarea [(ngModel)]="feedbackReply" rows="3" placeholder="Nhập phản hồi gửi nhân viên..." class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
              <div class="flex justify-end gap-2">
                <lark-button variant="secondary" [loading]="sendingFeedback()" (click)="sendFeedbackReply(false)">Gửi phản hồi</lark-button>
                <lark-button variant="primary" [loading]="sendingFeedback()" (click)="sendFeedbackReply(true)">Gửi &amp; Đánh dấu đã giải quyết</lark-button>
              </div>
            </div>
          }
        </div>
      </lark-drawer>

      <!-- Emergency Unlock Modal (SuperAdmin only) -->
      <lark-modal [open]="showEmergencyUnlockModal()" title="Mở khóa khẩn cấp kỳ lương (SuperAdmin)" (closed)="showEmergencyUnlockModal.set(false)">
        <div class="space-y-3 text-[13px]">
          <div class="p-3 rounded-[6px] bg-red-50 border border-red-200 text-red-700">
            @if (period()?.status === 'TaxFiled') {
              <strong>CẢNH BÁO ĐỎ:</strong> Kỳ lương này đã chốt kê khai thuế (TaxFiled). Việc mở khóa sẽ reset trạng thái để khai bổ sung và ghi Audit Log <code>IsAdminOverride = true</code>!
            } @else {
              Thao tác này sẽ mở khóa kỳ lương về trạng thái <strong>Calculated</strong> và gửi thông báo tới toàn bộ Kế toán.
            }
          </div>
          <div>
            <label class="block font-medium mb-1">Lý do mở khóa khẩn cấp (tối thiểu 10 ký tự) *</label>
            <textarea rows="3" [(ngModel)]="emergencyUnlockReason" placeholder="VD: Khai bổ sung tờ khai thuế TNCN theo yêu cầu..." class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
          </div>
        </div>
        <div modal-footer class="flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showEmergencyUnlockModal.set(false)">Hủy</lark-button>
          <lark-button variant="danger" [loading]="acting()" [disabled]="acting() || emergencyUnlockReason.trim().length < 10" (click)="confirmEmergencyUnlock()">Xác nhận mở khóa</lark-button>
        </div>
      </lark-modal>

      <!-- Approve Modal (with Admin Override reason if needed) -->
      <lark-modal [open]="showApproveModal()" title="Phê duyệt kỳ lương" (closed)="showApproveModal.set(false)">
        <div class="space-y-3 text-[13px]">
            <p class="text-lark-subtext">Kế toán lập và tính bảng lương, Giám đốc kiểm tra và phê duyệt trước khi Kế toán xác nhận chi trả. Nếu kỳ lương do chính bạn tính (trường hợp quản trị viên dự phòng), hệ thống yêu cầu nhập lý do tối thiểu 10 ký tự.</p>
            <textarea rows="3" [(ngModel)]="approveComment" placeholder="Ghi chú phê duyệt (bắt buộc nếu tự duyệt)..." class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
        </div>
        <div modal-footer class="flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showApproveModal.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="acting()" (click)="confirmApprovePayroll()">Phê duyệt</lark-button>
        </div>
      </lark-modal>
    </div>
  `
})
export class PayrollDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly payrollService = inject(PayrollService);
  private readonly taxPolicyService = inject(TaxPolicyService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  readonly ArrowLeftIcon = ArrowLeft;
  readonly DownloadIcon = Download;
  readonly CalcIcon = Calculator;
  readonly AlertIcon = AlertTriangle;
  readonly SubmitIcon = SendHorizonal;
  readonly ApproveIcon = CheckCircle2;
  readonly RejectIcon = RotateCcw;
  readonly ChatIcon = MessageSquare;

  readonly openFeedbackCount = computed(() =>
    this.payslips().filter((p) => p.hasOpenFeedback).length
  );
  readonly feedbackSlip = signal<PayslipItem | null>(null);
  feedbackReply = '';
  readonly sendingFeedback = signal(false);

  feedbackMessages(ps: PayslipItem | null): PayslipFeedbackMessage[] {
    if (!ps?.feedbackJson) return [];
    try { return JSON.parse(ps.feedbackJson); }
    catch { return []; }
  }

  openFeedbackDrawer(ps: PayslipItem): void {
    this.feedbackReply = '';
    this.feedbackSlip.set(ps);
  }

  sendFeedbackReply(resolve: boolean): void {
    const ps = this.feedbackSlip();
    if (!ps) return;
    if (!this.feedbackReply.trim() && !resolve) return;
    this.sendingFeedback.set(true);
    this.payrollService.submitPayslipFeedback(ps.id, this.feedbackReply.trim(), resolve).subscribe({
      next: (res) => {
        this.sendingFeedback.set(false);
        if (res.success && res.data) {
          this.feedbackReply = '';
          this.feedbackSlip.set(res.data);
          this.payslips.update((list) => list.map((x) => (x.id === res.data.id ? res.data : x)));
          this.toastService.show('Thành công', resolve ? 'Đã giải quyết thắc mắc.' : 'Đã gửi phản hồi.', 'success');
        }
      },
      error: () => this.sendingFeedback.set(false)
    });
  }

  readonly workflowSteps = [
    { key: 'Draft', label: '1. Kế toán tạo kỳ' },
    { key: 'Calculated', label: '2. Kế toán tính lương' },
    { key: 'PendingApproval', label: '3. Giám đốc phê duyệt' },
    { key: 'Approved', label: '4. Đã duyệt' },
    { key: 'Paid', label: '5. Kế toán xác nhận chi trả' },
    { key: 'TaxFiled', label: '6. Đã chốt thuế 🔒' }
  ];

  private periodId = 0;
  readonly period = signal<PayrollPeriodItem | null>(null);
  readonly payslips = signal<PayslipItem[]>([]);
  readonly loading = signal(true);
  readonly calculating = signal(false);
  readonly acting = signal(false);
  readonly savingAdjust = signal(false);
  readonly adjustingSlip = signal<PayslipItem | null>(null);
  readonly breakdownSlip = signal<PayslipItem | null>(null);
  readonly showRejectModal = signal(false);

  breakdownRows(): { label: string; formula: string; amount: number }[] {
    const raw = this.breakdownSlip()?.calculationBreakdownJson;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : (parsed.items ?? []);
    }
    catch { return []; }
  }

  salaryModeLabel(ps: PayslipItem): string {
    if (ps.employmentTypeSnapshot === 'Probation') return 'Thử việc';
    if (ps.employmentTypeSnapshot === 'PartTime') return 'Part-time';
    if (ps.employmentTypeSnapshot === 'Intern') return 'Thực tập';
    return `Chính thức - ${ps.salaryTypeSnapshot || 'Gross'}`;
  }
  rejectComment = '';

  adjustForm = {
    allowances: 0,
    bonus: 0,
    otherDeductions: 0,
    notes: '',
    netSalaryOverride: null as number | null,
    netSalaryOverrideReason: ''
  };

  readonly canManagePayroll = computed(() => this.authService.hasPermission('payroll.manage'));
  readonly isSuperAdmin = computed(() => this.authService.userRole() === 'SuperAdmin');
  readonly isAccountingTeam = computed(() => this.authService.hasPermission('payroll.manage'));
  readonly canApprovePayroll = computed(() => this.authService.hasPermission('payroll.approve'));
  readonly preFlight = signal<PreFlightCheckResult | null>(null);
  readonly showEmergencyUnlockModal = signal(false);
  readonly showApproveModal = signal(false);
  emergencyUnlockReason = '';
  approveComment = '';

  readonly currentStepIndex = computed(() => {
    const s = this.period()?.status;
    if (s === 'Open') return 0;
    if (s === 'Processing') return 1;
    if (s === 'Closed') return 4;
    const idx = this.workflowSteps.findIndex((st) => st.key === s);
    return idx >= 0 ? idx : 0;
  });

  readonly isLocked = computed(() => {
    const s = this.period()?.status;
    return s !== 'Draft' && s !== 'Calculated' && s !== 'Open' && s !== 'Processing';
  });

  readonly totalGross = computed(() => this.payslips().reduce((s, p) => s + p.grossSalary, 0));
  readonly totalInsurance = computed(() => this.payslips().reduce((s, p) => s + p.bhxH_Employee + p.bhyT_Employee + p.bhtN_Employee, 0));
  readonly totalPit = computed(() => this.payslips().reduce((s, p) => s + p.piT_Tax, 0));
  readonly totalNet = computed(() => this.payslips().reduce((s, p) => s + p.netSalary, 0));

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      this.periodId = Number(params.get('id'));
      if (this.periodId) {
        this.loadData();
      }
    });
  }

  private loadData(): void {
    this.loading.set(true);
    this.payrollService.getPeriods().subscribe((res) => {
      if (res.success) {
        this.period.set(res.data.find((p) => p.id === this.periodId) ?? null);
      }
    });
    this.payrollService.getPayslipsByPeriod(this.periodId).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.payslips.set(res.data);
      },
      error: () => this.loading.set(false)
    });
    if (this.isAccountingTeam()) {
      this.taxPolicyService.preFlightCheck(this.periodId).subscribe({
        next: (res) => {
          if (res.success && res.data) this.preFlight.set(res.data);
        }
      });
    }
  }

  recalculateAll(): void {
    this.calculating.set(true);
    this.payrollService.calculatePeriod(this.periodId).subscribe({
      next: (res) => {
        this.calculating.set(false);
        if (res.success) {
          this.payslips.set(res.data);
          this.period.update((p) => (p && p.status === 'Draft' ? { ...p, status: 'Calculated' } : p));
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => {
        this.calculating.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tính lại.', 'danger');
      }
    });
  }

  openAdjustDrawer(ps: PayslipItem): void {
    if (this.isLocked() || !this.isAccountingTeam()) return;
    this.adjustForm = {
      allowances: ps.allowances,
      bonus: ps.bonus,
      otherDeductions: ps.otherDeductions,
      notes: ps.notes ?? '',
      netSalaryOverride: ps.netSalaryOverride ?? null,
      netSalaryOverrideReason: ps.netSalaryOverrideReason ?? ''
    };
    this.adjustingSlip.set(ps);
  }

  saveAdjustment(): void {
    const ps = this.adjustingSlip();
    if (!ps) return;
    if (this.adjustForm.netSalaryOverride != null) {
      if (this.adjustForm.netSalaryOverride < 0) {
        this.toastService.show('Giá trị không hợp lệ', 'Thực nhận điều chỉnh không được âm.', 'warning');
        return;
      }
      if (!this.adjustForm.netSalaryOverrideReason.trim()) {
        this.toastService.show('Thiếu lý do', 'Vui lòng nhập lý do điều chỉnh thực nhận.', 'warning');
        return;
      }
    }
    this.savingAdjust.set(true);
    this.payrollService.updatePayslipAdjustment(ps.id, {
      ...this.adjustForm,
      netSalaryOverride: this.adjustForm.netSalaryOverride ?? null,
      netSalaryOverrideReason: this.adjustForm.netSalaryOverride != null ? this.adjustForm.netSalaryOverrideReason.trim() : null
    }).subscribe({
      next: (res) => {
        this.savingAdjust.set(false);
        if (res.success) {
          this.payslips.update((list) => list.map((item) => (item.id === ps.id ? res.data : item)));
          this.adjustingSlip.set(null);
          this.toastService.show('Đã cập nhật', res.message, 'success');
        }
      },
      error: (err) => {
        this.savingAdjust.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật.', 'danger');
      }
    });
  }

  submitForApproval(): void {
    this.acting.set(true);
    this.payrollService.submitPeriod(this.periodId).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.period.set(res.data);
          this.toastService.show('Đã trình duyệt', res.message, 'info');
        }
      },
      error: () => this.acting.set(false)
    });
  }

  approvePayroll(): void {
    this.acting.set(true);
    this.payrollService.approvePeriod(this.periodId).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.period.set(res.data);
          this.toastService.show('Đã phê duyệt', res.message, 'success');
        }
      },
      error: () => this.acting.set(false)
    });
  }

  openRejectModal(): void {
    this.rejectComment = '';
    this.showRejectModal.set(true);
  }

  rejectPayroll(): void {
    if (!this.rejectComment.trim()) return;
    this.acting.set(true);
    this.payrollService.rejectPeriod(this.periodId, this.rejectComment.trim()).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.showRejectModal.set(false);
          this.period.set(res.data);
          this.toastService.show('Đã trả lại', res.message, 'warning');
        }
      },
      error: () => this.acting.set(false)
    });
  }

  exportExcel(): void {
    this.payrollService.exportPayrollExcel(this.periodId).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BangLuong_${this.period()?.periodCode || this.periodId}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  exportBankTransfer(): void {
    this.payrollService.exportBankTransferExcel(this.periodId).subscribe((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ChuyenKhoan_NH_${this.period()?.periodCode || this.periodId}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  openApproveModal(): void {
    this.approveComment = '';
    this.showApproveModal.set(true);
  }

  confirmApprovePayroll(): void {
    this.acting.set(true);
    this.payrollService.approvePeriod(this.periodId, this.approveComment.trim() || undefined).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.showApproveModal.set(false);
          this.period.set(res.data);
          this.toastService.show('Đã phê duyệt', res.message, 'success');
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể phê duyệt.', 'danger');
      }
    });
  }

  markPaid(): void {
    this.acting.set(true);
    this.payrollService.publishPeriod(this.periodId).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.period.set(res.data);
          this.toastService.show('Thành công', 'Đã xác nhận chi trả (Paid).', 'success');
        }
      },
      error: () => this.acting.set(false)
    });
  }

  markTaxFiled(): void {
    this.acting.set(true);
    this.taxPolicyService.markTaxFiled(this.periodId).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.loadData();
          this.toastService.show('Thành công', 'Đã chốt kê khai thuế (TaxFiled).', 'success');
        }
      },
      error: () => this.acting.set(false)
    });
  }

  openEmergencyUnlockModal(): void {
    this.emergencyUnlockReason = '';
    this.showEmergencyUnlockModal.set(true);
  }

  confirmEmergencyUnlock(): void {
    if (this.emergencyUnlockReason.trim().length < 10) return;
    this.acting.set(true);
    this.taxPolicyService.emergencyUnlock(this.periodId, this.emergencyUnlockReason.trim()).subscribe({
      next: (res) => {
        this.acting.set(false);
        if (res.success) {
          this.showEmergencyUnlockModal.set(false);
          this.loadData();
          this.toastService.show('Đã mở khóa', 'Kỳ lương đã được mở khóa khẩn cấp.', 'warning');
        }
      },
      error: (err) => {
        this.acting.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể mở khóa.', 'danger');
      }
    });
  }

  exportAccountingBankTransfer(): void {
    this.taxPolicyService.exportAccountingBankTransfer(this.periodId).subscribe((blob) => this.downloadBlob(blob, `ChuyenKhoan_${this.periodId}.xlsx`));
  }

  exportTaxDeclaration(): void {
    this.taxPolicyService.exportTaxDeclaration(this.periodId).subscribe((blob) => this.downloadBlob(blob, `ToKhaiTNCN_${this.periodId}.xlsx`));
  }

  exportInsuranceSummary(): void {
    this.taxPolicyService.exportInsuranceSummary(this.periodId).subscribe((blob) => this.downloadBlob(blob, `TongHopBHXH_${this.periodId}.xlsx`));
  }

  private downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }
}
