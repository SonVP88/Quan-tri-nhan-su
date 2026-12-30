import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Download, LucideAngularModule, MoreHorizontal, Plus, Search, Upload, X } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ToastService } from '../../core/services/toast.service';
import { FieldErrorComponent } from '../../shared/components/field-error/field-error.component';
import { applyServerValidationErrors } from '../../shared/validators/form-error.helper';
import { insuranceSalaryValidator, vnPhoneValidator } from '../../shared/validators/hrm-validators';
import {
  Department,
  EmployeeListItem,
  RoleLookup,
  PositionLookup,
  WorkShiftLookup
} from '../../core/models/core-hr.model';
import {
  LarkAvatarComponent,
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkFiltersComponent,
  LarkModalComponent,
  LarkPageHeaderComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';
import { saveBlob } from '../../shared/utils/download';
import { SortHeaderComponent, SortState } from '../../shared/components/sort-header.component';
import { ViewState } from '../../shared/utils/view-state';

@Component({
  selector: 'app-employee-list',
  standalone: true,
  imports: [
    SortHeaderComponent,
    ConfirmModalComponent,
    VnDatePipe,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    LucideAngularModule,
    FieldErrorComponent,
    LarkButtonComponent,
    LarkAvatarComponent,
    LarkFiltersComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkModalComponent,
    LarkEmptyStateComponent,
    LarkPageHeaderComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-4">
      <lark-page-header heading="Hồ sơ nhân viên" description="Danh sách nhân sự và hồ sơ đầy đủ của từng người">
        @if (canManage()) {
          <button
            type="button"
            (click)="downloadTemplate()"
            class="h-[36px] px-3 rounded-[6px] bg-white border border-lark-border hover:bg-lark-rowHover text-[13px] font-medium text-lark-text hidden sm:inline-flex items-center gap-1.5"
            title="Tải tệp Excel mẫu"
          >
            <lucide-icon [img]="DownloadIcon" class="w-3.5 h-3.5"></lucide-icon>
            Mẫu Excel
          </button>
          <label class="h-[36px] px-3 rounded-[6px] bg-white border border-lark-border hover:bg-lark-rowHover text-[13px] font-medium text-lark-text hidden sm:inline-flex items-center gap-1.5 cursor-pointer">
            <lucide-icon [img]="UploadIcon" class="w-3.5 h-3.5"></lucide-icon>
            Nhập từ Excel
            <input type="file" accept=".xlsx" class="hidden" (change)="onImportExcel($event)" />
          </label>
        }

        <button
          type="button"
          (click)="exportExcel()"
          class="h-[36px] px-3 rounded-[6px] bg-white border border-lark-border hover:bg-lark-rowHover text-[13px] font-medium text-lark-text inline-flex items-center gap-1.5"
        >
          <lucide-icon [img]="DownloadIcon" class="w-3.5 h-3.5"></lucide-icon>
          Xuất Excel
        </button>

        @if (canManage()) {
          <lark-button variant="primary" (click)="openCreateDrawer()">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Thêm nhân viên
          </lark-button>
        }
      </lark-page-header>

      <!-- Filter Bar -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3.5">
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="lark-search-box flex items-center gap-2 flex-1 min-w-0 h-[36px] px-3 bg-lark-canvas border border-transparent rounded-[6px] focus-within:bg-white focus-within:border-lark-primary transition-colors">
            <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted shrink-0"></lucide-icon>
            <input
              type="text"
              [(ngModel)]="searchTerm"
              (ngModelChange)="searchSoon()"
              (keyup.enter)="applyFilters()"
              placeholder="Tìm tên, mã NV, email..."
              class="lark-search-input flex-1 min-w-0 !h-full !border-0 !bg-transparent !p-0 text-[13px] text-lark-text placeholder:text-lark-muted focus:outline-none"
            />
            @if (searchTerm) {
              <button
                type="button"
                (click)="searchTerm = ''; applyFilters()"
                class="text-lark-muted hover:text-lark-text shrink-0 p-0.5 rounded"
                aria-label="Xóa tìm kiếm"
              >
                <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
              </button>
            }
          </div>

          <lark-filters [count]="(selectedDepartmentId ? 1 : 0) + (selectedStatus ? 1 : 0)">
          <select
            [(ngModel)]="selectedDepartmentId"
            (change)="applyFilters()"
            class="h-[36px] px-3 text-[13px] bg-lark-canvas border border-transparent rounded-[6px] focus:bg-white focus:border-lark-primary focus:outline-none"
          >
            <option [ngValue]="null">Tất cả phòng ban</option>
            @for (d of departments(); track d.id) {
              <option [ngValue]="d.id">{{ '— '.repeat(d.level - 1) }}{{ d.departmentName }}</option>
            }
          </select>

          <select
            [(ngModel)]="selectedStatus"
            (change)="applyFilters()"
            class="h-[36px] px-3 text-[13px] bg-lark-canvas border border-transparent rounded-[6px] focus:bg-white focus:border-lark-primary focus:outline-none"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Probation">Thử việc</option>
            <option value="Official">Chính thức</option>
            <option value="Resigned">Đã nghỉ</option>
          </select>
          @if (searchTerm || selectedDepartmentId || selectedStatus) {
            <button type="button" (click)="clearFilters()" class="h-[36px] px-2 text-[13px] text-lark-primary hover:underline">Xóa lọc</button>
          }
          </lark-filters>
        </div>
      </div>

      <!-- Data Table -->
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
        <div class="overflow-x-auto relative">
          <table class="card-table w-full text-left border-collapse">
            <thead>
              <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                <th appSort="fullName" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4">Nhân viên</th>
                <th class="py-3 px-4 whitespace-nowrap">
                  <span appSort="positionName" [sort]="sort()" (sortChange)="setSort($event)">Chức danh</span>
                  <span class="mx-1.5 text-lark-muted">/</span>
                  <span appSort="departmentName" [sort]="sort()" (sortChange)="setSort($event)">Phòng ban</span>
                </th>
                <th class="py-3 px-4 whitespace-nowrap">Quản lý trực tiếp</th>
                <th appSort="hireDate" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4">Ngày vào làm</th>
                <th appSort="status" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4">Trạng thái</th>
                @if (!hideSalary()) {
                  <th appSort="baseSalary" [sort]="sort()" (sortChange)="setSort($event)" class="py-3 px-4 text-right">Lương cơ bản</th>
                }
                <th class="py-3 px-4 w-12"><span class="sr-only">Hành động</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-lark-border">
              @if (loading()) {
                <tr>
                  <td [attr.colspan]="hideSalary() ? 6 : 7" class="card-full p-0">
                    <lark-skeleton [rows]="6"></lark-skeleton>
                  </td>
                </tr>
              } @else if (employees().length === 0) {
                <tr>
                  <td [attr.colspan]="hideSalary() ? 6 : 7" class="card-full p-0">
                    <lark-empty-state
                      title="Không tìm thấy nhân viên"
                      description="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc phòng ban/trạng thái."
                      [actionLabel]="searchTerm || selectedDepartmentId || selectedStatus ? 'Xóa bộ lọc' : ''"
                      (actionClick)="clearFilters()"
                    ></lark-empty-state>
                  </td>
                </tr>
              } @else {
                @for (emp of employees(); track emp.id) {
                  <tr
                    (click)="openEmployee360(emp.id)"
                    class="h-[52px] hover:bg-[#F7F8FA] cursor-pointer transition-colors"
                  >
                    <td class="card-title py-2 px-4">
                      <div class="flex items-center gap-3">
                        <lark-avatar [name]="emp.fullName" [url]="emp.avatarUrl"></lark-avatar>
                        <div class="min-w-0">
                          <div class="font-semibold text-lark-text whitespace-nowrap">{{ emp.fullName }}</div>
                          <div class="text-[12px] text-lark-muted sm:whitespace-nowrap">{{ emp.employeeCode }} · {{ emp.email }}</div>
                        </div>
                      </div>
                    </td>
                    <td data-label="Chức danh" class="py-2 px-4">
                      <div class="text-lark-text">{{ emp.positionName }}</div>
                      <div class="text-[12px] text-lark-muted">{{ emp.departmentName }}</div>
                    </td>
                    <td data-label="Quản lý" class="py-2 px-4 text-lark-subtext whitespace-nowrap">{{ emp.managerName || '—' }}</td>
                    <td data-label="Ngày vào làm" class="py-2 px-4 text-lark-subtext">{{ emp.hireDate | vnDate }}</td>
                    <td data-label="Trạng thái" class="py-2 px-4">
                      <lark-badge [variant]="statusVariant(emp.status)">
                        {{ statusLabel(emp.status) }}
                      </lark-badge>
                    </td>
                    @if (!hideSalary()) {
                      <td data-label="Lương cơ bản" class="py-2 px-4 text-right font-medium text-lark-text whitespace-nowrap tabular-nums">
                        {{ emp.baseSalary != null ? (emp.baseSalary | number:'1.0-0') + ' ₫' : '—' }}
                      </td>
                    }
                    <td class="card-menu py-2 px-4 text-right relative" (click)="$event.stopPropagation()">
                      <button
                        type="button"
                        (click)="toggleMenu(emp.id)"
                        class="p-1.5 rounded-[6px] text-lark-subtext hover:bg-lark-border/40"
                      >
                        <lucide-icon [img]="MoreIcon" class="w-4 h-4"></lucide-icon>
                      </button>
                      @if (openMenuId() === emp.id) {
                        <div class="absolute right-4 mt-1 w-44 bg-lark-surface border border-lark-border rounded-[8px] shadow-sm z-30 py-1 text-left">
                          <button
                            type="button"
                            (click)="openEmployee360(emp.id)"
                            class="w-full px-3.5 py-2 text-[13px] text-lark-text hover:bg-lark-rowHover"
                          >
                            Xem hồ sơ 360°
                          </button>
                          @if (canManage() && emp.status !== 'Resigned') {
                            <button
                              type="button"
                              (click)="openMenuId.set(null); resigning.set(emp)"
                              class="w-full px-3.5 py-2 text-[13px] text-lark-danger hover:bg-lark-dangerBg/40"
                            >
                              Đánh dấu nghỉ việc
                            </button>
                          }
                        </div>
                      }
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>

        <!-- Pagination -->
        <div class="px-4 py-3 border-t border-lark-border flex items-center justify-between text-[13px] text-lark-subtext">
          <span>Tổng cộng {{ totalCount() }} nhân viên · Trang {{ page() }}/{{ totalPages() || 1 }}</span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              [disabled]="page() <= 1"
              (click)="changePage(page() - 1)"
              class="px-2.5 py-1 rounded-[6px] border border-lark-border disabled:opacity-40 hover:bg-lark-rowHover"
            >
              Trước
            </button>
            <button
              type="button"
              [disabled]="page() >= totalPages()"
              (click)="changePage(page() + 1)"
              class="px-2.5 py-1 rounded-[6px] border border-lark-border disabled:opacity-40 hover:bg-lark-rowHover"
            >
              Sau
            </button>
          </div>
        </div>
      </div>

      <!-- Create Employee Drawer -->
      <lark-drawer
        [open]="showCreateDrawer()"
        title="Thêm nhân viên mới"
        subtitle="Tạo hồ sơ nhân sự & khởi tạo quỹ phép"
        size="520px"
        (closed)="showCreateDrawer.set(false)"
      >
        <form [formGroup]="createForm" class="space-y-4 text-[13px]">
          @if (drawerError()) {
            <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[13px]">{{ drawerError() }}</div>
          }
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block font-medium mb-1">Mã nhân viên *</label>
              <input formControlName="employeeCode" placeholder="NV011" class="w-full px-3 border border-lark-border" />
              <app-field-error [control]="createForm.controls.employeeCode" />
            </div>
            <div>
              <label class="block font-medium mb-1">Họ và tên *</label>
              <input formControlName="fullName" placeholder="Nguyễn Văn A" class="w-full px-3 border border-lark-border" />
              <app-field-error [control]="createForm.controls.fullName" />
            </div>
            <div class="sm:col-span-2">
              <label class="block font-medium mb-1">Email *</label>
              <input formControlName="email" type="email" placeholder="a.nguyen@larkhrm.vn" class="w-full px-3 border border-lark-border" />
              <app-field-error [control]="createForm.controls.email" />
            </div>
            <div>
              <label class="block font-medium mb-1">Số điện thoại</label>
              <input formControlName="phoneNumber" placeholder="0901234567" class="w-full px-3 border border-lark-border" />
              <app-field-error [control]="createForm.controls.phoneNumber" />
            </div>
            <div>
              <label class="block font-medium mb-1">Trạng thái *</label>
              <select formControlName="status" class="w-full px-3 border border-lark-border">
                <option value="Probation">Thử việc</option>
                <option value="Official">Chính thức</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Phòng ban *</label>
              <select formControlName="departmentId" class="w-full px-3 border border-lark-border">
                <option [ngValue]="null" disabled>Chọn phòng ban</option>
                @for (d of departments(); track d.id) {
                  <option [ngValue]="d.id">{{ d.departmentName }}</option>
                }
              </select>
              <app-field-error [control]="createForm.controls.departmentId" />
            </div>
            <div>
              <label class="block font-medium mb-1">Chức danh *</label>
              <select formControlName="positionId" class="w-full px-3 border border-lark-border">
                <option [ngValue]="null" disabled>Chọn chức danh</option>
                @for (p of positions(); track p.id) {
                  <option [ngValue]="p.id">{{ p.positionName }}</option>
                }
              </select>
              <app-field-error [control]="createForm.controls.positionId" />
            </div>
            <div>
              <label class="block font-medium mb-1">Ca làm việc</label>
              <select formControlName="defaultShiftId" class="w-full px-3 border border-lark-border">
                @for (w of workShifts(); track w.id) {
                  <option [ngValue]="w.id">{{ w.shiftName }}</option>
                }
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Ngày vào làm *</label>
              <input formControlName="hireDate" type="date" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="sm:col-span-2">
              <label class="block font-medium mb-1">Lương cơ bản (VNĐ) *</label>
              <input formControlName="baseSalary" type="number" class="w-full px-3 border border-lark-border" />
              @if (createForm.controls.baseSalary.value) { <p class="mt-1 text-[12px] text-lark-muted">{{ createForm.controls.baseSalary.value | number:'1.0-0' }} đồng</p> }
              <app-field-error [control]="createForm.controls.baseSalary" />
            </div>
            <div>
              <label class="block font-medium mb-1">Loại hình nhân sự</label>
              <select formControlName="employmentType" class="w-full px-3 border border-lark-border">
                <option value="Official">Chính thức</option>
                <option value="Probation">Thử việc</option>
                <option value="PartTime">Bán thời gian</option>
                <option value="Intern">Thực tập sinh</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Hình thức lương</label>
              <select formControlName="salaryType" class="w-full px-3 border border-lark-border">
                <option value="Gross">Lương gộp (chưa trừ bảo hiểm, thuế)</option>
                <option value="Net">Lương thực nhận</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Lương đóng BHXH (để trống = Lương cơ bản)</label>
              <input formControlName="insuranceSalary" type="number" class="w-full px-3 border border-lark-border" />
              <app-field-error [control]="createForm.controls.insuranceSalary" />
            </div>
            <div>
              <label class="block font-medium mb-1">Tỷ lệ thử việc (%)</label>
              <input formControlName="probationRate" type="number" min="50" max="100" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="sm:col-span-2">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" formControlName="hasTaxCommitment08" class="rounded border-lark-border text-lark-primary" />
                Có Cam kết 08 (miễn tạm khấu trừ thuế 10% cho thử việc / bán thời gian)
              </label>
            </div>
            <div class="sm:col-span-2 p-3 rounded-[8px] border border-lark-border bg-lark-canvas/40 space-y-2.5">
              <label class="inline-flex items-center gap-2 font-medium text-lark-text cursor-pointer">
                <input type="checkbox" formControlName="autoCreateAccount" class="rounded border-lark-border text-lark-primary" />
                Tự động tạo tài khoản đăng nhập &amp; cấp mật khẩu tạm
              </label>
              @if (createForm.controls.autoCreateAccount.value && canAssignRole()) {
                <div>
                  <label class="block text-[12px] text-lark-subtext mb-1">Vai trò hệ thống</label>
                  <select formControlName="roleId" class="w-full px-3 border border-lark-border bg-white">
                    @for (r of roleLookups(); track r.id) {
                      <option [ngValue]="r.id">{{ r.roleName }}</option>
                    }
                  </select>
                </div>
              }
            </div>
          </div>
        </form>

        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showCreateDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" (click)="submitCreate()">Lưu nhân viên</lark-button>
        </div>
      </lark-drawer>

      <!-- Import Result Modal -->
      <lark-modal
        [open]="!!importResult()"
        title="Kết quả nhập Excel"
        maxWidth="500px"
        (closed)="importResult.set(null)"
      >
        @if (importResult()) {
          <div class="space-y-3 text-[13px]">
            <div class="flex gap-4">
              <lark-badge variant="success">Thành công: {{ importResult()!.importedCount }} dòng</lark-badge>
              <lark-badge variant="danger">Lỗi: {{ importResult()!.failedCount }} dòng</lark-badge>
            </div>
            @if (importResult()!.errors.length > 0) {
              <div class="max-h-56 overflow-y-auto border border-lark-border rounded-[6px] divide-y divide-lark-border">
                @for (err of importResult()!.errors; track err.row) {
                  <div class="px-3 py-2 text-[12px] text-lark-danger">Dòng {{ err.row }}: {{ err.message }}</div>
                }
              </div>
            }
          </div>
        }
      </lark-modal>

      <!-- Provisioned Account Credentials Modal -->
      <lark-modal
        [open]="!!provisionedAccount()"
        title="Thông tin tài khoản vừa khởi tạo (Hiển thị 1 lần)"
        maxWidth="460px"
        (closed)="provisionedAccount.set(null)"
      >
        @if (provisionedAccount()) {
          <div class="space-y-3 text-[13px]">
            <div class="p-3 rounded-[6px] bg-lark-infoBg text-lark-primary text-[13px]">
              Nhân viên sẽ được yêu cầu đổi mật khẩu ngay sau lần đăng nhập đầu tiên.
            </div>
            <div class="p-3.5 rounded-[8px] border border-lark-border bg-lark-canvas space-y-2">
              <div>Email đăng nhập: <strong class="text-lark-text">{{ provisionedAccount()!.email }}</strong></div>
              <div>Mật khẩu tạm thời: <strong class="font-mono text-lark-primary text-[14px]">{{ provisionedAccount()!.temporaryPassword }}</strong></div>
            </div>
            <div class="flex justify-end gap-2 pt-1">
              <lark-button variant="secondary" (click)="copyCredentials()">Sao chép thông tin</lark-button>
              <lark-button variant="primary" (click)="provisionedAccount.set(null)">Đã lưu</lark-button>
            </div>
          </div>
        }
      </lark-modal>
      <app-confirm-modal
        [open]="!!resigning()"
        title="Đánh dấu nghỉ việc"
        [message]="(resigning()?.fullName ?? '') + ' sẽ chuyển sang trạng thái Đã nghỉ và tài khoản bị khóa. Bạn chắc chắn chứ?'"
        confirmLabel="Đánh dấu nghỉ việc"
        [danger]="true"
        (confirmed)="resignEmployee()"
        (cancelled)="resigning.set(null)"
      ></app-confirm-modal>
    </div>
  `
})
export class EmployeeListComponent implements OnInit, OnDestroy {
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  readonly PlusIcon = Plus;
  readonly SearchIcon = Search;
  readonly DownloadIcon = Download;
  readonly UploadIcon = Upload;
  readonly MoreIcon = MoreHorizontal;
  readonly XIcon = X;

  readonly employees = signal<EmployeeListItem[]>([]);
  readonly departments = signal<Department[]>([]);
  readonly positions = signal<PositionLookup[]>([]);
  readonly roleLookups = signal<RoleLookup[]>([]);
  readonly workShifts = signal<WorkShiftLookup[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly showCreateDrawer = signal(false);
  readonly openMenuId = signal<number | null>(null);
  readonly importResult = signal<{ importedCount: number; failedCount: number; errors: { row: number; message: string }[] } | null>(null);
  readonly provisionedAccount = signal<{ email: string; temporaryPassword: string } | null>(null);
  readonly drawerError = signal<string | null>(null);

  readonly page = signal(1);
  readonly pageSize = 10;
  readonly totalCount = signal(0);
  readonly totalPages = signal(1);

  searchTerm = '';
  selectedDepartmentId: number | null = null;
  selectedStatus = '';
  readonly exporting = signal(false);
  readonly resigning = signal<EmployeeListItem | null>(null);

  readonly hideSalary = computed(() => !this.authService.canSeeSalaries());
  readonly canAssignRole = computed(() => this.authService.hasPermission('system.roles_manage'));
  readonly canManage = computed(() => this.authService.hasPermission('employees.manage'));

  readonly createForm = this.fb.nonNullable.group({
    employeeCode: ['', Validators.required],
    fullName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phoneNumber: ['', [vnPhoneValidator()]],
    departmentId: [null as unknown as number, Validators.required],
    positionId: [null as unknown as number, Validators.required],
    defaultShiftId: [1],
    status: ['Probation', Validators.required],
    hireDate: [new Date().toISOString().slice(0, 10), Validators.required],
    baseSalary: [15000000, [Validators.required, Validators.min(0)]],
    employmentType: ['Official'],
    salaryType: ['Gross'],
    insuranceSalary: [null as number | null],
    probationRate: [85],
    hasTaxCommitment08: [false],
    autoCreateAccount: [true],
    roleId: [5]
  }, { validators: [insuranceSalaryValidator('baseSalary', 'insuranceSalary')] });

  readonly sort = signal<SortState>({ by: 'employeeCode', desc: false });
  private readonly viewState = new ViewState<{ search: string; dept: number | null; status: string; sort: SortState; page: number }>(this.authService, 'nhan-vien');

  setSort(sort: SortState): void {
    this.sort.set(sort);
    this.applyFilters();
  }

  private searchTimer?: ReturnType<typeof setTimeout>;

  /** Tìm ngay khi gõ, chờ ngừng gõ một chút để không gọi máy chủ liên tục. */
  searchSoon(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilters(), 350);
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.selectedDepartmentId = null;
    this.selectedStatus = '';
    this.applyFilters();
  }

  ngOnInit(): void {
    const saved = this.viewState.load();
    this.searchTerm = saved.search ?? '';
    this.selectedDepartmentId = saved.dept ?? null;
    this.selectedStatus = saved.status ?? '';
    if (saved.sort) this.sort.set(saved.sort);
    if (saved.page) this.page.set(saved.page);
    this.coreHrService.getDepartments().subscribe((res) => {
      if (res.success) this.departments.set(res.data);
    });
    this.coreHrService.getRoleLookups().subscribe((res) => {
      if (res.success && res.data.length > 0) {
        this.roleLookups.set(res.data);
        const employeeRole = res.data.find((r) => r.roleCode === 'Employee') ?? res.data[0];
        this.createForm.controls.roleId.setValue(employeeRole.id);
      }
    });
    this.loadEmployees();
  }

  applyFilters(): void {
    clearTimeout(this.searchTimer);
    this.page.set(1);
    this.loadEmployees();
  }

  changePage(nextPage: number): void {
    this.page.set(nextPage);
    this.loadEmployees();
  }

  loadEmployees(): void {
    this.loading.set(true);
    this.viewState.save({ search: this.searchTerm, dept: this.selectedDepartmentId, status: this.selectedStatus, sort: this.sort(), page: this.page() });
    this.coreHrService.getEmployees({
      page: this.page(),
      pageSize: this.pageSize,
      search: this.searchTerm,
      departmentId: this.selectedDepartmentId,
      status: this.selectedStatus,
      sortBy: this.sort().by,
      sortDesc: this.sort().desc
    }).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) {
          this.employees.set(res.data.items);
          this.totalCount.set(res.data.totalCount);
          this.totalPages.set(res.data.totalPages);
          // Trang đã nhớ có thể không còn sau khi danh sách ngắn lại.
          if (res.data.items.length === 0 && this.page() > 1) this.applyFilters();
        }
      },
      error: () => this.loading.set(false)
    });
  }

  openEmployee360(id: number): void {
    this.openMenuId.set(null);
    this.router.navigate(['/hr/employees', id]);
  }

  toggleMenu(id: number): void {
    this.openMenuId.update((curr) => (curr === id ? null : id));
  }

  resignEmployee(): void {
    const emp = this.resigning();
    if (!emp) return;
    this.resigning.set(null);
    this.coreHrService.deleteEmployee(emp.id).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã cập nhật', res.message, 'success');
          this.loadEmployees();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không cập nhật được.', 'danger')
    });
  }

  openCreateDrawer(): void {
    this.drawerError.set(null);
    this.showCreateDrawer.set(true);
    if (this.positions().length === 0) {
      this.coreHrService.getPositions().subscribe((r) => r.success && this.positions.set(r.data));
      this.coreHrService.getWorkShifts().subscribe((r) => r.success && this.workShifts.set(r.data));
    }
  }

  downloadTemplate(): void {
    this.coreHrService.downloadEmployeeTemplate().subscribe((blob) => {
      saveBlob(blob, 'Mau_Import_NhanVien.xlsx');
    });
  }

  onImportExcel(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.coreHrService.importEmployeesExcel(file).subscribe({
      next: (res) => {
        input.value = '';
        if (res.success) {
          this.importResult.set(res.data);
          this.toastService.show('Nhập từ Excel', res.message, res.data.failedCount > 0 ? 'warning' : 'success');
          this.loadEmployees();
        }
      },
      error: (err) => {
        input.value = '';
        this.toastService.show('Lỗi nhập', err?.error?.message || 'Tệp Excel không hợp lệ.', 'danger');
      }
    });
  }

  exportExcel(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.coreHrService.exportEmployees({
      search: this.searchTerm, departmentId: this.selectedDepartmentId, status: this.selectedStatus,
      sortBy: this.sort().by, sortDesc: this.sort().desc
    }).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        saveBlob(blob, 'DanhSachNhanVien.xlsx');
      },
      error: () => {
        this.exporting.set(false);
        this.toastService.show('Lỗi', 'Không xuất được danh sách nhân viên.', 'danger');
      }
    });
  }

  submitCreate(): void {
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      this.drawerError.set('Còn ô chưa điền đúng. Hãy xem các dòng chữ đỏ bên dưới.');
      return;
    }
    this.saving.set(true);
    this.drawerError.set(null);

    this.coreHrService.createEmployee({ ...this.createForm.getRawValue(), dependentCount: 0 }).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.showCreateDrawer.set(false);
          this.toastService.show('Thành công', 'Đã thêm nhân viên mới.', 'success');
          if (res.data?.provisionedAccount) {
            this.provisionedAccount.set({
              email: res.data.provisionedAccount.email,
              temporaryPassword: res.data.provisionedAccount.temporaryPassword
            });
          }
          this.loadEmployees();
        }
      },
      error: (err) => {
        this.saving.set(false);
        applyServerValidationErrors(this.createForm, err);
        this.drawerError.set(err?.error?.message || 'Không thể tạo nhân viên.');
      }
    });
  }

  copyCredentials(): void {
    const acc = this.provisionedAccount();
    if (!acc) return;
    navigator.clipboard?.writeText(`Email: ${acc.email}\nMật khẩu tạm: ${acc.temporaryPassword}`);
    this.toastService.show('Đã sao chép', 'Đã sao chép thông tin đăng nhập.', 'info');
  }


  statusVariant(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
    switch (status) {
      case 'Official': return 'success';
      case 'Probation': return 'warning';
      case 'Resigned': return 'danger';
      default: return 'neutral';
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'Official': return 'Chính thức';
      case 'Probation': return 'Thử việc';
      case 'Resigned': return 'Đã nghỉ';
      default: return status;
    }
  }
}
