import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ArrowLeft,
  CalendarClock,
  Camera,
  CheckSquare,
  Edit3,
  FilePlus2,
  FileText,
  History,
  KeyRound,
  Laptop,
  LucideAngularModule,
  MessageSquare,
  Upload,
  User
} from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { FaceVerificationService } from '../../core/services/face-verification.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { EmployeeDependentItem, EmployeeTaxProfileItem, TaxPolicyService } from '../../core/services/tax-policy.service';
import { ToastService } from '../../core/services/toast.service';
import { SelfServiceService } from '../../core/services/self-service.service';
import { EmployeeDocumentItem } from '../../core/models/self-service.model';
import { Department, Employee360, EmployeeAssetItem, PositionLookup } from '../../core/models/core-hr.model';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkModalComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { saveBlob } from '../../shared/utils/download';

type TabKey = 'general' | 'contracts' | 'documents' | 'leaveAttendance' | 'histories' | 'checklist' | 'assets' | 'tax';

interface ChecklistRow {
  id: string;
  group: string;
  title: string;
  completed: boolean;
}

@Component({
  selector: 'app-employee-detail',
  standalone: true,
  imports: [
    StatusTranslatePipe,
    VnDatePipe,
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkModalComponent,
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

          <div class="flex flex-wrap items-center gap-2">
            @if (employee()!.userId && employee()!.userId !== currentUser()?.userId) {
              <lark-button variant="secondary" (click)="messageEmployee()">
                <lucide-icon [img]="MessageSquareIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                Nhắn tin
              </lark-button>
            }
            @if (employee()!.userId && (canManage() || canAssignAccounts())) {
              <lark-button variant="secondary" (click)="resetUserPassword()">
                <lucide-icon [img]="KeyIcon" class="w-4 h-4"></lucide-icon>
                Cấp lại mật khẩu
              </lark-button>
            }
            @if (canManage()) {
              <lark-button variant="secondary" (click)="openFaceCapture()">
                <lucide-icon [img]="CameraIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                {{ employee()!.hasRegisteredFace ? 'Cập nhật khuôn mặt' : 'Đăng ký khuôn mặt' }}
              </lark-button>
              <lark-button variant="secondary" (click)="openEditDrawer()">
                <lucide-icon [img]="EditIcon" class="w-4 h-4"></lucide-icon>
                Chỉnh sửa
              </lark-button>
              <lark-button variant="primary" (click)="openContractDrawer()">
                <lucide-icon [img]="FilePlusIcon" class="w-4 h-4"></lucide-icon>
                Tạo hợp đồng
              </lark-button>
            }
          </div>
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
                    <div><div class="text-lark-muted text-[12px]">Ngày sinh</div><div class="font-medium mt-0.5">{{ (employee()!.dateOfBirth || '—') | vnDate }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Giới tính</div><div class="font-medium mt-0.5">{{ employee()!.gender || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Số CCCD/CMND</div><div class="font-medium mt-0.5">{{ employee()!.identityNumber || employee()!.identityCardNumber || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Ngày cấp / Nơi cấp</div><div class="font-medium mt-0.5">{{ (employee()!.identityIssueDate || '—') | vnDate }} · {{ employee()!.identityIssuePlace || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Người phụ thuộc</div><div class="font-medium mt-0.5">{{ employee()!.dependentCount }} người</div></div>
                    <div><div class="text-lark-muted text-[12px]">Khuôn mặt chấm công</div><div class="font-medium mt-0.5">{{ employee()!.hasRegisteredFace ? 'Đã đăng ký' : 'Chưa đăng ký' }}</div></div>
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
                    <div><div class="text-lark-muted text-[12px]">Ngày vào làm</div><div class="font-medium mt-0.5">{{ employee()!.hireDate | vnDate }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Ngày chính thức</div><div class="font-medium mt-0.5">{{ (employee()!.officialDate || 'Đang thử việc') | vnDate }}</div></div>
                  </div>
                </div>

                <!-- Card 4: Ngân hàng & Thuế (Ẩn lương nếu Manager) -->
                <div class="p-5 rounded-[8px] border border-lark-border bg-lark-canvas/30 space-y-3">
                  <h3 class="text-[14px] font-semibold text-lark-text pb-2 border-b border-lark-border">Ngân hàng &amp; Thuế</h3>
                  <div class="grid grid-cols-2 gap-3.5">
                    <div><div class="text-lark-muted text-[12px]">Mã số thuế TNCN</div><div class="font-medium mt-0.5">{{ employee()!.taxCode || '—' }}</div></div>
                    <div><div class="text-lark-muted text-[12px]">Số sổ BHXH</div><div class="font-medium mt-0.5">{{ employee()!.socialInsuranceNo || '—' }}</div></div>
                    @if (!hideSalary()) {
                      <div>
                        <div class="text-lark-muted text-[12px]">Lương cơ bản</div>
                        <div class="font-semibold text-lark-primary mt-0.5">
                          {{ employee()!.baseSalary != null ? (employee()!.baseSalary | number:'1.0-0') + ' ₫' : '—' }}
                        </div>
                      </div>
                      <div><div class="text-lark-muted text-[12px]">Tài khoản NH</div><div class="font-medium mt-0.5">{{ employee()!.bankAccountNo || '—' }} ({{ employee()!.bankName || '—' }})</div></div>
                    } @else {
                      <div class="col-span-2 text-[12px] text-lark-muted italic">
                        Thông tin lương cơ bản được ẩn theo phân quyền.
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
                          <lark-badge variant="info">{{ c.contractType | statusTranslate:'CONTRACT_TYPE' }}</lark-badge>
                          <lark-badge [variant]="c.status === 'Active' ? 'success' : 'neutral'">{{ c.status | statusTranslate:'CONTRACT_STATUS' }}</lark-badge>
                          @if (isExpiringSoon(c.endDate) && c.status === 'Active') {
                            <lark-badge variant="warning">Sắp hết hạn (&lt; 30 ngày)</lark-badge>
                          }
                        </div>
                        <div class="text-[12.5px] text-lark-subtext">
                          Thời hạn: <strong>{{ c.startDate | vnDate }}</strong> → <strong>{{ (c.endDate || 'Không xác định') | vnDate }}</strong>
                          @if (!hideSalary() && c.baseSalary != null) {
                            · Lương HĐ: <strong class="text-lark-text">{{ c.baseSalary | number:'1.0-0' }} ₫</strong>
                          }
                        </div>
                      </div>

                      <div class="flex items-center gap-2.5 shrink-0">
                        @if (c.fileUrl) {
                          <button
                            type="button"
                            (click)="downloadContractPdf(c.id, c.contractNumber)"
                            class="h-[34px] px-3 rounded-[6px] bg-lark-light text-lark-primary hover:bg-lark-primary hover:text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors"
                          >
                            <lucide-icon [img]="FileTextIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Xem PDF
                          </button>
                        }
                        @if (canManage()) {
                          <label class="h-[34px] px-3 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[12.5px] font-medium text-lark-text inline-flex items-center gap-1.5 cursor-pointer">
                            <lucide-icon [img]="UploadIcon" class="w-3.5 h-3.5"></lucide-icon>
                            Tải lên PDF
                            <input type="file" accept=".pdf" class="hidden" (change)="uploadContractPdf(c.id, $event)" />
                          </label>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            }

<!-- Employee Documents -->
      @if (activeTab() === 'documents') {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="text-[14px] font-semibold text-lark-text">Tài liệu &amp; chứng từ nhân viên</div>
              <div class="text-[12px] text-lark-subtext">PDF, JPG, PNG · tối đa 10 MB mỗi tệp · chỉ người có quyền mới xem và tải được.</div>
            </div>
            @if (canManage()) {
              <select [(ngModel)]="employeeDocumentType" class="h-[32px] px-2 text-[12px] border border-lark-border rounded-[5px] bg-white">
                <option value="Decision">Quyết định nhân sự</option>
                <option value="Identity">CCCD/CMND</option>
                <option value="Insurance">BHXH</option>
                <option value="Degree">Bằng cấp</option>
                <option value="Certificate">Chứng chỉ</option>
                <option value="Other">Khác</option>
              </select>
              <label class="lark-button border border-lark-border rounded-[6px] px-3 py-1.5 text-[12.5px] cursor-pointer">
                Tải tài liệu lên
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" class="hidden" (change)="onEmployeeDocumentSelected($event)" />
              </label>
            }
          </div>
          @if (employeeDocuments().length === 0) {
            <div class="text-[12.5px] text-lark-muted">Chưa có tài liệu nào cho nhân viên này.</div>
          } @else {
            <div class="space-y-2">
              @for (doc of employeeDocuments(); track doc.id) {
                <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[6px] border border-lark-border">
                  <div class="min-w-0">
                    <div class="text-[13px] font-medium text-lark-text truncate">{{ doc.fileName }}</div>
                    <div class="text-[12px] text-lark-muted">{{ doc.documentType | statusTranslate: 'DOC_TYPE' }} · {{ doc.fileSize / 1024 | number:'1.0-0' }} KB · tải lên {{ doc.uploadedAt | date:'dd/MM/yyyy HH:mm' }}</div>
                    @if (doc.reviewNote) { <div class="text-[12px] text-lark-subtext">Ghi chú: {{ doc.reviewNote }}</div> }
                  </div>
                  <div class="flex items-center gap-2">
                    <lark-badge [variant]="doc.status === 'Approved' ? 'success' : doc.status === 'Rejected' ? 'danger' : 'warning'">{{ doc.status === 'Approved' ? 'Đã duyệt' : doc.status === 'Rejected' ? 'Từ chối' : 'Chờ duyệt' }}</lark-badge>
                    <button type="button" class="text-[12px] font-medium text-lark-primary" (click)="downloadEmployeeDocument(doc)">Tải xuống</button>
                  </div>
                </div>
              }
            </div>
          }
        </div>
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

            <!-- Tab 4: Quá trình công tác -->
            @if (activeTab() === 'histories') {
              @if (!employee()!.histories || employee()!.histories!.length === 0) {
                <lark-empty-state title="Chưa có lịch sử biến động" description="Các sự kiện tiếp nhận, điều chuyển, bổ nhiệm, tăng lương sẽ tự động ghi nhận tại đây."></lark-empty-state>
              } @else {
                <div class="space-y-4 pl-2">
                  @for (h of employee()!.histories!; track h.id) {
                    <div class="relative pl-6 border-l-2 border-lark-primary/40">
                      <span class="absolute -left-[7px] top-1 w-3 h-3 rounded-full bg-lark-primary border-2 border-white"></span>
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-[13.5px] font-semibold text-lark-text">{{ historyLabel(h.eventType) }}</span>
                        <span class="text-[12px] text-lark-muted">{{ h.effectiveDate | vnDate }}</span>
                      </div>
                      @if (h.note) {
                        <div class="text-[12.5px] text-lark-subtext mt-0.5">{{ h.note }}</div>
                      }
                    </div>
                  }
                </div>
              }
            }

            <!-- Tab 5: Onboarding / Offboarding Checklist -->
            @if (activeTab() === 'checklist') {
              <div class="space-y-3 text-[13px]">
                <div class="text-[12.5px] text-lark-subtext mb-2">Tích chọn để cập nhật tiến độ bàn giao / tiếp nhận nhân sự:</div>
                @for (item of checklistItems(); track item.id) {
                  <label class="flex items-center justify-between p-3 rounded-[8px] border border-lark-border hover:bg-lark-rowHover/50 cursor-pointer">
                    <div class="flex items-center gap-3">
                      <input
                        type="checkbox"
                        [checked]="item.completed"
                        [disabled]="!canManage()"
                        (change)="toggleChecklistItem(item.id)"
                        class="rounded border-lark-border text-lark-primary"
                      />
                      <span [class.line-through]="item.completed" [class.text-lark-muted]="item.completed" class="font-medium text-lark-text">
                        {{ item.title }}
                      </span>
                    </div>
                    <lark-badge [variant]="item.group === 'Onboarding' ? 'info' : 'warning'">{{ item.group }}</lark-badge>
                  </label>
                }
              </div>
            }

            <!-- Tab 6: Tài sản cấp phát -->
            @if (activeTab() === 'assets') {
              <div class="space-y-4 text-[13px]">
                @if (employee()!.status === 'Resigned' && unreturnedAssetsCount() > 0) {
                  <div class="p-3 rounded-[8px] bg-lark-dangerBg border border-red-200 text-lark-danger font-medium">
                    Cảnh báo: Nhân viên đã nghỉ việc nhưng vẫn còn {{ unreturnedAssetsCount() }} tài sản ở trạng thái Đang giữ (chưa thu hồi)!
                  </div>
                }

                <div class="flex items-center justify-between">
                  <div class="text-[12.5px] text-lark-subtext">Danh sách thiết bị, tài sản công ty đã cấp phát cho nhân viên:</div>
                  @if (canManage()) {
                    <lark-button variant="primary" size="sm" (click)="showAssetModal.set(true)">+ Cấp phát tài sản</lark-button>
                  }
                </div>

                @if ((employee()!.assets?.length || 0) === 0) {
                  <lark-empty-state title="Chưa có tài sản cấp phát" description="Nhân viên này chưa được ghi nhận cấp phát thiết bị nào." />
                } @else {
                  <div class="overflow-x-auto border border-lark-border rounded-[8px]">
                    <table class="w-full text-left border-collapse text-[13px]">
                      <thead class="bg-lark-canvas text-[12px] text-lark-subtext border-b border-lark-border">
                        <tr>
                          <th class="px-3.5 py-2.5">Mã TS</th>
                          <th class="px-3.5 py-2.5">Tên thiết bị</th>
                          <th class="px-3.5 py-2.5">Loại / Số máy</th>
                          <th class="px-3.5 py-2.5">Ngày cấp</th>
                          <th class="px-3.5 py-2.5">Trạng thái</th>
                          @if (canManage()) { <th class="px-3.5 py-2.5 text-right">Thao tác</th> }
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-lark-border">
                        @for (a of employee()!.assets!; track a.id) {
                          <tr class="hover:bg-lark-rowHover/50">
                            <td class="px-3.5 py-2.5 font-mono text-[12px]">{{ a.assetCode }}</td>
                            <td class="px-3.5 py-2.5 font-medium text-lark-text">{{ a.assetName }}</td>
                            <td class="px-3.5 py-2.5 text-lark-subtext">{{ a.category }} · {{ a.serialNumber || '—' }}</td>
                            <td class="px-3.5 py-2.5 text-lark-subtext">{{ a.assignedDate | vnDate }}</td>
                            <td class="px-3.5 py-2.5">
                              <lark-badge [variant]="a.status === 'Returned' ? 'success' : (a.status === 'Lost' ? 'danger' : 'warning')">
                                {{ a.status === 'Assigned' ? 'Đang giữ' : (a.status === 'Returned' ? 'Đã thu hồi' : 'Báo mất') }}
                              </lark-badge>
                            </td>
                            @if (canManage()) {
                              <td class="px-3.5 py-2.5 text-right space-x-2">
                                @if (a.status === 'Assigned') {
                                  <button type="button" (click)="markAssetReturned(a)" class="text-[12px] font-medium text-lark-primary hover:underline">Thu hồi</button>
                                }
                                <button type="button" (click)="deleteAsset(a.id)" class="text-[12px] font-medium text-lark-danger hover:underline">Xóa</button>
                              </td>
                            }
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </div>
            }

            @if (activeTab() === 'tax') {
              <div class="space-y-5 text-[13px]">
                <!-- Tax Profile & Commitment 08 -->
                <div class="p-4 rounded-[8px] border border-lark-border space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-lark-border">
                    <div class="font-semibold text-[14px] text-lark-text">Hồ sơ Thuế TNCN &amp; Cam kết 08</div>
                    <div class="flex items-center gap-2">
                      <lark-badge [variant]="taxProfile()?.verificationStatus === 'Verified' ? 'success' : (taxProfile()?.verificationStatus === 'Rejected' ? 'danger' : 'warning')">
                        {{ taxProfile()?.verificationStatus === 'Verified' ? 'Đã xác minh ✅' : (taxProfile()?.verificationStatus === 'Rejected' ? 'Từ chối' : 'Chờ Kế toán xác minh') }}
                      </lark-badge>
                      @if (canVerifyTax()) {
                        <lark-button variant="primary" size="sm" (click)="verifyTaxProfile('Verified')">Xác minh ✅</lark-button>
                        <lark-button variant="danger" size="sm" (click)="verifyTaxProfile('Rejected')">Từ chối</lark-button>
                      }
                    </div>
                  </div>
                  <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <div>
                      <label class="block text-[12px] font-medium mb-1">Mã số thuế cá nhân</label>
                      <input [(ngModel)]="taxProfileForm.taxCode" [disabled]="!canEditTax()" placeholder="VD: 8012345678" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <label class="block text-[12px] font-medium mb-1">Năm cam kết 08</label>
                      <input type="number" [(ngModel)]="taxProfileForm.commitment08Year" [disabled]="!canEditTax()" class="w-full px-3 border border-lark-border" />
                    </div>
                    <div>
                      <div class="text-[12px] font-medium mb-1">Tệp Cam kết 08</div>
                      <div class="flex flex-wrap items-center gap-2 min-h-[36px]">
                        @if (taxProfileForm.commitment08DocUrl) {
                          <button type="button" (click)="openCommitment08()" class="text-[13px] font-medium text-lark-primary hover:underline">Xem tệp</button>
                        } @else {
                          <span class="text-[13px] text-lark-muted">Chưa có tệp</span>
                        }
                        @if (canUploadCommitment08()) {
                          <input #ck08 type="file" accept=".pdf,.png,.jpg,.jpeg" class="hidden" (change)="onCommitment08Selected($event)" />
                          <button type="button" [disabled]="uploadingCommitment08()" (click)="ck08.click()" class="h-[34px] px-3 rounded-[6px] border border-lark-border bg-lark-surface hover:bg-lark-rowHover text-[13px] font-medium disabled:opacity-50">
                            {{ uploadingCommitment08() ? 'Đang tải lên...' : taxProfileForm.commitment08DocUrl ? 'Đổi tệp' : 'Chọn tệp' }}
                          </button>
                        }
                      </div>
                      <p class="text-[12px] text-lark-muted">PDF, PNG hoặc JPG, tối đa 10 MB.</p>
                    </div>
                    <div class="flex items-end pb-1">
                      <label class="inline-flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" [(ngModel)]="taxProfileForm.hasCommitment08" [disabled]="!canEditTax()" class="w-4 h-4 accent-[#3370FF]" />
                        <span>Có Cam kết 08</span>
                      </label>
                    </div>
                  </div>
                  @if (canEditTax()) {
                    <div class="flex justify-end">
                      <lark-button variant="primary" size="sm" [loading]="saving()" (click)="saveTaxProfile()">Lưu hồ sơ thuế</lark-button>
                    </div>
                  }
                </div>

                <!-- Dependents -->
                <div class="p-4 rounded-[8px] border border-lark-border space-y-3">
                  <div class="font-semibold text-[14px] text-lark-text">Người phụ thuộc (Giảm trừ gia cảnh)</div>
                  @if (canEditTax()) {
                    <div class="grid grid-cols-1 md:grid-cols-6 gap-2 p-3 rounded-[6px] bg-lark-canvas/50 border border-lark-border">
                      <input [(ngModel)]="depForm.fullName" placeholder="Họ tên người phụ thuộc *" class="px-2.5 border border-lark-border md:col-span-2" />
                      <input [(ngModel)]="depForm.relationship" placeholder="Quan hệ (Con/Mẹ...)" class="px-2.5 border border-lark-border" />
                      <input [(ngModel)]="depForm.identityNumber" placeholder="CCCD / Khai sinh" class="px-2.5 border border-lark-border" />
                      <input type="date" [(ngModel)]="depForm.effectiveFrom" class="px-2.5 border border-lark-border" />
                      <lark-button variant="primary" size="sm" (click)="addDependent()">+ Thêm người phụ thuộc</lark-button>
                    </div>
                  }
                  @if (dependents().length === 0) {
                    <div class="text-lark-muted text-[12.5px]">Chưa có người phụ thuộc nào được khai báo.</div>
                  } @else {
                    <div class="overflow-x-auto border border-lark-border rounded-[6px]">
                      <table class="w-full text-left border-collapse">
                        <thead class="bg-lark-canvas/60 text-[12px] text-lark-subtext">
                          <tr>
                            <th class="py-2 px-3 border-b border-lark-border">Họ tên</th>
                            <th class="py-2 px-3 border-b border-lark-border">Quan hệ</th>
                            <th class="py-2 px-3 border-b border-lark-border">CCCD</th>
                            <th class="py-2 px-3 border-b border-lark-border">Hiệu lực</th>
                            <th class="py-2 px-3 border-b border-lark-border">Trạng thái</th>
                            @if (canVerifyTax()) {
                              <th class="py-2 px-3 border-b border-lark-border text-right">Xác minh</th>
                            }
                          </tr>
                        </thead>
                        <tbody>
                          @for (d of dependents(); track d.id) {
                            <tr class="border-b border-lark-border last:border-b-0">
                              <td class="py-2 px-3 font-medium">{{ d.fullName }}</td>
                              <td class="py-2 px-3">{{ d.relationship }}</td>
                              <td class="py-2 px-3">{{ d.identityNumber || '—' }}</td>
                              <td class="py-2 px-3">{{ d.effectiveFrom | vnDate }} {{ d.effectiveTo ? ('→ ' + d.effectiveTo) : '' }}</td>
                              <td class="py-2 px-3">
                                <lark-badge [variant]="d.verificationStatus === 'Verified' ? 'success' : (d.verificationStatus === 'Rejected' ? 'danger' : 'warning')">
                                  {{ d.verificationStatus === 'Verified' ? 'Đã xác minh ✅' : (d.verificationStatus === 'Rejected' ? 'Từ chối' : 'Chờ xác minh') }}
                                </lark-badge>
                              </td>
                              @if (canVerifyTax()) {
                                <td class="py-2 px-3 text-right space-x-2">
                                  <button type="button" (click)="verifyDependent(d.id, 'Verified')" class="text-emerald-600 hover:underline font-medium">Xác minh ✅</button>
                                  <button type="button" (click)="verifyDependent(d.id, 'Rejected')" class="text-red-600 hover:underline font-medium">Từ chối</button>
                                </td>
                              }
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                </div>
              </div>
            }
          </div>
        </div>
      }

      <!-- Assign Asset Modal -->
      <lark-modal [open]="showAssetModal()" title="Cấp phát tài sản mới" maxWidth="460px" (closed)="showAssetModal.set(false)">
        <div class="space-y-3 text-[13px]">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[12px] font-medium mb-1">Mã tài sản *</label>
              <input [(ngModel)]="assetForm.assetCode" placeholder="AST-LAP-010" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block text-[12px] font-medium mb-1">Loại thiết bị</label>
              <select [(ngModel)]="assetForm.category" class="w-full px-3 border border-lark-border">
                <option value="Laptop">Máy tính xách tay</option>
                <option value="Monitor">Màn hình</option>
                <option value="Phone">Điện thoại</option>
                <option value="AccessCard">Thẻ từ</option>
                <option value="Other">Khác</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block text-[12px] font-medium mb-1">Tên thiết bị *</label>
            <input [(ngModel)]="assetForm.assetName" placeholder="MacBook Pro 14" class="w-full px-3 border border-lark-border" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[12px] font-medium mb-1">Số máy (serial)</label>
              <input [(ngModel)]="assetForm.serialNumber" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block text-[12px] font-medium mb-1">Ngày cấp</label>
              <input type="date" [(ngModel)]="assetForm.assignedDate" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <div>
            <label class="block text-[12px] font-medium mb-1">Ghi chú</label>
            <input [(ngModel)]="assetForm.note" class="w-full px-3 border border-lark-border" />
          </div>
        </div>
        <div modal-footer class="px-5 py-3 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showAssetModal.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="saving()" (click)="submitAsset()">Lưu cấp phát</lark-button>
        </div>
      </lark-modal>

      <!-- Reset Password Result Modal -->
      <lark-modal
        [open]="!!resetPwdResult()"
        title="Mật khẩu tạm thời mới"
        maxWidth="440px"
        (closed)="resetPwdResult.set(null)"
      >
        @if (resetPwdResult()) {
          <div class="space-y-3 text-[13px]">
            <div class="p-3 rounded-[8px] border border-lark-border bg-lark-canvas space-y-1.5">
              <div>Email: <strong>{{ resetPwdResult()!.email }}</strong></div>
              <div>Mật khẩu tạm: <strong class="font-mono text-lark-primary text-[14px]">{{ resetPwdResult()!.temporaryPassword }}</strong></div>
            </div>
            <div class="flex justify-end">
              <lark-button variant="primary" (click)="resetPwdResult.set(null)">Đóng</lark-button>
            </div>
          </div>
        }
      </lark-modal>

      <!-- Face Capture Modal -->
      <lark-modal
        [open]="showFaceCaptureModal()"
        [title]="faceCaptureTitle()"
        maxWidth="520px"
        (closed)="closeFaceCapture()"
      >
        <div class="space-y-4 text-[13px]">
          @if (faceCaptureError()) {
            <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12.5px]">{{ faceCaptureError() }}</div>
          }
          <div class="relative mx-auto w-full max-w-[380px] aspect-[4/3] rounded-[10px] overflow-hidden bg-black border border-lark-border">
            <video #employeeFaceVideo autoplay muted playsinline class="w-full h-full object-cover"></video>
            <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div class="w-44 h-56 rounded-full border-2 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"></div>
            </div>
          </div>
          <p class="text-center text-[12px] text-lark-subtext">
            Chụp trực tiếp qua máy ảnh, không hỗ trợ tải ảnh lên. Giữ 1 khuôn mặt chính giữa khung hình.
          </p>
        </div>
        <div modal-footer class="px-5 py-3 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="closeFaceCapture()">Hủy</lark-button>
          <lark-button variant="primary" [loading]="faceCaptureSaving()" (click)="captureEmployeeFace()">
            <lucide-icon [img]="CameraIcon" class="w-4 h-4"></lucide-icon>
            Chụp &amp; Lưu
          </lark-button>
        </div>
      </lark-modal>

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
            <div>
              <label class="block font-medium mb-1">Hình thức lương</label>
              <select [(ngModel)]="editForm.salaryType" class="w-full px-3 border border-lark-border">
                <option value="Gross">Lương gộp (chưa trừ bảo hiểm, thuế)</option>
                <option value="Net">Lương thực nhận</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Lương đóng BHXH</label>
              <input type="number" [(ngModel)]="editForm.insuranceSalary" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Loại hình nhân sự</label>
              <select [(ngModel)]="editForm.employmentType" class="w-full px-3 border border-lark-border">
                <option value="Official">Chính thức</option>
                <option value="Probation">Thử việc</option>
                <option value="PartTime">Bán thời gian</option>
                <option value="Intern">Thực tập sinh</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Tỷ lệ thử việc (%)</label>
              <input type="number" [(ngModel)]="editForm.probationRate" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="sm:col-span-2">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="editForm.hasTaxCommitment08" class="rounded border-lark-border text-lark-primary" />
                Có Cam kết 08 (miễn tạm khấu trừ 10%)
              </label>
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
export class EmployeeDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly coreHrService = inject(CoreHrService);
  private readonly taxPolicyService = inject(TaxPolicyService);
  private readonly authService = inject(AuthService);
  private readonly faceService = inject(FaceVerificationService);
  private readonly chatSignalRService = inject(ChatSignalRService);
  private readonly toastService = inject(ToastService);
  private readonly selfService = inject(SelfServiceService);

  readonly ArrowLeftIcon = ArrowLeft;
  readonly EditIcon = Edit3;
  readonly FilePlusIcon = FilePlus2;
  readonly FileTextIcon = FileText;
  readonly UploadIcon = Upload;
  readonly CameraIcon = Camera;
  readonly KeyIcon = KeyRound;
  readonly MessageSquareIcon = MessageSquare;

  readonly employee = signal<Employee360 | null>(null);
  readonly employeeDocuments = signal<EmployeeDocumentItem[]>([]);
  employeeDocumentType = 'Decision';
  readonly resetPwdResult = signal<{ email: string; temporaryPassword: string } | null>(null);
  readonly checklistItems = computed<ChecklistRow[]>(() => {
    const raw = this.employee()?.onboardingChecklistJson;
    if (!raw) return [];
    try { return JSON.parse(raw) as ChecklistRow[]; }
    catch { return []; }
  });
  readonly departments = signal<Department[]>([]);
  readonly positions = signal<PositionLookup[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly activeTab = signal<TabKey>('general');
  readonly showEditDrawer = signal(false);
  readonly showContractDrawer = signal(false);

  readonly currentUser = this.authService.currentUser;
  readonly hideSalary = computed(() => { this.currentUser(); return !this.authService.canSeeSalaries(); });
  readonly canAssignAccounts = computed(() => this.authService.hasPermission('system.roles_manage'));
  readonly canManage = computed(() => this.authService.hasPermission('employees.manage'));
  readonly canVerifyTax = computed(() => this.authService.hasPermission('payroll.manage') || this.authService.hasPermission('payroll.pay'));
  readonly canEditTax = computed(() => this.canVerifyTax() || this.canManage() || this.currentUser()?.employeeId === this.employee()?.id);

  readonly taxProfile = signal<EmployeeTaxProfileItem | null>(null);
  readonly dependents = signal<EmployeeDependentItem[]>([]);
  taxProfileForm = { taxCode: '', hasCommitment08: false, commitment08Year: new Date().getFullYear(), commitment08DocUrl: '' };
  depForm = { fullName: '', relationship: 'Con', identityNumber: '', effectiveFrom: new Date().toISOString().slice(0, 10) };

  messageEmployee(): void {
    const uid = this.employee()?.userId;
    if (!uid) return;
    this.chatSignalRService.getOrCreateDirectRoom(uid).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.router.navigate(['/messages'], { queryParams: { roomId: res.data.id } });
        }
      },
      error: (err) => {
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể mở hộp thoại.', 'danger');
      }
    });
  }

  editForm = {
    fullName: '',
    phoneNumber: '',
    departmentId: 1,
    positionId: 1,
    status: 'Official',
    baseSalary: 0,
    dependentCount: 0,
    employmentType: 'Official',
    salaryType: 'Gross',
    insuranceSalary: null as number | null,
    probationRate: 85,
    hasTaxCommitment08: false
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
    { key: 'documents', label: 'Tài liệu & chứng từ', icon: FileText },
    { key: 'leaveAttendance', label: 'Quỹ phép & Chấm công', icon: CalendarClock },
    { key: 'histories', label: 'Quá trình công tác', icon: History },
    { key: 'checklist', label: 'Nhận việc / Nghỉ việc', icon: CheckSquare },
    { key: 'assets', label: 'Tài sản cấp phát', icon: Laptop },
    { key: 'tax', label: 'Thuế & Giảm trừ', icon: FileText }
  ];

  readonly showAssetModal = signal(false);
  readonly showFaceCaptureModal = signal(false);
  readonly faceCaptureSaving = signal(false);
  readonly faceCaptureError = signal<string | null>(null);
  readonly faceCaptureTitle = computed(() =>
    this.employee()?.hasRegisteredFace ? 'Cập nhật khuôn mặt' : 'Đăng ký khuôn mặt'
  );
  @ViewChild('employeeFaceVideo') employeeFaceVideoRef?: ElementRef<HTMLVideoElement>;
  private faceStream: MediaStream | null = null;
  readonly unreturnedAssetsCount = computed(() =>
    (this.employee()?.assets ?? []).filter((a) => a.status === 'Assigned').length
  );
  assetForm = {
    assetCode: '',
    assetName: '',
    category: 'Laptop',
    serialNumber: '',
    assignedDate: new Date().toISOString().slice(0, 10),
    note: ''
  };

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = Number(params.get('id'));
      if (id) {
        this.loadEmployee(id);
        this.loadEmployeeDocuments(id);
        this.loadTaxData(id);
      }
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

  private loadEmployeeDocuments(id: number): void {
    this.selfService.getEmployeeDocuments(id).subscribe({
      next: (res) => { if (res.success) this.employeeDocuments.set(res.data); },
      error: () => this.employeeDocuments.set([])
    });
  }

  onEmployeeDocumentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const employeeId = this.employee()?.id;
    if (!file || !employeeId) return;
    this.selfService.uploadEmployeeDocument(employeeId, file, this.employeeDocumentType).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã tải lên', res.message, 'success');
          this.loadEmployeeDocuments(employeeId);
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải tài liệu.', 'danger')
    });
    input.value = '';
  }

  downloadEmployeeDocument(doc: EmployeeDocumentItem): void {
    this.selfService.downloadEmployeeDocument(doc.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = doc.fileName;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải tài liệu.', 'danger')
    });
  }

  downloadContractPdf(contractId: number, contractNumber: string): void {
    this.selfService.downloadContract(contractId).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${contractNumber}.pdf`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải hợp đồng.', 'danger')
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
      dependentCount: e.dependentCount,
      employmentType: e.employmentType ?? 'Official',
      salaryType: e.salaryType ?? 'Gross',
      insuranceSalary: e.insuranceSalary ?? null,
      probationRate: e.probationRate ?? 85,
      hasTaxCommitment08: !!e.hasTaxCommitment08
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

  resetUserPassword(): void {
    const uid = this.employee()?.userId;
    if (!uid) return;
    this.authService.adminResetPassword(uid).subscribe((res) => {
      if (res.success) {
        this.resetPwdResult.set({ email: res.data.email, temporaryPassword: res.data.temporaryPassword });
        this.toastService.show('Thành công', res.message, 'success');
      }
    });
  }

  async openFaceCapture(): Promise<void> {
    this.faceCaptureError.set(null);
    this.faceCaptureSaving.set(false);
    this.showFaceCaptureModal.set(true);
    try {
      this.faceStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 480, height: 360 } });
      setTimeout(() => {
        if (this.employeeFaceVideoRef?.nativeElement && this.faceStream) {
          this.employeeFaceVideoRef.nativeElement.srcObject = this.faceStream;
        }
      });
    } catch {
      this.faceCaptureError.set('Không thể mở máy ảnh. Vui lòng cấp quyền máy ảnh cho trình duyệt.');
    }
  }

  closeFaceCapture(): void {
    this.stopFaceStream();
    this.showFaceCaptureModal.set(false);
  }

  private stopFaceStream(): void {
    this.faceStream?.getTracks().forEach((t) => t.stop());
    this.faceStream = null;
  }

  ngOnDestroy(): void {
    this.stopFaceStream();
  }

  async captureEmployeeFace(): Promise<void> {
    const empId = this.employee()?.id;
    const video = this.employeeFaceVideoRef?.nativeElement;
    if (!empId || !video) return;

    this.faceCaptureSaving.set(true);
    this.faceCaptureError.set(null);
    try {
      const result = await this.faceService.extractFromVideo(video);
      this.coreHrService.registerFace(empId, result.photoBase64, result.descriptor).subscribe({
        next: (res) => {
          this.faceCaptureSaving.set(false);
          if (res.success) {
            this.employee.set(res.data);
            this.closeFaceCapture();
            this.toastService.show('Thành công', res.message, 'success');
          }
        },
        error: (err) => {
          this.faceCaptureSaving.set(false);
          this.faceCaptureError.set(err?.error?.message || 'Không thể lưu khuôn mặt.');
        }
      });
    } catch (err: unknown) {
      this.faceCaptureSaving.set(false);
      this.faceCaptureError.set(err instanceof Error ? err.message : 'Không thể nhận diện khuôn mặt.');
    }
  }

  toggleChecklistItem(itemId: string): void {
    const emp = this.employee();
    if (!emp || !this.canManage()) return;
    const updated = this.checklistItems().map((x) => x.id === itemId ? { ...x, completed: !x.completed } : x);
    this.coreHrService.updateChecklist(emp.id, JSON.stringify(updated)).subscribe((res) => {
      if (res.success) {
        this.employee.set(res.data);
        this.toastService.show('Đã cập nhật', res.message, 'success');
      }
    });
  }

  historyLabel(eventType: string): string {
    switch (eventType) {
      case 'Hired': return 'Tiếp nhận nhân sự mới';
      case 'ProbationPassed': return 'Đạt thử việc / Lên chính thức';
      case 'Promoted': return 'Bổ nhiệm / Thay đổi chức danh';
      case 'Transferred': return 'Điều chuyển phòng ban';
      case 'SalaryChanged': return 'Điều chỉnh mức lương';
      case 'Resigned': return 'Nghỉ việc';
      case 'ResignationApproved': return 'Đã duyệt đơn nghỉ việc';
      case 'ResignationCancelled': return 'Hủy đơn nghỉ việc';
      case 'ProfileUpdated': return 'Cập nhật hồ sơ';
      default: return eventType;
    }
  }

  submitAsset(): void {
    const e = this.employee();
    if (!e || !this.assetForm.assetCode.trim() || !this.assetForm.assetName.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập mã và tên tài sản.', 'warning');
      return;
    }
    this.saving.set(true);
    this.coreHrService.createEmployeeAsset(e.id, {
      ...this.assetForm,
      status: 'Assigned'
    }).subscribe({
      next: (r) => {
        this.saving.set(false);
        if (r.success) {
          this.showAssetModal.set(false);
          this.assetForm = { assetCode: '', assetName: '', category: 'Laptop', serialNumber: '', assignedDate: new Date().toISOString().slice(0, 10), note: '' };
          this.loadEmployee(e.id);
          this.toastService.show('Thành công', 'Đã cấp phát tài sản.', 'success');
        }
      },
      error: () => this.saving.set(false)
    });
  }

  markAssetReturned(asset: EmployeeAssetItem): void {
    const e = this.employee();
    if (!e) return;
    this.coreHrService.updateEmployeeAsset(e.id, asset.id, {
      assetCode: asset.assetCode,
      assetName: asset.assetName,
      category: asset.category,
      serialNumber: asset.serialNumber ?? null,
      assignedDate: asset.assignedDate,
      returnedDate: new Date().toISOString().slice(0, 10),
      status: 'Returned',
      note: asset.note ?? null
    }).subscribe((r) => {
      if (r.success) {
        this.loadEmployee(e.id);
        this.toastService.show('Đã thu hồi', `Đã thu hồi ${asset.assetName}.`, 'success');
      }
    });
  }

  deleteAsset(assetId: number): void {
    const e = this.employee();
    if (!e) return;
    this.coreHrService.deleteEmployeeAsset(e.id, assetId).subscribe((r) => {
      if (r.success) {
        this.loadEmployee(e.id);
        this.toastService.show('Đã xóa', 'Đã xóa bản ghi tài sản.', 'success');
      }
    });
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
          this.toastService.show('Thành công', 'Đã tải lên tệp PDF hợp đồng.', 'success');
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

  loadTaxData(employeeId: number): void {
    this.taxPolicyService.getTaxProfile(employeeId).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.taxProfile.set(res.data);
          this.taxProfileForm = {
            taxCode: res.data.taxCode || '',
            hasCommitment08: res.data.hasCommitment08,
            commitment08Year: res.data.commitment08Year ?? new Date().getFullYear(),
            commitment08DocUrl: res.data.commitment08DocUrl || ''
          };
        }
      }
    });
    this.taxPolicyService.getDependents(employeeId).subscribe({
      next: (res) => {
        if (res.success && res.data) this.dependents.set(res.data);
      }
    });
  }

  saveTaxProfile(): void {
    const empId = this.employee()?.id;
    if (!empId) return;
    this.saving.set(true);
    this.taxPolicyService.upsertTaxProfile(empId, this.taxProfileForm).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success && res.data) {
          this.taxProfile.set(res.data);
          this.toastService.show('Thành công', 'Đã lưu hồ sơ thuế (chờ Kế toán xác minh).', 'success');
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể lưu hồ sơ thuế.', 'danger');
      }
    });
  }

  readonly uploadingCommitment08 = signal(false);
  readonly canUploadCommitment08 = computed(() => this.canManage() || this.currentUser()?.employeeId === this.employee()?.id);

  /** Tệp lưu trong hồ sơ tài liệu của nhân viên nên chỉ người có quyền mới mở được. */
  onCommitment08Selected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const empId = this.employee()?.id;
    input.value = '';
    if (!file || !empId) return;
    this.uploadingCommitment08.set(true);
    const upload = this.canManage()
      ? this.selfService.uploadEmployeeDocument(empId, file, 'TaxCommitment08')
      : this.selfService.uploadDocument(file, 'TaxCommitment08');
    upload.subscribe({
      next: (res) => {
        this.uploadingCommitment08.set(false);
        this.taxProfileForm.commitment08DocUrl = `/api/self-service/documents/${res.data.id}/download`;
        this.toastService.show('Đã tải tệp lên', 'Bấm "Lưu hồ sơ thuế" để hoàn tất.', 'success');
        this.loadEmployeeDocuments(empId);
      },
      error: (err) => {
        this.uploadingCommitment08.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải tệp lên.', 'danger');
      }
    });
  }

  openCommitment08(): void {
    const url = this.taxProfileForm.commitment08DocUrl;
    const id = Number(/\/documents\/(\d+)\/download$/.exec(url)?.[1]);
    if (id) {
      this.selfService.downloadDocument(id).subscribe({
        next: (blob) => saveBlob(blob, `Cam-ket-08-${this.employee()?.employeeCode ?? ''}.${blob.type === 'application/pdf' ? 'pdf' : blob.type === 'image/png' ? 'png' : 'jpg'}`),
        error: () => this.toastService.show('Lỗi', 'Không mở được tệp Cam kết 08.', 'danger')
      });
    } else if (/^(https?:\/\/|\/uploads\/)/i.test(url)) {
      window.open(url, '_blank', 'noopener');
    } else {
      this.toastService.show('Không mở được tệp', 'Đường dẫn cũ không hợp lệ, hãy chọn lại tệp.', 'warning');
    }
  }

  verifyTaxProfile(status: 'Verified' | 'Rejected'): void {
    const empId = this.employee()?.id;
    if (!empId) return;
    this.taxPolicyService.verifyTaxProfile(empId, status).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.taxProfile.set(res.data);
          this.toastService.show('Thành công', `Đã cập nhật trạng thái: ${status}`, 'success');
        }
      }
    });
  }

  addDependent(): void {
    const empId = this.employee()?.id;
    if (!empId || !this.depForm.fullName.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập họ tên người phụ thuộc.', 'warning');
      return;
    }
    this.taxPolicyService.createDependent(empId, this.depForm).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.dependents.update((list) => [res.data!, ...list]);
          this.depForm.fullName = '';
          this.depForm.identityNumber = '';
          this.toastService.show('Thành công', 'Đã thêm người phụ thuộc.', 'success');
        }
      }
    });
  }

  verifyDependent(id: number, status: 'Verified' | 'Rejected'): void {
    this.taxPolicyService.verifyDependent(id, status).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.dependents.update((list) => list.map((d) => (d.id === id ? res.data! : d)));
          this.toastService.show('Thành công', `Đã ${status === 'Verified' ? 'xác minh' : 'từ chối'} người phụ thuộc.`, 'success');
        }
      }
    });
  }
}
