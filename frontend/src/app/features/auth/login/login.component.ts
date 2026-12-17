import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { CheckCircle2, Eye, EyeOff, LucideAngularModule, Moon, Sun } from 'lucide-angular';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { ThemeService } from '../../../core/services/theme.service';
import { LarkButtonComponent } from '../../../shared/lark-ui/lark-button.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, TranslateModule, LucideAngularModule, LarkButtonComponent],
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
            <div class="text-xs text-white/75">{{ 'AUTH.BRAND_SUBTITLE' | translate }}</div>
          </div>
        </div>

        <div class="relative z-10 space-y-6 max-w-md">
          <h1 class="text-3xl font-bold leading-snug">
            {{ 'AUTH.HERO_TITLE' | translate }}
          </h1>
          <p class="text-sm text-white/85 leading-relaxed">
            {{ 'AUTH.HERO_DESC' | translate }}
          </p>

          <ul class="space-y-3 text-sm pt-2">
            <li class="flex items-center gap-2.5">
              <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-white shrink-0"></lucide-icon>
              <span>{{ 'AUTH.FEATURE_1' | translate }}</span>
            </li>
            <li class="flex items-center gap-2.5">
              <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-white shrink-0"></lucide-icon>
              <span>{{ 'AUTH.FEATURE_2' | translate }}</span>
            </li>
            <li class="flex items-center gap-2.5">
              <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-white shrink-0"></lucide-icon>
              <span>{{ 'AUTH.FEATURE_3' | translate }}</span>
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
      <div class="relative flex-1 flex items-center justify-center p-6">
        <!-- Theme Toggle + VI | EN Switcher -->
        <div class="absolute top-5 right-6 flex items-center gap-2">
          <button
            type="button"
            data-testid="theme-toggle-login"
            (click)="themeService.toggleTheme()"
            class="w-8 h-8 rounded-[6px] border border-lark-border bg-lark-surface hover:bg-lark-rowHover text-lark-subtext hover:text-lark-text inline-flex items-center justify-center shadow-xs transition-colors"
            [title]="themeService.isDark() ? 'Chế độ sáng' : 'Chế độ tối'"
          >
            <lucide-icon [img]="themeService.isDark() ? SunIcon : MoonIcon" class="w-4 h-4" [class.text-amber-400]="themeService.isDark()"></lucide-icon>
          </button>
          <div class="inline-flex items-center rounded-[6px] border border-lark-border bg-white p-0.5 text-[12px] font-medium shadow-xs">
          <button
            type="button"
            (click)="langService.setLanguage('vi', false)"
            [class]="langService.currentLang() === 'vi' ? 'bg-lark-primary text-white' : 'text-lark-subtext hover:text-lark-text'"
            class="px-2.5 py-1 rounded-[4px] transition-colors"
          >
            VI
          </button>
          <button
            type="button"
            (click)="langService.setLanguage('en', false)"
            [class]="langService.currentLang() === 'en' ? 'bg-lark-primary text-white' : 'text-lark-subtext hover:text-lark-text'"
            class="px-2.5 py-1 rounded-[4px] transition-colors"
          >
            EN
          </button>
          </div>
        </div>

        <div class="w-full max-w-[420px] bg-lark-surface border border-lark-border rounded-[8px] shadow-sm p-8">
          <div class="flex items-center gap-2.5 mb-6 lg:hidden">
            <div class="w-9 h-9 rounded-[6px] bg-lark-primary text-white flex items-center justify-center font-bold text-sm">
              QT
            </div>
            <span class="font-semibold text-base text-lark-text">QTNSHRM</span>
          </div>

          <h2 class="text-lg font-semibold text-lark-text">{{ 'AUTH.LOGIN_TITLE' | translate }}</h2>
          <p class="text-[13px] text-lark-subtext mt-1 mb-6">
            {{ 'AUTH.LOGIN_SUBTITLE' | translate }}
          </p>

          @if (errorMessage()) {
            <div class="mb-4 px-3.5 py-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12.5px]">
              {{ errorMessage() }}
            </div>
          }

          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-4">
            <div>
              <label class="block text-[13px] font-medium text-lark-text mb-1.5">{{ 'AUTH.WORK_EMAIL' | translate }}</label>
              <input
                type="email"
                formControlName="email"
                placeholder="name@company.vn"
                class="w-full h-[36px] px-3 text-[14px] bg-white border border-lark-border rounded-[6px] focus:outline-none focus:border-lark-primary transition-colors"
              />
            </div>

            <div>
              <label class="block text-[13px] font-medium text-lark-text mb-1.5">{{ 'AUTH.PASSWORD' | translate }}</label>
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
                {{ 'AUTH.REMEMBER_ME' | translate }}
              </label>
            </div>

            <lark-button
              type="submit"
              variant="primary"
              [fullWidth]="true"
              [loading]="loading()"
              [disabled]="form.invalid"
            >
              {{ (loading() ? 'AUTH.LOGGING_IN' : 'AUTH.LOGIN_BTN') | translate }}
            </lark-button>
          </form>

          <!-- Quick Demo Accounts -->
          <div class="mt-6 pt-5 border-t border-lark-border">
            <div class="text-[11.5px] font-medium text-lark-muted mb-2.5">{{ 'AUTH.DEMO_ACCOUNTS' | translate }}</div>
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
  readonly langService = inject(LanguageService);
  readonly themeService = inject(ThemeService);

  readonly CheckIcon = CheckCircle2;
  readonly EyeIcon = Eye;
  readonly EyeOffIcon = EyeOff;
  readonly SunIcon = Sun;
  readonly MoonIcon = Moon;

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
