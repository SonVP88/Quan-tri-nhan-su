import { Component, Input, signal } from '@angular/core';

/** Ảnh đại diện tròn: có ảnh thì hiện ảnh, chưa có hoặc ảnh hỏng thì hiện chữ cái đầu của họ và tên. */
@Component({
  selector: 'lark-avatar',
  standalone: true,
  host: { class: 'inline-flex shrink-0' },
  template: `
    <span
      class="rounded-full bg-lark-primary/15 text-lark-primary font-semibold flex items-center justify-center shrink-0 overflow-hidden"
      [style.width.px]="size"
      [style.height.px]="size"
      [style.font-size.px]="size >= 56 ? 18 : 12"
      aria-hidden="true"
    >
      @if (src() && src() !== brokenSrc()) {
        <img [src]="src()" alt="" class="w-full h-full object-cover" (error)="brokenSrc.set(src())" />
      } @else { {{ initials }} }
    </span>
  `
})
export class LarkAvatarComponent {
  @Input({ required: true }) name: string | null | undefined = '';
  /** Đường kính, tính bằng px. */
  @Input() size = 32;
  @Input() set url(value: string | null | undefined) { this.src.set(value || ''); }
  readonly src = signal('');
  readonly brokenSrc = signal('');

  get initials(): string {
    const parts = (this.name || '?').trim().split(/\s+/);
    return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
  }
}
