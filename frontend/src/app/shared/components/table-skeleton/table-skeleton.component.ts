import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-table-skeleton',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="p-4 space-y-3 animate-pulse">
      @for (r of rowsArray; track r) {
        <div class="flex items-center gap-4">
          <div class="h-4 bg-lark-border/60 rounded w-16"></div>
          <div class="h-4 bg-lark-border/60 rounded flex-1"></div>
          <div class="h-4 bg-lark-border/60 rounded w-28"></div>
          <div class="h-4 bg-lark-border/60 rounded w-24"></div>
        </div>
      }
    </div>
  `
})
export class TableSkeletonComponent {
  @Input() rows = 5;
  get rowsArray(): number[] {
    return Array.from({ length: this.rows }, (_, i) => i);
  }
}

