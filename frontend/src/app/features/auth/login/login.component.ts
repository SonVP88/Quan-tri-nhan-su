import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CheckCircle2, Eye, EyeOff, LucideAngularModule } from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { LarkButtonComponent } from '../../../shared/lark-ui/lark-button.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule, LarkButtonComponent],
  template: `
    <div class="min-h-screen flex bg-lark-canvas">
      <!-- Left Split Panel (#3370FF) -->
      <div class="hidden lg:flex lg:w-[46%] bg-lark-primary text-white p-12 flex-col justify-between relative overflow-hidden">
        <div class="relative z-10 flex items-center gap-3">
          <div class="w-10 h-10 rounded-[8px] bg-white text-lark-primary flex items-center justify-center font-bold text-base">
            QT
          </div>
          <div>
            <div class="font-semibold text-base">QTNSHRM</div>
            <div class="text-xs text-white/75">Hệ thống Quản trị Nhân sự</div>
          </div>
        </div>

        <div class="relative z-10 space-y-6 max-w-md">
          <h1 class="text-3xl font-bold leading-snug">
            Nền tảng Quản trị Nhân sự Tinh gọn &amp; Thông minh
          </h1>
          <p class="text-sm text-white/85 leading-relaxed">
            Số hóa toàn bộ vòng đời nhân sự từ Hồ sơ 360°, Chấm công, Phê duyệt đa cấp đến Tính lương chuẩn quy định Việt Nam.
          </p>

          <ul class="space-y-3 text-sm pt-2">
            <li class="flex items-center gap-2.5">
              <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-white shrink-0"></lucide-icon>
              <span>Chấm công GPS / WFH &amp; Ma trận công trực quan</span>
            </li>
            <li class="flex items-center gap-2.5">
              <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-white shrink-0"></lucide-icon>
              <span>Luồng phê duyệt đa cấp &amp; Thông báo Real-time</span>
            </li>
            <li class="flex items-center gap-2.5">
              <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-white shrink-0"></lucide-icon>
              <span>Tính lương BHXH, Thuế TNCN 7 bậc &amp; Xuất PDF/Excel</span>
            </li>
          </ul>
        </div>

        <div class="relative z-10 text-xs text-white/70">
          © 2026 QTNSHRM · Enterprise HRM
        </div>

        <!-- Subtle geometric circles -->
        <div class="absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-white/10"></div>
        <div class="absolute -top-16 -right-16 w-56 h-56 rounded-full bg-white/5"></div>
      </div>

      <!-- Right Split Panel: Clean Login Card -->
      <div class="flex-1 flex items-center justify-center p-6">
        <div class="w-full max-w-[420px] bg-lark-surface border border-lark-border rounded-[8px] shadow-sm p-8">
          <div class="flex items-center gap-2.5 mb-6 lg:hidden">
            <div class="w-9 h-9 rounded-[6px] bg-lark-primary text-white flex items-center justify-center font-bold text-sm">
              QT
            </div>
            <span class="font-semibold text-base text-lark-text">QTNSHRM</span>
          </div>

          <h2 class="text-lg font-semibold text-lark-text">Đăng nhập vào không gian làm việc</h2>
          <p class="text-[13px] text-lark-subtext mt-1 mb-6">
            Nhập tài khoản email công ty để tiếp tục
          </p>

          @if (errorMessage()) {
            <div class="mb-4 px-3.5 py-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12.5px]">
              {{ errorMessage() }}
            </div>
          }

          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-4">
            <div>
              <label class="block text-[13px] font-medium text-lark-text mb-1.5">Email công việc</label>
              <input
                type="email"
                formControlName="email"
                placeholder="name@company.vn"
                class="w-full h-[36px] px-3 text-[14px] bg-white border border-lark-border rounded-[6px] focus:outline-none focus:border-lark-primary transition-colors"
              />
            </div>

            <div>
              <label class="block text-[13px] font-medium text-lark-text mb-1.5">Mật khẩu</label>
              <div class="relative">
                <input
                  [type]="showPassword() ? 'text' : 'password'"
                  formControlName="password"
                  placeholder="••••••••"
                  class="w-full h-[36px] pl-3 pr-10 text-[14px] bg-white border border-lark-border rounded-[6px] focus:outline-none focus:border-lark-primary transition-colors"
                />
                <button
                  type="button"
                  (click)="showPassword.set(!showPassword())"
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 text-lark-muted hover:text-lark-text"
                  tabindex="-1"
                >
                  <lucide-icon [img]="showPassword() ? EyeOffIcon : EyeIcon" class="w-4 h-4"></lucide-icon>
                </button>
              </div>
            </div>

            <div class="flex items-center justify-between text-[12.5px]">
              <label class="inline-flex items-center gap-2 text-lark-subtext cursor-pointer select-none">
                <input type="checkbox" formControlName="rememberMe" class="rounded border-lark-border text-lark-primary focus:ring-lark-primary" />
                Ghi nhớ đăng nhập
              </label>
            </div>

            <lark-button
              type="submit"
              variant="primary"
              [fullWidth]="true"
              [loading]="loading()"
              [disabled]="form.invalid"
            >
              {{ loading() ? 'Đang đăng nhập...' : 'Đăng nhập' }}
            </lark-button>
          </form>

          <!-- Quick Demo Accounts -->
          <div class="mt-6 pt-5 border-t border-lark-border">
            <div class="text-[11.5px] font-medium text-lark-muted mb-2.5">Tài khoản mẫu (Mật khẩu: Admin&#64;123):</div>
            <div class="flex flex-wrap gap-1.5">
              @for (acc of demoAccounts; track acc.email) {
                <button
                  type="button"
                  (click)="fillDemo(acc.email)"
                  class="px-2.5 py-1 rounded-[5px] text-[11.5px] font-medium bg-lark-canvas hover:bg-lark-light hover:text-lark-primary text-lark-subtext transition-colors"
                >
                  {{ acc.role }}
                </button>
              }
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly CheckIcon = CheckCircle2;
  readonly EyeIcon = Eye;
  readonly EyeOffIcon = EyeOff;

  readonly loading = signal(false);
  readonly showPassword = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly demoAccounts = [
    { role: 'SuperAdmin', email: 'tuan.nguyen@larkhrm.vn' },
    { role: 'HR', email: 'lan.pham@larkhrm.vn' },
    { role: 'C&B', email: 'linh.hoang@larkhrm.vn' },
    { role: 'Manager', email: 'anh.vu@larkhrm.vn' },
    { role: 'Employee', email: 'nam.dang@larkhrm.vn' }
  ];

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
    rememberMe: [true]
  });

  fillDemo(email: string): void {
    this.form.patchValue({ email, password: 'Admin@123' });
  }

  onSubmit(): void {
    if (this.form.invalid) return;
    this.loading.set(true);
    this.errorMessage.set(null);

    const { email, password } = this.form.getRawValue();
    this.authService.login({ email, password }).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) {
          if (res.data?.user?.mustChangePassword) {
            this.router.navigate(['/profile']);
          } else {
            this.router.navigate(['/dashboard']);
          }
        } else {
          this.errorMessage.set(res.message || 'Đăng nhập thất bại.');
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Không thể kết nối đến máy chủ API.');
      }
    });
  }
}
