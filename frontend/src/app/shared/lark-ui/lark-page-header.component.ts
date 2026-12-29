import { Component, Input } from '@angular/core';

/** Đầu trang dùng chung: tên màn, một dòng mô tả và các nút việc chính ở bên phải. */
@Component({
  selector: 'lark-page-header',
  host: { class: 'block' },
  standalone: true,
  template: `
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-[18px] font-semibold text-lark-text leading-snug">{{ heading }}</h1>
        @if (description) {
          <p class="text-[13px] text-lark-subtext mt-0.5">{{ description }}</p>
        }
      </div>
      <div class="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0 empty:hidden"><ng-content></ng-content></div>
    </div>
  `
})
export class LarkPageHeaderComponent {
  @Input({ required: true }) heading = '';
  @Input() description = '';
}
