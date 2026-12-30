import { Component, EventEmitter, Input, Output } from '@angular/core';
import { LucideAngularModule, LucideIconData } from 'lucide-angular';

export interface LarkTab<K extends string = string> {
  key: K;
  label: string;
  icon?: LucideIconData;
  count?: number;
  /** Số đếm nổi bật khi đang có việc cần xử lý. */
  countTone?: 'danger' | 'warning';
}

/**
 * Thẻ chuyển mục dùng chung.
 * main: chuyển giữa các phần của màn (gạch chân). filter: lọc danh sách ngay bên dưới (nền nhạt).
 */
@Component({
  selector: 'lark-tabs',
  standalone: true,
  imports: [LucideAngularModule],
  host: { class: 'block min-w-0' },
  template: `
    <nav
      [attr.aria-label]="label || null"
      class="flex overflow-x-auto overflow-y-hidden custom-scrollbar"
      [class]="kind !== 'main' ? 'gap-1' : stretch && tabs.length > 4 ? 'gap-x-3' : 'gap-x-6'"
      [class.justify-around]="stretch && tabs.length <= 4"
      [class.flex-wrap]="stretch && tabs.length > 4"
    >
      @for (tab of tabs; track tab.key) {
        <button
          type="button"
          (click)="activeChange.emit(tab.key)"
          [attr.aria-current]="active === tab.key ? 'true' : null"
          class="inline-flex items-center justify-center gap-2 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors"
          [class]="classOf(tab.key)"
        >
          @if (tab.icon) {
            <lucide-icon [img]="tab.icon" class="w-4 h-4"></lucide-icon>
          }
          {{ tab.label }}
          @if (tab.count !== undefined) {
            <span
              class="min-w-[18px] px-1.5 rounded-full text-[12px] leading-[18px] text-center tabular-nums"
              [class]="tab.countTone === 'danger' ? 'bg-lark-danger text-white' : tab.countTone === 'warning' ? 'bg-lark-warning text-white' : 'bg-lark-canvas text-lark-subtext'"
            >{{ tab.count }}</span>
          }
        </button>
      }
    </nav>
  `
})
export class LarkTabsComponent<K extends string> {
  @Input({ required: true }) tabs: readonly LarkTab<K>[] = [];
  @Input({ required: true }) active!: K;
  @Input() kind: 'main' | 'filter' = 'main';
  @Input() label = '';
  /** Trải đều trong khung hẹp; nhiều hơn 4 mục thì xuống dòng để không mục nào bị khuất. */
  @Input() stretch = false;
  @Output() activeChange = new EventEmitter<K>();

  classOf(key: K): string {
    const on = this.active === key;
    if (this.kind === 'main') {
      return 'h-[44px] border-b-2 ' + (on ? 'border-lark-primary text-lark-primary' : 'border-transparent text-lark-subtext hover:text-lark-text');
    }
    return 'h-[32px] px-3 rounded-[6px] ' + (on ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text');
  }
}
