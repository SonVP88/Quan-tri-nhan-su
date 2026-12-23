import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertTriangle, FileText, LucideAngularModule, Plus, Upload } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ToastService } from '../../core/services/toast.service';
import { SelfServiceService } from '../../core/services/self-service.service';
import { FieldErrorComponent } from '../../shared/components/field-error/field-error.component';
import { applyServerValidationErrors } from '../../shared/validators/form-error.helper';
import { dateRangeValidator } from '../../shared/validators/hrm-validators';
import { ContractItem, EmployeeListItem } from '../../core/models/core-hr.model';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';

@Component({
  selector: 'app-contracts',
  standalone: true,
  imports: [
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
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Quản lý Hợp đồng lao động</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Theo dõi hợp đồng toàn công ty, cảnh báo sắp hết hạn và lưu trữ file PDF
          </p>
        </div>
        @if (canManage()) {
          <lark-button variant="primary" (click)="openCreateDrawer()">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Tạo hợp đồng mới
          </lark-button>
        }
      </div>

      <!-- Mode Tabs & Filters -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <button
            type="button"
            (click)="switchMode('all')"
            class="h-[34px] px-3.5 rounded-[6px] text-[13px] font-medium transition-colors"
            [ngClass]="mode() === 'all' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover'"
          >
            Tất cả hợp đồng
          </button>
          <button
            type="button"
            (click)="switchMode('expiring')"
            class="h-[34px] px-3.5 rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors"
            [ngClass]="mode() === 'expiring' ? 'bg-lark-dangerBg text-lark-danger' : 'text-lark-subtext hover:bg-lark-rowHover'"
          >
            <lucide-icon [img]="AlertIcon" class="w-3.5 h-3.5"></lucide-icon>
            Sắp hết hạn (≤ {{ expiringDays }} ngày)
          </button>
        </div>

        <div class="flex items-center gap-2.5">
          @if (mode() === 'all') {
            <select [(ngModel)]="statusFilter" (change)="loadContracts()" class="h-[34px] px-3 border border-lark-border bg-white text-[13px]">
              <option value="">Tất cả trạng thái</option>
              <option value="Active">Đang hiệu lực (Active)</option>
              <option value="Expired">Đã hết hạn (Expired)</option>
              <option value="Terminated">Đã thanh lý (Terminated)</option>
            </select>
          } @else {
            <select [(ngModel)]="expiringDays" (change)="loadContracts()" class="h-[34px] px-3 border border-lark-border bg-white text-[13px]">
              <option [ngValue]="15">15 ngày tới</option>
              <option [ngValue]="30">30 ngày tới</option>
              <option [ngValue]="60">60 ngày tới</option>
            </select>
          }
        </div>
      </div>

      <!-- Contracts Table -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        @if (loading()) {
          <lark-skeleton [rows]="5"></lark-skeleton>
        } @else if (contracts().length === 0) {
          <lark-empty-state
            title="Không có hợp đồng nào"
            description="Chưa có hợp đồng nào phù hợp với bộ lọc hiện tại."
          ></lark-empty-state>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                  <th class="py-3 px-4">Số hợp đồng</th>
                  <th class="py-3 px-4">Nhân viên</th>
                  <th class="py-3 px-4">Loại HĐ</th>
                  <th class="py-3 px-4">Thời hạn</th>
                  <th class="py-3 px-4 text-right">Lương cơ bản</th>
                  <th class="py-3 px-4">Trạng thái</th>
                  <th class="py-3 px-4 text-right">File PDF</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (c of contracts(); track c.id) {
                  <tr class="h-[52px] hover:bg-[#F7F8FA] transition-colors">
                    <td class="py-2.5 px-4 font-semibold text-lark-text">{{ c.contractNumber }}</td>
                    <td class="py-2.5 px-4">
                      <a [routerLink]="['/hr/employees', c.employeeId]" class="font-medium text-lark-primary hover:underline">
                        {{ c.employeeName }}
                      </a>
                      <div class="text-[11.5px] text-lark-muted">{{ c.employeeCode }} · {{ c.departmentName }}</div>
                    </td>
                    <td class="py-2.5 px-4 text-lark-subtext">{{ c.contractType }}</td>
                    <td class="py-2.5 px-4">
                      <div class="text-lark-text">{{ c.startDate }} → {{ c.endDate || 'Không xác định' }}</div>
                      @if (c.daysRemaining != null && c.daysRemaining <= 30 && c.status === 'Active') {
                        <div class="text-[11px] font-medium text-lark-danger">Còn {{ c.daysRemaining }} ngày</div>
                      }
                    </td>
                    <td class="py-2.5 px-4 text-right font-medium tabular-nums">{{ c.baseSalary | number:'1.0-0' }} ₫</td>
                    <td class="py-2.5 px-4">
                      <lark-badge [variant]="c.status === 'Active' ? 'success' : c.status === 'Expired' ? 'danger' : 'neutral'">
                        {{ c.status }}
                      </lark-badge>
                    </td>
                    <td class="py-2.5 px-4 text-right">
                      <div class="inline-flex items-center gap-2">
                        @if (c.fileUrl) {
                          <button
                            type="button"
                            [disabled]="downloadingId() === c.id"
                            (click)="downloadContract(c)"
                            class="inline-flex items-center gap-1 text-lark-primary hover:underline font-medium text-[12.5px] disabled:opacity-50"
                          >
                            <lucide-icon [img]="FileIcon" class="w-3.5 h-3.5"></lucide-icon>
                            {{ downloadingId() === c.id ? 'Đang tải...' : 'Tải xuống' }}
                          </button>
                        } @else {
                          <span class="text-[12px] text-lark-muted">Chưa có file</span>
                        }
                        @if (canManage()) {
                          <label class="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-lark-border hover:bg-lark-rowHover cursor-pointer text-[12px] text-lark-subtext">
                            <lucide-icon [img]="UploadIcon" class="w-3 h-3"></lucide-icon>
                            {{ uploadingId() === c.id ? 'Đang tải...' : 'Upload PDF' }}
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
            <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12.5px]">{{ drawerError() }}</div>
          }
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block font-medium mb-1">Số hợp đồng *</label>
              <input formControlName="contractNumber" placeholder="HDLD-2026-011" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Nhân viên *</label>
              <select formControlName="employeeId" class="w-full px-3 border border-lark-border">
                @for (e of employees(); track e.id) {
                  <option [ngValue]="e.id">{{ e.employeeCode }} - {{ e.fullName }}</option>
                }
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Loại hợp đồng *</label>
              <select formControlName="contractType" class="w-full px-3 border border-lark-border">
                <option value="Probation">Thử việc (Probation)</option>
                <option value="FixedTerm">Xác định thời hạn (FixedTerm)</option>
                <option value="Indefinite">Không xác định thời hạn (Indefinite)</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Lương cơ bản (VNĐ) *</label>
              <input formControlName="baseSalary" type="number" class="w-full px-3 border border-lark-border" />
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
          <lark-button variant="primary" [loading]="saving()" [disabled]="createForm.invalid" (click)="submitCreate()">Lưu hợp đồng</lark-button>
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


  readonly contracts = signal<ContractItem[]>([]);
  readonly employees = signal<EmployeeListItem[]>([]);
  readonly mode = signal<'all' | 'expiring'>('all');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly uploadingId = signal<number | null>(null);
  readonly downloadingId = signal<number | null>(null);
  readonly showCreateDrawer = signal(false);
  readonly drawerError = signal<string | null>(null);

  statusFilter = '';
  expiringDays = 30;

  readonly canManage = computed(() => this.authService.hasPermission('contracts.manage'));

  readonly createForm = this.fb.nonNullable.group({
    contractNumber: ['', Validators.required],
    employeeId: [1, Validators.required],
    contractType: ['FixedTerm', Validators.required],
    startDate: [new Date().toISOString().slice(0, 10), Validators.required],
    endDate: [''],
    baseSalary: [18000000, [Validators.required, Validators.min(0)]]
  }, { validators: [dateRangeValidator('startDate', 'endDate')] });

  ngOnInit(): void {
    this.loadContracts();
  }

  switchMode(nextMode: 'all' | 'expiring'): void {
    this.mode.set(nextMode);
    this.loadContracts();
  }

  loadContracts(): void {
    this.loading.set(true);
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
    if (this.employees().length === 0) {
      this.coreHrService.getEmployees({ page: 1, pageSize: 100 }).subscribe((res) => {
        if (res.success) this.employees.set(res.data.items);
      });
    }
  }

  submitCreate(): void {
    if (this.createForm.invalid) return;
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
          this.toastService.show('Thành công', 'Đã tải lên file PDF hợp đồng.', 'success');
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
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${contract.contractNumber}.pdf`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (err) => {
        this.downloadingId.set(null);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải hợp đồng.', 'danger');
      }
    });
  }
}
