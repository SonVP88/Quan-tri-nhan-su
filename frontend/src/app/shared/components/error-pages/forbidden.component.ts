import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, ShieldAlert } from 'lucide-angular';
import { LarkButtonComponent } from '../../lark-ui';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [CommonModule, RouterLink, LucideAngularModule, LarkButtonComponent],
  template: `
    <div class="min-h-screen bg-lark-canvas flex items-center justify-center p-6">
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-10 max-w-md w-full text-center space-y-4">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-lark-dangerBg text-lark-danger flex items-center justify-center">
          <lucide-icon [img]="ShieldAlertIcon" class="w-7 h-7"></lucide-icon>
        </div>
        <div class="text-[28px] font-bold text-lark-text">403</div>
        <h1 class="text-[16px] font-semibold text-lark-text">Không có quyền truy cập</h1>
        <p class="text-[13px] text-lark-subtext">
          Vai trò hiện tại của bạn không được cấp quyền truy cập trang này. Vui lòng liên hệ Quản trị viên hoặc HR.
        </p>
        <div class="pt-2">
          <a routerLink="/dashboard">
            <lark-button variant="primary">Quay về Trang chủ</lark-button>
          </a>
        </div>
      </div>
    </div>
  `
})
export class ForbiddenComponent {
  readonly ShieldAlertIcon = ShieldAlert;
}

