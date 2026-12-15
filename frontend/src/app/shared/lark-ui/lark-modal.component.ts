import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';

@Component({
  selector: 'lark-modal',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    @if (open) {
      <div class="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-50 flex items-center justify-center p-4" (click)="closed.emit()">
        <div
          class="bg-lark-surface border border-lark-border rounded-[8px] shadow-sm w-full overflow-hidden"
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
export class LarkModalComponent {
  readonly XIcon = X;
  @Input() open = false;
  @Input() title = '';
  @Input() maxWidth = '520px';
  @Output() closed = new EventEmitter<void>();
}

