import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertTriangle, ArrowLeft, Calculator, CheckCircle2, Download, LucideAngularModule, MessageSquare, RotateCcw, SendHorizonal } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { PayrollService } from '../../core/services/payroll.service';
import { PreFlightCheckResult, TaxPolicyService } from '../../core/services/tax-policy.service';
import { ToastService } from '../../core/services/toast.service';
import { PayrollPeriodItem, PayslipItem } from '../../core/models/payroll.model';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkModalComponent, LarkSkeletonComponent, LarkPageHeaderComponent, LarkStatComponent } from '../../shared/lark-ui';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { PayslipFeedbackThreadComponent, feedbackState, readFeedback } from './payslip-feedback-thread.component';

interface PreFlightPerson {
  code: string;
  name: string;
  detail?: string;
}

interface PreFlightGroup {
  key: string;
  label: string;
  people: PreFlightPerson[];
}

interface PreFlightSection {
  key: 'blocking' | 'warning';
  title: string;
  total: number;
  groups: PreFlightGroup[];
}

/** Gom các thông báo "MÃ (Họ tên): nội dung" có cùng nội dung; số liệu riêng từng người được tách ra `detail`. */
function groupPreFlightMessages(section: string, messages: string[]): PreFlightGroup[] {
  const groups = new Map<string, PreFlightGroup>();
  for (const message of messages) {
    const match = /^(\S+) \((.*?)\): (.+)$/.exec(message);
    let label = (match ? match[3] : message).replace(/\.$/, '');
    let detail: string | undefined;
    if (match) {
      const negative = /^(Thực lĩnh bị âm) \((.+)\)$/.exec(label);
      const change = /^(Thực lĩnh biến động) (\S+%) (so với tháng trước)$/.exec(label);
      if (negative) [, label, detail] = negative;
      else if (change) {
        label = `${change[1]} lớn ${change[3]}`;
        detail = change[2];
      }
    }
    const key = `${section}:${label}`;
    const group = groups.get(key) ?? { key, label, people: [] };
    if (match) group.people.push({ code: match[1], name: match[2], detail });
    groups.set(key, group);
  }
  return [...groups.values()];
}

@Component({
  selector: 'app-payroll-detail',
  standalone: true,
  imports: [LarkStatComponent, LarkPageHeaderComponent, StatusTranslatePipe, PayslipFeedbackThreadComponent, CommonModule, FormsModule, RouterLink, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent, LarkDrawerComponent, LarkModalComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-4">
      <a routerLink="/payroll/periods" class="inline-flex items-center gap-1.5 text-[13px] text-lark-subtext hover:text-lark-primary">
        <lucide-icon [img]="ArrowLeftIcon" class="w-4 h-4"></lucide-icon>
        Danh sách kỳ lương
      </a>
      <lark-page-header [heading]="'Bảng lương ' + (period() ? 'tháng ' + period()!.month + '/' + period()!.year : '')">
      @if (openFeedbackCount() > 0) {
        <button
          type="button"
          data-testid="open-feedback"
          (click)="openFeedbackList()"
          class="h-[36px] px-3 rounded-[6px] bg-red-50 border border-red-200 text-lark-danger text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-red-100 transition-colors"
        >
          <lucide-icon [img]="ChatIcon" class="w-4 h-4"></lucide-icon>
          Xử lý {{ openFeedbackCount() }} thắc mắc
        </button>
      } @else if (feedbackSlips().length > 0) {
        <lark-button variant="secondary" (click)="openFeedbackList()">
          <lucide-icon [img]="ChatIcon" class="w-4 h-4"></lucide-icon>
          Thắc mắc đã giải quyết ({{ feedbackSlips().length }})
        </lark-button>
      }
      @if (canUsePayroll() && (period()?.status === 'Approved' || period()?.status === 'Paid' || period()?.status === 'TaxFiled')) {
        <lark-button variant="secondary" (click)="exportAccountingBankTransfer()">
          <lucide-icon [img]="DownloadIcon" class="w-4 h-4"></lucide-icon>
          Xuất tệp Ngân hàng
        </lark-button>
      }
      @if (canUsePayroll() && (period()?.status === 'Paid' || period()?.status === 'TaxFiled')) {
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
        Xuất Excel
      </lark-button>
      @if (canManagePayroll() && !isLocked()) {
        <lark-button variant="secondary" [loading]="calculating()" (click)="recalculateAll()">
          <lucide-icon [img]="CalcIcon" class="w-4 h-4"></lucide-icon>
          Tính lại toàn bộ
        </lark-button>
      }
      @if (canManagePayroll() && period()?.status === 'Calculated' && payslips().length > 0) {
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
          Trả lại bộ phận Lương &amp; Phúc lợi
        </lark-button>
        <lark-button variant="primary" [loading]="acting()" (click)="openApproveModal()">
          <lucide-icon [img]="ApproveIcon" class="w-4 h-4"></lucide-icon>
          Phê duyệt kỳ lương
        </lark-button>
      }
      @if (canPayPayroll() && (period()?.status === 'Approved' || period()?.status === 'Locked')) {
        <lark-button variant="primary" [loading]="acting()" (click)="markPaid()">
          Xác nhận Đã chi trả
        </lark-button>
      }
      @if (canUsePayroll() && period()?.status === 'Paid') {
        <lark-button variant="primary" [loading]="acting()" (click)="markTaxFiled()">
          Chốt Đã nộp tờ khai thuế
        </lark-button>
      }
      @if (canApprovePayroll() && (period()?.status === 'Approved' || period()?.status === 'Paid' || period()?.status === 'TaxFiled')) {
        <lark-button variant="danger" [loading]="acting()" (click)="openEmergencyUnlockModal()">
          Mở khóa khẩn cấp
        </lark-button>
      }
      </lark-page-header>

      <!-- 6-step Payroll Workflow Stepper -->
      @if (period()) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] px-5 py-4 overflow-x-auto">
          <div class="flex items-center justify-between min-w-[640px] gap-2">
            @for (step of workflowSteps; track step.key; let idx = $index) {
              <div class="flex items-center flex-1 last:flex-none">
                <div class="flex items-center gap-2">
                  <span
                    class="w-6 h-6 rounded-full text-[12px] font-semibold flex items-center justify-center shrink-0"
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
                    class="text-[13px] whitespace-nowrap"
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
      @if (preFlightSections().length > 0) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3 text-[13px]">
          <div class="font-semibold text-lark-text">Kiểm tra trước trình duyệt</div>
          <div class="grid gap-3 items-start" [ngClass]="preFlightSections().length > 1 ? 'lg:grid-cols-2' : ''">
            @for (section of preFlightSections(); track section.key) {
              <div
                class="min-w-0 p-3 rounded-[6px] border space-y-3"
                [ngClass]="section.key === 'blocking' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-amber-50 border-amber-200 text-amber-800'"
              >
                <div class="font-semibold">{{ section.title }} ({{ section.total }})</div>
                @for (group of section.groups; track group.key) {
                  <div class="space-y-1.5">
                    <div class="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span class="font-medium">{{ group.label }}</span>
                      @if (group.people.length > 0) {
                        <span class="shrink-0 text-[12px]">{{ group.people.length }} nhân viên</span>
                      }
                    </div>
                    @if (group.people.length > 0) {
                      <div class="flex flex-wrap gap-1.5">
                        @for (person of visiblePeople(group); track $index) {
                          <span class="max-w-full px-2 py-0.5 rounded-[4px] bg-lark-surface border border-lark-border text-[12px] text-lark-text break-words">
                            <span class="font-medium">{{ person.code }}</span> {{ person.name }}
                            @if (person.detail) {
                              <span class="font-semibold tabular-nums">· {{ person.detail }}</span>
                            }
                          </span>
                        }
                        @if (group.people.length > preFlightPreviewCount) {
                          <button
                            type="button"
                            class="px-2 py-0.5 text-[12px] font-semibold underline underline-offset-2"
                            [attr.aria-expanded]="expandedPreFlight().has(group.key)"
                            [attr.aria-label]="(expandedPreFlight().has(group.key) ? 'Thu gọn: ' : 'Xem tất cả: ') + group.label"
                            (click)="togglePreFlightGroup(group.key)"
                          >
                            {{ expandedPreFlight().has(group.key) ? 'Thu gọn' : 'Xem thêm ' + (group.people.length - preFlightPreviewCount) }}
                          </button>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </div>
        </div>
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
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <lark-stat label="Tổng thu nhập" [value]="(totalGross() | number:'1.0-0') + ' ₫'"></lark-stat>
        <lark-stat label="Bảo hiểm nhân viên đóng" [value]="(totalInsurance() | number:'1.0-0') + ' ₫'"></lark-stat>
        <lark-stat label="Thuế thu nhập cá nhân" [value]="(totalPit() | number:'1.0-0') + ' ₫'" tone="warning"></lark-stat>
        <lark-stat label="Thực lĩnh" [value]="(totalNet() | number:'1.0-0') + ' ₫'" tone="primary"></lark-stat>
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
                  <th class="py-3 px-4 sticky left-0 bg-lark-canvas z-20 min-w-[170px] sm:min-w-[200px] border-r border-lark-border">Nhân viên</th>
                  <th class="py-3 px-2 text-right">Công / Làm thêm</th>
                  <th class="py-3 px-2 text-right">Lương cơ bản</th>
                  <th class="py-3 px-2 text-right">Phụ cấp</th>
                  <th class="py-3 px-2 text-right">Tiền làm thêm giờ</th>
                  <th class="py-3 px-2 text-right">Thưởng</th>
                  <th class="py-3 px-2 text-right">Tổng thu nhập</th>
                  <th class="py-3 px-2 text-right">BH (10.5%)</th>
                  <th class="py-3 px-2 text-right">Thuế TNCN</th>
                  <th class="py-3 px-2 text-right">Khấu trừ khác</th>
                  <th class="py-3 px-4 sm:sticky right-0 bg-lark-canvas z-20 min-w-[120px] text-right border-l border-lark-border">Thực lĩnh</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (ps of payslips(); track ps.id) {
                  <tr class="h-[52px] hover:bg-[#F7F8FA]">
                    <td class="py-2 px-4 sticky left-0 bg-white z-10 border-r border-lark-border">
                      <div class="font-medium text-lark-text">{{ ps.employeeName }}</div>
                      <div class="text-[12px] text-lark-muted">{{ ps.employeeCode }} · {{ ps.departmentName }}</div>
                      <div class="sm:hidden mt-0.5 font-bold text-lark-primary tabular-nums">{{ ps.netSalary | number:'1.0-0' }} ₫</div>
                      <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span class="px-1.5 py-0.2 rounded bg-lark-canvas border border-lark-border text-[12px] font-medium text-lark-subtext">
                          {{ salaryModeLabel(ps) }}
                        </span>
                        @if (ps.calculationBreakdownJson) {
                          <button type="button" (click)="breakdownSlip.set(ps)" class="text-[12px] text-lark-primary hover:underline">
                            Chi tiết cách tính
                          </button>
                        }
                        @if (ps.hasOpenFeedback || ps.feedbackJson) {
                          <button
                            type="button"
                            (click)="openFeedbackDrawer(ps)"
                            class="text-[12px] font-semibold hover:underline"
                            [ngClass]="ps.hasOpenFeedback ? 'text-lark-danger' : 'text-lark-subtext'"
                          >
                            {{ ps.hasOpenFeedback ? '● Thắc mắc' : 'Xem trao đổi' }}
                          </button>
                        }
                      </div>
                    </td>
                    <td class="py-2 px-2 text-right tabular-nums whitespace-nowrap text-lark-subtext">
                      {{ ps.actualWorkDays }}/{{ ps.standardWorkDays }}
                      @if (ps.overtimeHours > 0) {
                        <span class="text-[12px] text-lark-primary block whitespace-nowrap">+{{ ps.overtimeHours }} giờ</span>
                      }
                    </td>
                    <td class="py-2 px-2 text-right tabular-nums whitespace-nowrap">{{ ps.baseSalary | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-2 text-right tabular-nums whitespace-nowrap"
                      [class.cursor-pointer]="!isLocked() && canManagePayroll()"
                      [class.text-lark-primary]="!isLocked() && canManagePayroll()"
                      [class.underline]="!isLocked() && canManagePayroll()"
                    >
                      {{ ps.allowances | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-2 text-right tabular-nums whitespace-nowrap">{{ ps.overtimePay | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-2 text-right tabular-nums whitespace-nowrap"
                      [class.cursor-pointer]="!isLocked() && canManagePayroll()"
                      [class.text-lark-primary]="!isLocked() && canManagePayroll()"
                      [class.underline]="!isLocked() && canManagePayroll()"
                    >
                      {{ ps.bonus | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-2 text-right tabular-nums whitespace-nowrap font-medium">{{ ps.grossSalary | number:'1.0-0' }} ₫</td>
                    <td class="py-2 px-2 text-right tabular-nums whitespace-nowrap text-lark-subtext">
                      {{ (ps.bhxH_Employee + ps.bhyT_Employee + ps.bhtN_Employee) | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-2 text-right tabular-nums whitespace-nowrap text-lark-warning">{{ ps.piT_Tax | number:'1.0-0' }} ₫</td>
                    <td
                      (click)="openAdjustDrawer(ps)"
                      class="py-2 px-2 text-right tabular-nums whitespace-nowrap"
                      [class.cursor-pointer]="!isLocked() && canManagePayroll()"
                      [class.text-lark-primary]="!isLocked() && canManagePayroll()"
                      [class.underline]="!isLocked() && canManagePayroll()"
                    >
                      {{ ps.otherDeductions | number:'1.0-0' }} ₫
                    </td>
                    <td class="py-2 px-4 sm:sticky right-0 bg-white z-10 text-right border-l border-lark-border font-bold text-[#3370FF] tabular-nums">
                      {{ ps.netSalary | number:'1.0-0' }} ₫
                      @if (ps.netSalaryOverride != null) {
                        <span class="block text-[12px] font-medium text-lark-warning" [title]="ps.netSalaryOverrideReason || 'Kế toán điều chỉnh thực nhận'">Kế toán điều chỉnh</span>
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
              <span class="text-[12px] text-lark-muted">Để trống = tự động</span>
            </div>
            <input type="number" [(ngModel)]="adjustForm.netSalaryOverride" placeholder="Theo công thức thuế / BHXH" class="w-full px-3 border border-lark-border" />
            @if (adjustingSlip()?.autoNetSalary != null) {
              <div class="text-[12px] text-lark-muted">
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

      <!-- Khung xử lý thắc mắc phiếu lương: danh sách, rồi tới từng người -->
      <lark-drawer
        [open]="showFeedback()"
        [title]="feedbackSlip() ? 'Xử lý thắc mắc phiếu lương' : 'Thắc mắc phiếu lương'"
        [subtitle]="feedbackSlip() ? (feedbackSlip()!.employeeCode + ' - ' + feedbackSlip()!.employeeName) : (period() ? 'Tháng ' + period()!.month + '/' + period()!.year : '')"
        size="520px"
        (closed)="closeFeedback()"
      >
        @if (feedbackSlip(); as slip) {
          <div class="space-y-4 text-[13px]">
            <div class="flex items-center justify-between gap-2">
              @if (feedbackSlips().length > 1) {
                <button type="button" (click)="feedbackSlip.set(null)" class="inline-flex items-center gap-1.5 text-lark-subtext hover:text-lark-primary">
                  <lucide-icon [img]="ArrowLeftIcon" class="w-4 h-4"></lucide-icon>
                  Danh sách thắc mắc
                </button>
              }
              @if (stateOf(slip); as state) {
                <lark-badge [variant]="state.variant">{{ state.label }}</lark-badge>
              }
            </div>

            <!-- Số liệu của phiếu lương để đối chiếu -->
            <div class="rounded-[8px] border border-lark-border p-3 space-y-2">
              <div class="grid grid-cols-2 gap-x-6 gap-y-1.5">
                @for (item of slipFigures(slip); track item.label) {
                  <div class="flex justify-between gap-2">
                    <span class="text-lark-subtext">{{ item.label }}</span>
                    <span class="font-medium tabular-nums whitespace-nowrap">{{ item.value }}</span>
                  </div>
                }
              </div>
              <div class="flex flex-wrap gap-x-4 gap-y-1 pt-2 border-t border-lark-border">
                @if (slip.calculationBreakdownJson) {
                  <button type="button" (click)="breakdownSlip.set(slip)" class="text-lark-primary hover:underline">Chi tiết cách tính</button>
                }
                @if (!isLocked() && canManagePayroll()) {
                  <button type="button" (click)="editFromFeedback(slip)" class="text-lark-primary hover:underline">Sửa phiếu lương này</button>
                }
              </div>
            </div>

            <app-payslip-feedback-thread [messages]="messagesOf(slip)"></app-payslip-feedback-thread>

            @if (isOwnSlip(slip)) {
              <div class="p-3 rounded-[8px] bg-lark-canvas text-lark-subtext">
                Đây là phiếu lương của bạn nên người khác sẽ xử lý: đồng nghiệp phụ trách lương hoặc Giám đốc.
              </div>
            } @else if (canAnswerFeedback()) {
              <div class="pt-3 border-t border-lark-border space-y-3">
                @if (slip.hasOpenFeedback) {
                  <fieldset class="space-y-2">
                    <legend class="font-medium mb-1.5">Kết quả xử lý</legend>
                    <label class="flex items-start gap-2 cursor-pointer">
                      <input type="radio" name="feedbackOutcome" value="reply" [(ngModel)]="feedbackOutcome" class="mt-0.5" />
                      <span>Trả lời, chưa kết thúc</span>
                    </label>
                    <label class="flex items-start gap-2 cursor-pointer">
                      <input type="radio" name="feedbackOutcome" value="explained" [(ngModel)]="feedbackOutcome" class="mt-0.5" />
                      <span>{{ isLocked() ? 'Phiếu lương đúng, đã giải thích xong' : 'Đã giải thích hoặc đã sửa phiếu lương' }}</span>
                    </label>
                    @if (canCorrectNextPeriod()) {
                      <label class="flex items-start gap-2 cursor-pointer">
                        <input type="radio" name="feedbackOutcome" value="correct" [(ngModel)]="feedbackOutcome" class="mt-0.5" />
                        <span>Phiếu lương sai, xử lý vào kỳ lương sau</span>
                      </label>
                    }
                  </fieldset>
                }

                @if (feedbackOutcome === 'correct' && slip.hasOpenFeedback) {
                  <div class="p-3 rounded-[8px] border border-lark-border space-y-2">
                    <div class="grid grid-cols-2 gap-3">
                      <div>
                        <label for="correctionType" class="block font-medium mb-1">Hình thức</label>
                        <select id="correctionType" [(ngModel)]="correctionType" class="w-full px-3 border border-lark-border">
                          <option value="add">Bù thêm cho nhân viên</option>
                          <option value="subtract">Trừ lại phần trả thừa</option>
                        </select>
                      </div>
                      <div>
                        <label for="correctionAmount" class="block font-medium mb-1">Số tiền (₫) *</label>
                        <input id="correctionAmount" type="number" min="1" step="1000" [(ngModel)]="correctionAmount" class="w-full px-3 border border-lark-border" />
                      </div>
                    </div>
                    <p class="text-[12px] text-lark-subtext">
                      {{ correctionType === 'add'
                        ? 'Cộng vào cột Thưởng khi tính kỳ lương kế tiếp và có tính thuế TNCN.'
                        : 'Trừ ở cột Khấu trừ khác khi tính kỳ lương kế tiếp.' }}
                      Phiếu lương kỳ này giữ nguyên.
                    </p>
                  </div>
                }

                <div>
                  <label for="feedbackReply" class="block font-medium mb-1">Nội dung gửi nhân viên *</label>
                  <textarea id="feedbackReply" [(ngModel)]="feedbackReply" rows="3" maxlength="2000" placeholder="Nhập câu trả lời, nêu rõ lý do và số liệu..." class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
                </div>
                <div class="flex justify-end">
                  <lark-button variant="primary" [loading]="sendingFeedback()" [disabled]="sendingFeedback() || !canSendFeedback(slip)" (click)="sendFeedbackReply()">
                    {{ feedbackOutcome === 'reply' || !slip.hasOpenFeedback ? 'Gửi trả lời' : 'Gửi và kết thúc thắc mắc' }}
                  </lark-button>
                </div>
              </div>
            }
          </div>
        } @else {
          <div class="space-y-2 text-[13px]" data-testid="feedback-list">
            @for (slip of feedbackSlips(); track slip.id) {
              <button type="button" (click)="openFeedbackDrawer(slip)" class="w-full text-left p-3 rounded-[8px] border border-lark-border hover:bg-lark-rowHover transition-colors">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-medium text-lark-text">{{ slip.employeeName }}</span>
                  @if (stateOf(slip); as state) {
                    <lark-badge [variant]="state.variant">{{ state.label }}</lark-badge>
                  }
                </div>
                <div class="text-[12px] text-lark-muted">{{ slip.employeeCode }} · {{ slip.departmentName }}</div>
                @if (lastMessage(slip); as last) {
                  <div class="mt-1.5 text-lark-subtext line-clamp-2">{{ last.message }}</div>
                  <div class="mt-1 text-[12px] text-lark-muted">{{ last.senderName }} · {{ last.createdAt | date:'dd/MM/yyyy HH:mm' }}</div>
                }
              </button>
            }
          </div>
        }
      </lark-drawer>

      <!-- Breakdown Modal: đặt sau khung thắc mắc để nổi lên trên khi mở từ đó -->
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
                <div class="text-[12px] text-lark-muted">{{ row.formula }}</div>
              </div>
              <div class="font-semibold tabular-nums" [ngClass]="row.amount < 0 ? 'text-lark-danger' : 'text-lark-text'">
                {{ row.amount | number:'1.0-0' }} ₫
              </div>
            </div>
          }
        </div>
      </lark-modal>

      <!-- Emergency Unlock Modal (SuperAdmin only) -->
      <lark-modal [open]="showEmergencyUnlockModal()" title="Mở khóa khẩn cấp kỳ lương" (closed)="showEmergencyUnlockModal.set(false)">
        <div class="space-y-3 text-[13px]">
          <div class="p-3 rounded-[6px] bg-red-50 border border-red-200 text-red-700">
            @if (period()?.status === 'TaxFiled') {
              <strong>CẢNH BÁO ĐỎ:</strong> Kỳ lương này đã chốt kê khai thuế. Việc mở khóa sẽ đưa kỳ lương về trạng thái mở để khai bổ sung và ghi nhật ký hệ thống!
            } @else {
              Thao tác này sẽ mở khóa kỳ lương về trạng thái <strong>Đã tính lương</strong> và gửi thông báo tới toàn bộ Kế toán.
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
            <p class="text-lark-subtext">Bộ phận Lương &amp; Phúc lợi tính lương, Giám đốc duyệt, sau đó Kế toán chi trả. Người đã tính hoặc điều chỉnh kỳ lương này không được tự duyệt.</p>
            <textarea rows="3" [(ngModel)]="approveComment" placeholder="Ghi chú phê duyệt (không bắt buộc)" class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea>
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
  private readonly router = inject(Router);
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
  /** Mọi phiếu có trao đổi, phiếu đang mở đứng trước. */
  readonly feedbackSlips = computed(() =>
    this.payslips()
      .filter((p) => p.hasOpenFeedback || p.feedbackJson)
      .sort((a, b) => Number(!!b.hasOpenFeedback) - Number(!!a.hasOpenFeedback))
  );
  readonly showFeedback = signal(false);
  readonly feedbackSlip = signal<PayslipItem | null>(null);
  readonly sendingFeedback = signal(false);
  feedbackReply = '';
  feedbackOutcome: 'reply' | 'explained' | 'correct' = 'reply';
  correctionType: 'add' | 'subtract' = 'add';
  correctionAmount: number | null = null;

  readonly messagesOf = readFeedback;
  readonly stateOf = feedbackState;

  readonly canAnswerFeedback = computed(() => this.canManagePayroll() || this.canApprovePayroll());
  /** Kỳ đã chi trả thì không sửa phiếu cũ, phần sai lệch chuyển sang kỳ sau. */
  readonly canCorrectNextPeriod = computed(() =>
    this.canManagePayroll() && ['Paid', 'TaxFiled'].includes(this.period()?.status ?? '')
  );

  lastMessage(ps: PayslipItem) {
    return readFeedback(ps).at(-1) ?? null;
  }

  isOwnSlip(ps: PayslipItem): boolean {
    return ps.employeeId === this.authService.currentUser()?.employeeId;
  }

  slipFigures(ps: PayslipItem): { label: string; value: string }[] {
    const money = (value: number) => `${Math.round(value).toLocaleString('vi-VN')} ₫`;
    return [
      { label: 'Công', value: `${ps.actualWorkDays}/${ps.standardWorkDays}` },
      { label: 'Làm thêm', value: `${ps.overtimeHours} giờ` },
      { label: 'Lương cơ bản', value: money(ps.baseSalary) },
      { label: 'Tiền làm thêm', value: money(ps.overtimePay) },
      { label: 'Phụ cấp', value: money(ps.allowances) },
      { label: 'Thưởng', value: money(ps.bonus) },
      { label: 'Bảo hiểm', value: money(ps.bhxH_Employee + ps.bhyT_Employee + ps.bhtN_Employee) },
      { label: 'Thuế TNCN', value: money(ps.piT_Tax) },
      { label: 'Khấu trừ khác', value: money(ps.otherDeductions) },
      { label: 'Thực lĩnh', value: money(ps.netSalary) }
    ];
  }

  openFeedbackList(): void {
    const slips = this.feedbackSlips();
    if (slips.length === 1) {
      this.openFeedbackDrawer(slips[0]);
      return;
    }
    this.feedbackSlip.set(null);
    this.showFeedback.set(true);
  }

  openFeedbackDrawer(ps: PayslipItem): void {
    this.resetFeedbackForm();
    this.feedbackSlip.set(ps);
    this.showFeedback.set(true);
  }

  closeFeedback(): void {
    this.showFeedback.set(false);
    this.feedbackSlip.set(null);
  }

  editFromFeedback(ps: PayslipItem): void {
    this.closeFeedback();
    this.openAdjustDrawer(ps);
  }

  private resetFeedbackForm(): void {
    this.feedbackReply = '';
    this.feedbackOutcome = 'reply';
    this.correctionType = 'add';
    this.correctionAmount = null;
  }

  canSendFeedback(ps: PayslipItem): boolean {
    if (!this.feedbackReply.trim()) return false;
    return !ps.hasOpenFeedback || this.feedbackOutcome !== 'correct' || (this.correctionAmount ?? 0) > 0;
  }

  sendFeedbackReply(): void {
    const ps = this.feedbackSlip();
    if (!ps || this.sendingFeedback() || !this.canSendFeedback(ps)) return;
    const resolve = !!ps.hasOpenFeedback && this.feedbackOutcome !== 'reply';
    const amount = resolve && this.feedbackOutcome === 'correct'
      ? (this.correctionType === 'add' ? 1 : -1) * this.correctionAmount!
      : null;
    this.sendingFeedback.set(true);
    this.payrollService.submitPayslipFeedback(ps.id, this.feedbackReply.trim(), resolve, amount).subscribe({
      next: (res) => {
        this.sendingFeedback.set(false);
        if (res.success && res.data) {
          this.resetFeedbackForm();
          this.payslips.update((list) => list.map((x) => (x.id === res.data.id ? res.data : x)));
          this.feedbackSlip.set(res.data);
          this.toastService.show('Thành công', resolve ? 'Đã kết thúc thắc mắc và báo cho nhân viên.' : 'Đã gửi trả lời cho nhân viên.', 'success');
        }
      },
      error: (err) => {
        this.sendingFeedback.set(false);
        this.toastService.show('Chưa gửi được', err?.error?.message || 'Vui lòng thử lại.', 'danger');
      }
    });
  }

  readonly workflowSteps = [
    { key: 'Draft', label: '1. Tạo kỳ lương' },
    { key: 'Calculated', label: '2. Tính lương' },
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
    if (ps.employmentTypeSnapshot === 'PartTime') return 'Bán thời gian';
    if (ps.employmentTypeSnapshot === 'Intern') return 'Thực tập';
    return `Chính thức - ${ps.salaryTypeSnapshot === 'Net' ? 'Lương thực nhận' : 'Lương gộp'}`;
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
  readonly canPayPayroll = computed(() => this.authService.hasPermission('payroll.pay'));
  readonly canUsePayroll = computed(() => this.canManagePayroll() || this.canPayPayroll());
  readonly canApprovePayroll = computed(() => this.authService.hasPermission('payroll.approve'));
  readonly preFlight = signal<PreFlightCheckResult | null>(null);
  readonly preFlightPreviewCount = 6;
  readonly expandedPreFlight = signal<ReadonlySet<string>>(new Set());
  readonly preFlightSections = computed<PreFlightSection[]>(() => {
    const pf = this.preFlight();
    if (!pf) return [];
    const sections: PreFlightSection[] = [
      { key: 'blocking', title: 'Lỗi chặn trình duyệt', total: pf.blockingErrors.length, groups: groupPreFlightMessages('blocking', pf.blockingErrors) },
      { key: 'warning', title: 'Cảnh báo kiểm tra', total: pf.warnings.length, groups: groupPreFlightMessages('warning', pf.warnings) }
    ];
    return sections.filter((section) => section.total > 0);
  });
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
    // Bấm thông báo khi đang đứng sẵn ở kỳ lương này: tải lại để thấy tin nhắn mới.
    this.route.queryParamMap.subscribe((params) => {
      if (params.has('feedback') && !this.loading()) this.loadData();
    });
  }

  private openFeedbackFromLink(): void {
    const id = Number(this.route.snapshot.queryParamMap.get('feedback'));
    if (!id) return;
    const target = this.payslips().find((p) => p.id === id);
    if (target) this.openFeedbackDrawer(target);
    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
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
        if (res.success) {
          this.payslips.set(res.data);
          this.openFeedbackFromLink();
        }
      },
      error: () => this.loading.set(false)
    });
    this.refreshPreFlight();
  }

  private refreshPreFlight(): void {
    if (!this.canUsePayroll()) return;
    this.taxPolicyService.preFlightCheck(this.periodId).subscribe({
      next: (res) => {
        if (res.success && res.data) this.preFlight.set(res.data);
      }
    });
  }

  visiblePeople(group: PreFlightGroup): PreFlightPerson[] {
    return this.expandedPreFlight().has(group.key) ? group.people : group.people.slice(0, this.preFlightPreviewCount);
  }

  togglePreFlightGroup(key: string): void {
    this.expandedPreFlight.update((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  recalculateAll(): void {
    this.calculating.set(true);
    this.payrollService.calculatePeriod(this.periodId).subscribe({
      next: (res) => {
        this.calculating.set(false);
        if (res.success) {
          this.payslips.set(res.data);
          this.period.update((p) => (p && p.status === 'Draft' ? { ...p, status: 'Calculated' } : p));
          this.refreshPreFlight();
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
    if (this.isLocked() || !this.canManagePayroll()) return;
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
          this.refreshPreFlight();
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
          this.toastService.show('Thành công', 'Đã xác nhận chi trả.', 'success');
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
          this.toastService.show('Thành công', 'Đã chốt kê khai thuế.', 'success');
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
