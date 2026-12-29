import { Component, EventEmitter, HostListener, Input, OnDestroy, Output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';
import { isTopOverlay, trackOverlay } from '../utils/overlay-stack';

@Component({
  selector: 'lark-modal',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    @if (open) {
      <div class="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-50 flex items-center justify-center p-3 sm:p-4" (click)="closed.emit()">
        <div
          role="dialog" aria-modal="true" [attr.aria-label]="title" class="bg-lark-surface border border-lark-border rounded-[8px] shadow-sm w-full max-h-full flex flex-col overflow-hidden"
          [style.max-width]="maxWidth"
          (click)="$event.stopPropagation()"
        >
          <div class="px-4 sm:px-5 py-2 sm:py-3.5 border-b border-lark-border flex items-center justify-between gap-3 shrink-0">
            <h3 class="text-[16px] font-semibold text-lark-text">{{ title }}</h3>
            <button
              type="button"
              (click)="closed.emit()"
              aria-label="Đóng"
              class="p-1 rounded-[6px] text-lark-muted hover:bg-lark-rowHover hover:text-lark-text"
            >
              <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon>
            </button>
          </div>
          <div class="p-4 sm:p-5 min-h-0 sm:max-h-[78vh] overflow-y-auto overscroll-contain">
            <ng-content></ng-content>
          </div>
        </div>
      </div>
    }
  `
})
export class LarkModalComponent implements OnDestroy {
  readonly XIcon = X;
  open = false;
  @Input('open') set openInput(value: boolean) {
    this.open = value;
    trackOverlay(this, value);
  }
  @Input() title = '';
  @Input() maxWidth = '520px';
  @Output() closed = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open && isTopOverlay(this)) this.closed.emit();
  }

  ngOnDestroy(): void {
    trackOverlay(this, false);
  }
}
