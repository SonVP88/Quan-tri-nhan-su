import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Inbox, LucideAngularModule } from 'lucide-angular';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <div class="py-12 px-6 text-center flex flex-col items-center justify-center">
      <div class="w-12 h-12 rounded-2xl bg-lark-canvas text-lark-muted flex items-center justify-center mb-3">
        <lucide-icon [img]="InboxIcon" class="w-6 h-6"></lucide-icon>
      </div>
      <div class="text-sm font-semibold text-lark-text">{{ title }}</div>
      <p class="text-xs text-lark-subtext mt-1 max-w-sm">{{ description }}</p>
      @if (actionLabel) {
        <button
          type="button"
          (click)="actionClick.emit()"
          class="mt-4 px-4 py-2 rounded-lg bg-lark-primary hover:bg-lark-hover text-white text-xs font-medium"
        >
          {{ actionLabel }}
        </button>
      }
    </div>
  `
})
export class EmptyStateComponent {
  readonly InboxIcon = Inbox;
  @Input() title = 'Chưa có dữ liệu';
  @Input() description = 'Hiện tại chưa có bản ghi nào phù hợp với điều kiện lọc.';
  @Input() actionLabel = '';
  @Output() actionClick = new EventEmitter<void>();
}

