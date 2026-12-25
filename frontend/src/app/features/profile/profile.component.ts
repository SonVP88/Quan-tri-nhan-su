import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AlertTriangle, Camera, FileText, KeyRound, LucideAngularModule, Mail, ShieldCheck, Upload, User } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { FaceVerificationService } from '../../core/services/face-verification.service';
import { SelfServiceService } from '../../core/services/self-service.service';
import { EmployeeDocumentItem, ProfileChangePayload, SelfProfileItem } from '../../core/models/self-service.model';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent } from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import { ConfirmService } from '../../core/services/confirm.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [StatusTranslatePipe, VnDatePipe, CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent],
  template: `
    <div class="space-y-5">
      <div>
        <h1 class="text-[18px] font-semibold text-lark-text">Hồ sơ cá nhân</h1>
        <p class="text-[13px] text-lark-subtext mt-0.5">
          Quản lý thông tin cá nhân, tài liệu, hợp đồng và bảo mật tài khoản
        </p>
      </div>

      @if (user()?.mustChangePassword) {
        <div class="p-3.5 rounded-[8px] bg-lark-warningBg border border-lark-warning/40 text-lark-warning text-[13px] font-medium flex items-center gap-2">
          <lucide-icon [img]="AlertIcon" class="w-4 h-4 shrink-0"></lucide-icon>
          Bạn đang sử dụng mật khẩu tạm thời. Vui lòng đổi mật khẩu mới để tiếp tục sử dụng đầy đủ hệ thống.
        </div>
      }

      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-1.5 flex gap-1 overflow-x-auto">
        @for (tab of tabs; track tab.key) {
          <button
            type="button"
            (click)="activeTab.set(tab.key)"
            class="h-[36px] px-4 rounded-[6px] text-[13px] font-medium whitespace-nowrap transition-colors"
            [ngClass]="activeTab() === tab.key ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover'"
          >
            {{ tab.label }}
          </button>
        }
      </div>

      @if (activeTab() === 'info' || activeTab() === 'security') {
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- Profile Summary Card -->
        @if (activeTab() === 'info') {
        <div class="lg:col-span-12 bg-lark-surface border border-lark-border rounded-[8px] p-6 space-y-5">
          <div class="flex items-center gap-4">
            <div class="w-16 h-16 rounded-full bg-lark-primary text-white font-bold text-[20px] flex items-center justify-center shrink-0">
              {{ initials() }}
            </div>
            <div class="min-w-0">
              <h2 class="text-[16px] font-semibold text-lark-text truncate">{{ user()?.fullName }}</h2>
              <p class="text-[12.5px] text-lark-subtext truncate">{{ user()?.positionName || user()?.roleName }}</p>
              <div class="mt-1.5">
                <lark-badge variant="info">{{ user()?.roleName }}</lark-badge>
              </div>
            </div>
          </div>

          <div class="pt-4 border-t border-lark-border space-y-3 text-[13px]">
            <div class="flex items-center gap-2.5 text-lark-subtext">
              <lucide-icon [img]="UserIcon" class="w-4 h-4 text-lark-muted"></lucide-icon>
              <span>Mã nhân viên: <strong class="text-lark-text">{{ user()?.employeeCode || '—' }}</strong></span>
            </div>
            <div class="flex items-center gap-2.5 text-lark-subtext">
              <lucide-icon [img]="MailIcon" class="w-4 h-4 text-lark-muted"></lucide-icon>
              <span>Email: <strong class="text-lark-text">{{ user()?.email }}</strong></span>
            </div>
            <div class="flex items-center gap-2.5 text-lark-subtext">
              <lucide-icon [img]="ShieldIcon" class="w-4 h-4 text-lark-muted"></lucide-icon>
              <span>Phòng ban: <strong class="text-lark-text">{{ user()?.departmentName || '—' }}</strong></span>
            </div>
          </div>
        </div>
        }

        <!-- Change Password Form Card -->
        @if (activeTab() === 'security') {
        <div class="lg:col-span-12 bg-lark-surface border border-lark-border rounded-[8px] p-6 space-y-4">
          <div class="flex items-center gap-2 pb-3 border-b border-lark-border">
            <lucide-icon [img]="KeyIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
            <h3 class="text-[14px] font-semibold text-lark-text">Đổi mật khẩu đăng nhập</h3>
          </div>

          @if (pwdError()) {
            <div class="p-3 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12.5px]">{{ pwdError() }}</div>
          }

          <div class="space-y-3.5 text-[13px]">
            <div>
              <label class="block font-medium mb-1">Mật khẩu hiện tại *</label>
              <input type="password" [(ngModel)]="form.currentPassword" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Mật khẩu mới (tối thiểu 6 ký tự) *</label>
              <input type="password" [(ngModel)]="form.newPassword" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Xác nhận mật khẩu mới *</label>
              <input type="password" [(ngModel)]="form.confirmPassword" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="pt-2">
              <lark-button variant="primary" [loading]="saving()" (click)="submitPassword()">
                Cập nhật mật khẩu
              </lark-button>
            </div>
          </div>
        </div>
        }
      </div>
      }

      <!-- Face Registration Card -->
      @if (activeTab() === 'security' && user()?.employeeId) {
        <div id="face-registration" class="bg-lark-surface border border-lark-border rounded-[8px] p-6 space-y-4">
          <div class="flex items-center justify-between gap-2 pb-3 border-b border-lark-border">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="CameraIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
              <h3 class="text-[14px] font-semibold text-lark-text">Đăng ký khuôn mặt chấm công</h3>
            </div>
            @if (faceRegistered()) {
              <lark-badge variant="success">Đã đăng ký khuôn mặt</lark-badge>
            } @else {
              <lark-badge variant="warning">Chưa đăng ký</lark-badge>
            }
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div class="space-y-3 text-[13px]">
              <p class="text-lark-subtext">
                Hệ thống sẽ trích xuất đặc trưng khuôn mặt 128 chiều để đối chiếu khi bạn chấm công bằng máy ảnh.
                Khuôn mặt chỉ được chụp trực tiếp qua máy ảnh, không hỗ trợ tải ảnh lên.
              </p>
              @if (faceError()) {
                <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ faceError() }}</div>
              }
              <div class="flex flex-wrap items-center gap-2">
                @if (!cameraActive()) {
                  <lark-button variant="primary" (click)="startCamera()">
                    <lucide-icon [img]="CameraIcon" class="w-4 h-4"></lucide-icon>
                    Mở máy ảnh
                  </lark-button>
                } @else {
                  <lark-button variant="primary" [loading]="savingFace()" (click)="captureAndSaveFace()">
                    Chụp &amp; Lưu khuôn mặt
                  </lark-button>
                  <lark-button variant="secondary" (click)="stopCamera()">Tắt máy ảnh</lark-button>
                }
              </div>
            </div>

            <div class="flex justify-center">
              @if (cameraActive()) {
                <div class="relative w-[280px] h-[210px] rounded-[8px] overflow-hidden bg-black border border-lark-border">
                  <video #faceVideo autoplay muted playsinline class="w-full h-full object-cover"></video>
                  <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div class="w-32 h-40 rounded-full border-2 border-dashed border-white/80"></div>
                  </div>
                </div>
              } @else if (facePhotoUrl()) {
                <img [src]="facePhotoUrl()!" alt="Face" class="w-36 h-36 rounded-[8px] object-cover border border-lark-border" />
              } @else {
                <div class="w-[280px] h-[160px] rounded-[8px] border border-dashed border-lark-border bg-lark-canvas flex items-center justify-center text-[12px] text-lark-muted">
                  Chưa có ảnh khuôn mặt mẫu
                </div>
              }
            </div>
          </div>
        </div>
      }

      <!-- Self-service profile & documents -->
      @if (activeTab() !== 'security') {
      @if (selfProfile(); as p) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-6 space-y-4">
          <div class="flex items-center justify-between gap-2 pb-3 border-b border-lark-border">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="FileIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
              <h3 class="text-[14px] font-semibold text-lark-text">{{ activeTab() === 'info' ? 'Hồ sơ cá nhân' : activeTab() === 'documents' ? 'Tài liệu cá nhân' : 'Hợp đồng của tôi' }}</h3>
            </div>
            @if (activeTab() === 'info') {
              <lark-button variant="secondary" (click)="showChangeForm() ? closeChangeForm() : openChangeForm()">
                {{ showChangeForm() ? 'Đóng' : 'Cập nhật thông tin' }}
              </lark-button>
            }
          </div>
          @if (activeTab() === 'info') {
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
            <div><span class="text-lark-muted">Mã nhân viên:</span> <strong>{{ p.employeeCode }}</strong></div>
            <div><span class="text-lark-muted">Họ tên:</span> <strong>{{ p.fullName }}</strong></div>
            <div><span class="text-lark-muted">Email:</span> <strong>{{ p.email }}</strong></div>
            <div><span class="text-lark-muted">Điện thoại:</span> <strong>{{ p.phoneNumber || '—' }}</strong></div>
            <div><span class="text-lark-muted">Phòng ban:</span> <strong>{{ p.departmentName }}</strong></div>
            <div><span class="text-lark-muted">Chức danh:</span> <strong>{{ p.positionName }}</strong></div>
            <div><span class="text-lark-muted">CCCĐ/CMND:</span> <strong>{{ p.identityCardNumber || p.identityNumber || '—' }}</strong></div>
            <div><span class="text-lark-muted">Mã số thuế:</span> <strong>{{ p.taxCode || '—' }}</strong></div>
            <div><span class="text-lark-muted">Số BHXH:</span> <strong>{{ p.socialInsuranceNo || '—' }}</strong></div>
            <div><span class="text-lark-muted">Ngân hàng:</span> <strong>{{ p.bankName || '—' }} {{ p.bankAccountNo ? '· ' + p.bankAccountNo : '' }}</strong></div>
            <div class="md:col-span-2"><span class="text-lark-muted">Địa chỉ:</span> <strong>{{ p.address || '—' }}</strong></div>
          </div>

          @if (showChangeForm()) {
            <div class="pt-4 border-t border-lark-border space-y-3 text-[13px]">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-lark-muted">Hệ thống điền sẵn thông tin hiện tại và chỉ gửi các trường bạn thay đổi cho Nhân sự duyệt.</p>
                @if (changedProfileFieldLabels().length > 0) {
                  <span class="px-2.5 py-1 rounded-full bg-lark-light text-lark-primary text-[11.5px] font-medium">
                    Đang thay đổi {{ changedProfileFieldLabels().length }}: {{ changedProfileFieldLabels().join(', ') }}
                  </span>
                }
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div><label class="block font-medium mb-1">Số điện thoại</label><input [(ngModel)]="changeForm.phoneNumber" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Ngày sinh</label><input type="date" [(ngModel)]="changeForm.dateOfBirth" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Giới tính</label><select [(ngModel)]="changeForm.gender" class="w-full px-3 border border-lark-border bg-white"><option value="">—</option><option value="Male">Nam</option><option value="Female">Nữ</option><option value="Other">Khác</option></select></div>
                <div><label class="block font-medium mb-1">Địa chỉ</label><input [(ngModel)]="changeForm.address" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Số CCCD/CMND</label><input [(ngModel)]="changeForm.identityCardNumber" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Số định danh</label><input [(ngModel)]="changeForm.identityNumber" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Ngày cấp</label><input type="date" [(ngModel)]="changeForm.identityIssueDate" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Nơi cấp</label><input [(ngModel)]="changeForm.identityIssuePlace" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Mã số thuế</label><input [(ngModel)]="changeForm.taxCode" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Số BHXH</label><input [(ngModel)]="changeForm.socialInsuranceNo" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Tên ngân hàng</label><input [(ngModel)]="changeForm.bankName" class="w-full px-3 border border-lark-border" /></div>
                <div><label class="block font-medium mb-1">Số tài khoản</label><input [(ngModel)]="changeForm.bankAccountNo" class="w-full px-3 border border-lark-border" /></div>
                <div class="md:col-span-2 p-3.5 rounded-[8px] border border-lark-border space-y-3">
                  <div class="font-semibold text-lark-text">Liên hệ khẩn cấp</div>
                  <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div><label class="block font-medium mb-1">Họ tên</label><input [(ngModel)]="emergencyContact.name" placeholder="Nguyễn Văn A" class="w-full px-3 border border-lark-border" /></div>
                    <div><label class="block font-medium mb-1">Quan hệ</label><input [(ngModel)]="emergencyContact.relationship" placeholder="Vợ / Chồng / Cha / Mẹ..." class="w-full px-3 border border-lark-border" /></div>
                    <div><label class="block font-medium mb-1">Số điện thoại</label><input [(ngModel)]="emergencyContact.phone" placeholder="09xx xxx xxx" class="w-full px-3 border border-lark-border" /></div>
                  </div>
                </div>
                <div class="md:col-span-2 p-3.5 rounded-[8px] border border-lark-border space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <div class="font-semibold text-lark-text">Người phụ thuộc</div>
                    <button type="button" (click)="addDependent()" class="px-2.5 py-1 rounded-[6px] border border-lark-border text-[12px] font-medium text-lark-primary hover:bg-lark-light">
                      + Thêm người phụ thuộc
                    </button>
                  </div>
                  @if (dependents.length === 0) {
                    <div class="text-[12px] text-lark-muted">Chưa khai báo người phụ thuộc.</div>
                  }
                  @for (d of dependents; track $index) {
                    <div class="grid grid-cols-1 md:grid-cols-4 gap-2.5 items-end">
                      <div><label class="block text-[11.5px] font-medium mb-1">Họ tên</label><input [(ngModel)]="d.name" class="w-full px-2.5 border border-lark-border" /></div>
                      <div><label class="block text-[11.5px] font-medium mb-1">Quan hệ</label><input [(ngModel)]="d.relationship" class="w-full px-2.5 border border-lark-border" /></div>
                      <div><label class="block text-[11.5px] font-medium mb-1">Ngày sinh</label><input type="date" [(ngModel)]="d.dateOfBirth" class="w-full px-2.5 border border-lark-border" /></div>
                      <div class="flex items-end gap-2">
                        <div class="flex-1"><label class="block text-[11.5px] font-medium mb-1">Mã số thuế</label><input [(ngModel)]="d.taxCode" class="w-full px-2.5 border border-lark-border" /></div>
                        <button type="button" (click)="removeDependent($index)" class="h-[34px] px-2 text-lark-danger text-[12px]">Xóa</button>
                      </div>
                    </div>
                  }
                </div>
                <div class="md:col-span-2"><label class="block font-medium mb-1">Lý do / Ghi chú</label><textarea [(ngModel)]="changeForm.reason" rows="2" class="w-full p-2.5 border border-lark-border rounded-[6px]"></textarea></div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <lark-button variant="primary" [loading]="savingChange()" [disabled]="changedProfileFieldLabels().length === 0" (click)="submitChangeRequest()">Gửi Nhân sự duyệt</lark-button>
                <lark-button variant="secondary" (click)="closeChangeForm()">Hủy</lark-button>
              </div>
            </div>
          }
          }

          @if (activeTab() === 'documents') {
          <div class="space-y-4">
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
              <div>
                <label class="block font-medium mb-1">Loại tài liệu</label>
                <select [(ngModel)]="documentTypeValue" class="w-full h-[34px] px-2 text-[12px] border border-lark-border rounded-[6px] bg-white">
                  <option value="Identity">CCCD/CMND</option>
                  <option value="Insurance">BHXH</option>
                  <option value="Degree">Bằng cấp</option>
                  <option value="Contract">Hợp đồng</option>
                  <option value="Decision">Quyết định nhân sự</option>
                  <option value="Certificate">Chứng chỉ</option>
                  <option value="Medical">Giấy khám sức khỏe</option>
                  <option value="Other">Khác</option>
                </select>
              </div>
              <div>
                <label class="block font-medium mb-1">Ngày hết hạn (nếu có)</label>
                <input type="date" [(ngModel)]="documentExpiryDate" class="w-full h-[34px] px-2 text-[12px] border border-lark-border rounded-[6px]" />
              </div>
              <div class="rounded-[6px] bg-lark-canvas px-3 py-2 text-[12px] text-lark-subtext self-end">
                Tài liệu sau khi gửi sẽ ở trạng thái <strong class="text-lark-text">Chờ Nhân sự duyệt</strong> và có thể rút khi chưa được duyệt.
              </div>
            </div>

            <label
              class="block rounded-[8px] border-2 border-dashed px-4 py-6 text-center cursor-pointer transition-colors"
              [ngClass]="dragOver() ? 'border-lark-primary bg-lark-light' : 'border-lark-border bg-lark-canvas/40 hover:border-lark-primary/60'"
              [class.pointer-events-none]="uploadingDocument()"
              [class.opacity-60]="uploadingDocument()"
              (dragover)="onDocumentDragOver($event)"
              (dragleave)="onDocumentDragLeave($event)"
              (drop)="onDocumentDrop($event)"
            >
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" class="hidden" (change)="onDocumentSelected($event)" />
              <lucide-icon [img]="UploadIcon" class="w-6 h-6 mx-auto text-lark-primary"></lucide-icon>
              <div class="mt-2 text-[13px] font-medium text-lark-text">
                {{ uploadingDocument() ? 'Đang tải tài liệu lên...' : 'Kéo tệp vào đây hoặc bấm để chọn' }}
              </div>
              <div class="mt-1 text-[12px] text-lark-muted">Hỗ trợ PDF, JPG, PNG · tối đa 10 MB</div>
            </label>

            @if (documents().length === 0) {
              <div class="p-4 rounded-[8px] border border-dashed border-lark-border text-center text-[12.5px] text-lark-muted">
                Chưa có tài liệu nào. Hãy tải lên CCCD, bằng cấp hoặc quyết định nhân sự của bạn.
              </div>
            } @else {
              <div class="space-y-1.5">
                @for (doc of documents(); track doc.id) {
                  <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[6px] border border-lark-border text-[12.5px]">
                    <div class="min-w-0">
                      <div class="font-medium text-lark-text truncate">{{ doc.fileName }}</div>
                      <div class="text-lark-muted">
                        {{ doc.documentType | statusTranslate: 'DOC_TYPE' }} · Tải lên {{ doc.uploadedAt | date:'dd/MM/yyyy HH:mm' }}
                        @if (doc.expiryDate) { · HSD: {{ doc.expiryDate | vnDate }} }
                      </div>
                      @if (doc.reviewedByName) {
                        <div class="text-[11.5px] text-lark-subtext">Người duyệt: {{ doc.reviewedByName }}</div>
                      }
                      @if (doc.reviewNote) {
                        <div class="mt-1 text-[11.5px] text-lark-subtext">Ghi chú Nhân sự: {{ doc.reviewNote }}</div>
                      }
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      @if (doc.status === 'Approved' && isDocumentExpiringSoon(doc.expiryDate)) {
                        <lark-badge variant="warning">Sắp hết hạn</lark-badge>
                      }
                      <lark-badge [variant]="doc.status === 'Approved' ? 'success' : doc.status === 'Rejected' ? 'danger' : 'warning'">{{ doc.status === 'Approved' ? 'Đã duyệt' : doc.status === 'Rejected' ? 'Từ chối' : 'Chờ duyệt' }}</lark-badge>
                      @if (doc.status === 'Pending') {
                        <button type="button" class="text-lark-danger text-[12px] font-medium" (click)="withdrawDocument(doc)">Rút tài liệu</button>
                      }
                      <button type="button" class="text-lark-primary text-[12px] font-medium" (click)="downloadDocument(doc.id, doc.fileName)">Tải xuống</button>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
          }

          @if (activeTab() === 'contracts') {
          <div class="space-y-2">
            <div class="text-[12.5px] text-lark-subtext">Các hợp đồng lao động đang được lưu trong hồ sơ của bạn. Bấm "Tải hợp đồng" để tải bản PDF.</div>
            @if (p.contracts.length === 0) {
              <div class="text-[12px] text-lark-muted">Chưa có hợp đồng.</div>
            } @else {
              @for (c of p.contracts; track c.id) {
                <div class="flex items-center justify-between gap-3 p-2.5 rounded-[6px] border border-lark-border text-[12.5px]">
                  <div>
                    <div class="font-medium text-lark-text">{{ c.contractNumber }} · {{ c.contractType | statusTranslate:'CONTRACT_TYPE' }}</div>
                    <div class="text-lark-muted">{{ c.startDate | vnDate }} – {{ (c.endDate || 'Không xác định') | vnDate }} · {{ c.status | statusTranslate:'CONTRACT_STATUS' }}</div>
                  </div>
                  @if (c.hasFile) {
                    <button type="button" class="text-lark-primary text-[12px] font-medium" (click)="downloadContract(c.id, c.contractNumber)">Tải hợp đồng</button>
                  }
                </div>
              }
            }
          </div>
          }
        </div>
      }
      }

    </div>
  `
})
export class ProfileComponent implements OnInit, OnDestroy {
  private readonly confirmService = inject(ConfirmService);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly coreHrService = inject(CoreHrService);
  private readonly faceService = inject(FaceVerificationService);
  private readonly toastService = inject(ToastService);
  private readonly selfService = inject(SelfServiceService);

  @ViewChild('faceVideo') faceVideoRef?: ElementRef<HTMLVideoElement>;

  readonly UserIcon = User;
  readonly MailIcon = Mail;
  readonly ShieldIcon = ShieldCheck;
  readonly KeyIcon = KeyRound;
  readonly CameraIcon = Camera;
  readonly AlertIcon = AlertTriangle;
  readonly FileIcon = FileText;
  readonly UploadIcon = Upload;
  readonly tabs = [
    { key: 'info' as const, label: 'Thông tin cá nhân' },
    { key: 'documents' as const, label: 'Tài liệu' },
    { key: 'contracts' as const, label: 'Hợp đồng' },
    { key: 'security' as const, label: 'Bảo mật & khuôn mặt' }
  ];
  readonly activeTab = signal<'info' | 'documents' | 'contracts' | 'security'>('info');

  readonly user = this.authService.currentUser;
  readonly saving = signal(false);
  readonly savingFace = signal(false);
  readonly cameraActive = signal(false);
  readonly faceRegistered = signal(false);
  readonly facePhotoUrl = signal<string | null>(null);
  readonly pwdError = signal<string | null>(null);
  readonly faceError = signal<string | null>(null);
  readonly selfProfile = signal<SelfProfileItem | null>(null);
  readonly documents = signal<EmployeeDocumentItem[]>([]);
  readonly showChangeForm = signal(false);
  readonly savingChange = signal(false);
  readonly uploadingDocument = signal(false);
  readonly dragOver = signal(false);
  documentTypeValue = 'Other';
  documentExpiryDate = '';
  changeForm = this.emptyChangeForm();
  private readonly profileFieldLabels: Record<string, string> = {
    phoneNumber: 'Số điện thoại',
    dateOfBirth: 'Ngày sinh',
    gender: 'Giới tính',
    address: 'Địa chỉ',
    identityCardNumber: 'Số CCCĐ/CMND',
    identityNumber: 'Số định danh',
    identityIssueDate: 'Ngày cấp',
    identityIssuePlace: 'Nơi cấp',
    taxCode: 'Mã số thuế',
    socialInsuranceNo: 'Số BHXH',
    bankName: 'Ngân hàng',
    bankAccountNo: 'Số tài khoản'
  };
  private readonly profileFieldKeys = Object.keys(this.profileFieldLabels);
  private emptyChangeForm() {
    return {
    phoneNumber: '', dateOfBirth: '', gender: '', address: '', identityCardNumber: '', identityNumber: '',
    identityIssueDate: '', identityIssuePlace: '', taxCode: '', socialInsuranceNo: '', bankName: '', bankAccountNo: '',
    reason: ''
    };
  }
  emergencyContact = { name: '', relationship: '', phone: '' };
  dependents: { name: string; relationship: string; dateOfBirth: string; taxCode: string }[] = [];
  private emergencyInitialJson = '';
  private dependentsInitialJson = '';
  private stream: MediaStream | null = null;

  form = { currentPassword: '', newPassword: '', confirmPassword: '' };

  readonly initials = computed(() => {
    const name = this.user()?.fullName?.trim() || 'U';
    const parts = name.split(/\s+/);
    return parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  });

  ngOnInit(): void {
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'info' || tab === 'documents' || tab === 'contracts' || tab === 'security') {
      this.activeTab.set(tab);
    }
    if (this.route.snapshot.fragment === 'face-registration') {
      this.activeTab.set('security');
    }
    if (this.user()?.mustChangePassword) {
      this.activeTab.set('security');
    }

    this.authService.fetchMe().subscribe((res) => {
      const empId = res.data?.employeeId;
      if (!empId) return;

      this.loadSelfService();

      this.coreHrService.getMyFaceStatus().subscribe({
        next: (faceRes) => {
          if (faceRes.success && faceRes.data) {
            this.faceRegistered.set(!!faceRes.data.hasRegisteredFace);
            this.facePhotoUrl.set(faceRes.data.facePhotoUrl ?? null);
          }
        }
      });

      if (this.route.snapshot.fragment === 'face-registration') {
        this.activeTab.set('security');
        setTimeout(() => document.getElementById('face-registration')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200);
      }
    });
  }

  private loadSelfService(): void {
    this.selfService.getMyProfile().subscribe({
      next: (res) => {
        if (!res.success) return;
        this.selfProfile.set(res.data);
        if (!this.showChangeForm()) this.resetChangeForm(res.data);
      },
      error: () => this.toastService.show('Lỗi', 'Không thể tải hồ sơ cá nhân.', 'danger')
    });
    this.loadDocuments();
  }

  private loadDocuments(): void {
    this.selfService.getMyDocuments().subscribe({
      next: (res) => { if (res.success) this.documents.set(res.data); },
      error: () => this.toastService.show('Lỗi', 'Không thể tải danh sách tài liệu.', 'danger')
    });
  }


  openChangeForm(): void {
    this.resetChangeForm(this.selfProfile());
    this.showChangeForm.set(true);
  }

  closeChangeForm(): void {
    this.showChangeForm.set(false);
    this.resetChangeForm(this.selfProfile());
  }

  private resetChangeForm(profile: SelfProfileItem | null): void {
    this.changeForm = {
      phoneNumber: profile?.phoneNumber ?? '',
      dateOfBirth: profile?.dateOfBirth ?? '',
      gender: profile?.gender ?? '',
      address: profile?.address ?? '',
      identityCardNumber: profile?.identityCardNumber ?? '',
      identityNumber: profile?.identityNumber ?? '',
      identityIssueDate: profile?.identityIssueDate ?? '',
      identityIssuePlace: profile?.identityIssuePlace ?? '',
      taxCode: profile?.taxCode ?? '',
      socialInsuranceNo: profile?.socialInsuranceNo ?? '',
      bankName: profile?.bankName ?? '',
      bankAccountNo: profile?.bankAccountNo ?? '',
      reason: ''
    };
    this.emergencyContact = this.parseEmergencyContact(profile?.emergencyContactJson);
    this.dependents = this.parseDependents(profile?.dependentsJson);
    this.emergencyInitialJson = this.serializeEmergencyContact();
    this.dependentsInitialJson = this.serializeDependents();
  }

  changedProfileFieldLabels(): string[] {
    const profile = this.selfProfile();
    if (!profile) return [];
    const form = this.changeForm as unknown as Record<string, string>;
    const labels = this.profileFieldKeys
      .filter((key) => (form[key] ?? '').trim() !== ((profile as unknown as Record<string, string | null | undefined>)[key] ?? '').trim())
      .map((key) => this.profileFieldLabels[key]);
    if (this.serializeEmergencyContact() !== this.emergencyInitialJson) labels.push('Liên hệ khẩn cấp');
    if (this.serializeDependents() !== this.dependentsInitialJson) labels.push('Người phụ thuộc');
    return labels;
  }

  submitChangeRequest(): void {
    const profile = this.selfProfile();
    if (!profile) return;
    const form = this.changeForm as unknown as Record<string, string>;
    const payload: Record<string, string | null> = {};
    for (const key of this.profileFieldKeys) {
      const oldValue = ((profile as unknown as Record<string, string | null | undefined>)[key] ?? '').trim();
      const newValue = (form[key] ?? '').trim();
      if (newValue !== oldValue) payload[key] = newValue || null;
    }
    const emergencyJson = this.serializeEmergencyContact();
    if (emergencyJson !== this.emergencyInitialJson) payload['emergencyContactJson'] = emergencyJson;
    const dependentsJson = this.serializeDependents();
    if (dependentsJson !== this.dependentsInitialJson) payload['dependentsJson'] = dependentsJson;
    if (Object.keys(payload).length === 0) {
      this.toastService.show('Chưa có thay đổi', 'Chỉnh sửa ít nhất một thông tin trước khi gửi Nhân sự.', 'warning');
      return;
    }
    payload['reason'] = this.changeForm.reason.trim() || null;
    this.savingChange.set(true);
    this.selfService.createProfileChangeRequest(payload as ProfileChangePayload).subscribe({
      next: (res) => {
        this.savingChange.set(false);
        if (res.success) {
          this.showChangeForm.set(false);
          this.resetChangeForm(this.selfProfile());
          this.toastService.show('Đã gửi Nhân sự', res.message, 'success');
        }
      },
      error: (err) => {
        this.savingChange.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể gửi yêu cầu cập nhật.', 'danger');
      }
    });
  }

  addDependent(): void {
    this.dependents = [...this.dependents, { name: '', relationship: '', dateOfBirth: '', taxCode: '' }];
  }

  removeDependent(index: number): void {
    this.dependents = this.dependents.filter((_, i) => i !== index);
  }

  private parseEmergencyContact(raw?: string | null): { name: string; relationship: string; phone: string } {
    if (!raw) return { name: '', relationship: '', phone: '' };
    try {
      const value = JSON.parse(raw);
      const object = Array.isArray(value) ? value[0] : value;
      if (object && typeof object === 'object') {
        return {
          name: String(object.name ?? object.contactName ?? ''),
          relationship: String(object.relationship ?? object.relation ?? ''),
          phone: String(object.phone ?? object.contactPhone ?? '')
        };
      }
    } catch { /* ignore legacy malformed JSON */ }
    return { name: '', relationship: '', phone: '' };
  }

  private parseDependents(raw?: string | null): { name: string; relationship: string; dateOfBirth: string; taxCode: string }[] {
    if (!raw) return [];
    try {
      const value = JSON.parse(raw);
      if (!Array.isArray(value)) return [];
      return value
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          name: String(item.name ?? ''),
          relationship: String(item.relationship ?? ''),
          dateOfBirth: String(item.dateOfBirth ?? ''),
          taxCode: String(item.taxCode ?? '')
        }));
    } catch {
      return [];
    }
  }

  private serializeEmergencyContact(): string {
    return JSON.stringify({
      name: this.emergencyContact.name.trim(),
      relationship: this.emergencyContact.relationship.trim(),
      phone: this.emergencyContact.phone.trim()
    });
  }

  private serializeDependents(): string {
    return JSON.stringify(this.dependents
      .filter((d) => d.name.trim() || d.relationship.trim() || d.dateOfBirth || d.taxCode.trim())
      .map((d) => ({
        name: d.name.trim(),
        relationship: d.relationship.trim(),
        dateOfBirth: d.dateOfBirth || null,
        taxCode: d.taxCode.trim() || null
      })));
  }

  onDocumentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.uploadDocumentFile(file);
    input.value = '';
  }

  onDocumentDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.uploadingDocument()) this.dragOver.set(true);
  }

  onDocumentDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
  }

  onDocumentDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    if (this.uploadingDocument()) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) this.uploadDocumentFile(file);
  }

  private uploadDocumentFile(file: File): void {
    this.uploadingDocument.set(true);
    this.selfService.uploadDocument(file, this.documentTypeValue, this.documentExpiryDate || null).subscribe({
      next: (res) => {
        this.uploadingDocument.set(false);
        if (res.success) {
          this.toastService.show('Đã tải lên', res.message, 'success');
          this.documentExpiryDate = '';
          this.loadDocuments();
        }
      },
      error: (err) => {
        this.uploadingDocument.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải tài liệu.', 'danger');
      }
    });
  }

  downloadDocument(id: number, fileName: string): void {
    this.selfService.downloadDocument(id).subscribe({
      next: (blob) => this.saveBlob(blob, fileName),
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải tài liệu.', 'danger')
    });
  }

  isDocumentExpiringSoon(expiryDate?: string | null): boolean {
    if (!expiryDate) return false;
    const expiry = new Date(expiryDate);
    if (Number.isNaN(expiry.getTime())) return false;
    const days = (expiry.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    return days >= 0 && days <= 30;
  }

  async withdrawDocument(doc: EmployeeDocumentItem): Promise<void> {
    const ok = await this.confirmService.ask({
      title: 'Rút tài liệu?',
      message: `Tài liệu "${doc.fileName}" sẽ được rút khỏi danh sách chờ duyệt.`,
      confirmLabel: 'Rút tài liệu',
      danger: true
    });
    if (!ok) return;
    this.selfService.withdrawDocument(doc.id).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã rút tài liệu', res.message, 'success');
          this.loadDocuments();
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể rút tài liệu.', 'danger')
    });
  }


  downloadContract(id: number, fileName: string): void {
    this.selfService.downloadContract(id).subscribe({
      next: (blob) => this.saveBlob(blob, `${fileName}.pdf`),
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải hợp đồng.', 'danger')
    });
  }

  private saveBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  async startCamera(): Promise<void> {
    this.faceError.set(null);
    this.cameraActive.set(true);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 480, height: 360 } });
      setTimeout(() => {
        if (this.faceVideoRef?.nativeElement && this.stream) {
          this.faceVideoRef.nativeElement.srcObject = this.stream;
        }
      });
    } catch {
      this.cameraActive.set(false);
      this.faceError.set('Không thể truy cập máy ảnh. Vui lòng cấp quyền máy ảnh cho trình duyệt.');
    }
  }

  stopCamera(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.cameraActive.set(false);
  }

  async captureAndSaveFace(): Promise<void> {
    const empId = this.user()?.employeeId;
    const video = this.faceVideoRef?.nativeElement;
    if (!empId || !video) return;

    this.savingFace.set(true);
    this.faceError.set(null);
    try {
      const result = await this.faceService.extractFromVideo(video);
      this.coreHrService.registerFace(empId, result.photoBase64, result.descriptor).subscribe({
        next: (res) => {
          this.savingFace.set(false);
          if (res.success) {
            this.faceRegistered.set(true);
            this.facePhotoUrl.set(res.data.facePhotoUrl ?? result.photoBase64);
            this.stopCamera();
            this.toastService.show('Thành công', res.message, 'success');
          }
        },
        error: (err) => {
          this.savingFace.set(false);
          this.faceError.set(err?.error?.message || 'Không thể lưu khuôn mặt.');
        }
      });
    } catch (e: unknown) {
      this.savingFace.set(false);
      this.faceError.set(e instanceof Error ? e.message : 'Không thể nhận diện khuôn mặt.');
    }
  }

  submitPassword(): void {
    this.saving.set(true);
    this.pwdError.set(null);

    this.authService.changePassword(this.form).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (res.success) {
          this.form = { currentPassword: '', newPassword: '', confirmPassword: '' };
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => {
        this.saving.set(false);
        this.pwdError.set(err?.error?.message || 'Không thể đổi mật khẩu.');
      }
    });
  }
}
