import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, OnDestroy, Output } from '@angular/core';
import { AlertTriangle, LucideAngularModule } from 'lucide-angular';
import { isTopOverlay, trackOverlay } from '../../utils/overlay-stack';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    @if (open) {
      <div class="fixed inset-0 bg-black/45 z-[60] flex items-center justify-center p-4" (click)="cancelled.emit()">
        <div role="dialog" aria-modal="true" [attr.aria-label]="title" class="bg-lark-surface border border-lark-border rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4" (click)="$event.stopPropagation()">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" [ngClass]="danger ? 'bg-lark-danger/10 text-lark-danger' : 'bg-lark-warning/10 text-lark-warning'">
              <lucide-icon [img]="AlertIcon" class="w-5 h-5"></lucide-icon>
            </div>
            <div>
              <h3 class="text-[14px] font-semibold text-lark-text">{{ title }}</h3>
              <p class="text-[12px] text-lark-subtext mt-1 leading-relaxed">{{ message }}</p>
            </div>
          </div>

          <div class="pt-2 flex justify-end gap-2.5">
            <button
              type="button"
              (click)="cancelled.emit()"
              class="px-4 py-2 rounded-lg border border-lark-border text-[12px] font-medium text-lark-text hover:bg-lark-canvas"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              (click)="confirmed.emit()"
              class="px-4 py-2 rounded-lg text-white text-[12px] font-semibold"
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
export class ConfirmModalComponent implements OnDestroy {
  readonly AlertIcon = AlertTriangle;
  open = false;
  @Input('open') set openInput(value: boolean) {
    this.open = value;
    trackOverlay(this, value);
  }
  @Input() title = 'Xác nhận thao tác';
  @Input() message = 'Bạn có chắc chắn muốn thực hiện thao tác này?';
  @Input() confirmLabel = 'Xác nhận';
  @Input() danger = false;
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open && isTopOverlay(this)) this.cancelled.emit();
  }

  ngOnDestroy(): void {
    trackOverlay(this, false);
  }
}
