import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertTriangle, FileText, LucideAngularModule, Plus, Upload, X } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ContractItem, EmployeeListItem } from '../../core/models/core-hr.model';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-contracts',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, LucideAngularModule],
  template: `
    <div class="space-y-5">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-lark-text">Quản lý Hợp đồng lao động</h1>
          <p class="text-xs text-lark-subtext mt-0.5">
            Theo dõi hợp đồng nhân sự, tải lên bản scan PDF và cảnh báo hợp đồng sắp hết hạn
          </p>
        </div>
        @if (canManage()) {
          <button
            type="button"
            (click)="openCreateModal()"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-lark-primary hover:bg-lark-hover text-white text-xs font-medium transition-colors"
          >
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Tạo hợp đồng mới
          </button>
        }
      </div>

      <!-- Mode Switch & Expiring Days Filter -->
      <div class="bg-lark-surface border border-lark-border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <button
            type="button"
            (click)="switchMode('all')"
            class="px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors"
            [ngClass]="mode() === 'all' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-canvas'"
          >
            Tất cả hợp đồng
          </button>
          <button
            type="button"
            (click)="switchMode('expiring')"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors"
            [ngClass]="mode() === 'expiring' ? 'bg-lark-danger/10 text-lark-danger' : 'text-lark-subtext hover:bg-lark-canvas'"
          >
            <lucide-icon [img]="AlertIcon" class="w-3.5 h-3.5"></lucide-icon>
            Sắp hết hạn (≤ {{ expiringDays }} ngày)
          </button>
        </div>

        @if (mode() === 'expiring') {
          <div class="flex items-center gap-2 text-xs">
            <span class="text-lark-subtext">Cửa sổ cảnh báo:</span>
            <select
              [(ngModel)]="expiringDays"
              (change)="loadContracts()"
              class="h-8 px-2.5 rounded-lg border border-lark-border bg-white text-xs"
            >
              <option [ngValue]="15">15 ngày tới</option>
              <option [ngValue]="30">30 ngày tới</option>
              <option [ngValue]="60">60 ngày tới</option>
            </select>
          </div>
        }
      </div>

      <!-- Contracts Table -->
      <div class="bg-lark-surface border border-lark-border rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-lark-border bg-lark-canvas/60 text-[11px] font-semibold uppercase tracking-wider text-lark-muted">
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
              @if (loading()) {
                <tr><td colspan="7" class="py-10 text-center text-lark-muted">Đang tải danh sách hợp đồng...</td></tr>
              } @else if (contracts().length === 0) {
                <tr><td colspan="7" class="py-10 text-center text-lark-muted">Không có hợp đồng nào phù hợp.</td></tr>
              } @else {
                @for (c of contracts(); track c.id) {
                  <tr class="hover:bg-lark-canvas/50 transition-colors">
                    <td class="py-3 px-4 font-semibold text-lark-text">{{ c.contractNumber }}</td>
                    <td class="py-3 px-4">
                      <a [routerLink]="['/employees', c.employeeId]" class="font-medium text-lark-primary hover:underline">
                        {{ c.employeeName }}
                      </a>
                      <div class="text-[11px] text-lark-muted">{{ c.employeeCode }} · {{ c.departmentName }}</div>
                    </td>
                    <td class="py-3 px-4 text-lark-subtext">{{ c.contractType }}</td>
                    <td class="py-3 px-4">
                      <div>{{ c.startDate }} → {{ c.endDate || 'Không xác định' }}</div>
                      @if (c.daysRemaining != null && c.daysRemaining <= 30 && c.status === 'Active') {
                        <div class="text-[11px] font-medium text-lark-danger">
                          Còn {{ c.daysRemaining }} ngày
                        </div>
                      }
                    </td>
                    <td class="py-3 px-4 text-right font-medium">{{ c.baseSalary | number:'1.0-0' }} ₫</td>
                    <td class="py-3 px-4">
                      <span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-lark-success/10 text-lark-success">
                        {{ c.status }}
                      </span>
                    </td>
                    <td class="py-3 px-4 text-right">
                      <div class="inline-flex items-center gap-2">
                        @if (c.fileUrl) {
                          <a
                            [href]="backendOrigin + c.fileUrl"
                            target="_blank"
                            class="inline-flex items-center gap-1 text-lark-primary hover:underline font-medium"
                          >
                            <lucide-icon [img]="FileIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Xem PDF
                          </a>
                        }
                        @if (canManage()) {
                          <label class="inline-flex items-center gap-1 px-2 py-1 rounded border border-lark-border hover:bg-lark-canvas cursor-pointer text-[11px] text-lark-subtext">
                            <lucide-icon [img]="UploadIcon" class="w-3 h-3"></lucide-icon>
                            {{ uploadingId() === c.id ? 'Đang tải...' : 'Upload PDF' }}
                            <input type="file" accept=".pdf" class="hidden" (change)="onFileSelected(c.id, $event)" />
                          </label>
                        }
                      </div>
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Create Contract Modal -->
      @if (showCreateModal()) {
        <div class="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div class="bg-lark-surface rounded-2xl w-full max-w-xl border border-lark-border shadow-xl overflow-hidden">
            <div class="px-6 py-4 border-b border-lark-border flex items-center justify-between">
              <h2 class="text-sm font-semibold text-lark-text">Tạo hợp đồng lao động</h2>
              <button type="button" (click)="showCreateModal.set(false)" class="text-lark-muted hover:text-lark-text">
                <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon>
              </button>
            </div>
            <form [formGroup]="createForm" (ngSubmit)="submitCreate()" class="p-6 space-y-4">
              @if (modalError()) {
                <div class="p-3 rounded-lg bg-lark-danger/10 text-lark-danger text-xs">{{ modalError() }}</div>
              }
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-medium mb-1">Số hợp đồng *</label>
                  <input formControlName="contractNumber" placeholder="HDLD-2026-011" class="w-full h-9 px-3 text-xs border border-lark-border rounded-lg" />
                </div>
                <div>
                  <label class="block text-xs font-medium mb-1">Nhân viên *</label>
                  <select formControlName="employeeId" class="w-full h-9 px-3 text-xs border border-lark-border rounded-lg">
                    @for (e of employees(); track e.id) {
                      <option [ngValue]="e.id">{{ e.employeeCode }} - {{ e.fullName }}</option>
                    }
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-medium mb-1">Loại hợp đồng *</label>
                  <select formControlName="contractType" class="w-full h-9 px-3 text-xs border border-lark-border rounded-lg">
                    <option value="Probation">Thử việc (Probation)</option>
                    <option value="FixedTerm">Xác định thời hạn (FixedTerm)</option>
                    <option value="Indefinite">Không xác định thời hạn (Indefinite)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-medium mb-1">Lương cơ bản (VNĐ) *</label>
                  <input formControlName="baseSalary" type="number" class="w-full h-9 px-3 text-xs border border-lark-border rounded-lg" />
                </div>
                <div>
                  <label class="block text-xs font-medium mb-1">Ngày bắt đầu *</label>
                  <input formControlName="startDate" type="date" class="w-full h-9 px-3 text-xs border border-lark-border rounded-lg" />
                </div>
                <div>
                  <label class="block text-xs font-medium mb-1">Ngày kết thúc</label>
                  <input formControlName="endDate" type="date" class="w-full h-9 px-3 text-xs border border-lark-border rounded-lg" />
                </div>
              </div>
              <div class="pt-3 flex justify-end gap-2 border-t border-lark-border">
                <button type="button" (click)="showCreateModal.set(false)" class="px-4 py-2 rounded-lg border border-lark-border text-xs font-medium">Hủy</button>
                <button type="submit" [disabled]="createForm.invalid || saving()" class="px-4 py-2 rounded-lg bg-lark-primary text-white text-xs font-medium disabled:opacity-50">
                  {{ saving() ? 'Đang lưu...' : 'Lưu hợp đồng' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `
})
export class ContractsComponent implements OnInit {
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly PlusIcon = Plus;
  readonly AlertIcon = AlertTriangle;
  readonly FileIcon = FileText;
  readonly UploadIcon = Upload;
  readonly XIcon = X;

  readonly backendOrigin = environment.apiUrl.replace(/\/api$/, '');

  readonly contracts = signal<ContractItem[]>([]);
  readonly employees = signal<EmployeeListItem[]>([]);
  readonly mode = signal<'all' | 'expiring'>('all');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly uploadingId = signal<number | null>(null);
  readonly showCreateModal = signal(false);
  readonly modalError = signal<string | null>(null);

  expiringDays = 30;

  readonly canManage = computed(() => this.authService.hasPermission('contracts.manage'));

  readonly createForm = this.fb.nonNullable.group({
    contractNumber: ['', Validators.required],
    employeeId: [1, Validators.required],
    contractType: ['FixedTerm', Validators.required],
    startDate: [new Date().toISOString().slice(0, 10), Validators.required],
    endDate: [''],
    baseSalary: [18000000, [Validators.required, Validators.min(0)]]
  });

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
      : this.coreHrService.getContracts();

    req$.subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.contracts.set(res.data);
      },
      error: () => this.loading.set(false)
    });
  }

  openCreateModal(): void {
    this.modalError.set(null);
    this.showCreateModal.set(true);
    if (this.employees().length === 0) {
      this.coreHrService.getEmployees({ page: 1, pageSize: 100 }).subscribe((res) => {
        if (res.success) this.employees.set(res.data.items);
      });
    }
  }

  submitCreate(): void {
    if (this.createForm.invalid) return;
    this.saving.set(true);
    this.modalError.set(null);

    const raw = this.createForm.getRawValue();
    const payload = {
      ...raw,
      endDate: raw.endDate || null,
      allowanceAmount: 0,
      signedDate: raw.startDate,
      status: 'Active',
      notes: null
    };

    this.coreHrService.createContract(payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.showCreateModal.set(false);
          this.loadContracts();
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err?.error?.message || 'Không thể tạo hợp đồng.');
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
        }
      },
      error: () => {
        this.uploadingId.set(null);
      }
    });
  }
}

