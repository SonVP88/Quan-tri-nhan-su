import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  ArrowLeft,
  CalendarClock,
  Edit3,
  FilePlus2,
  FileText,
  LucideAngularModule,
  Upload,
  User
} from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ToastService } from '../../core/services/toast.service';
import { Department, Employee360, PositionLookup } from '../../core/models/core-hr.model';
import { environment } from '../../../environments/environment';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';

type TabKey = 'general' | 'contracts' | 'leaveAttendance';

@Component({
  selector: 'app-employee-detail',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-5">
      <div>
        <a routerLink="/hr/employees" class="inline-flex items-center gap-1.5 text-[13px] text-lark-subtext hover:text-lark-primary">
          <lucide-icon [img]="ArrowLeftIcon" class="w-4 h-4"></lucide-icon>
          Quay lại danh sách nhân viên
        </a>
      </div>

      @if (loading()) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-6">
          <lark-skeleton [rows]="6"></lark-skeleton>
        </div>
      } @else if (errorMessage()) {
        <div class="bg-lark-surface border border-lark-danger/30 rounded-[8px] p-8 text-center text-[13px] text-lark-danger">
          {{ errorMessage() }}
        </div>
      } @else if (employee()) {
        <!-- Top Profile Header Card -->
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="flex items-center gap-4">
            <div class="w-16 h-16 rounded-full bg-lark-primary text-white font-bold text-[20px] flex items-center justify-center shrink-0">
              {{ getInitials(employee()!.fullName) }}
            </div>
            <div>
              <div class="flex items-center gap-2.5 flex-wrap">
                <h1 class="text-[20px] font-semibold text-lark-text">{{ employee()!.fullName }}</h1>
                <lark-badge [variant]="employee()!.status === 'Official' ? 'success' : employee()!.status === 'Probation' ? 'warning' : 'danger'">
                  {{ employee()!.status === 'Official' ? 'Chính thức' : employee()!.status === 'Probation' ? 'Thử việc' : 'Đã nghỉ' }}
                </lark-badge>
              </div>
              <p class="text-[13px] text-lark-subtext mt-1">
                <span class="font-medium text-lark-text">{{ employee()!.employeeCode }}</span>
                · {{ employee()!.positionName }} · {{ employee()!.departmentName }}
              </p>
            </div>
          </div>

          @if (canManage()) {
            <div class="flex items-center gap-2.5">
              <lark-button variant="secondary" (click)="openEditDrawer()">
                <lucide-icon [img]="EditIcon" class="w-4 h-4"></lucide-icon>
                Chỉnh sửa
              </lark-button>
              <lark-button variant="primary" (click)="openContractDrawer()">
                <lucide-icon [img]="FilePlusIcon" class="w-4 h-4"></lucide-icon>
                Tạo hợp đồng
              </lark-button>
            </div>
          }
        </div>

        <!-- Horizontal Tabs -->
        <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
          <div class="border-b border-lark-border px-5 flex gap-7 overflow-x-auto">
            @for (tab of tabs; track tab.key) {
              <button
                type="button"
                (click)="activeTab.set(tab.key)"
                class="py-3.5 text-[13.5px] font-medium border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors"
                [ngClass]="activeTab() === tab.key
                  ? 'border-lark-primary text-lark-primary'
                  : 'border-transparent text-lark-subtext hover:text-lark-text'"
              >
                <lucide-icon [img]="tab.icon" class="w-4 h-4"></lucide-icon>
                {{ tab.label }}
              </button>
            }
          </div>

          <div class="p-6">
            <!-- Tab 1: Thông tin chung -->
            @if (activeTab() === 'general') {
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-5 text-[13px]">
                <!-- Card 1: Thông tin cá nhân -->
                <div class="p-5 rounded-[8px] border border-lark-border bg-lark-canvas/30 space-y-3">
                  <h3 class="text-[14px] font-semibold text-lark-text pb-2 border-b border-lark-border">Thông tin cá nhân</h3>
                  <div class="grid grid-cols-2 gap-3.5">
                    <div><div class="text-lark-muted text-[12px]">Ngày sinh</div><div class="font-medium mt-0.5">{{ employee()!.dateOfBirth || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Giới tính</div><div class="font-medium mt-0.5">{{ employee()!.gender || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Số CCCD/CMND</div><div class="font-medium mt-0.5">{{ employee()!.identityCardNumber || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Người phụ thuộc</div><div class="font-medium mt-0.5">{{ employee()!.dependentCount }} người</div></div>
                  </div>
                </div>

                <!-- Card 2: Liên hệ -->
                <div class="p-5 rounded-[8px] border border-lark-border bg-lark-canvas/30 space-y-3">
                  <h3 class="text-[14px] font-semibold text-lark-text pb-2 border-b border-lark-border">Thông tin liên hệ</h3>
                  <div class="grid grid-cols-2 gap-3.5">
                    <div><div class="text-lark-muted text-[12px]">Email công ty</div><div class="font-medium mt-0.5">{{ employee()!.email }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Số điện thoại</div><div class="font-medium mt-0.5">{{ employee()!.phoneNumber || '—' }}</div></div>
                    <div class="col-span-2"><div class="text-lark-muted text-[12px]">Địa chỉ thường trú</div><div class="font-medium mt-0.5">{{ employee()!.address || '—' }}</div></div>
                  </div>
                </div>

                <!-- Card 3: Công việc & Báo cáo -->
                <div class="p-5 rounded-[8px] border border-lark-border bg-lark-canvas/30 space-y-3">
                  <h3 class="text-[14px] font-semibold text-lark-text pb-2 border-b border-lark-border">Công việc &amp; Báo cáo</h3>
                  <div class="grid grid-cols-2 gap-3.5">
                    <div><div class="text-lark-muted text-[12px]">Phòng ban</div><div class="font-medium mt-0.5">{{ employee()!.departmentName }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Chức danh</div><div class="font-medium mt-0.5">{{ employee()!.positionName }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Quản lý trực tiếp</div><div class="font-medium mt-0.5">{{ employee()!.managerName || 'Ban Giám đốc' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Ca mặc định</div><div class="font-medium mt-0.5">{{ employee()!.defaultShiftName || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Ngày vào làm</div><div class="font-medium mt-0.5">{{ employee()!.hireDate }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Ngày chính thức</div><div class="font-medium mt-0.5">{{ employee()!.officialDate || 'Đang thử việc' }}</div></div>
                  </div>
                </div>

                <!-- Card 4: Ngân hàng & Thuế (Ẩn lương nếu Manager) -->
                <div class="p-5 rounded-[8px] border border-lark-border bg-lark-canvas/30 space-y-3">
                  <h3 class="text-[14px] font-semibold text-lark-text pb-2 border-b border-lark-border">Ngân hàng &amp; Thuế</h3>
                  <div class="grid grid-cols-2 gap-3.5">
                    <div><div class="text-lark-muted text-[12px]">Mã số thuế TNCN</div><div class="font-medium mt-0.5">{{ employee()!.taxCode || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Số sổ BHXH</div><div class="font-medium mt-0.5">{{ employee()!.socialInsuranceNo || '—' }}</div></div>
                    @if (!isManagerRole()) {
                      <div>
                        <div class="text-lark-muted text-[12px]">Lương cơ bản</div>
                        <div class="font-semibold text-lark-primary mt-0.5">
                          {{ employee()!.baseSalary != null ? (employee()!.baseSalary | number:'1.0-0') + ' ₫' : '—' }}
                        </div>
                      </div>
                      <div><div class="text-lark-muted text-[12px]">Tài khoản NH</div><div class="font-medium mt-0.5">{{ employee()!.bankAccountNo || '—' }} ({{ employee()!.bankName || '—' }})</div></div>
                    } @else {
                      <div class="col-span-2 text-[12px] text-lark-muted italic">
                        Thông tin lương cơ bản được ẩn theo phân quyền Manager.
                      </div>
                    }
                  </div>
                </div>
              </div>
            }

            <!-- Tab 2: Hợp đồng lao động -->
            @if (activeTab() === 'contracts') {
              @if (employee()!.contracts.length === 0) {
                <lark-empty-state
                  title="Chưa có hợp đồng lao động"
                  description="Nhân viên này chưa được tạo hợp đồng lao động nào."
                ></lark-empty-state>
              } @else {
                <div class="space-y-3.5">
                  @for (c of employee()!.contracts; track c.id) {
                    <div class="p-4 rounded-[8px] border border-lark-border bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div class="space-y-1">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="font-semibold text-[14px] text-lark-text">{{ c.contractNumber }}</span>
                          <lark-badge variant="info">{{ c.contractType }}</lark-badge>
                          <lark-badge [variant]="c.status === 'Active' ? 'success' : 'neutral'">{{ c.status }}</lark-badge>
                          @if (isExpiringSoon(c.endDate) && c.status === 'Active') {
                            <lark-badge variant="warning">Sắp hết hạn (&lt; 30 ngày)</lark-badge>
                          }
                        </div>
                        <div class="text-[12.5px] text-lark-subtext">
                          Thời hạn: <strong>{{ c.startDate }}</strong> → <strong>{{ c.endDate || 'Không xác định' }}</strong>
                          @if (!isManagerRole() && c.baseSalary != null) {
                            · Lương HĐ: <strong class="text-lark-text">{{ c.baseSalary | number:'1.0-0' }} ₫</strong>
                          }
                        </div>
                      </div>

                      <div class="flex items-center gap-2.5 shrink-0">
                        @if (c.fileUrl) {
                          <a
                            [href]="backendOrigin + c.fileUrl"
                            target="_blank"
                            class="h-[34px] px-3 rounded-[6px] bg-lark-light text-lark-primary hover:bg-lark-primary hover:text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors"
                          >
                            <lucide-icon [img]="FileTextIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Xem PDF
                          </a>
                        }
                        @if (canManage()) {
                          <label class="h-[34px] px-3 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[12.5px] font-medium text-lark-text inline-flex items-center gap-1.5 cursor-pointer">
                            <lucide-icon [img]="UploadIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Upload PDF
                            <input type="file" accept=".pdf" class="hidden" (change)="uploadContractPdf(c.id, $event)" />
                          </label>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            }

            <!-- Tab 3: Quỹ phép & Chấm công -->
            @if (activeTab() === 'leaveAttendance') {
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                @for (lb of employee()!.leaveBalances; track lb.id) {
                  <div class="p-4 rounded-[8px] border border-lark-border bg-lark-canvas/40">
                    <div class="text-[13px] font-semibold text-lark-text">{{ lb.leaveTypeName }} ({{ lb.year }})</div>
                    <div class="mt-3 grid grid-cols-3 gap-2 text-center text-[12px]">
                      <div class="bg-white rounded-[6px] p-2 border border-lark-border/70">
                        <div class="text-lark-muted text-[11px]">Tổng</div>
                        <div class="font-semibold mt-0.5">{{ lb.totalDays }}</div>
                      </div>
                      <div class="bg-white rounded-[6px] p-2 border border-lark-border/70">
                        <div class="text-lark-muted text-[11px]">Đã dùng</div>
                        <div class="font-semibold text-lark-warning mt-0.5">{{ lb.usedDays }}</div>
                      </div>
                      <div class="bg-white rounded-[6px] p-2 border border-lark-border/70">
                        <div class="text-lark-muted text-[11px]">Còn lại</div>
                        <div class="font-semibold text-lark-primary mt-0.5">{{ lb.remainingDays }}</div>
                      </div>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        </div>
      }

      <!-- Edit Employee Drawer -->
      <lark-drawer
        [open]="showEditDrawer()"
        title="Chỉnh sửa hồ sơ nhân viên"
        [subtitle]="employee()?.employeeCode || ''"
        size="520px"
        (closed)="showEditDrawer.set(false)"
      >
        <div class="space-y-3.5 text-[13px]">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div class="sm:col-span-2">
              <label class="block font-medium mb-1">Họ và tên *</label>
              <input [(ngModel)]="editForm.fullName" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Số điện thoại</label>
              <input [(ngModel)]="editForm.phoneNumber" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Trạng thái</label>
              <select [(ngModel)]="editForm.status" class="w-full px-3 border border-lark-border">
                <option value="Probation">Thử việc</option>
                <option value="Official">Chính thức</option>
                <option value="Resigned">Đã nghỉ</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Phòng ban</label>
              <select [(ngModel)]="editForm.departmentId" class="w-full px-3 border border-lark-border">
                @for (d of departments(); track d.id) {
                  <option [ngValue]="d.id">{{ d.departmentName }}</option>
                }
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Chức danh</label>
              <select [(ngModel)]="editForm.positionId" class="w-full px-3 border border-lark-border">
                @for (p of positions(); track p.id) {
                  <option [ngValue]="p.id">{{ p.positionName }}</option>
                }
              </select>
            </div>
            <div class="sm:col-span-2">
              <label class="block font-medium mb-1">Lương cơ bản (VNĐ)</label>
              <input type="number" [(ngModel)]="editForm.baseSalary" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showEditDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" (click)="submitEdit()">Lưu thay đổi</lark-button>
        </div>
      </lark-drawer>

      <!-- Create Contract Drawer -->
      <lark-drawer
        [open]="showContractDrawer()"
        title="Tạo hợp đồng lao động"
        [subtitle]="employee()?.fullName || ''"
        size="520px"
        (closed)="showContractDrawer.set(false)"
      >
        <div class="space-y-3.5 text-[13px]">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block font-medium mb-1">Số hợp đồng *</label>
              <input [(ngModel)]="contractForm.contractNumber" placeholder="HDLD-2026-099" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Loại hợp đồng *</label>
              <select [(ngModel)]="contractForm.contractType" class="w-full px-3 border border-lark-border">
                <option value="Probation">Thử việc</option>
                <option value="FixedTerm">Xác định thời hạn</option>
                <option value="Indefinite">Không xác định thời hạn</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Ngày bắt đầu *</label>
              <input type="date" [(ngModel)]="contractForm.startDate" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Ngày kết thúc</label>
              <input type="date" [(ngModel)]="contractForm.endDate" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="sm:col-span-2">
              <label class="block font-medium mb-1">Lương hợp đồng (VNĐ)</label>
              <input type="number" [(ngModel)]="contractForm.baseSalary" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showContractDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" (click)="submitContract()">Tạo hợp đồng</lark-button>
        </div>
      </lark-drawer>
    </div>
  `
})
export class EmployeeDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  readonly ArrowLeftIcon = ArrowLeft;
  readonly EditIcon = Edit3;
  readonly FilePlusIcon = FilePlus2;
  readonly FileTextIcon = FileText;
  readonly UploadIcon = Upload;
  readonly backendOrigin = environment.apiUrl.replace(/\/api$/, '');

  readonly employee = signal<Employee360 | null>(null);
  readonly departments = signal<Department[]>([]);
  readonly positions = signal<PositionLookup[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly activeTab = signal<TabKey>('general');
  readonly showEditDrawer = signal(false);
  readonly showContractDrawer = signal(false);

  readonly isManagerRole = computed(() => this.authService.userRole() === 'Manager');
  readonly canManage = computed(() => this.authService.hasPermission('employees.manage'));

  editForm = {
    fullName: '',
    phoneNumber: '',
    departmentId: 1,
    positionId: 1,
    status: 'Official',
    baseSalary: 0,
    dependentCount: 0
  };

  contractForm = {
    contractNumber: '',
    contractType: 'FixedTerm',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    baseSalary: 18000000
  };

  readonly tabs: { key: TabKey; label: string; icon: typeof User }[] = [
    { key: 'general', label: 'Thông tin chung', icon: User },
    { key: 'contracts', label: 'Hợp đồng lao động', icon: FileText },
    { key: 'leaveAttendance', label: 'Quỹ phép & Chấm công', icon: CalendarClock }
  ];

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = Number(params.get('id'));
      if (id) this.loadEmployee(id);
    });
  }

  private loadEmployee(id: number): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.coreHrService.getEmployee360(id).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) this.employee.set(res.data);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Không thể tải thông tin nhân viên.');
      }
    });
  }

  openEditDrawer(): void {
    const e = this.employee();
    if (!e) return;
    this.editForm = {
      fullName: e.fullName,
      phoneNumber: e.phoneNumber ?? '',
      departmentId: e.departmentId,
      positionId: e.positionId,
      status: e.status,
      baseSalary: e.baseSalary ?? 0,
      dependentCount: e.dependentCount
    };
    this.showEditDrawer.set(true);
    if (this.departments().length === 0) {
      this.coreHrService.getDepartments().subscribe((r) => r.success && this.departments.set(r.data));
      this.coreHrService.getPositions().subscribe((r) => r.success && this.positions.set(r.data));
    }
  }

  submitEdit(): void {
    const e = this.employee();
    if (!e) return;
    this.saving.set(true);
    this.coreHrService.updateEmployee(e.id, {
      ...this.editForm,
      managerId: e.managerId,
      defaultShiftId: e.defaultShiftId,
      dateOfBirth: e.dateOfBirth,
      gender: e.gender,
      identityCardNumber: e.identityCardNumber,
      taxCode: e.taxCode,
      socialInsuranceNo: e.socialInsuranceNo,
      address: e.address,
      officialDate: e.officialDate,
      terminationDate: e.terminationDate,
      bankAccountNo: e.bankAccountNo,
      bankName: e.bankName
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.employee.set(res.data);
          this.showEditDrawer.set(false);
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật.', 'danger');
      }
    });
  }

  openContractDrawer(): void {
    const e = this.employee();
    if (!e) return;
    this.contractForm = {
      contractNumber: `HDLD-${new Date().getFullYear()}-${e.employeeCode}`,
      contractType: 'FixedTerm',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '',
      baseSalary: e.baseSalary ?? 18000000
    };
    this.showContractDrawer.set(true);
  }

  submitContract(): void {
    const e = this.employee();
    if (!e) return;
    this.saving.set(true);
    this.coreHrService.createContract({
      ...this.contractForm,
      employeeId: e.id,
      endDate: this.contractForm.endDate || null,
      allowanceAmount: 0,
      signedDate: this.contractForm.startDate,
      status: 'Active'
    }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.showContractDrawer.set(false);
          this.toastService.show('Thành công', 'Đã tạo hợp đồng mới.', 'success');
          this.loadEmployee(e.id);
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo hợp đồng.', 'danger');
      }
    });
  }

  uploadContractPdf(contractId: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.employee()) return;

    this.coreHrService.uploadContractPdf(contractId, file).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Thành công', 'Đã tải lên file PDF hợp đồng.', 'success');
          this.loadEmployee(this.employee()!.id);
        }
      }
    });
  }

  isExpiringSoon(endDate?: string): boolean {
    if (!endDate) return false;
    const diff = (new Date(endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    return diff >= 0 && diff <= 30;
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/);
    return parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  }
}
