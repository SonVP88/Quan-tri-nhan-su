import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

@Component({
  selector: 'lark-button',
  standalone: true,
  host: { class: 'shrink-0' },
  imports: [CommonModule],
  template: `
    <button
      [type]="type"
      [disabled]="disabled || loading"
      class="inline-flex items-center justify-center whitespace-nowrap gap-1.5 h-[36px] px-3.5 rounded-[6px] text-[14px] font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      [ngClass]="variantClasses"
      [class.w-full]="fullWidth"
    >
      @if (loading) {
        <span class="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin"></span>
      }
      <ng-content></ng-content>
    </button>
  `
})
export class LarkButtonComponent {
  @Input() variant: 'primary' | 'secondary' | 'danger' | 'ghost' = 'primary';
  @Input() type: 'button' | 'submit' | 'reset' = 'button';
  @Input() disabled = false;
  @Input() loading = false;
  @Input() fullWidth = false;

  get variantClasses(): string {
    switch (this.variant) {
      case 'secondary':
        return 'bg-lark-surface border border-lark-border text-lark-text hover:bg-lark-rowHover';
      case 'danger':
        return 'bg-lark-danger text-white hover:opacity-90';
      case 'ghost':
        return 'bg-transparent text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text';
      default:
        return 'bg-lark-primary text-white hover:bg-lark-hover';
    }
  }
}

