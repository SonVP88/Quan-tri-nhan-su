import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import {
  Plus,
  Search,
  X,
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
import { AdminSettingsService, ApprovalTemplateRuleItem } from '../../core/services/admin-settings.service';
import { AuthService } from '../../core/services/auth.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkEmptyStateComponent, LarkSkeletonComponent } from '../../shared/lark-ui';
import { ApprovalCreateComponent } from './approval-create.component';
import { ApprovalDetailComponent } from './approval-detail.component';
import { ApprovalDialogsComponent } from './approval-dialogs.component';
import { ApprovalTab, CategoryFilter } from './approvals.shared';

@Component({
  selector: 'app-approvals',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent,
    ApprovalCreateComponent,
    ApprovalDetailComponent,
    ApprovalDialogsComponent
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
          @if (canApprove()) {
            <lark-button variant="secondary" (click)="showDelegation.set(true)" data-testid="open-delegation">Ủy quyền duyệt</lark-button>
          }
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

          @if (activeTab() === 'pending' && filteredList().length > 1) {
            <label class="px-3.5 py-2 border-b border-lark-border flex items-center gap-2 text-[12.5px] text-lark-subtext cursor-pointer shrink-0">
              <input type="checkbox" [checked]="allBatchSelected()" (change)="toggleSelectAll()" data-testid="select-all" class="rounded border-lark-border text-lark-primary" />
              Chọn tất cả {{ filteredList().length }} đơn đang hiện
            </label>
          }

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
                <div
                  role="button"
                  tabindex="0"
                  (click)="selectRequest(item)"
                  (keydown.enter)="selectRequest(item)"
                  class="w-full text-left p-3.5 transition-colors border-l-[3px] cursor-pointer"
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
                </div>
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
                <lark-button variant="danger" size="sm" [loading]="acting()" (click)="batchConfirm.set('Reject')">Từ chối</lark-button>
                <lark-button variant="primary" size="sm" [loading]="acting()" (click)="batchConfirm.set('Approve')">Duyệt</lark-button>
              </div>
            </div>
          }
        </div>

        <app-approval-detail [host]="this" />
      </div>

      <app-approval-create [host]="this" />
      <app-approval-dialogs [host]="this" />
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
  private readonly translate = inject(TranslateService);

  readonly PlusIcon = Plus;
  readonly SearchIcon = Search;
  readonly XIcon = X;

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
  readonly acting = signal(false);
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
  readonly markPaidProofUrl = signal<string | null>(null);
  readonly lightboxUrl = signal<string | null>(null);
  readonly lightboxTitle = signal<string>('');
  readonly stepActionMode = signal<'transfer' | 'add' | 'remove' | null>(null);
  readonly approverCandidates = signal<ApproverCandidateItem[]>([]);
  readonly stepActionError = signal<string | null>(null);
  readonly showHandoverModal = signal(false);
  readonly handoverError = signal<string | null>(null);
  readonly canApprove = computed(() => this.authService.hasPermission('approvals.approve'));
  readonly showDelegation = signal(false);
  readonly batchConfirm = signal<'Approve' | 'Reject' | null>(null);
  readonly allBatchSelected = computed(() =>
    this.filteredList().length > 0 && this.filteredList().every((r) => this.selectedBatchIds().includes(r.id)));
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

  readonly disabledTemplateTypes = signal<Set<string>>(new Set());
  readonly approvalTemplateRules = signal<ApprovalTemplateRuleItem[]>([]);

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

  ngOnInit(): void {
    this.loadCenter();
    // Mở sẵn biểu mẫu khi đến từ nút tạo đơn ở màn khác.
    const create = this.route.snapshot.queryParamMap.get('create');
    if (create) {
      this.openCreateDrawer(create);
      this.router.navigate([], { queryParams: { create: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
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

  isLeaveTypeDisabledByAttendance(lt: AvailableLeaveTypeItem): boolean {
    const ctx = this.attendanceLeaveContext();
    if (!ctx) return false;
    if (ctx.allowedSessions.length === 0) return true;
    return lt.minUnit === 'Day' && !ctx.allowedSessions.includes('FullDay');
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

  syncLegacyLeaveTypeId(code: string): void {
    const legacy = this.leaveTypes().find((x) => x.leaveTypeCode.toLowerCase() === code.toLowerCase());
    if (legacy) this.form.leaveTypeId = legacy.id;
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

  readonly selectedBatchIds = signal<number[]>([]);

  isBatchSelected(id: number): boolean {
    return this.selectedBatchIds().includes(id);
  }

  toggleBatchSelect(id: number): void {
    this.selectedBatchIds.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    );
  }

  toggleSelectAll(): void {
    this.selectedBatchIds.set(this.allBatchSelected() ? [] : this.filteredList().map((r) => r.id));
  }

  isOverdue(req: ApprovalRequestItem | null | undefined): boolean {
    if (!req || req.status !== 'Pending' || !req.submittedAt) return false;
    return Date.now() - new Date(req.submittedAt).getTime() > 24 * 60 * 60 * 1000;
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
      case 'OT': case 'OVERTIME': return 'Đăng ký tăng ca';
      case 'LateEarly': return 'Đi muộn / Về sớm';
      case 'AttendanceFix': case 'ATTENDANCE_EXPLANATION': return 'Giải trình chấm công';
      case 'WFH': return 'Làm việc từ xa';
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
