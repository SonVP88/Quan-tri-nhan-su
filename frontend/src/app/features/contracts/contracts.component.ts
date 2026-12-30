import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertTriangle, Download, FileText, LucideAngularModule, Plus, Search, Upload, X } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ToastService } from '../../core/services/toast.service';
import { SelfServiceService } from '../../core/services/self-service.service';
import { FieldErrorComponent } from '../../shared/components/field-error/field-error.component';
import { applyServerValidationErrors } from '../../shared/validators/form-error.helper';
import { dateRangeValidator } from '../../shared/validators/hrm-validators';
import { ContractItem } from '../../core/models/core-hr.model';
import {
  LarkAvatarComponent,
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkFiltersComponent,
  LarkSkeletonComponent,
  LarkPageHeaderComponent,
  LarkTabsComponent
} from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { EmployeePickerComponent } from '../../shared/components/employee-picker/employee-picker.component';
import { normalizeText, saveBlob } from '../../shared/utils/download';
import { SortHeaderComponent, SortState, sortRows } from '../../shared/components/sort-header.component';
import { ViewState } from '../../shared/utils/view-state';

@Component({
  selector: 'app-contracts',
  standalone: true,
  imports: [
    LarkAvatarComponent,
    LarkFiltersComponent,
    LarkTabsComponent,
    LarkPageHeaderComponent,
    SortHeaderComponent,
    EmployeePickerComponent,
    StatusTranslatePipe,
    VnDatePipe,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    LucideAngularModule,
    FieldErrorComponent,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-4">
      <!-- Header -->
      <lark-page-header heading="Hợp đồng lao động" description="Theo dõi hợp đồng, nhắc sắp hết hạn và lưu tệp PDF">
      @if (canManage()) {
        <lark-button variant="primary" (click)="openCreateDrawer()">
          <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
          Tạo hợp đồng mới
        </lark-button>
      }
      </lark-page-header>

      <!-- Mode Tabs & Filters -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <lark-tabs kind="filter" [tabs]="modeTabs" [active]="mode()" (activeChange)="switchMode($event)"></lark-tabs>

        <div class="flex flex-wrap items-center gap-2.5">
          <div class="lark-search-box flex items-center gap-2 w-full sm:w-64 h-[34px] px-3 border border-lark-border bg-white rounded-[6px] focus-within:border-lark-primary transition-colors">
            <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted shrink-0"></lucide-icon>
            <input
              type="text"
              [ngModel]="search()"
              (ngModelChange)="setSearch($event)"
              placeholder="Số hợp đồng, tên, mã NV"
              class="lark-search-input flex-1 min-w-0 !h-full !border-0 !bg-transparent !p-0 text-[13px] text-lark-text placeholder:text-lark-muted focus:outline-none"
            />
            @if (search()) {
              <button
                type="button"
                (click)="setSearch('')"
                class="text-lark-muted hover:text-lark-text shrink-0 p-0.5 rounded"
                aria-label="Xóa tìm kiếm"
              >
                <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
              </button>
            }
          </div>
          <lark-filters [count]="mode() === 'all' && statusFilter ? 1 : 0">
          @if (mode() === 'all') {
            <select [(ngModel)]="statusFilter" (change)="loadContracts()" class="h-[34px] px-3 border border-lark-border bg-white text-[13px]">
              <option value="">Tất cả trạng thái</option>
              <option value="Active">Đang hiệu lực</option>
              <option value="Expired">Hết hạn</option>
              <option value="Terminated">Đã thanh lý</option>
            </select>
          } @else {
            <select [(ngModel)]="expiringDays" (change)="loadContracts()" class="h-[34px] px-3 border border-lark-border bg-white text-[13px]">
              <option [ngValue]="15">15 ngày tới</option>
              <option [ngValue]="30">30 ngày tới</option>
              <option [ngValue]="60">60 ngày tới</option>
            </select>
          }
          </lark-filters>
          <lark-button variant="secondary" [loading]="exporting()" (click)="exportExcel()">
            <lucide-icon [img]="DownloadIcon" class="w-3.5 h-3.5"></lucide-icon>
            Xuất Excel
          </lark-button>
        </div>
      </div>

      <!-- Contracts Table -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        @if (loading()) {
          <lark-skeleton [rows]="5"></lark-skeleton>
        } @else if (filtered().length === 0) {
          <lark-empty-state
            title="Không có hợp đồng nào"
            [description]="hasFilter() ? 'Không có hợp đồng nào khớp với bộ lọc đang chọn.' : mode() === 'expiring' ? 'Không có hợp đồng nào hết hạn trong thời gian này.' : 'Tạo hợp đồng đầu tiên để theo dõi thời hạn và lưu tệp ký.'"
            [actionLabel]="hasFilter() ? 'Xóa bộ lọc' : mode() === 'all' && canManage() ? 'Tạo hợp đồng mới' : ''"
            (actionClick)="hasFilter() ? clearFilters() : openCreateDrawer()"
          ></lark-empty-state>
        } @else {
          <div class="overflow-x-auto">
            <table class="card-table w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th class="py-3 px-4 whitespace-nowrap">
                    <span appSort="contractNumber" [sort]="sort()" (sortChange)="setSort($event)">Số hợp đồng</span>
                    <span class="mx-1.5 text-lark-muted">/</span>
                    <span appSort="contractType" [sort]="sort()" (sortChange)="setSort($event)">Loại</span>
                  </th>
                  <th appSort="employeeName" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4">Nhân viên</th>
                  <th appSort="endDate" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4">Thời hạn</th>
                  <th appSort="baseSalary" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4 text-right">Lương cơ bản</th>
                  <th appSort="status" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4">Trạng thái</th>
                  <th class="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (c of paged(); track c.id) {
                  <tr class="h-[52px] hover:bg-[#F7F8FA] transition-colors">
                    <td data-label="Số hợp đồng" class="py-2.5 px-4">
                      <div class="font-semibold text-lark-text whitespace-nowrap">{{ c.contractNumber }}</div>
                      <div class="text-[12px] text-lark-muted whitespace-nowrap">{{ c.contractType | statusTranslate:'CONTRACT_TYPE' }}</div>
                    </td>
                    <td data-label="Nhân viên" class="py-2.5 px-4">
                      <div class="flex items-center gap-3">
                        <lark-avatar [name]="c.employeeName" [url]="c.employeeAvatarUrl" class="hidden sm:block"></lark-avatar>
                        <div class="min-w-0">
                          <a [routerLink]="['/hr/employees', c.employeeId]" class="font-medium text-lark-primary hover:underline whitespace-nowrap">{{ c.employeeName }}</a>
                          <div class="text-[12px] text-lark-muted sm:whitespace-nowrap">{{ c.employeeCode }} · {{ c.departmentName }}</div>
                        </div>
                      </div>
                    </td>
                    <td data-label="Thời hạn" class="py-2.5 px-4">
                      <div class="text-lark-text whitespace-nowrap">{{ c.startDate | vnDate }} → {{ (c.endDate || 'Không xác định') | vnDate }}</div>
                      @if (c.daysRemaining != null && c.daysRemaining <= 30 && c.status === 'Active' && !c.hasSuccessor) {
                        <div class="text-[12px] font-medium text-lark-danger">
                          {{ c.daysRemaining < 0 ? 'Quá hạn ' + -c.daysRemaining + ' ngày' : c.daysRemaining === 0 ? 'Hết hạn hôm nay' : 'Còn ' + c.daysRemaining + ' ngày' }}
                        </div>
                      }
                    </td>
                    <td data-label="Lương cơ bản" class="py-2.5 px-4 text-right font-medium tabular-nums whitespace-nowrap">{{ c.baseSalary | number:'1.0-0' }} ₫</td>
                    <td data-label="Trạng thái" class="py-2.5 px-4">
                      <lark-badge [variant]="c.status === 'Active' ? 'success' : c.status === 'Expired' && !c.hasSuccessor ? 'danger' : 'neutral'">
                        {{ (c.status === 'Expired' && c.hasSuccessor ? 'Renewed' : c.status) | statusTranslate:'CONTRACT_STATUS' }}
                      </lark-badge>
                    </td>
                    <td data-label="Thao tác" class="py-2.5 px-4 text-right">
                      <div class="inline-flex items-center gap-2">
                        @if (c.fileUrl) {
                          <button
                            type="button"
                            [disabled]="downloadingId() === c.id"
                            (click)="downloadContract(c)"
                            class="inline-flex items-center gap-1 text-lark-primary hover:underline font-medium text-[13px] disabled:opacity-50"
                          >
                            <lucide-icon [img]="FileIcon" class="w-3.5 h-3.5"></lucide-icon>
                            {{ downloadingId() === c.id ? 'Đang tải...' : 'Tải xuống' }}
                          </button>
                        } @else if (!canManage()) {
                          <span class="text-[12px] text-lark-muted whitespace-nowrap">Chưa có tệp</span>
                        }
                        @if (canRenew(c)) {
                          <button
                            type="button"
                            data-testid="renew-contract"
                            (click)="openRenew(c)"
                            class="px-2.5 py-1 rounded-[6px] border border-lark-primary text-lark-primary hover:bg-lark-light text-[12px] font-medium whitespace-nowrap"
                          >Gia hạn</button>
                        }
                        @if (canManage()) {
                          <label class="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-lark-border hover:bg-lark-rowHover cursor-pointer text-[12px] text-lark-subtext whitespace-nowrap">
                            <lucide-icon [img]="UploadIcon" class="w-3 h-3"></lucide-icon>
                            {{ uploadingId() === c.id ? 'Đang tải...' : (c.fileUrl ? 'Thay tệp' : 'Tải lên') }}
                            <input type="file" accept=".pdf" class="hidden" (change)="onFileSelected(c.id, $event)" />
                          </label>
                        }
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="px-4 py-3 border-t border-lark-border flex items-center justify-between text-[13px] text-lark-subtext">
            <span>Tổng cộng {{ filtered().length }} hợp đồng · Trang {{ page() }}/{{ totalPages() }}</span>
            <div class="flex items-center gap-2">
              <button type="button" [disabled]="page() <= 1" (click)="page.set(page() - 1)" class="px-3 py-1.5 rounded-[6px] border border-lark-border bg-white disabled:opacity-40">Trước</button>
              <button type="button" [disabled]="page() >= totalPages()" (click)="page.set(page() + 1)" class="px-3 py-1.5 rounded-[6px] border border-lark-border bg-white disabled:opacity-40">Sau</button>
            </div>
          </div>
        }
      </div>

      <!-- Create Contract Drawer (520px) -->
      <lark-drawer
        [open]="showCreateDrawer()"
        title="Tạo hợp đồng lao động mới"
        subtitle="Gắn hợp đồng vào hồ sơ nhân viên"
        size="520px"
        (closed)="showCreateDrawer.set(false)"
      >
        <form [formGroup]="createForm" class="space-y-4 text-[13px]">
          @if (drawerError()) {
            <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[13px]">{{ drawerError() }}</div>
          }
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block font-medium mb-1">Số hợp đồng *</label>
              <input formControlName="contractNumber" placeholder="HDLD-2026-011" class="w-full px-3 border border-lark-border" />
              <app-field-error [control]="createForm.controls.contractNumber" />
            </div>
            <div>
              <label class="block font-medium mb-1">Nhân viên *</label>
              <app-employee-picker formControlName="employeeId" />
              <app-field-error [control]="createForm.controls.employeeId" />
            </div>
            <div>
              <label class="block font-medium mb-1">Loại hợp đồng *</label>
              <select formControlName="contractType" class="w-full px-3 border border-lark-border">
                <option value="Probation">Thử việc</option>
                <option value="FixedTerm">Xác định thời hạn</option>
                <option value="Indefinite">Không xác định thời hạn</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Lương cơ bản (VNĐ) *</label>
              <input formControlName="baseSalary" type="number" class="w-full px-3 border border-lark-border" />
              @if (createForm.controls.baseSalary.value) { <p class="mt-1 text-[12px] text-lark-muted">{{ createForm.controls.baseSalary.value | number:'1.0-0' }} đồng</p> }
            </div>
            <div>
              <label class="block font-medium mb-1">Ngày bắt đầu *</label>
              <input formControlName="startDate" type="date" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Ngày kết thúc</label>
              <input formControlName="endDate" [min]="createForm.controls.startDate.value" type="date" class="w-full px-3 border border-lark-border" />
              <app-field-error [control]="createForm.controls.endDate" />
            </div>
          </div>
        </form>

        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showCreateDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" (click)="submitCreate()">Lưu hợp đồng</lark-button>
        </div>
      </lark-drawer>

      <lark-drawer
        [open]="!!renewing()"
        title="Gia hạn hợp đồng"
        [subtitle]="renewing() ? renewing()!.employeeName + ' · hợp đồng cũ ' + renewing()!.contractNumber : ''"
        size="520px"
        (closed)="renewing.set(null)"
      >
        @if (renewing(); as old) {
          <form [formGroup]="renewForm" class="space-y-4 text-[13px]" data-testid="renew-form">
            @if (drawerError()) {
              <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[13px]">{{ drawerError() }}</div>
            }
            <p class="text-lark-subtext">
              Hợp đồng cũ kết thúc ngày {{ old.endDate | vnDate }} và giữ hiệu lực đến hết ngày đó. Hợp đồng mới bắt đầu từ ngày tiếp theo.
            </p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label class="block font-medium mb-1">Số hợp đồng mới *</label>
                <input formControlName="contractNumber" maxlength="50" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Loại hợp đồng *</label>
                <select formControlName="contractType" class="w-full px-3 border border-lark-border">
                  <option value="FixedTerm">Xác định thời hạn</option>
                  <option value="Indefinite">Không xác định thời hạn</option>
                </select>
              </div>
              <div>
                <label class="block font-medium mb-1">Ngày bắt đầu *</label>
                <input formControlName="startDate" type="date" class="w-full px-3 border border-lark-border" />
              </div>
              @if (renewForm.controls.contractType.value === 'FixedTerm') {
                <div>
                  <label class="block font-medium mb-1">Ngày kết thúc *</label>
                  <input formControlName="endDate" [min]="renewForm.controls.startDate.value" type="date" class="w-full px-3 border border-lark-border" />
                  <app-field-error [control]="renewForm.controls.endDate" />
                </div>
              }
              <div>
                <label class="block font-medium mb-1">Lương cơ bản (VNĐ) *</label>
                <input formControlName="baseSalary" type="number" min="0" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Phụ cấp (VNĐ)</label>
                <input formControlName="allowanceAmount" type="number" min="0" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
          </form>
        }
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="renewing.set(null)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" [disabled]="renewForm.invalid" (click)="submitRenew()">Tạo hợp đồng mới</lark-button>
        </div>
      </lark-drawer>
    </div>
  `
})
export class ContractsComponent implements OnInit {
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly selfService = inject(SelfServiceService);
  private readonly fb = inject(FormBuilder);

  readonly PlusIcon = Plus;
  readonly AlertIcon = AlertTriangle;
  readonly FileIcon = FileText;
  readonly UploadIcon = Upload;
  readonly SearchIcon = Search;
  readonly DownloadIcon = Download;
  readonly XIcon = X;

  readonly contracts = signal<ContractItem[]>([]);
  readonly modeTabs = [
    { key: 'all' as const, label: 'Tất cả hợp đồng' },
    { key: 'expiring' as const, label: 'Sắp hết hạn', icon: AlertTriangle }
  ];
  readonly mode = signal<'all' | 'expiring'>('all');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly uploadingId = signal<number | null>(null);
  readonly downloadingId = signal<number | null>(null);
  readonly showCreateDrawer = signal(false);
  readonly drawerError = signal<string | null>(null);

  readonly search = signal('');
  readonly page = signal(1);
  readonly exporting = signal(false);
  readonly pageSize = 20;
  readonly sort = signal<SortState>({ by: '', desc: false });
  private readonly viewState = new ViewState<{ search: string; status: string; mode: 'all' | 'expiring'; days: number; sort: SortState }>(this.authService, 'hop-dong');
  readonly filtered = computed(() => {
    const q = normalizeText(this.search());
    const rows = !q ? this.contracts() : this.contracts().filter((c) =>
      normalizeText(`${c.contractNumber} ${c.employeeName} ${c.employeeCode} ${c.departmentName}`).includes(q));
    return sortRows(rows, this.sort());
  });
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly paged = computed(() => this.filtered().slice((this.page() - 1) * this.pageSize, this.page() * this.pageSize));

  statusFilter = '';
  expiringDays = 30;

  readonly canManage = computed(() => this.authService.hasPermission('contracts.manage'));

  readonly createForm = this.fb.nonNullable.group({
    contractNumber: ['', Validators.required],
    employeeId: [null as number | null, Validators.required],
    contractType: ['FixedTerm', Validators.required],
    startDate: [new Date().toISOString().slice(0, 10), Validators.required],
    endDate: [''],
    baseSalary: [18000000, [Validators.required, Validators.min(0)]]
  }, { validators: [dateRangeValidator('startDate', 'endDate')] });

  readonly renewing = signal<ContractItem | null>(null);
  readonly renewForm = this.fb.nonNullable.group({
    contractNumber: ['', Validators.required],
    contractType: ['FixedTerm', Validators.required],
    startDate: ['', Validators.required],
    endDate: [''],
    baseSalary: [0, [Validators.required, Validators.min(0)]],
    allowanceAmount: [0, Validators.min(0)]
  }, { validators: [dateRangeValidator('startDate', 'endDate')] });

  ngOnInit(): void {
    const saved = this.viewState.load();
    this.search.set(saved.search ?? '');
    this.statusFilter = saved.status ?? '';
    this.expiringDays = saved.days ?? 30;
    if (saved.mode) this.mode.set(saved.mode);
    if (saved.sort) this.sort.set(saved.sort);
    this.loadContracts();
  }

  setSort(sort: SortState): void {
    this.sort.set(sort);
    this.page.set(1);
    this.remember();
  }

  hasFilter(): boolean {
    return !!this.search() || (this.mode() === 'all' && !!this.statusFilter);
  }

  clearFilters(): void {
    this.statusFilter = '';
    this.setSearch('');
    this.loadContracts();
  }

  setSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
    this.remember();
  }

  private remember(): void {
    this.viewState.save({ search: this.search(), status: this.statusFilter, mode: this.mode(), days: this.expiringDays, sort: this.sort() });
  }

  /** Chỉ mời gia hạn khi hợp đồng đã hết hạn hoặc còn tối đa 60 ngày, và chưa có hợp đồng kế tiếp. */
  canRenew(c: ContractItem): boolean {
    return this.canManage() && !c.hasSuccessor && !!c.endDate
      && (c.status === 'Expired' || (c.status === 'Active' && (c.daysRemaining ?? 999) <= 60));
  }

  openRenew(c: ContractItem): void {
    const addDays = (iso: string, days: number, months = 0) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1 + months, d + days)).toISOString().slice(0, 10);
    };
    const start = addDays(c.endDate!.slice(0, 10), 1);
    this.drawerError.set(null);
    this.renewForm.reset({
      contractNumber: `HDLD-${start.slice(0, 4)}-${c.employeeCode}`,
      contractType: 'FixedTerm',
      startDate: start,
      endDate: addDays(start, -1, 12),
      baseSalary: c.baseSalary,
      allowanceAmount: c.allowanceAmount
    });
    this.renewing.set(c);
  }

  submitRenew(): void {
    const old = this.renewing();
    if (!old || this.renewForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.drawerError.set(null);
    const raw = this.renewForm.getRawValue();
    this.coreHrService.renewContract(old.id, {
      ...raw,
      allowanceAmount: raw.allowanceAmount ?? 0,
      endDate: raw.contractType === 'FixedTerm' ? raw.endDate || null : null,
      signedDate: null,
      notes: null
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.renewing.set(null);
        this.toastService.show('Thành công', res.message, 'success');
        this.loadContracts();
      },
      error: (err) => {
        this.saving.set(false);
        const fields = Object.values((err?.error?.errors ?? {}) as Record<string, string[]>).flat();
        this.drawerError.set(fields[0] || err?.error?.message || 'Không thể gia hạn hợp đồng.');
      }
    });
  }

  switchMode(nextMode: 'all' | 'expiring'): void {
    this.mode.set(nextMode);
    this.loadContracts();
  }

  exportExcel(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.coreHrService.exportContracts({
      search: this.search(),
      status: this.mode() === 'all' ? this.statusFilter : undefined,
      expiringDays: this.mode() === 'expiring' ? this.expiringDays : undefined
    }).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        saveBlob(blob, 'DanhSachHopDong.xlsx');
      },
      error: () => {
        this.exporting.set(false);
        this.toastService.show('Lỗi', 'Không xuất được danh sách hợp đồng.', 'danger');
      }
    });
  }

  loadContracts(): void {
    this.loading.set(true);
    this.page.set(1);
    this.remember();
    const req$ = this.mode() === 'expiring'
      ? this.coreHrService.getExpiringContracts(this.expiringDays)
      : this.coreHrService.getContracts(undefined, this.statusFilter || undefined);

    req$.subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.contracts.set(res.data);
      },
      error: () => this.loading.set(false)
    });
  }

  openCreateDrawer(): void {
    this.drawerError.set(null);
    this.showCreateDrawer.set(true);
  }

  submitCreate(): void {
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      this.drawerError.set('Còn ô chưa điền đúng. Hãy điền các ô có dấu *.');
      return;
    }
    this.saving.set(true);
    this.drawerError.set(null);

    const raw = this.createForm.getRawValue();
    this.coreHrService.createContract({
      ...raw,
      endDate: raw.endDate || null,
      allowanceAmount: 0,
      signedDate: raw.startDate,
      status: 'Active',
      notes: null
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.showCreateDrawer.set(false);
          this.toastService.show('Thành công', res.message, 'success');
          this.loadContracts();
        }
      },
      error: (err) => {
        this.saving.set(false);
        applyServerValidationErrors(this.createForm, err);
        this.drawerError.set(err?.error?.message || 'Không thể tạo hợp đồng.');
      }
    });
  }

  onFileSelected(contractId: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.uploadingId.set(contractId);
    this.coreHrService.uploadContractPdf(contractId, file).subscribe({
      next: (res) => {
        this.uploadingId.set(null);
        if (res.success) {
          this.contracts.update((list) => list.map((c) => (c.id === contractId ? res.data : c)));
          this.toastService.show('Thành công', 'Đã tải lên tệp PDF hợp đồng.', 'success');
        }
      },
      error: () => this.uploadingId.set(null)
    });
  }

  downloadContract(contract: ContractItem): void {
    if (!contract.fileUrl) return;
    this.downloadingId.set(contract.id);
    this.selfService.downloadContract(contract.id).subscribe({
      next: (blob) => {
        this.downloadingId.set(null);
        saveBlob(blob, `${contract.contractNumber}.pdf`);
      },
      error: (err) => {
        this.downloadingId.set(null);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải hợp đồng.', 'danger');
      }
    });
  }
}
