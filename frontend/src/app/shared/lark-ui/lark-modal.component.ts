import { Component, EventEmitter, HostListener, Input, OnDestroy, Output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';
import { isTopOverlay, trackOverlay } from '../utils/overlay-stack';

@Component({
  selector: 'lark-modal',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    @if (open) {
      <div class="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-50 flex items-center justify-center p-4" (click)="closed.emit()">
        <div
          role="dialog" aria-modal="true" [attr.aria-label]="title" class="bg-lark-surface border border-lark-border rounded-[8px] shadow-sm w-full overflow-hidden"
          [style.max-width]="maxWidth"
          (click)="$event.stopPropagation()"
        >
          <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
            <h3 class="text-[15px] font-semibold text-lark-text">{{ title }}</h3>
            <button
              type="button"
              (click)="closed.emit()"
              class="p-1 rounded-[6px] text-lark-muted hover:bg-lark-rowHover hover:text-lark-text"
            >
              <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon>
            </button>
          </div>
          <div class="p-5 max-h-[78vh] overflow-y-auto">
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
