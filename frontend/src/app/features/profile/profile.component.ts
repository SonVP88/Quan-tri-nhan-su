import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { KeyRound, LucideAngularModule, Mail, ShieldCheck, User } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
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
    </div>
  `
})
export class ProfileComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  readonly UserIcon = User;
  readonly MailIcon = Mail;
  readonly ShieldIcon = ShieldCheck;
  readonly KeyIcon = KeyRound;

  readonly user = this.authService.currentUser;
  readonly saving = signal(false);
  readonly pwdError = signal<string | null>(null);

  form = { currentPassword: '', newPassword: '', confirmPassword: '' };

  readonly initials = computed(() => {
    const name = this.user()?.fullName?.trim() || 'U';
    const parts = name.split(/\s+/);
    return parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  });

  ngOnInit(): void {
    this.authService.fetchMe().subscribe();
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

