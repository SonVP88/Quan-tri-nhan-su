import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

@Component({
  selector: 'lark-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span
      class="inline-flex items-center px-2 py-0.5 rounded-[5px] text-[12px] font-medium leading-tight whitespace-nowrap"
      [ngClass]="badgeClasses"
    >
      <ng-content></ng-content>
    </span>
  `
})
export class LarkBadgeComponent {
  @Input() variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral' = 'info';

  get badgeClasses(): string {
    switch (this.variant) {
      case 'success':
        return 'bg-lark-successBg text-lark-success';
      case 'warning':
        return 'bg-lark-warningBg text-lark-warning';
      case 'danger':
        return 'bg-lark-dangerBg text-lark-danger';
      case 'neutral':
        return 'bg-lark-canvas text-lark-subtext';
      default:
        return 'bg-lark-infoBg text-lark-info';
    }
  }
}

