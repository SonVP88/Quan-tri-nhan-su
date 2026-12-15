import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlertTriangle, Camera, KeyRound, LucideAngularModule, Mail, ShieldCheck, Upload, User } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { FaceVerificationService } from '../../core/services/face-verification.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent } from '../../shared/lark-ui';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkBadgeComponent],
  template: `
    <div class="max-w-4xl mx-auto space-y-5">
      <div>
        <h1 class="text-[18px] font-semibold text-lark-text">Hồ sơ cá nhân &amp; Bảo mật</h1>
        <p class="text-[13px] text-lark-subtext mt-0.5">
          Xem thông tin tài khoản đang đăng nhập và cập nhật mật khẩu bảo mật
        </p>
      </div>

      @if (user()?.mustChangePassword) {
        <div class="p-3.5 rounded-[8px] bg-lark-warningBg border border-lark-warning/40 text-lark-warning text-[13px] font-medium flex items-center gap-2">
          <lucide-icon [img]="AlertIcon" class="w-4 h-4 shrink-0"></lucide-icon>
          Bạn đang sử dụng mật khẩu tạm thời. Vui lòng đổi mật khẩu mới để tiếp tục sử dụng đầy đủ hệ thống.
        </div>
      }

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- Profile Summary Card -->
        <div class="lg:col-span-5 bg-lark-surface border border-lark-border rounded-[8px] p-6 space-y-5">
          <div class="flex items-center gap-4">
            <div class="w-16 h-16 rounded-full bg-lark-primary text-white font-bold text-[20px] flex items-center justify-center shrink-0">
              {{ initials() }}
            </div>
            <div class="min-w-0">
              <h2 class="text-[16px] font-semibold text-lark-text truncate">{{ user()?.fullName }}</h2>
              <p class="text-[12.5px] text-lark-subtext truncate">{{ user()?.positionName || user()?.roleName }}</p>
              <div class="mt-1.5">
                <lark-badge variant="info">{{ user()?.role }}</lark-badge>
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

        <!-- Change Password Form Card -->
        <div class="lg:col-span-7 bg-lark-surface border border-lark-border rounded-[8px] p-6 space-y-4">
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
      </div>

      <!-- Face Registration Card -->
      @if (user()?.employeeId) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-6 space-y-4">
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
                Hệ thống sẽ trích xuất đặc trưng khuôn mặt 128 chiều để đối chiếu khi bạn chấm công bằng camera.
              </p>
              @if (faceError()) {
                <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ faceError() }}</div>
              }
              <div class="flex flex-wrap items-center gap-2">
                @if (!cameraActive()) {
                  <lark-button variant="primary" (click)="startCamera()">
                    <lucide-icon [img]="CameraIcon" class="w-4 h-4"></lucide-icon>
                    Mở Webcam
                  </lark-button>
                } @else {
                  <lark-button variant="primary" [loading]="savingFace()" (click)="captureAndSaveFace()">
                    Chụp &amp; Lưu khuôn mặt
                  </lark-button>
                  <lark-button variant="secondary" (click)="stopCamera()">Tắt camera</lark-button>
                }
                <label class="h-[36px] px-3 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer">
                  <lucide-icon [img]="UploadIcon" class="w-4 h-4"></lucide-icon>
                  Tải ảnh chân dung
                  <input type="file" accept=".jpg,.jpeg,.png" class="hidden" (change)="onFaceFileSelected($event)" />
                </label>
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
    </div>
  `
})
export class ProfileComponent implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly coreHrService = inject(CoreHrService);
  private readonly faceService = inject(FaceVerificationService);
  private readonly toastService = inject(ToastService);

  @ViewChild('faceVideo') faceVideoRef?: ElementRef<HTMLVideoElement>;

  readonly UserIcon = User;
  readonly MailIcon = Mail;
  readonly ShieldIcon = ShieldCheck;
  readonly KeyIcon = KeyRound;
  readonly CameraIcon = Camera;
  readonly UploadIcon = Upload;
  readonly AlertIcon = AlertTriangle;

  readonly user = this.authService.currentUser;
  readonly saving = signal(false);
  readonly savingFace = signal(false);
  readonly cameraActive = signal(false);
  readonly faceRegistered = signal(false);
  readonly facePhotoUrl = signal<string | null>(null);
  readonly pwdError = signal<string | null>(null);
  readonly faceError = signal<string | null>(null);
  private stream: MediaStream | null = null;

  form = { currentPassword: '', newPassword: '', confirmPassword: '' };

  readonly initials = computed(() => {
    const name = this.user()?.fullName?.trim() || 'U';
    const parts = name.split(/\s+/);
    return parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  });

  ngOnInit(): void {
    this.authService.fetchMe().subscribe((res) => {
      const empId = res.data?.employeeId;
      if (empId) {
        this.coreHrService.getEmployee360(empId).subscribe({
          next: (empRes) => {
            if (empRes.success && empRes.data) {
              this.faceRegistered.set(!!empRes.data.hasRegisteredFace);
              this.facePhotoUrl.set(empRes.data.facePhotoUrl ?? null);
            }
          },
          error: () => { /* ignore if Employee role doesn't have employees.view */ }
        });
      }
    });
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
      this.faceError.set('Không thể truy cập Webcam. Vui lòng cấp quyền camera cho trình duyệt.');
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

  onFaceFileSelected(e: Event): void {
    const empId = this.user()?.employeeId;
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!empId || !file) return;

    this.savingFace.set(true);
    this.faceError.set(null);
    const img = new Image();
    img.onload = async () => {
      try {
        const result = await this.faceService.extractFromImage(img);
        this.coreHrService.registerFace(empId, result.photoBase64, result.descriptor).subscribe({
          next: (res) => {
            this.savingFace.set(false);
            if (res.success) {
              this.faceRegistered.set(true);
              this.facePhotoUrl.set(res.data.facePhotoUrl ?? result.photoBase64);
              this.toastService.show('Thành công', res.message, 'success');
            }
          },
          error: (err) => {
            this.savingFace.set(false);
            this.faceError.set(err?.error?.message || 'Không thể lưu khuôn mặt.');
          }
        });
      } catch (err: unknown) {
        this.savingFace.set(false);
        this.faceError.set(err instanceof Error ? err.message : 'Ảnh không hợp lệ.');
      }
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
    input.value = '';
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

