import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Plus,
  Search,
  UserCheck,
  LucideAngularModule
} from 'lucide-angular';
import { EmployeeListItem } from '../../core/models/core-hr.model';
import { ProbationResult, ProbationReview } from '../../core/models/probation-review.model';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ProbationReviewService } from '../../core/services/probation-review.service';
import {
  LifecycleChecklistTaskItem,
  OkrObjectiveItem,
  OnboardingOkrService,
  ProbationLinkedSummary
} from '../../core/services/onboarding-okr.service';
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

type FilterTab = 'all' | 'mine' | 'PendingSelfReview' | 'PendingManager' | 'PendingHRApproval' | 'Approved';

@Component({
  selector: 'app-probation-reviews',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslateModule,
    StatusTranslatePipe,
    LucideAngularModule,
    ConfirmModalComponent,
    LarkBadgeComponent,
    LarkButtonComponent,
    LarkDrawerComponent,
    LarkEmptyStateComponent,
    LarkModalComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-4">
      <!-- Header -->
      <div class="bg-white border border-[#DEE0E3] rounded-[8px] px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 class="text-[17px] font-semibold text-[#1F2329] flex items-center gap-2">
            <lucide-icon [img]="ClipboardIcon" class="w-5 h-5 text-lark-primary"></lucide-icon>
            Đánh giá thử việc &amp; Chuyển chính thức
          </h1>
          <p class="text-[12.5px] text-lark-subtext mt-0.5">
            Quy trình 3 bước khép kín: Nhân viên tự đánh giá → Quản lý chấm điểm → HR duyệt &amp; chuyển chính thức
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="relative">
            <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted absolute left-2.5 top-1/2 -translate-y-1/2"></lucide-icon>
            <input
              type="text"
              [(ngModel)]="keyword"
              (ngModelChange)="loadReviews()"
              placeholder="Tìm tên, mã NV..."
              class="h-[34px] w-48 pl-8 pr-2.5 rounded-[6px] border border-[#DEE0E3] text-[12.5px] focus:outline-none focus:border-lark-primary"
            />
          </div>

          @if (isHrOrAdmin()) {
            <lark-button variant="primary" (click)="openCreateModal()">
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
              Tạo phiếu đánh giá
            </lark-button>
          }
        </div>
      </div>

      <!-- Module Switcher (P2.4: Probation | Onboarding/Offboarding | OKR) -->
      <div class="bg-white border border-[#DEE0E3] rounded-[8px] px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
        <button type="button" (click)="switchModuleTab('probation')"
          [class]="moduleTab() === 'probation' ? 'bg-lark-primary text-white font-semibold' : 'text-lark-subtext hover:bg-lark-rowHover'"
          class="px-3.5 h-[32px] rounded-[6px] text-[12.5px] whitespace-nowrap transition-colors">
          Đánh giá thử việc
        </button>
        <button type="button" (click)="switchModuleTab('lifecycle')"
          [class]="moduleTab() === 'lifecycle' ? 'bg-lark-primary text-white font-semibold' : 'text-lark-subtext hover:bg-lark-rowHover'"
          class="px-3.5 h-[32px] rounded-[6px] text-[12.5px] whitespace-nowrap transition-colors">
          Onboarding / Offboarding
        </button>
        <button type="button" (click)="switchModuleTab('okr')"
          [class]="moduleTab() === 'okr' ? 'bg-lark-primary text-white font-semibold' : 'text-lark-subtext hover:bg-lark-rowHover'"
          class="px-3.5 h-[32px] rounded-[6px] text-[12.5px] whitespace-nowrap transition-colors">
          OKR &amp; Mục tiêu
        </button>
      </div>

      @if (moduleTab() === 'probation') {
      <!-- Status Tabs -->
      <div class="bg-white border border-[#DEE0E3] rounded-[8px] px-3 py-2 flex items-center gap-1 overflow-x-auto">
        @for (tab of statusTabs; track tab.key) {
          <button
            type="button"
            (click)="activeTab.set(tab.key)"
            [class]="activeTab() === tab.key ? 'bg-[#EBF2FF] text-lark-primary font-semibold' : 'text-lark-subtext hover:bg-lark-rowHover'"
            class="px-3 h-[32px] rounded-[6px] text-[12.5px] whitespace-nowrap transition-colors"
          >
            {{ tab.label }}
          </button>
        }
      </div>

      <!-- Table -->
      <div class="bg-white border border-[#DEE0E3] rounded-[8px] overflow-hidden">
        @if (loading()) {
          <div class="p-4"><lark-skeleton [rows]="5"></lark-skeleton></div>
        } @else if (filteredReviews().length === 0) {
          <lark-empty-state
            title="Chưa có phiếu đánh giá thử việc nào"
            description="Các phiếu đánh giá thử việc sẽ tự động khởi tạo trước ngày kết thúc thử việc 10 ngày hoặc do HR tạo thủ công."
          ></lark-empty-state>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-[#DEE0E3] bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th class="py-3 px-4">Nhân viên</th>
                  <th class="py-3 px-4">Phòng ban</th>
                  <th class="py-3 px-4">Thời gian thử việc</th>
                  <th class="py-3 px-4 text-center">Điểm đánh giá</th>
                  <th class="py-3 px-4">Kết quả</th>
                  <th class="py-3 px-4">Trạng thái</th>
                  <th class="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[#F0F1F5] text-[13px]">
                @for (r of filteredReviews(); track r.id) {
                  <tr class="hover:bg-[#F7F8FA] transition-colors">
                    <td class="py-2.5 px-4">
                      <div class="flex items-center gap-2.5">
                        <div class="w-8 h-8 rounded-full bg-[#EBF2FF] text-lark-primary text-[11px] font-semibold flex items-center justify-center shrink-0">
                          {{ initials(r.employeeName) }}
                        </div>
                        <div>
                          <div class="font-medium text-[#1F2329]">{{ r.employeeName }}</div>
                          <div class="text-[11.5px] text-lark-muted">{{ r.employeeCode }} · {{ r.positionName }}</div>
                        </div>
                      </div>
                    </td>
                    <td class="py-2.5 px-4 text-lark-subtext">{{ r.departmentName }}</td>
                    <td class="py-2.5 px-4">
                      <div class="text-[12.5px] text-[#1F2329]">{{ r.probationStartDate }} → {{ r.probationEndDate }}</div>
                      @if (r.status !== 'Approved' && daysRemaining(r.probationEndDate) <= 7) {
                        <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 mt-0.5">
                          <lucide-icon [img]="ClockIcon" class="w-3 h-3"></lucide-icon>
                          {{ daysRemaining(r.probationEndDate) < 0 ? 'Đã quá hạn ' + (-daysRemaining(r.probationEndDate)) + ' ngày' : 'Còn ' + daysRemaining(r.probationEndDate) + ' ngày' }}
                        </span>
                      }
                    </td>
                    <td class="py-2.5 px-4 text-center font-semibold tabular-nums">
                      {{ r.overallScore !== null && r.overallScore !== undefined ? (r.overallScore + ' / 10') : '—' }}
                    </td>
                    <td class="py-2.5 px-4">
                      @if (r.result) {
                        <lark-badge [variant]="resultVariant(r.result)">{{ resultLabel(r.result) }}</lark-badge>
                      } @else {
                        <span class="text-lark-muted">—</span>
                      }
                    </td>
                    <td class="py-2.5 px-4">
                      <lark-badge [variant]="statusVariant(r.status)">{{ statusLabel(r.status) }}</lark-badge>
                    </td>
                    <td class="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        (click)="openReviewDrawer(r)"
                        class="h-[30px] px-3 rounded-[6px] bg-lark-light text-lark-primary hover:bg-lark-primary hover:text-white text-[12px] font-medium transition-colors"
                      >
                        Xem / Xử lý
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
      }

      @if (moduleTab() === 'lifecycle') {
        <div class="bg-white border border-[#DEE0E3] rounded-[8px] p-4 space-y-4">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#DEE0E3] pb-3">
            <div>
              <h2 class="text-[15px] font-semibold text-[#1F2329]">Quy trình Onboarding &amp; Offboarding</h2>
              <p class="text-[12px] text-lark-subtext">Tự động sinh checklist IT / HR / Quản lý và đồng bộ sang Công việc (Work Hub)</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select [(ngModel)]="lifecycleForm.employeeId" class="h-[34px] px-2.5 rounded-[6px] border border-[#DEE0E3] text-[12.5px] bg-white">
                <option [ngValue]="0">— Chọn nhân viên —</option>
                @for (e of allEmployees(); track e.id) {
                  <option [ngValue]="e.id">{{ e.employeeCode }} - {{ e.fullName }}</option>
                }
              </select>
              <select [(ngModel)]="lifecycleForm.workflowType" class="h-[34px] px-2.5 rounded-[6px] border border-[#DEE0E3] text-[12.5px] bg-white">
                <option value="Onboarding">Onboarding (Nhận việc)</option>
                <option value="Offboarding">Offboarding (Nghỉ việc)</option>
              </select>
              <lark-button variant="primary" (click)="triggerLifecycle()">Kích hoạt quy trình</lark-button>
            </div>
          </div>

          @if (lifecycleTasks().length === 0) {
            <lark-empty-state title="Chưa có checklist Onboarding/Offboarding" description="Chọn nhân viên và bấm Kích hoạt quy trình để tự động tạo các bước bàn giao/hội nhập." />
          } @else {
            <div class="divide-y divide-[#DEE0E3]">
              @for (item of lifecycleTasks(); track item.id) {
                <div class="py-2.5 flex items-center justify-between gap-3">
                  <label class="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                    <input type="checkbox" [checked]="item.isCompleted" (change)="toggleLifecycleItem(item)" class="w-4 h-4 rounded accent-[#3370FF]" />
                    <div class="min-w-0">
                      <div class="text-[13px] font-medium text-[#1F2329]" [class.line-through]="item.isCompleted" [class.text-lark-muted]="item.isCompleted">
                        {{ item.title }}
                      </div>
                      <div class="text-[11.5px] text-lark-subtext">
                        {{ item.employeeCode }} - {{ item.employeeName }} · Bộ phận: {{ item.category }}
                        @if (item.workTaskId) { · Task #{{ item.workTaskId }} }
                      </div>
                    </div>
                  </label>
                  <lark-badge [variant]="item.workflowType === 'Onboarding' ? 'info' : 'warning'">{{ item.workflowType }}</lark-badge>
                </div>
              }
            </div>
          }
        </div>
      }

      @if (moduleTab() === 'okr') {
        <div class="bg-white border border-[#DEE0E3] rounded-[8px] p-4 space-y-4">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#DEE0E3] pb-3">
            <div>
              <h2 class="text-[15px] font-semibold text-[#1F2329]">Quản lý OKR &amp; Liên kết Thử việc</h2>
              <p class="text-[12px] text-lark-subtext">Theo dõi mục tiêu quý (Objective &amp; Key Results) gắn với đánh giá thử việc</p>
            </div>
            <lark-button variant="primary" (click)="showOkrForm.set(!showOkrForm())">+ Tạo OKR mới</lark-button>
          </div>

          @if (showOkrForm()) {
            <div class="p-3.5 rounded-[8px] bg-[#F5F6F7] border border-[#DEE0E3] space-y-3 text-[13px]">
              <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input type="text" [(ngModel)]="okrForm.title" placeholder="Tên mục tiêu (Objective)..." class="h-[34px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white md:col-span-2" />
                <input type="text" [(ngModel)]="okrForm.cycle" placeholder="Chu kỳ (VD: Q4-2026)" class="h-[34px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white" />
              </div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input type="text" [(ngModel)]="okrForm.krTitle" placeholder="Key Result chính (VD: Đạt KPI 100%)..." class="h-[34px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white md:col-span-2" />
                <select [(ngModel)]="okrForm.probationReviewId" class="h-[34px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
                  <option [ngValue]="null">— Không gắn phiếu thử việc —</option>
                  @for (r of reviews(); track r.id) {
                    <option [ngValue]="r.id">Thử việc: {{ r.employeeName }} (#{{ r.id }})</option>
                  }
                </select>
              </div>
              <div class="flex justify-end gap-2">
                <lark-button variant="secondary" (click)="showOkrForm.set(false)">Đóng</lark-button>
                <lark-button variant="primary" (click)="createOkr()">Lưu OKR</lark-button>
              </div>
            </div>
          }

          <div class="space-y-3">
            @for (obj of okrs(); track obj.id) {
              <div class="p-3.5 rounded-[8px] border border-[#DEE0E3] space-y-2.5">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="font-semibold text-[14px] text-[#1F2329]">{{ obj.title }}</div>
                    <div class="text-[11.5px] text-lark-subtext">
                      {{ obj.ownerName }} · Chu kỳ {{ obj.cycle }}
                      @if (obj.probationReviewId) { · Gắn phiếu thử việc #{{ obj.probationReviewId }} }
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <lark-badge [variant]="obj.progress >= 100 ? 'success' : 'info'">{{ obj.progress }}%</lark-badge>
                    <button type="button" (click)="deleteOkr(obj.id)" class="text-[12px] text-red-600 hover:underline">Xóa</button>
                  </div>
                </div>
                <div class="w-full h-1.5 bg-[#EBEDF0] rounded-full overflow-hidden">
                  <div class="h-full bg-lark-primary rounded-full transition-all" [style.width.%]="obj.progress"></div>
                </div>
                @for (kr of obj.keyResults; track kr.id) {
                  <div class="flex items-center justify-between gap-2 text-[12.5px] bg-[#F8F9FA] px-2.5 py-1.5 rounded-[6px]">
                    <span class="truncate">{{ kr.title }}</span>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <input type="number" [ngModel]="kr.currentValue" (blur)="updateKrProgress(kr.id, $any($event.target).value)" class="w-16 h-[26px] px-1.5 rounded border border-[#DEE0E3] text-right bg-white" />
                      <span class="text-lark-subtext">/ {{ kr.targetValue }} {{ kr.unit }}</span>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        </div>
      }
    </div>

    <!-- CREATE MANUAL MODAL -->
    <lark-modal
      [open]="showCreateModal()"
      title="Khởi tạo phiếu đánh giá thử việc"
      maxWidth="440px"
      (closed)="showCreateModal.set(false)"
    >
      <div class="space-y-3 text-[13px]">
        <div>
          <label class="block font-medium mb-1">Chọn nhân viên đang thử việc *</label>
          @if (probationEmployees().length === 0) {
            <div class="p-3 rounded-[6px] bg-lark-canvas border border-[#DEE0E3] text-[12px] text-lark-subtext">
              Không còn nhân viên thử việc nào chưa có phiếu đánh giá đang mở.
            </div>
          } @else {
            <select [(ngModel)]="createForm.employeeId" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
              <option [ngValue]="0">— Chọn nhân viên —</option>
              @for (e of probationEmployees(); track e.id) {
                <option [ngValue]="e.id">{{ e.employeeCode }} - {{ e.fullName }} ({{ e.departmentName }})</option>
              }
            </select>
          }
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-medium mb-1">Ngày bắt đầu</label>
            <input type="date" [(ngModel)]="createForm.probationStartDate" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3]" />
          </div>
          <div>
            <label class="block font-medium mb-1">Ngày kết thúc</label>
            <input type="date" [(ngModel)]="createForm.probationEndDate" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3]" />
          </div>
        </div>
      </div>
      <div modal-footer class="flex justify-end gap-2">
        <lark-button variant="secondary" (click)="showCreateModal.set(false)">Hủy</lark-button>
        <lark-button variant="primary" [loading]="saving()" [disabled]="saving() || !createForm.employeeId" (click)="submitCreateManual()">Tạo phiếu</lark-button>
      </div>
    </lark-modal>

    <!-- 4-STEP PROBATION REVIEW DRAWER (640px) -->
    <lark-drawer
      [open]="selectedReview() !== null"
      [title]="selectedReview() ? ('Đánh giá thử việc: ' + selectedReview()!.employeeName) : ''"
      [subtitle]="selectedReview() ? (selectedReview()!.employeeCode + ' · ' + selectedReview()!.departmentName + ' · Quản lý: ' + selectedReview()!.reviewerName) : ''"
      size="640px"
      (closed)="selectedReview.set(null)"
    >
      @if (selectedReview(); as rv) {
        <div class="space-y-5 text-[13px]">
          <!-- 4-step Stepper -->
          <div class="p-3.5 rounded-[8px] bg-lark-canvas border border-[#DEE0E3]">
            <div class="flex items-center justify-between gap-1">
              @for (step of stepperSteps; track step.key; let idx = $index) {
                <div class="flex items-center flex-1 last:flex-none">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="w-6 h-6 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0"
                      [ngClass]="
                        currentStepIndex(rv.status) > idx
                          ? 'bg-emerald-500 text-white'
                          : currentStepIndex(rv.status) === idx
                            ? 'bg-lark-primary text-white'
                            : 'bg-white border border-[#DEE0E3] text-lark-muted'
                      "
                    >
                      {{ idx + 1 }}
                    </span>
                    <span
                      class="text-[11.5px] whitespace-nowrap"
                      [ngClass]="currentStepIndex(rv.status) >= idx ? 'font-semibold text-[#1F2329]' : 'text-lark-muted'"
                    >
                      {{ step.label }}
                    </span>
                  </div>
                  @if (idx < stepperSteps.length - 1) {
                    <div
                      class="h-[2px] flex-1 mx-2 rounded"
                      [ngClass]="currentStepIndex(rv.status) > idx ? 'bg-emerald-500' : 'bg-[#DEE0E3]'"
                    ></div>
                  }
                </div>
              }
            </div>
          </div>

          <!-- STAGE 1: PendingSelfReview -->
          @if (rv.status === 'PendingSelfReview') {
            @if (isSelfOwner(rv)) {
              <div class="space-y-3.5">
                <div class="p-3 rounded-[6px] bg-[#EBF2FF] text-lark-primary text-[12.5px]">
                  Kỳ thử việc của bạn kết thúc vào <strong>{{ rv.probationEndDate }}</strong>. Vui lòng hoàn thành bản tự đánh giá dưới đây.
                </div>
                <div>
                  <label class="block font-medium mb-1">1. Thành tích nổi bật trong thời gian thử việc *</label>
                  <textarea rows="3" [(ngModel)]="selfForm.achievements" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]" placeholder="Các công việc, kết quả đã hoàn thành..."></textarea>
                </div>
                <div>
                  <label class="block font-medium mb-1">2. Khó khăn &amp; Đề xuất hỗ trợ</label>
                  <textarea rows="2" [(ngModel)]="selfForm.challenges" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]" placeholder="Những điểm cần cải thiện hoặc hỗ trợ từ team..."></textarea>
                </div>
                <div>
                  <label class="block font-medium mb-1">3. Mục tiêu nếu lên nhân viên chính thức</label>
                  <textarea rows="2" [(ngModel)]="selfForm.expectations" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]" placeholder="Kế hoạch phát triển trong 6 tháng tới..."></textarea>
                </div>
                <div class="flex justify-end pt-1">
                  <lark-button variant="primary" [loading]="saving()" (click)="submitSelfReview()">
                    Gửi quản lý đánh giá
                  </lark-button>
                </div>
              </div>
            } @else {
              <div class="p-4 rounded-[8px] bg-amber-50 border border-amber-200 text-amber-800 text-[13px]">
                Đang chờ nhân viên <strong>{{ rv.employeeName }}</strong> hoàn thành bản tự đánh giá thử việc.
              </div>
            }
          }

          <!-- SELF REVIEW READ-ONLY SUMMARY (for Stage 2, 3, 4) -->
          @if (rv.selfReview && rv.status !== 'PendingSelfReview') {
            <div class="p-3.5 rounded-[8px] border border-[#DEE0E3] bg-lark-canvas/40 space-y-2">
              <div class="text-[12.5px] font-semibold text-[#1F2329]">1. Bản tự đánh giá của nhân viên</div>
              <div class="text-[12.5px]"><strong class="text-lark-subtext">Thành tích:</strong> {{ rv.selfReview.achievements }}</div>
              @if (rv.selfReview.challenges) {
                <div class="text-[12.5px]"><strong class="text-lark-subtext">Khó khăn / Đề xuất:</strong> {{ rv.selfReview.challenges }}</div>
              }
              @if (rv.selfReview.expectations) {
                <div class="text-[12.5px]"><strong class="text-lark-subtext">Mục tiêu chính thức:</strong> {{ rv.selfReview.expectations }}</div>
              }
            </div>
          }

          <!-- STAGE 2: PendingManager -->
          @if (rv.status === 'PendingManager') {
            @if (canManagerEvaluate(rv)) {
              <div class="space-y-4 border border-[#DEE0E3] rounded-[8px] p-4">
                <div class="flex items-center justify-between">
                  <span class="text-[13.5px] font-semibold text-[#1F2329]">2. Quản lý chấm điểm (Thang 1–10)</span>
                  <span class="px-2.5 py-1 rounded bg-[#EBF2FF] text-lark-primary font-bold text-[13px]">
                    Điểm TB: {{ liveManagerAvg() }} / 10
                  </span>
                </div>

                @if (rv.hrNote) {
                  <div class="p-2.5 rounded bg-red-50 border border-red-200 text-lark-danger text-[12px]">
                    <strong>HR trả lại sửa:</strong> {{ rv.hrNote }}
                  </div>
                }

                <div class="space-y-2.5">
                  @for (c of criteriaDefs; track c.key) {
                    <div class="flex items-center gap-3">
                      <span class="w-44 text-[12.5px] text-[#1F2329]">{{ c.label }}</span>
                      <input type="range" min="1" max="10" [(ngModel)]="mgrForm[c.key]" class="flex-1 accent-[#3370FF]" />
                      <input type="number" min="1" max="10" [(ngModel)]="mgrForm[c.key]" class="w-14 h-[30px] px-2 rounded border border-[#DEE0E3] text-center font-semibold" />
                    </div>
                  }
                </div>

                <div>
                  <label class="block font-medium mb-1">Nhận xét của Quản lý</label>
                  <textarea rows="2" [(ngModel)]="mgrForm.comment" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]"></textarea>
                </div>

                <div>
                  <label class="block font-medium mb-1">Đề xuất kết quả *</label>
                  <div class="grid grid-cols-3 gap-2">
                    <button type="button" (click)="mgrForm.result = 'Pass'" [class]="mgrForm.result === 'Pass' ? 'bg-emerald-50 border-emerald-500 text-emerald-700 font-semibold' : 'border-[#DEE0E3] text-lark-subtext'" class="h-[36px] rounded-[6px] border text-[12.5px]">Đạt chính thức</button>
                    <button type="button" (click)="mgrForm.result = 'Extend'" [class]="mgrForm.result === 'Extend' ? 'bg-amber-50 border-amber-500 text-amber-700 font-semibold' : 'border-[#DEE0E3] text-lark-subtext'" class="h-[36px] rounded-[6px] border text-[12.5px]">Gia hạn thử việc</button>
                    <button type="button" (click)="mgrForm.result = 'Fail'" [class]="mgrForm.result === 'Fail' ? 'bg-red-50 border-red-500 text-lark-danger font-semibold' : 'border-[#DEE0E3] text-lark-subtext'" class="h-[36px] rounded-[6px] border text-[12.5px]">Không đạt</button>
                  </div>
                </div>

                @if (mgrForm.result === 'Pass') {
                  <div class="grid grid-cols-2 gap-3 bg-lark-canvas/60 p-3 rounded-[6px] border border-[#DEE0E3]">
                    <div>
                      <label class="block font-medium mb-1 text-[12px]">Lương chính thức đề xuất (VNĐ) *</label>
                      <input type="number" [(ngModel)]="mgrForm.proposedBaseSalary" class="w-full h-[34px] px-2.5 rounded border border-[#DEE0E3] bg-white" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1 text-[12px]">Lương đóng BHXH đề xuất (VNĐ) *</label>
                      <input type="number" [(ngModel)]="mgrForm.proposedInsuranceSalary" class="w-full h-[34px] px-2.5 rounded border border-[#DEE0E3] bg-white" />
                    </div>
                  </div>
                } @else if (mgrForm.result === 'Extend') {
                  <div>
                    <label class="block font-medium mb-1 text-[12px]">Số ngày gia hạn thêm</label>
                    <input type="number" min="7" max="90" [(ngModel)]="mgrForm.extendDays" class="w-32 h-[34px] px-2.5 rounded border border-[#DEE0E3]" />
                  </div>
                }

                <div class="flex justify-end pt-1">
                  <lark-button variant="primary" [loading]="saving()" (click)="submitManagerEvaluation()">
                    Chuyển HR phê duyệt
                  </lark-button>
                </div>
              </div>
            } @else {
              <div class="p-4 rounded-[8px] bg-blue-50 border border-blue-200 text-lark-primary text-[13px]">
                Đang chờ quản lý trực tiếp <strong>{{ rv.reviewerName }}</strong> chấm điểm và đề xuất kết quả.
              </div>
            }
          }

          <!-- MANAGER EVALUATION READ-ONLY SUMMARY (for Stage 3, 4) -->
          @if (rv.managerEvaluation && (rv.status === 'PendingHRApproval' || rv.status === 'Approved')) {
            <div class="p-3.5 rounded-[8px] border border-[#DEE0E3] bg-white space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[12.5px] font-semibold text-[#1F2329]">2. Đánh giá của Quản lý ({{ rv.reviewerName }})</span>
                <span class="px-2 py-0.5 rounded bg-[#EBF2FF] text-lark-primary font-bold text-[12px]">
                  {{ rv.overallScore }} / 10 · {{ resultLabel(rv.result!) }}
                </span>
              </div>
              <div class="grid grid-cols-5 gap-2 text-center text-[11.5px]">
                <div class="p-1.5 rounded bg-lark-canvas">Chuyên môn<br /><strong>{{ rv.managerEvaluation.technical }}/10</strong></div>
                <div class="p-1.5 rounded bg-lark-canvas">Tiến độ<br /><strong>{{ rv.managerEvaluation.delivery }}/10</strong></div>
                <div class="p-1.5 rounded bg-lark-canvas">Chủ động<br /><strong>{{ rv.managerEvaluation.proactivity }}/10</strong></div>
                <div class="p-1.5 rounded bg-lark-canvas">Phối hợp<br /><strong>{{ rv.managerEvaluation.teamwork }}/10</strong></div>
                <div class="p-1.5 rounded bg-lark-canvas">Kỷ luật<br /><strong>{{ rv.managerEvaluation.compliance }}/10</strong></div>
              </div>
              @if (rv.managerEvaluation.comment) {
                <div class="text-[12.5px] text-lark-subtext"><strong>Nhận xét:</strong> {{ rv.managerEvaluation.comment }}</div>
              }
            </div>
          }

          <!-- STAGE 3: PendingHRApproval -->
          @if (rv.status === 'PendingHRApproval') {
            @if (isHrOrAdmin()) {
              <div class="p-4 rounded-[8px] border border-[#3370FF]/40 bg-[#FAFBFD] space-y-3.5">
                <div class="text-[13px] font-semibold text-[#1F2329]">3. Bộ phận HR rà soát &amp; Chốt kết quả</div>

                @if (rv.result === 'Pass') {
                  <div class="grid grid-cols-2 gap-3 text-[12.5px]">
                    <div class="p-2.5 rounded bg-white border border-[#DEE0E3]">
                      <div class="text-lark-muted">Lương thử việc hiện tại</div>
                      <div class="font-semibold text-[#1F2329] mt-0.5">{{ rv.currentBaseSalary | number:'1.0-0' }} ₫</div>
                    </div>
                    <div class="p-2.5 rounded bg-white border border-[#DEE0E3]">
                      <div class="text-lark-muted">Đề xuất của Quản lý</div>
                      <div class="font-semibold text-lark-primary mt-0.5">{{ (rv.proposedBaseSalary || 0) | number:'1.0-0' }} ₫</div>
                    </div>
                  </div>
                  <div class="grid grid-cols-2 gap-3">
                    <div>
                      <label class="block font-medium mb-1 text-[12px]">Lương chính thức chốt cuối (VNĐ)</label>
                      <input type="number" [(ngModel)]="hrForm.finalBaseSalary" class="w-full h-[34px] px-2.5 rounded border border-[#DEE0E3] bg-white" />
                    </div>
                    <div>
                      <label class="block font-medium mb-1 text-[12px]">Lương đóng BHXH chốt cuối (VNĐ)</label>
                      <input type="number" [(ngModel)]="hrForm.finalInsuranceSalary" class="w-full h-[34px] px-2.5 rounded border border-[#DEE0E3] bg-white" />
                    </div>
                  </div>
                }

                <div>
                  <label class="block font-medium mb-1 text-[12px]">Ghi chú của HR</label>
                  <textarea rows="2" [(ngModel)]="hrForm.hrNote" placeholder="Ghi chú quyết định hoặc lý do trả lại..." class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3] bg-white"></textarea>
                </div>

                <div class="flex items-center justify-end gap-2 pt-1">
                  <lark-button variant="secondary" [loading]="saving()" (click)="submitHrReturn()">
                    Trả lại quản lý
                  </lark-button>
                  <lark-button variant="primary" [loading]="saving()" (click)="showHrConfirmModal.set(true)">
                    Phê duyệt &amp; Chốt kết quả
                  </lark-button>
                </div>
              </div>
            } @else {
              <div class="p-4 rounded-[8px] bg-blue-50 border border-blue-200 text-lark-primary text-[13px]">
                Phiếu đang chờ bộ phận <strong>HR</strong> phê duyệt và chốt kết quả chính thức.
              </div>
            }
          }

          <!-- STAGE 4: Approved -->
          @if (rv.status === 'Approved') {
            <div class="p-4 rounded-[8px] bg-emerald-50 border border-emerald-200 space-y-2.5">
              <div class="flex items-center gap-2 text-emerald-700 font-semibold text-[13.5px]">
                <lucide-icon [img]="CheckCircleIcon" class="w-4 h-4"></lucide-icon>
                <span>Quy trình đánh giá thử việc đã hoàn tất ({{ resultLabel(rv.result!) }})</span>
              </div>
              <div class="text-[12.5px] text-emerald-800">
                @if (rv.result === 'Pass') {
                  Hồ sơ nhân viên đã tự động chuyển sang trạng thái <strong>Chính thức</strong> và cập nhật mức lương mới.
                } @else if (rv.result === 'Extend') {
                  Thời gian thử việc đã được gia hạn thêm <strong>{{ rv.extendDays }} ngày</strong> (đến {{ rv.probationEndDate }}).
                } @else {
                  Đã chốt kết quả Không đạt. Bộ phận HR sẽ thực hiện các thủ tục tiếp theo.
                }
              </div>
              @if (rv.hrNote) {
                <div class="text-[12px] text-emerald-900"><strong>Ghi chú HR:</strong> {{ rv.hrNote }}</div>
              }
              <div class="flex flex-wrap gap-2 pt-1">
                <a [routerLink]="['/hr/employees', rv.employeeId]" class="px-3 py-1.5 rounded-[6px] bg-white border border-emerald-300 text-emerald-800 text-[12px] font-medium hover:bg-emerald-100">
                  Mở Hồ sơ 360° →
                </a>
                <a routerLink="/hr/contracts" class="px-3 py-1.5 rounded-[6px] bg-white border border-emerald-300 text-emerald-800 text-[12px] font-medium hover:bg-emerald-100">
                  Quản lý Hợp đồng →
                </a>
              </div>
            </div>
          }

          <!-- P2.4 LINKED TASKS & OKRs (Probation - Task - OKR) -->
          @if (linkedSummary(); as sum) {
            <div class="p-3.5 rounded-[8px] border border-[#DEE0E3] bg-[#F8F9FA] space-y-2.5">
              <div class="font-semibold text-[13px] text-[#1F2329]">Liên kết Thử việc – Công việc – OKR</div>
              <div class="grid grid-cols-3 gap-2 text-center text-[12px]">
                <div class="p-2 rounded bg-white border border-[#DEE0E3]">
                  <div class="font-semibold text-lark-primary text-[15px]">{{ sum.lifecycleTasks.length }}</div>
                  <div class="text-lark-subtext">Onboarding</div>
                </div>
                <div class="p-2 rounded bg-white border border-[#DEE0E3]">
                  <div class="font-semibold text-lark-primary text-[15px]">{{ sum.workTasks.length }}</div>
                  <div class="text-lark-subtext">Công việc</div>
                </div>
                <div class="p-2 rounded bg-white border border-[#DEE0E3]">
                  <div class="font-semibold text-lark-primary text-[15px]">{{ sum.okrs.length }}</div>
                  <div class="text-lark-subtext">OKR gắn kết</div>
                </div>
              </div>
              @for (okr of sum.okrs; track okr.id) {
                <div class="text-[12px] bg-white px-2.5 py-1.5 rounded border border-[#DEE0E3] flex items-center justify-between">
                  <span class="font-medium truncate">{{ okr.title }}</span>
                  <span class="text-lark-primary font-semibold shrink-0 ml-2">{{ okr.progress }}%</span>
                </div>
              }
            </div>
          }
        </div>
      }
    </lark-drawer>

    <!-- HR CONFIRM MODAL -->
    <app-confirm-modal
      [open]="showHrConfirmModal()"
      title="Xác nhận Phê duyệt & Chốt kết quả?"
      [message]="selectedReview()?.result === 'Pass'
        ? 'Hệ thống sẽ tự động chuyển trạng thái nhân viên sang Chính thức, cập nhật lương mới và ghi Audit Log.'
        : 'Hệ thống sẽ chốt kết quả đánh giá thử việc này và gửi thông báo cho nhân viên.'"
      confirmLabel="Xác nhận chốt"
      (confirmed)="confirmHrFinalize()"
      (cancelled)="showHrConfirmModal.set(false)"
    ></app-confirm-modal>
  `
})
export class ProbationReviewsComponent implements OnInit {
  private readonly reviewService = inject(ProbationReviewService);
  private readonly onboardingOkrService = inject(OnboardingOkrService);
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly route = inject(ActivatedRoute);

  readonly ClipboardIcon = ClipboardCheck;
  readonly SearchIcon = Search;
  readonly PlusIcon = Plus;
  readonly ClockIcon = Clock;
  readonly CheckCircleIcon = CheckCircle2;
  readonly UserCheckIcon = UserCheck;
  readonly FileTextIcon = FileText;

  readonly statusTabs: { key: FilterTab; label: string }[] = [
    { key: 'all', label: 'Tất cả' },
    { key: 'mine', label: 'Chờ tôi xử lý' },
    { key: 'PendingSelfReview', label: 'Chờ tự đánh giá' },
    { key: 'PendingManager', label: 'Chờ quản lý' },
    { key: 'PendingHRApproval', label: 'Chờ HR duyệt' },
    { key: 'Approved', label: 'Đã hoàn tất' }
  ];

  readonly stepperSteps = [
    { key: 'PendingSelfReview', label: 'Tự đánh giá' },
    { key: 'PendingManager', label: 'Quản lý đánh giá' },
    { key: 'PendingHRApproval', label: 'HR duyệt chốt' },
    { key: 'Approved', label: 'Hoàn tất' }
  ];

  readonly criteriaDefs: { key: 'technical' | 'delivery' | 'proactivity' | 'teamwork' | 'compliance'; label: string }[] = [
    { key: 'technical', label: 'Chuyên môn & Kỹ năng' },
    { key: 'delivery', label: 'Tiến độ & Chất lượng' },
    { key: 'proactivity', label: 'Tính chủ động' },
    { key: 'teamwork', label: 'Phối hợp đội nhóm' },
    { key: 'compliance', label: 'Tuân thủ kỷ luật' }
  ];

  readonly activeTab = signal<FilterTab>('all');
  readonly moduleTab = signal<'probation' | 'lifecycle' | 'okr'>('probation');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly reviews = signal<ProbationReview[]>([]);
  readonly selectedReview = signal<ProbationReview | null>(null);
  readonly linkedSummary = signal<ProbationLinkedSummary | null>(null);
  readonly lifecycleTasks = signal<LifecycleChecklistTaskItem[]>([]);
  readonly okrs = signal<OkrObjectiveItem[]>([]);
  readonly allEmployees = signal<EmployeeListItem[]>([]);
  readonly showOkrForm = signal(false);
  readonly showCreateModal = signal(false);
  readonly showHrConfirmModal = signal(false);
  readonly probationEmployees = signal<EmployeeListItem[]>([]);

  lifecycleForm: { employeeId: number; workflowType: 'Onboarding' | 'Offboarding' } = {
    employeeId: 0,
    workflowType: 'Onboarding'
  };

  okrForm: { title: string; cycle: string; krTitle: string; probationReviewId: number | null } = {
    title: '',
    cycle: 'Q4-2026',
    krTitle: '',
    probationReviewId: null
  };

  keyword = '';

  createForm = {
    employeeId: 0,
    probationStartDate: '',
    probationEndDate: ''
  };

  selfForm = {
    achievements: '',
    challenges: '',
    expectations: ''
  };

  mgrForm: {
    technical: number;
    delivery: number;
    proactivity: number;
    teamwork: number;
    compliance: number;
    comment: string;
    result: ProbationResult;
    proposedBaseSalary: number;
    proposedInsuranceSalary: number;
    extendDays: number;
  } = {
      technical: 8,
      delivery: 8,
      proactivity: 8,
      teamwork: 8,
      compliance: 9,
      comment: '',
      result: 'Pass',
      proposedBaseSalary: 0,
      proposedInsuranceSalary: 0,
      extendDays: 30
    };

  hrForm = {
    finalBaseSalary: 0,
    finalInsuranceSalary: 0,
    hrNote: ''
  };

  readonly isHrOrAdmin = computed(() => this.authService.hasRole(['SuperAdmin', 'HR']));

  readonly filteredReviews = computed(() => {
    const tab = this.activeTab();
    const list = this.reviews();
    if (tab === 'all') return list;
    if (tab === 'mine') return list.filter((r) => this.reviewService.isPendingForCurrentUser(r));
    return list.filter((r) => r.status === tab);
  });

  ngOnInit(): void {
    const paramId = Number(this.route.snapshot.paramMap.get('id') || this.route.snapshot.queryParamMap.get('reviewId'));
    this.loadReviews(paramId || undefined);
  }

  loadReviews(openId?: number): void {
    this.loading.set(true);
    this.reviewService.getAll({ keyword: this.keyword.trim() || undefined }).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success && res.data) {
          this.reviews.set(res.data);
          if (openId) {
            const target = res.data.find((x) => x.id === openId);
            if (target) this.openReviewDrawer(target);
          }
        }
      },
      error: () => this.loading.set(false)
    });
  }

  openCreateModal(): void {
    this.createForm = { employeeId: 0, probationStartDate: '', probationEndDate: '' };
    this.coreHrService.getEmployees({ status: 'Probation', page: 1, pageSize: 100 }).subscribe((res) => {
      if (res.success && res.data) {
        const openEmpIds = new Set(
          this.reviews()
            .filter((r) => r.status !== 'Approved' && r.status !== 'Rejected')
            .map((r) => r.employeeId)
        );
        this.probationEmployees.set(res.data.items.filter((e) => !openEmpIds.has(e.id)));
      }
    });
    this.showCreateModal.set(true);
  }

  submitCreateManual(): void {
    if (!this.createForm.employeeId) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng chọn nhân viên thử việc.', 'warning');
      return;
    }
    this.reviewService
      .createManual({
        employeeId: this.createForm.employeeId,
        probationStartDate: this.createForm.probationStartDate || null,
        probationEndDate: this.createForm.probationEndDate || null
      })
      .subscribe({
        next: (res) => {
          if (res.success && res.data) {
            this.showCreateModal.set(false);
            this.toastService.show('Thành công', res.message, 'success');
            this.loadReviews(res.data.id);
          }
        },
        error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể khởi tạo phiếu.', 'danger')
      });
  }

  openReviewDrawer(r: ProbationReview): void {
    this.selectedReview.set(r);
    this.linkedSummary.set(null);
    this.onboardingOkrService.getProbationLinkedSummary(r.id).subscribe({
      next: (s) => this.linkedSummary.set(s),
      error: () => {}
    });
    this.selfForm = {
      achievements: r.selfReview?.achievements || '',
      challenges: r.selfReview?.challenges || '',
      expectations: r.selfReview?.expectations || ''
    };
    this.mgrForm = {
      technical: r.managerEvaluation?.technical ?? 8,
      delivery: r.managerEvaluation?.delivery ?? 8,
      proactivity: r.managerEvaluation?.proactivity ?? 8,
      teamwork: r.managerEvaluation?.teamwork ?? 8,
      compliance: r.managerEvaluation?.compliance ?? 9,
      comment: r.managerEvaluation?.comment ?? '',
      result: (r.result as ProbationResult) || 'Pass',
      proposedBaseSalary: r.proposedBaseSalary ?? r.currentBaseSalary,
      proposedInsuranceSalary: r.proposedInsuranceSalary ?? (r.currentInsuranceSalary || r.currentBaseSalary),
      extendDays: r.extendDays ?? 30
    };
    this.hrForm = {
      finalBaseSalary: r.proposedBaseSalary ?? r.currentBaseSalary,
      finalInsuranceSalary: r.proposedInsuranceSalary ?? (r.currentInsuranceSalary || r.currentBaseSalary),
      hrNote: r.hrNote ?? ''
    };
  }

  isSelfOwner(r: ProbationReview): boolean {
    return r.employeeId === this.authService.currentUser()?.employeeId;
  }

  canManagerEvaluate(r: ProbationReview): boolean {
    const u = this.authService.currentUser();
    return !!u && (r.reviewerUserId === u.userId || this.authService.userRole() === 'SuperAdmin');
  }

  liveManagerAvg(): string {
    const sum =
      Number(this.mgrForm.technical || 0) +
      Number(this.mgrForm.delivery || 0) +
      Number(this.mgrForm.proactivity || 0) +
      Number(this.mgrForm.teamwork || 0) +
      Number(this.mgrForm.compliance || 0);
    return (sum / 5).toFixed(2);
  }

  submitSelfReview(): void {
    const r = this.selectedReview();
    if (!r || !this.selfForm.achievements.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập thành tích nổi bật.', 'warning');
      return;
    }
    this.saving.set(true);
    this.reviewService.submitSelfReview(r.id, this.selfForm).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success && res.data) {
          this.selectedReview.set(res.data);
          this.reviews.update((list) => list.map((x) => (x.id === r.id ? res.data! : x)));
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể gửi tự đánh giá.', 'danger');
      }
    });
  }

  submitManagerEvaluation(): void {
    const r = this.selectedReview();
    if (!r) return;
    this.saving.set(true);
    this.reviewService.submitManagerEvaluation(r.id, this.mgrForm).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success && res.data) {
          this.selectedReview.set(res.data);
          this.reviews.update((list) => list.map((x) => (x.id === r.id ? res.data! : x)));
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể gửi đánh giá.', 'danger');
      }
    });
  }

  submitHrReturn(): void {
    const r = this.selectedReview();
    if (!r) return;
    this.saving.set(true);
    this.reviewService
      .hrFinalize(r.id, { approved: false, hrNote: this.hrForm.hrNote })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          if (res.success && res.data) {
            this.selectedReview.set(res.data);
            this.reviews.update((list) => list.map((x) => (x.id === r.id ? res.data! : x)));
            this.toastService.show('Đã trả lại', res.message, 'info');
          }
        },
        error: (err) => {
          this.saving.set(false);
          this.toastService.show('Lỗi', err?.error?.message || 'Không thể trả lại phiếu.', 'danger');
        }
      });
  }

  confirmHrFinalize(): void {
    const r = this.selectedReview();
    this.showHrConfirmModal.set(false);
    if (!r) return;
    this.saving.set(true);
    this.reviewService
      .hrFinalize(r.id, {
        approved: true,
        finalBaseSalary: this.hrForm.finalBaseSalary,
        finalInsuranceSalary: this.hrForm.finalInsuranceSalary,
        hrNote: this.hrForm.hrNote
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          if (res.success && res.data) {
            this.selectedReview.set(res.data);
            this.reviews.update((list) => list.map((x) => (x.id === r.id ? res.data! : x)));
            this.toastService.show('Hoàn tất', res.message, 'success');
          }
        },
        error: (err) => {
          this.saving.set(false);
          this.toastService.show('Lỗi', err?.error?.message || 'Không thể phê duyệt phiếu.', 'danger');
        }
      });
  }

  currentStepIndex(status: string): number {
    return status === 'PendingSelfReview' ? 0
      : status === 'PendingManager' ? 1
        : status === 'PendingHRApproval' ? 2
          : 4;
  }

  daysRemaining(endDate: string): number {
    const end = new Date(endDate + 'T00:00:00');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.ceil((end.getTime() - today.getTime()) / 86_400_000);
  }

  initials(name: string): string {
    const p = (name || 'U').trim().split(/\s+/);
    return p.length >= 2 ? `${p[0][0]}${p[p.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  }

  resultLabel(r: string): string {
    return r === 'Pass' ? 'Đạt' : r === 'Extend' ? 'Gia hạn' : r === 'Fail' ? 'Không đạt' : r;
  }

  resultVariant(r: string): 'success' | 'warning' | 'danger' | 'neutral' {
    return r === 'Pass' ? 'success' : r === 'Extend' ? 'warning' : r === 'Fail' ? 'danger' : 'neutral';
  }

  statusLabel(s: string): string {
    return s === 'PendingSelfReview' ? 'Chờ tự đánh giá'
      : s === 'PendingManager' ? 'Chờ quản lý'
        : s === 'PendingHRApproval' ? 'Chờ HR duyệt'
          : s === 'Approved' ? 'Đã hoàn tất'
            : 'Từ chối';
  }

  statusVariant(s: string): 'warning' | 'info' | 'success' | 'danger' | 'neutral' {
    return s === 'Approved' ? 'success' : s === 'PendingHRApproval' ? 'info' : s === 'Rejected' ? 'danger' : 'warning';
  }

  switchModuleTab(tab: 'probation' | 'lifecycle' | 'okr'): void {
    this.moduleTab.set(tab);
    if (tab === 'lifecycle') {
      this.loadLifecycleData();
    } else if (tab === 'okr') {
      this.loadOkrs();
    }
  }

  loadLifecycleData(): void {
    this.onboardingOkrService.getLifecycleTasks().subscribe({
      next: (rows) => this.lifecycleTasks.set(rows),
      error: () => {}
    });
    if (this.allEmployees().length === 0) {
      this.coreHrService.getEmployees({ pageSize: 100 }).subscribe({
        next: (res) => {
          const list = res.data?.items || [];
          this.allEmployees.set(list);
          if (list.length > 0 && !this.lifecycleForm.employeeId) {
            this.lifecycleForm.employeeId = list[0].id;
          }
        },
        error: () => {}
      });
    }
  }

  triggerLifecycle(): void {
    if (!this.lifecycleForm.employeeId) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng chọn nhân viên.', 'warning');
      return;
    }
    this.onboardingOkrService.triggerLifecycle(this.lifecycleForm.employeeId, this.lifecycleForm.workflowType).subscribe({
      next: (res) => {
        this.toastService.show('Thành công', `Đã tạo ${res.createdCount} bước ${res.workflowType}`, 'success');
        this.loadLifecycleData();
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể kích hoạt quy trình.', 'danger')
    });
  }

  toggleLifecycleItem(item: LifecycleChecklistTaskItem): void {
    const nextVal = !item.isCompleted;
    this.onboardingOkrService.toggleLifecycleTask(item.id, nextVal).subscribe({
      next: () => {
        this.lifecycleTasks.update((list) => list.map((x) => (x.id === item.id ? { ...x, isCompleted: nextVal } : x)));
      }
    });
  }

  loadOkrs(): void {
    this.onboardingOkrService.getOkrs().subscribe({
      next: (rows) => this.okrs.set(rows),
      error: () => {}
    });
  }

  createOkr(): void {
    if (!this.okrForm.title.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập tên mục tiêu OKR.', 'warning');
      return;
    }
    this.onboardingOkrService
      .createOkr({
        title: this.okrForm.title.trim(),
        cycle: this.okrForm.cycle.trim() || 'Q4-2026',
        probationReviewId: this.okrForm.probationReviewId,
        keyResults: this.okrForm.krTitle.trim()
          ? [{ title: this.okrForm.krTitle.trim(), targetValue: 100, currentValue: 0, unit: '%' }]
          : []
      })
      .subscribe({
        next: () => {
          this.toastService.show('Thành công', 'Đã tạo OKR mới.', 'success');
          this.okrForm = { title: '', cycle: 'Q4-2026', krTitle: '', probationReviewId: null };
          this.showOkrForm.set(false);
          this.loadOkrs();
        },
        error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo OKR.', 'danger')
      });
  }

  updateKrProgress(krId: number, rawVal: string): void {
    const val = Number(rawVal);
    if (Number.isNaN(val)) return;
    this.onboardingOkrService.updateKeyResultProgress(krId, val).subscribe({
      next: () => this.loadOkrs()
    });
  }

  deleteOkr(id: number): void {
    this.onboardingOkrService.deleteOkr(id).subscribe({
      next: () => {
        this.toastService.show('Đã xóa', 'Đã xóa OKR.', 'success');
        this.loadOkrs();
      }
    });
  }
}

