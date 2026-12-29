import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/** Chuyển giữa hai màn hình công việc, dùng chung một mục menu. */
@Component({
  selector: 'app-work-tabs',
  host: { class: 'block' },
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav aria-label="Công việc" class="flex gap-5 border-b border-lark-border text-[14px]" data-testid="work-tabs">
      @for (tab of tabs; track tab.route) {
        <a
          [routerLink]="tab.route"
          routerLinkActive="!border-lark-primary !text-lark-primary font-semibold"
          ariaCurrentWhenActive="page"
          class="pb-2 -mb-px border-b-2 border-transparent text-lark-subtext hover:text-lark-text whitespace-nowrap"
        >{{ tab.label }}</a>
      }
    </nav>
  `
})
export class WorkTabsComponent {
  readonly tabs = [
    { route: '/tasks', label: 'Danh sách việc' },
    { route: '/work-hub', label: 'Dự án và bảng công việc' }
  ];
}
