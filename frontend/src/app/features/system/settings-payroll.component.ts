import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Trash2, LucideAngularModule } from 'lucide-angular';
import type { SystemSettingsComponent } from './system-settings.component';

/** Cài đặt: quy tắc tính lương. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-payroll',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  host: { class: 'contents' },
  template: `
    <!-- TAB 5: Quy tắc tính lương -->
    @if (host.activeTab() === 'payroll') {
      <div class="space-y-6 max-w-4xl text-[13px]">
        <div class="p-3.5 rounded-[8px] bg-lark-canvas border border-lark-border text-[12.5px] text-lark-subtext flex flex-wrap items-center justify-between gap-2">
          <span>Giảm trừ gia cảnh, biểu thuế, tỷ lệ và trần bảo hiểm được quản lý theo ngày hiệu lực tại <strong>Chính sách Thuế &amp; BHXH</strong>.</span>
          @if (host.canOpenTaxPolicy()) {
            <button type="button" (click)="host.switchTab('taxPolicies')" class="font-medium text-lark-primary hover:underline whitespace-nowrap">Mở chính sách →</button>
          }
        </div>

        <!-- Probation, OT & Allowance Templates -->
        <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
          <h3 class="text-[14px] font-semibold text-lark-text">Chế độ Thử việc, làm thêm giờ &amp; Phụ cấp mẫu</h3>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div>
              <label class="block font-medium mb-1">Tỷ lệ thử việc (%)</label>
              <input type="number" [(ngModel)]="host.payroll.probationDefaultRate" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Công tối thiểu để đóng bảo hiểm</label>
              <input type="number" min="0" max="31" step="0.5" [(ngModel)]="host.payroll.insuranceMinWorkDays" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
              <p class="mt-1 text-[11.5px] text-lark-muted">Áp dụng cho tháng vào làm hoặc chuyển chính thức giữa kỳ.</p>
            </div>
            <div>
              <label class="block font-medium mb-1">Cảnh báo biến động thực lĩnh (%)</label>
              <input type="number" min="1" [(ngModel)]="host.payroll.netVarianceWarningPercent" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
              <p class="mt-1 text-[11.5px] text-lark-muted">So với tháng trước, khi kiểm tra trước trình duyệt.</p>
            </div>
            <div>
              <label class="block font-medium mb-1">Làm thêm giờ ngày thường (%)</label>
              <input type="number" [(ngModel)]="host.payroll.otWeekdayRate" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Làm thêm giờ cuối tuần (%)</label>
              <input type="number" [(ngModel)]="host.payroll.otWeekendRate" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Làm thêm giờ ngày lễ (%)</label>
              <input type="number" [(ngModel)]="host.payroll.otHolidayRate" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <label class="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" [(ngModel)]="host.payroll.requireMultiLevelApproval" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
            Yêu cầu duyệt bảng lương đa cấp trước khi chốt khóa
          </label>

          <div class="pt-3 border-t border-lark-border space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-semibold text-lark-text">Danh mục Phụ cấp mẫu</span>
              <button type="button" (click)="addAllowanceRow()" class="text-[12px] font-medium text-lark-primary hover:underline">+ Thêm phụ cấp</button>
            </div>
            @for (al of host.payroll.allowanceTemplates; track $index) {
              <div class="flex items-center gap-2">
                <input [(ngModel)]="al.code" (input)="host.markDirty()" placeholder="Mã" class="w-28 px-2 border border-lark-border" />
                <input [(ngModel)]="al.name" (input)="host.markDirty()" placeholder="Tên phụ cấp" class="flex-1 px-2 border border-lark-border" />
                <input type="number" [(ngModel)]="al.defaultAmount" (input)="host.markDirty()" class="w-32 px-2 border border-lark-border" />
                <label class="inline-flex items-center gap-1 text-[12px] whitespace-nowrap">
                  <input type="checkbox" [(ngModel)]="al.isTaxExempt" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                  Miễn thuế
                </label>
                <button type="button" (click)="removeAllowanceRow($index)" class="p-1 text-lark-muted hover:text-lark-danger">
                  <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                </button>
              </div>
            }
          </div>
        </div>
      </div>
    }
  `
})
export class SettingsPayrollComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  readonly TrashIcon = Trash2;

  // Allowance templates
  addAllowanceRow(): void {
    this.host.payroll.allowanceTemplates = [...this.host.payroll.allowanceTemplates, { code: 'NEW', name: '', defaultAmount: 0, isTaxExempt: false }];
    this.host.markDirty();
  }

  removeAllowanceRow(idx: number): void {
    this.host.payroll.allowanceTemplates = this.host.payroll.allowanceTemplates.filter((_, i) => i !== idx);
    this.host.markDirty();
  }
}
