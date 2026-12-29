import { Component, Input, signal } from '@angular/core';
import { LucideAngularModule, SlidersHorizontal } from 'lucide-angular';

/** Bộ lọc phụ: màn rộng hiện thẳng trên thanh công cụ, điện thoại gom vào nút "Bộ lọc". */
@Component({
  selector: 'lark-filters',
  standalone: true,
  imports: [LucideAngularModule],
  host: { class: 'contents' },
  template: `
    <button
      type="button"
      (click)="open.set(!open())"
      [attr.aria-expanded]="open()"
      class="sm:hidden h-[36px] px-3 rounded-[6px] border bg-lark-surface text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0"
      [class]="open() || count ? 'border-lark-primary text-lark-primary' : 'border-lark-border text-lark-text'"
    >
      <lucide-icon [img]="FilterIcon" class="w-4 h-4"></lucide-icon>
      Bộ lọc{{ count ? ' (' + count + ')' : '' }}
    </button>
    <div class="sm:contents" [class]="open() ? 'order-last w-full flex flex-wrap items-center gap-2 [&>select]:flex-1 [&>select]:min-w-[130px]' : 'hidden'">
      <ng-content></ng-content>
    </div>
  `
})
export class LarkFiltersComponent {
  /** Số bộ lọc đang bật, để người dùng biết danh sách đang bị lọc khi khung lọc đóng. */
  @Input() count = 0;
  readonly open = signal(false);
  readonly FilterIcon = SlidersHorizontal;
}
