import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';

@Component({
  selector: 'lark-drawer',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    @if (open) {
      <div class="fixed inset-0 bg-black/30 backdrop-blur-[1px] z-50 flex justify-end" (click)="closed.emit()">
        <div
          class="bg-lark-surface h-full border-l border-lark-border shadow-sm flex flex-col w-full transition-transform duration-200"
          [style.max-width]="size"
          (click)="$event.stopPropagation()"
        >
          <div class="px-6 py-4 border-b border-lark-border flex items-center justify-between shrink-0">
            <div>
              @if (subtitle) {
                <div class="text-[12px] text-lark-muted">{{ subtitle }}</div>
              }
              <h2 class="text-[15px] font-semibold text-lark-text">{{ title }}</h2>
            </div>
            <button
              type="button"
              (click)="closed.emit()"
              class="p-1.5 rounded-[6px] text-lark-muted hover:bg-lark-rowHover hover:text-lark-text transition-colors"
            >
              <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon>
            </button>
          </div>

          <div class="flex-1 overflow-y-auto p-6">
            <ng-content></ng-content>
          </div>

          <ng-content select="[drawer-footer]"></ng-content>
        </div>
      </div>
    }
  `
})
export class LarkDrawerComponent {
  readonly XIcon = X;
  @Input() open = false;
  @Input() title = '';
  @Input() subtitle = '';
  @Input() size: '520px' | '640px' | '720px' = '520px';
  @Output() closed = new EventEmitter<void>();
}

