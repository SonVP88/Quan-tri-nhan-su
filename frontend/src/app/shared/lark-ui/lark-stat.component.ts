import { Component, Input } from '@angular/core';

const TONES = {
  default: 'text-lark-text',
  primary: 'text-lark-primary',
  success: 'text-lark-success',
  warning: 'text-lark-warning',
  danger: 'text-lark-danger',
  purple: 'text-purple-600'
};

/** Thẻ số liệu dùng chung. Số 0 luôn để màu chữ thường để không gây báo động nhầm. */
@Component({
  selector: 'lark-stat',
  standalone: true,
  host: { class: 'block min-w-0' },
  template: `
    <div
      class="h-full bg-lark-surface border border-lark-border rounded-[8px] px-4 py-3 transition-colors"
      [class.hover:border-lark-primary]="clickable"
      [title]="tip"
    >
      <div class="text-[13px] text-lark-subtext truncate">{{ label }}</div>
      <div class="mt-1 text-[18px] max-[340px]:text-[15px] sm:text-[22px] font-semibold leading-tight tabular-nums" [class]="toneClass">
        {{ value }}@if (unit) {<span class="ml-1 text-[13px] font-normal text-lark-subtext">{{ unit }}</span>}
      </div>
      @if (note) {
        <div class="mt-1 text-[12px]" [class]="clickable ? 'text-lark-primary' : 'text-lark-muted'">{{ note }}</div>
      }
    </div>
  `
})
export class LarkStatComponent {
  @Input({ required: true }) label = '';
  @Input({ required: true }) value: string | number | null = 0;
  @Input() unit = '';
  @Input() note = '';
  @Input() tip = '';
  @Input() tone: keyof typeof TONES = 'default';
  @Input() clickable = false;

  get toneClass(): string {
    const zero = /^[+-]?0([.,]0+)?\s*[%₫]?$/.test(String(this.value ?? 0).trim());
    return TONES[zero ? 'default' : this.tone];
  }
}
