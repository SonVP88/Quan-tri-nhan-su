import { Component, ElementRef, EventEmitter, HostBinding, Input, Output, inject } from '@angular/core';

export interface SortState {
  by: string;
  desc: boolean;
}

/** Tiêu đề cột bấm để sắp xếp: `<th appSort="fullName" [sort]="sort()" (sortChange)="...">`; cột gộp hai thông tin thì đặt hai `<span appSort>` trong một `<th>`. */
@Component({
  selector: 'th[appSort], span[appSort]',
  standalone: true,
  template: `
    <button type="button" (click)="toggle()" class="inline-flex items-center gap-1 font-semibold whitespace-nowrap hover:text-lark-text">
      <span><ng-content></ng-content></span>
      <span aria-hidden="true" class="text-[12px] w-2" [class.opacity-30]="sort.by !== appSort">{{ sort.by !== appSort ? '↕' : sort.desc ? '↓' : '↑' }}</span>
    </button>
  `
})
export class SortHeaderComponent {
  @Input({ required: true }) appSort = '';
  @Input({ required: true }) sort: SortState = { by: '', desc: false };
  @Output() sortChange = new EventEmitter<SortState>();

  private readonly isColumn = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.tagName === 'TH';

  @HostBinding('attr.aria-sort') get ariaSort(): string | null {
    if (!this.isColumn) return null;
    return this.sort.by !== this.appSort ? 'none' : this.sort.desc ? 'descending' : 'ascending';
  }

  toggle(): void {
    this.sortChange.emit({ by: this.appSort, desc: this.sort.by === this.appSort && !this.sort.desc });
  }
}

/** Sắp xếp danh sách đã tải về; ô trống luôn nằm cuối. */
export function sortRows<T>(rows: T[], sort: SortState): T[] {
  if (!sort.by) return rows;
  const key = sort.by as keyof T;
  const dir = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = a[key] as unknown;
    const y = b[key] as unknown;
    if (x == null || x === '') return y == null || y === '' ? 0 : 1;
    if (y == null || y === '') return -1;
    return dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi', { numeric: true }));
  });
}
