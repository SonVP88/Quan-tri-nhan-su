import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { AlertTriangle, LucideAngularModule } from 'lucide-angular';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    @if (open) {
      <div class="fixed inset-0 bg-black/45 z-[60] flex items-center justify-center p-4" (click)="cancelled.emit()">
        <div class="bg-lark-surface border border-lark-border rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4" (click)="$event.stopPropagation()">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" [ngClass]="danger ? 'bg-lark-danger/10 text-lark-danger' : 'bg-lark-warning/10 text-lark-warning'">
              <lucide-icon [img]="AlertIcon" class="w-5 h-5"></lucide-icon>
            </div>
            <div>
              <h3 class="text-sm font-semibold text-lark-text">{{ title }}</h3>
              <p class="text-xs text-lark-subtext mt-1 leading-relaxed">{{ message }}</p>
            </div>
          </div>

          <div class="pt-2 flex justify-end gap-2.5">
            <button
              type="button"
              (click)="cancelled.emit()"
              class="px-4 py-2 rounded-lg border border-lark-border text-xs font-medium text-lark-text hover:bg-lark-canvas"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              (click)="confirmed.emit()"
              class="px-4 py-2 rounded-lg text-white text-xs font-semibold"
              [ngClass]="danger ? 'bg-lark-danger hover:opacity-90' : 'bg-lark-primary hover:bg-lark-hover'"
            >
              {{ confirmLabel }}
            </button>
          </div>
        </div>
      </div>
    }
  `
})
export class ConfirmModalComponent {
  readonly AlertIcon = AlertTriangle;
  @Input() open = false;
  @Input() title = 'Xác nhận thao tác';
  @Input() message = 'Bạn có chắc chắn muốn thực hiện thao tác này?';
  @Input() confirmLabel = 'Xác nhận';
  @Input() danger = false;
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();
}

