import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FileQuestion, LucideAngularModule } from 'lucide-angular';
import { LarkButtonComponent } from '../../lark-ui';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [CommonModule, RouterLink, LucideAngularModule, LarkButtonComponent],
  template: `
    <div class="min-h-screen bg-lark-canvas flex items-center justify-center p-6">
      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-10 max-w-md w-full text-center space-y-4">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-lark-infoBg text-lark-primary flex items-center justify-center">
          <lucide-icon [img]="FileQuestionIcon" class="w-7 h-7"></lucide-icon>
        </div>
        <div class="text-[28px] font-bold text-lark-text">404</div>
        <h1 class="text-[16px] font-semibold text-lark-text">Không tìm thấy trang</h1>
        <p class="text-[13px] text-lark-subtext">
          Đường dẫn bạn đang truy cập không tồn tại hoặc đã được di chuyển.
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
export class NotFoundComponent {
  readonly FileQuestionIcon = FileQuestion;
}

