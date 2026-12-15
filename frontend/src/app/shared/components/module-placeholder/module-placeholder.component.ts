import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'app-module-placeholder',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="bg-lark-surface border border-lark-border rounded-xl p-8 text-center">
      <div class="w-12 h-12 mx-auto rounded-xl bg-lark-light text-lark-primary flex items-center justify-center font-semibold text-lg mb-3">
        HRM
      </div>
      <h2 class="text-base font-semibold text-lark-text">{{ title }}</h2>
      <p class="text-sm text-lark-subtext mt-1">
        Phân hệ đã sẵn sàng kết nối API và hiển thị dữ liệu theo chuẩn Lark Suite.
      </p>
    </div>
  `
})
export class ModulePlaceholderComponent {
  private readonly route = inject(ActivatedRoute);
  readonly title = this.route.snapshot.data['title'] ?? 'Chức năng HRM';
}

