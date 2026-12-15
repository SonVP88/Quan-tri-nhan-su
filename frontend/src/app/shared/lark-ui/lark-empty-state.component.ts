import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Inbox, LucideAngularModule } from 'lucide-angular';

@Component({
  selector: 'lark-empty-state',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <div class="py-12 px-6 text-center flex flex-col items-center justify-center">
      <div class="w-12 h-12 rounded-[8px] bg-lark-canvas border border-lark-border text-lark-muted flex items-center justify-center mb-3">
        <lucide-icon [img]="InboxIcon" class="w-6 h-6"></lucide-icon>
      </div>
      <div class="text-[14px] font-semibold text-lark-text">{{ title }}</div>
      <p class="text-[13px] text-lark-subtext mt-1 max-w-sm">{{ description }}</p>
      @if (actionLabel) {
        <button
          type="button"
          (click)="actionClick.emit()"
          class="mt-4 h-[36px] px-4 rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[13px] font-medium transition-colors"
        >
          {{ actionLabel }}
        </button>
      }
    </div>
  `
})
export class LarkEmptyStateComponent {
  readonly InboxIcon = Inbox;
  @Input() title = 'Chưa có dữ liệu';
  @Input() description = 'Hiện tại chưa có bản ghi nào phù hợp.';
  @Input() actionLabel = '';
  @Output() actionClick = new EventEmitter<void>();
}

