import { Component, EventEmitter, HostListener, Input, OnDestroy, Output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';
import { isTopOverlay, trackOverlay } from '../utils/overlay-stack';

@Component({
  selector: 'lark-drawer',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    @if (open) {
      <div class="fixed inset-0 bg-black/30 backdrop-blur-[1px] z-50 flex justify-end" (click)="closed.emit()">
        <div
          role="dialog" aria-modal="true" [attr.aria-label]="title" class="bg-lark-surface h-full border-l border-lark-border shadow-sm flex flex-col w-full transition-transform duration-200"
          [style.max-width]="size"
          (click)="$event.stopPropagation()"
        >
          <div class="px-4 sm:px-6 py-2 sm:py-4 border-b border-lark-border flex items-center justify-between gap-3 shrink-0">
            <div>
              @if (subtitle) {
                <div class="text-[12px] text-lark-muted">{{ subtitle }}</div>
              }
              <h2 class="text-[16px] font-semibold text-lark-text">{{ title }}</h2>
            </div>
            <button
              type="button"
              (click)="closed.emit()"
              aria-label="Đóng"
              class="p-1.5 rounded-[6px] text-lark-muted hover:bg-lark-rowHover hover:text-lark-text transition-colors"
            >
              <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon>
            </button>
          </div>

          <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">
            <ng-content></ng-content>
          </div>

          <ng-content select="[drawer-footer]"></ng-content>
        </div>
      </div>
    }
  `
})
export class LarkDrawerComponent implements OnDestroy {
  readonly XIcon = X;
  open = false;
  @Input('open') set openInput(value: boolean) {
    this.open = value;
    trackOverlay(this, value);
  }
  @Input() title = '';
  @Input() subtitle = '';
  @Input() size: '520px' | '640px' | '720px' = '520px';
  @Output() closed = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open && isTopOverlay(this)) this.closed.emit();
  }

  ngOnDestroy(): void {
    trackOverlay(this, false);
  }
}
