import { CommonModule } from '@angular/common';
import { DestroyRef, Component, OnInit, computed, inject, signal } from '@angular/core';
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
  ApprovalTemplateInfo,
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
import { AuthService } from '../../core/services/auth.service';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ApprovalProgressComponent } from '../../shared/components/approval-flow/approval-flow.component';
import { LarkAvatarComponent, LarkBadgeComponent, LarkButtonComponent, LarkEmptyStateComponent, LarkSkeletonComponent, LarkPageHeaderComponent, LarkTabsComponent, LarkTab } from '../../shared/lark-ui';
import { ApprovalCreateComponent } from './approval-create.component';
import { ApprovalDetailComponent } from './approval-detail.component';
import { ApprovalDialogsComponent } from './approval-dialogs.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApprovalTab, CategoryFilter, StepActionMode, advanceLabel, settlementOf, requestStatusLabel, requestStatusVariant, requestTypeLabel } from './approvals.shared';

@Component({
  selector: 'app-approvals',
  standalone: true,
  imports: [
    ApprovalProgressComponent,
    LarkAvatarComponent,
    LarkTabsComponent,
    LarkPageHeaderComponent,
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
      <lark-page-header heading="Trung tâm phê duyệt" description="Duyệt đơn được gửi tới bạn và theo dõi đơn bạn đã gửi">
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
      </lark-page-header>

      <!-- Master-Detail 2-Column Split-View -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden grid grid-cols-1 lg:grid-cols-[400px_1fr] lg:min-h-[660px] lg:h-[calc(100vh-175px)]">
        <!-- 1. Left Column: Tabs + Filters + Cards -->
        <div class="lg:border-r border-lark-border flex flex-col min-h-0">
          <!-- Tabs -->
          <div class="px-3 border-b border-lark-border shrink-0">
            <lark-tabs [stretch]="true" [tabs]="listTabs()" [active]="activeTab()" (activeChange)="switchTab($event)"></lark-tabs>
          </div>

          <!-- Search & Category Filter Chips -->
          <div class="p-3 border-b border-lark-border space-y-2.5 shrink-0">
            <div class="lark-search-box flex items-center gap-2 h-[34px] px-3 border border-lark-border bg-white rounded-[6px] focus-within:border-lark-primary transition-colors">
              <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted shrink-0"></lucide-icon>
              <input
                type="text"
                [ngModel]="searchText()" (ngModelChange)="searchText.set($event); selectedBatchIds.set([])"
                placeholder="Tìm mã đơn, tiêu đề, người gửi..."
                class="lark-search-input flex-1 min-w-0 !h-full !border-0 !bg-transparent !p-0 text-[13px] text-lark-text placeholder:text-lark-muted focus:outline-none"
              />
              @if (searchText()) {
                <button
                  type="button"
                  (click)="searchText.set('')"
                  class="text-lark-muted hover:text-lark-text shrink-0 p-0.5 rounded"
                  aria-label="Xóa tìm kiếm"
                >
                  <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
                </button>
              }
            </div>
            <div class="flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
              @for (chip of categoryChips; track chip.key) {
                <button
                  type="button"
                  (click)="categoryFilter.set(chip.key); selectedBatchIds.set([])"
                  class="px-2.5 py-1 rounded-full text-[12px] font-medium transition-colors whitespace-nowrap shrink-0"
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
            <label class="px-3.5 py-2 border-b border-lark-border flex items-center gap-2 text-[13px] text-lark-subtext cursor-pointer shrink-0">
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
                  [title]="emptyState().title"
                  [description]="emptyState().text"
                  [actionLabel]="emptyState().action"
                  (actionClick)="onEmptyAction()"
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
                      <lark-avatar [name]="item.requesterName" [url]="item.requesterAvatarUrl" [size]="28"></lark-avatar>
                      <div class="min-w-0">
                        <div class="text-[13px] font-semibold text-lark-text truncate">{{ item.requesterName }}</div>
                        <div class="text-[12px] text-lark-muted truncate">{{ typeLabel(item.requestType) }} · {{ categoryLabel(item.category) }}</div>
                      </div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      @if (isOverdue(item)) {
                        <lark-badge variant="danger">Quá hạn</lark-badge>
                      }
                      @if (item.advance; as adv) {
                        <lark-badge [variant]="advanceLabel(adv).variant">{{ advanceLabel(adv).text }}</lark-badge>
                      } @else {
                        @if (paymentBadge(item); as pay) {
                          <lark-badge [variant]="pay.variant">{{ pay.text }}</lark-badge>
                        }
                      }
                      @if (item.revokeStatus === 'PendingRevoke') {
                        <lark-badge variant="warning">Chờ hủy</lark-badge>
                      } @else if (activeTab() !== 'advance') {
                        <lark-badge [variant]="statusVariant(item.status)">{{ statusLabel(item.status) }}</lark-badge>
                      }
                    </div>
                  </div>
                  <div class="text-[13px] font-medium text-lark-text mt-2 truncate">{{ item.title }}</div>
                  <div class="flex items-center justify-between gap-2 mt-1">
                    <span class="text-[12px] text-lark-subtext truncate">{{ item.requestCode }} · {{ item.submittedAt | date:'dd/MM HH:mm' }}</span>
                    @if (item.totalAmount && item.totalAmount > 0) {
                      <span class="text-[13px] font-bold text-lark-text tabular-nums shrink-0">{{ item.totalAmount | number:'1.0-0' }} ₫</span>
                    }
                  </div>
                  <app-approval-progress class="mt-2" [steps]="item.steps" [status]="item.status" [submittedAt]="item.submittedAt"></app-approval-progress>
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
  private readonly leaveService = inject(AttendanceLeaveService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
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
  /** Điện thoại: chi tiết đơn mở đè lên danh sách; màn rộng luôn hiện cạnh nhau. */
  readonly detailOpen = signal(false);
  readonly loading = signal(true);
  readonly acting = signal(false);
  readonly showTemplateGallery = signal(false);
  readonly showCreateDrawer = signal(false);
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
  readonly stepActionMode = signal<StepActionMode | null>(null);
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

  readonly searchText = signal('');
  templateSearch = '';
  actionComment = '';
  markPaidNote = '';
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
    advanceRequestId: number | null;
    /** Gửi lại đơn bị trả về hoặc sửa đơn đã duyệt; cả hai trống là đơn mới. */
    resubmitRequestId: number | null;
    modifyOfRequestId: number | null;
    chosenApprovers: Record<string, number[]>;
    items: ExpenseLineItem[];
    attachments: AttachmentItem[];
    extraFields: Record<string, string>;
  } = this.createDefaultForm();

  readonly isFinancePayer = computed(() => this.authService.hasPermission('payroll.pay'));

  /** Mẫu đơn người đang đăng nhập được gửi và các trường bổ sung của từng mẫu. */
  readonly templates = signal<ApprovalTemplateInfo[]>([]);

  readonly filteredList = computed(() => {
    const c = this.center();
    if (!c) return [];
    let list = this.activeTab() === 'pending'
      ? c.pendingMyApproval
      : this.activeTab() === 'my'
        ? c.myRequests
        : this.activeTab() === 'waitingPayment'
          ? (c.waitingPayment ?? [])
          : this.activeTab() === 'revoke'
            ? (c.pendingRevokes ?? [])
          : this.activeTab() === 'advance'
            ? (c.openAdvances ?? [])
          : this.activeTab() === 'cc'
            ? (c.ccToMe ?? [])
          : c.processedByMe;

    const cf = this.categoryFilter();
    if (cf !== 'ALL') {
      list = list.filter((x) => x.category === cf);
    }

    const q = this.searchText().trim().toLowerCase();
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
    // Mở sẵn biểu mẫu khi đến từ nút tạo đơn ở màn khác; `menu` là mở danh sách mẫu đơn.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const create = params.get('create');
      if (!create) return;
      if (create === 'menu') this.openTemplateGallery();
      else this.openCreateDrawer(create);
      this.router.navigate([], { queryParams: { create: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
    this.approvalService.getTemplates().subscribe((res) => this.templates.set(res.data ?? []));
  }

  /** Ngày làm việc kế tiếp (thứ 2 đến thứ 6), vì phần lớn đơn nghỉ là xin trước. */
  private nextWorkday(): string {
    const d = new Date();
    do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6);
    return d.toLocaleDateString('sv-SE');
  }

  private createDefaultForm(): ApprovalsComponent['form'] {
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
      advanceRequestId: null,
      resubmitRequestId: null,
      modifyOfRequestId: null,
      chosenApprovers: {},
      items: [{ description: '', quantity: 1, unitPrice: 0, amount: 0 }],
      attachments: [],
      extraFields: {}
    };
  }

  readonly listTabs = computed<LarkTab<ApprovalTab>[]>(() => {
    const pending = this.center()?.pendingApprovalCount || undefined;
    const waiting = this.center()?.waitingPayment?.length || undefined;
    const revokes = this.center()?.pendingRevokes?.length || undefined;
    const advances = this.center()?.openAdvances ?? [];
    const overdue = advances.some((a) => a.advance?.isOverdue);
    return [
      { key: 'pending', label: 'Chờ duyệt', count: pending, countTone: 'danger' },
      ...(revokes || this.activeTab() === 'revoke' ? [{ key: 'revoke' as const, label: 'Xin hủy', count: revokes, countTone: 'warning' as const }] : []),
      { key: 'my', label: 'Tôi gửi đi' },
      { key: 'processed', label: 'Đã xử lý' },
      { key: 'cc', label: 'Bản sao' },
      ...(advances.length || this.activeTab() === 'advance'
        ? [{ key: 'advance' as const, label: 'Tạm ứng', count: advances.length || undefined, countTone: overdue ? 'danger' as const : 'warning' as const }] : []),
      ...(this.isFinancePayer() ? [{ key: 'waitingPayment' as const, label: 'Chờ chi', count: waiting, countTone: 'warning' as const }] : [])
    ];
  });

  switchTab(tab: ApprovalTab): void {
    this.activeTab.set(tab);
    this.selectedBatchIds.set([]);
    this.selectedRequest.set(this.filteredList()[0] ?? null);
  }

  loadCenter(): void {
    // Làm mới sau một thao tác thì giữ danh sách đang xem, không nháy khung chờ
    const first = !this.center();
    this.loading.set(first);
    this.approvalService.getCenter().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) {
          this.center.set(res.data);
          if (first && res.data.pendingApprovalCount === 0) this.activeTab.set(res.data.pendingRevokes?.length ? 'revoke' : 'my');
          const qReqId = first ? Number(this.route.snapshot.queryParamMap.get('requestId')) : 0;
          if (qReqId) {
            const pending = res.data.pendingMyApproval.find((x) => x.id === qReqId);
            const my = res.data.myRequests.find((x) => x.id === qReqId);
            const processed = res.data.processedByMe.find((x) => x.id === qReqId);
            const waiting = (res.data.waitingPayment ?? []).find((x) => x.id === qReqId);
            const revoke = (res.data.pendingRevokes ?? []).find((x) => x.id === qReqId);
            if (revoke) { this.activeTab.set('revoke'); this.selectRequest(revoke); }
            else if (pending) { this.activeTab.set('pending'); this.selectRequest(pending); }
            else if (my) { this.activeTab.set('my'); this.selectRequest(my); }
            else if (processed) { this.activeTab.set('processed'); this.selectRequest(processed); }
            else if ((res.data.openAdvances ?? []).some((x) => x.id === qReqId)) {
              this.activeTab.set('advance');
              this.selectRequest(res.data.openAdvances.find((x) => x.id === qReqId)!);
            }
            else if (waiting) { this.activeTab.set('waitingPayment'); this.selectRequest(waiting); }
            else {
              const cc = (res.data.ccToMe ?? []).find((x) => x.id === qReqId);
              if (cc) { this.activeTab.set('cc'); this.selectRequest(cc); }
            }
          } else {
            // Đơn đang xem lấy bản mới để nút bấm khớp với trạng thái vừa đổi
            const id = this.selectedRequest()?.id;
            const c = res.data;
            const fresh = [c.pendingMyApproval, c.myRequests, c.pendingRevokes, c.processedByMe, c.waitingPayment, c.openAdvances, c.ccToMe]
              .flatMap((list) => list ?? []).find((x) => x.id === id);
            if (fresh) this.selectedRequest.set(fresh);
            else if (!id) this.selectedRequest.set(this.filteredList()[0] ?? null);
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
    this.detailOpen.set(true);
  }

  openTemplateGallery(): void {
    this.templateSearch = '';
    this.showTemplateGallery.set(true);
  }

  /** `prefill` là nội dung của đơn cũ khi gửi lại hoặc sửa đơn. */
  openCreateDrawer(type: string, prefill?: Partial<ApprovalsComponent['form']>): void {
    this.showTemplateGallery.set(false);
    this.modalError.set(null);
    this.form = this.createDefaultForm();
    this.form.requestType = type;
    this.previewFlow.set(null);
    if (type === 'CashAdvance') {
      const due = new Date();
      due.setDate(due.getDate() + 7);
      this.form.expectedDate = due.toLocaleDateString('sv-SE');
    }
    // Đơn chấm công, nghỉ phép: loại đơn và ngày đã đủ nghĩa nên đặt sẵn tiêu đề, người gửi vẫn sửa được
    if (['Leave', 'OT', 'LateEarly', 'AttendanceFix', 'WFH'].includes(type)) {
      this.form.title = `${requestTypeLabel(type)} - ${this.authService.currentUser()?.fullName ?? ''}`.replace(/ - $/, '');
    }
    if (type === 'Leave') this.form.startDate = this.form.endDate = this.nextWorkday();
    Object.assign(this.form, prefill);
    this.selectedLeaveTypeCode.set(this.form.leaveTypeCode);
    this.showCreateDrawer.set(true);

    if (type === 'Leave') {
      if (this.leaveTypes().length === 0) {
        this.leaveService.getLeaveTypes().subscribe((r) => {
          if (r.success && r.data.length > 0) {
            this.leaveTypes.set(r.data);
            if (!prefill) this.form.leaveTypeId = r.data[0].id;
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

  private previewRequestNo = 0;

  refreshPreviewFlow(): void {
    const requestNo = ++this.previewRequestNo;
    this.approvalService.previewFlow({
      requestType: this.form.requestType,
      totalAmount: this.form.totalAmount || null,
      startDate: this.form.startDate || null,
      endDate: this.form.endDate || null,
      session: this.form.session,
      otHours: this.form.otHours || null,
      leaveTypeCode: this.form.requestType === 'Leave' ? this.form.leaveTypeCode : null,
      extraFields: this.form.extraFields,
      chosenApprovers: this.form.chosenApprovers
    }).subscribe({
      next: (res) => {
        // Gõ nhanh thì câu trả lời cũ có thể về sau câu mới
        if (!res.success || requestNo !== this.previewRequestNo) return;
        this.previewFlow.set(res.data);
        if (res.data.choices?.length) this.loadCandidates();
      },
      error: () => this.previewFlow.set(null)
    });
  }

  readonly selectedBatchIds = signal<number[]>([]);

  readonly advanceLabel = advanceLabel;

  /** Khoản tạm ứng của tôi chưa có đơn hoàn ứng. */
  readonly myOpenAdvances = computed(() =>
    (this.center()?.myRequests ?? []).filter((r) => r.advance?.state === 'Open'));

  openSettlement(advance: ApprovalRequestItem): void {
    this.openCreateDrawer('Reimbursement');
    this.form.advanceRequestId = advance.id;
    this.form.title = `Hoàn ứng: ${advance.title}`.slice(0, 200);
  }

  paymentBadge(item: ApprovalRequestItem): { text: string; variant: 'success' | 'warning' } | null {
    const refund = (settlementOf(item)?.netAmount ?? 0) < 0;
    if (item.paymentStatus === 'Paid') return { text: refund ? 'Đã thu lại' : 'Đã chi', variant: 'success' };
    if (item.paymentStatus === 'Unpaid' && item.status === 'Approved') return { text: refund ? 'Chờ thu lại' : 'Chờ chi', variant: 'warning' };
    return null;
  }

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

  loadCandidates(): void {
    if (this.approverCandidates().length > 0) return;
    this.approvalService.getApproverCandidates().subscribe({
      next: (res) => this.approverCandidates.set(res.data ?? []),
      error: (err) => {
        const message = err?.error?.message || 'Không tải được danh sách nhân viên.';
        this.handoverError.set(message);
        this.stepActionError.set(message);
      }
    });
  }

  readonly candidateOptions = computed(() =>
    this.approverCandidates().map((c) => ({ id: c.employeeId, label: c.fullName, sub: c.departmentName })));

  openHandoverModal(): void {
    this.showHandoverModal.set(true);
    this.handoverError.set(null);
    this.handoverFromEmployeeId = null;
    this.handoverToEmployeeId = null;
    this.loadCandidates();
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  emptyState(): { title: string; text: string; action: string } {
    if (this.searchText() || this.categoryFilter() !== 'ALL') {
      return { title: 'Không có đơn phù hợp', text: 'Không có đơn nào khớp với từ khóa hoặc loại đơn đang chọn.', action: 'Xóa bộ lọc' };
    }
    switch (this.activeTab()) {
      case 'pending':
        return { title: 'Đã xử lý hết đơn', text: 'Không có đơn nào đang chờ bạn duyệt.', action: '' };
      case 'revoke':
        return { title: 'Không còn yêu cầu hủy', text: 'Đơn đã duyệt mà người gửi xin hủy sẽ nằm ở đây.', action: '' };
      case 'advance':
        return { title: 'Không còn khoản tạm ứng nào', text: 'Tạm ứng đã chi mà chưa hoàn ứng xong sẽ nằm ở đây.', action: '' };
      case 'cc':
        return { title: 'Chưa có bản sao nào', text: 'Đơn mà bạn được gửi bản sao để theo dõi sẽ nằm ở đây.', action: '' };
      case 'my':
        return { title: 'Bạn chưa gửi đơn nào', text: 'Tạo đơn nghỉ phép, làm thêm giờ, thanh toán và theo dõi tiến trình duyệt tại đây.', action: 'Tạo đơn mới' };
      default:
        return { title: 'Không có đơn nào', text: 'Chưa có đơn nào trong mục này.', action: '' };
    }
  }

  onEmptyAction(): void {
    if (this.searchText() || this.categoryFilter() !== 'ALL') {
      this.searchText.set('');
      this.categoryFilter.set('ALL');
    } else {
      this.openTemplateGallery();
    }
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

  readonly typeLabel = requestTypeLabel;

  readonly statusLabel = requestStatusLabel;


  readonly statusVariant = requestStatusVariant;
}
