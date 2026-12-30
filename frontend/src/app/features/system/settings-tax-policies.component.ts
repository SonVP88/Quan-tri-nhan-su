import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Plus, Trash2, LucideAngularModule } from 'lucide-angular';
import { TaxInsurancePolicyItem, TaxPolicyService } from '../../core/services/tax-policy.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent } from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import type { SystemSettingsComponent } from './system-settings.component';
import {
  TaxBracketFormRow,
  EmployeeRateForm,
  EmployerRateForm,
  isAuditRecord,
  defaultTaxBracketRows,
  defaultTaxEmployeeRates,
  defaultTaxEmployerRates
} from './system-settings.shared';

/** Cài đặt: chính sách thuế và bảo hiểm. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-tax-policies',
  standalone: true,
  imports: [
    VnDatePipe,
    CommonModule,
    FormsModule,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent
  ],
  host: { class: 'contents' },
  template: `
          @if (host.activeTab() === 'taxPolicies') {
            <div class="space-y-4 text-[13px]">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-lark-border">
                <div>
                  <h3 class="text-[16px] font-semibold text-lark-text">Chính sách Thuế TNCN &amp; BHXH theo phiên bản</h3>
                  <p class="text-[12px] text-lark-subtext">
                    @if (host.canEditTaxPolicy()) {
                      Người phụ trách bộ phận Lương &amp; Phúc lợi tạo phiên bản mới khi luật thay đổi. Phiên bản đã dùng tính lương bị khóa chỉnh sửa.
                    } @else {
                      Bạn chỉ xem được, bộ phận Lương &amp; Phúc lợi là người cập nhật.
                    }
                  </p>
                </div>
                @if (host.canEditTaxPolicy()) {
                  <lark-button variant="primary" (click)="openNewTaxPolicyDrawer()">
                    <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
                    Tạo phiên bản mới
                  </lark-button>
                }
              </div>

              <div class="overflow-x-auto border border-lark-border rounded-[8px]">
                <table class="card-table w-full text-left border-collapse">
                  <thead class="bg-lark-canvas/60 text-lark-subtext text-[12px]">
                    <tr>
                      <th class="py-2.5 px-3 border-b border-lark-border">Phiên bản</th>
                      <th class="py-2.5 px-3 border-b border-lark-border">Hiệu lực từ</th>
                      <th class="py-2.5 px-3 border-b border-lark-border text-right">Giảm trừ bản thân / người phụ thuộc</th>
                      <th class="py-2.5 px-3 border-b border-lark-border text-right">Trần BHXH / BHTN</th>
                      <th class="py-2.5 px-3 border-b border-lark-border">Trạng thái</th>
                      <th class="py-2.5 px-3 border-b border-lark-border text-right">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (p of host.taxPolicies(); track p.id) {
                      <tr class="border-b border-lark-border last:border-b-0 hover:bg-lark-rowHover/50">
                        <td class="card-title py-2.5 px-3 font-medium text-lark-text">{{ p.versionName }}</td>
                        <td data-label="Hiệu lực từ" class="py-2.5 px-3">{{ p.effectiveFrom | vnDate }}</td>
                        <td data-label="Giảm trừ bản thân / người phụ thuộc" class="py-2.5 px-3 text-right">{{ p.personalDeduction | number:'1.0-0' }} / {{ p.dependentDeduction | number:'1.0-0' }}</td>
                        <td data-label="Trần BHXH / BHTN" class="py-2.5 px-3 text-right">{{ p.socialInsuranceCap | number:'1.0-0' }} / {{ p.unemploymentInsuranceCap | number:'1.0-0' }}</td>
                        <td data-label="Trạng thái" class="py-2.5 px-3">
                          <lark-badge [variant]="p.id === currentTaxPolicyId() ? 'success' : 'neutral'">
                            {{ p.id === currentTaxPolicyId() ? 'Đang áp dụng' : p.effectiveFrom > today ? 'Chưa hiệu lực' : 'Đã qua' }}
                          </lark-badge>
                        </td>
                        <td class="py-2.5 px-3 text-right">
                          <button type="button" (click)="selectedTaxPolicy.set(p)" class="text-lark-primary hover:underline font-medium whitespace-nowrap">Xem chi tiết</button>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          }

    <!-- Tax Policy Detail / Create Drawer (640px) -->
    <lark-drawer
      [open]="!!selectedTaxPolicy() || showCreateTaxPolicyDrawer()"
      [title]="showCreateTaxPolicyDrawer() ? 'Tạo phiên bản Chính sách Thuế & BHXH mới' : ('Chi tiết phiên bản: ' + (selectedTaxPolicy()?.versionName || ''))"
      size="640px"
      (closed)="selectedTaxPolicy.set(null); showCreateTaxPolicyDrawer.set(false)"
    >
      @if (showCreateTaxPolicyDrawer()) {
        <div class="space-y-4 text-[13px]">
          <div class="flex justify-end">
            <lark-button variant="secondary" size="sm" (click)="cloneCurrentTaxPolicy()">Nhân bản từ phiên bản hiện tại</lark-button>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Tên phiên bản *</label>
              <input [(ngModel)]="taxPolicyForm.versionName" placeholder="VD: Chính sách 2027" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Hiệu lực từ *</label>
              <input type="date" [(ngModel)]="taxPolicyForm.effectiveFrom" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Giảm trừ bản thân</label>
              <input type="number" [(ngModel)]="taxPolicyForm.personalDeduction" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Giảm trừ người phụ thuộc</label>
              <input type="number" [(ngModel)]="taxPolicyForm.dependentDeduction" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Ngưỡng thuế vãng lai</label>
              <input type="number" [(ngModel)]="taxPolicyForm.flatTaxThreshold" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Thuế suất vãng lai (%)</label>
              <input type="number" [(ngModel)]="taxPolicyForm.flatTaxRate" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Trần BHXH / BHYT</label>
              <input type="number" [(ngModel)]="taxPolicyForm.socialInsuranceCap" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Trần BHTN</label>
              <input type="number" [(ngModel)]="taxPolicyForm.unemploymentInsuranceCap" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Miễn thuế Ăn trưa</label>
              <input type="number" [(ngModel)]="taxPolicyForm.lunchAllowanceTaxFreeCap" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Miễn thuế Điện thoại</label>
              <input type="number" [(ngModel)]="taxPolicyForm.phoneAllowanceTaxFreeCap" class="w-full px-3 border border-lark-border" />
            </div>
          </div>
          <label class="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" [(ngModel)]="taxPolicyForm.overtimeFullyExempt" class="rounded border-lark-border text-lark-primary" />
            Miễn thuế toàn bộ tiền làm thêm giờ (bỏ chọn: chỉ miễn phần trả cao hơn mức 100%)
          </label>
          <div class="p-3 rounded-[8px] border border-lark-border space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="font-semibold">Biểu thuế lũy tiến từng phần</div>
              <button type="button" (click)="addTaxBracketRow()" class="text-[12px] font-medium text-lark-primary hover:underline">+ Thêm bậc</button>
            </div>
            <div class="overflow-x-auto border border-lark-border rounded-[6px]">
              <table class="w-full text-left border-collapse text-[12px]">
                <thead class="bg-lark-canvas/60 text-lark-subtext">
                  <tr class="border-b border-lark-border">
                    <th class="py-2 px-2.5">Bậc</th>
                    <th class="py-2 px-2.5">Từ (VNĐ)</th>
                    <th class="py-2 px-2.5">Đến (VNĐ)</th>
                    <th class="py-2 px-2.5">Thuế suất (%)</th>
                    <th class="py-2 px-2.5"></th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-lark-border">
                  @for (row of taxBracketRows; track $index) {
                    <tr>
                      <td class="py-2 px-2.5 font-medium whitespace-nowrap">Bậc {{ $index + 1 }}</td>
                      <td class="py-2 px-2.5">
                        <input type="number" [(ngModel)]="row.from" class="w-full h-[32px] px-2 border border-lark-border" />
                      </td>
                      <td class="py-2 px-2.5">
                        <input type="number" [(ngModel)]="row.to" placeholder="Không giới hạn" class="w-full h-[32px] px-2 border border-lark-border" />
                      </td>
                      <td class="py-2 px-2.5">
                        <input type="number" step="0.1" [(ngModel)]="row.ratePercent" class="w-full h-[32px] px-2 border border-lark-border" />
                      </td>
                      <td class="py-2 px-2.5">
                        <button type="button" (click)="removeTaxBracketRow($index)" class="p-1 text-lark-muted hover:text-lark-danger" title="Xóa bậc thuế">
                          <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="text-[12px] text-lark-muted">
              Bậc đầu tiên bắt đầu từ 0; bậc cuối để trống “Đến” = không giới hạn. Mức giảm trừ nhanh được tự tính khi lưu.
            </div>
          </div>
          <div class="p-3 rounded-[8px] border border-lark-border space-y-2">
            <div class="font-semibold">Tỷ lệ bảo hiểm người lao động (%)</div>
            <div class="grid grid-cols-3 gap-3">
              <label class="block">
                <span class="text-[12px] text-lark-subtext">BHXH</span>
                <input type="number" step="0.1" [(ngModel)]="taxEmployeeRates.bhxh" class="w-full px-3 border border-lark-border" />
              </label>
              <label class="block">
                <span class="text-[12px] text-lark-subtext">BHYT</span>
                <input type="number" step="0.1" [(ngModel)]="taxEmployeeRates.bhyt" class="w-full px-3 border border-lark-border" />
              </label>
              <label class="block">
                <span class="text-[12px] text-lark-subtext">BHTN</span>
                <input type="number" step="0.1" [(ngModel)]="taxEmployeeRates.bhtn" class="w-full px-3 border border-lark-border" />
              </label>
            </div>
          </div>
          <div class="p-3 rounded-[8px] border border-lark-border space-y-2">
            <div class="font-semibold">Tỷ lệ bảo hiểm doanh nghiệp đóng (%)</div>
            <div class="grid grid-cols-4 gap-3">
              <label class="block">
                <span class="text-[12px] text-lark-subtext">BHXH</span>
                <input type="number" step="0.1" [(ngModel)]="taxEmployerRates.bhxh" class="w-full px-3 border border-lark-border" />
              </label>
              <label class="block">
                <span class="text-[12px] text-lark-subtext">BHYT</span>
                <input type="number" step="0.1" [(ngModel)]="taxEmployerRates.bhyt" class="w-full px-3 border border-lark-border" />
              </label>
              <label class="block">
                <span class="text-[12px] text-lark-subtext">BHTN</span>
                <input type="number" step="0.1" [(ngModel)]="taxEmployerRates.bhtn" class="w-full px-3 border border-lark-border" />
              </label>
              <label class="block">
                <span class="text-[12px] text-lark-subtext">Công đoàn</span>
                <input type="number" step="0.1" [(ngModel)]="taxEmployerRates.unionFee" class="w-full px-3 border border-lark-border" />
              </label>
            </div>
          </div>
        </div>
      } @else {
        @if (selectedTaxPolicy(); as tp) {
        <div class="space-y-3 text-[13px]">
          <div class="grid grid-cols-2 gap-3 p-3.5 rounded-[8px] bg-lark-canvas/40 border border-lark-border">
            <div><span class="text-lark-muted">Hiệu lực từ:</span> <strong>{{ tp.effectiveFrom | vnDate }}</strong></div>
            <div><span class="text-lark-muted">Giảm trừ bản thân:</span> <strong>{{ tp.personalDeduction | number:'1.0-0' }} ₫</strong></div>
            <div><span class="text-lark-muted">Giảm trừ người phụ thuộc:</span> <strong>{{ tp.dependentDeduction | number:'1.0-0' }} ₫</strong></div>
            <div><span class="text-lark-muted">Thuế vãng lai:</span> <strong>{{ tp.flatTaxRate }}% (>= {{ tp.flatTaxThreshold | number:'1.0-0' }} ₫)</strong></div>
            <div><span class="text-lark-muted">Trần BHXH/BHYT:</span> <strong>{{ tp.socialInsuranceCap | number:'1.0-0' }} ₫</strong></div>
            <div><span class="text-lark-muted">Trần BHTN:</span> <strong>{{ tp.unemploymentInsuranceCap | number:'1.0-0' }} ₫</strong></div>
            <div><span class="text-lark-muted">Miễn thuế ăn trưa:</span> <strong>{{ tp.lunchAllowanceTaxFreeCap | number:'1.0-0' }} ₫</strong></div>
            <div><span class="text-lark-muted">Tiền làm thêm miễn thuế:</span> <strong>{{ tp.overtimeFullyExempt ? 'Toàn bộ' : 'Phần vượt mức 100%' }}</strong></div>
          </div>
          <div>
            <div class="font-semibold mb-1">Biểu thuế lũy tiến từng phần</div>
            <div class="border border-lark-border rounded-[8px] overflow-hidden">
              <table class="w-full text-left border-collapse text-[12px]">
                <thead class="bg-lark-canvas/60 text-lark-subtext">
                  <tr class="border-b border-lark-border">
                    <th class="py-2 px-3">Bậc</th>
                    <th class="py-2 px-3 text-right">Từ (VNĐ)</th>
                    <th class="py-2 px-3 text-right">Đến (VNĐ)</th>
                    <th class="py-2 px-3 text-right">Thuế suất</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-lark-border">
                  @for (row of taxBracketsFor(tp); track $index) {
                    <tr>
                      <td class="py-2 px-3 font-medium">Bậc {{ $index + 1 }}</td>
                      <td class="py-2 px-3 text-right tabular-nums">{{ row.from | number:'1.0-0' }}</td>
                      <td class="py-2 px-3 text-right tabular-nums">
                        @if (row.to != null) {
                          {{ row.to | number:'1.0-0' }}
                        } @else {
                          <span class="text-lark-muted">Không giới hạn</span>
                        }
                      </td>
                      <td class="py-2 px-3 text-right font-semibold tabular-nums">{{ row.ratePercent | number:'0.0-2' }}%</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="text-[12px] text-lark-muted mt-1">Mức giảm trừ nhanh được hệ thống tự tính từ biểu thuế này.</div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="p-3 rounded-[8px] border border-lark-border space-y-1.5">
              <div class="font-semibold">Người lao động đóng</div>
              <div class="flex justify-between"><span class="text-lark-subtext">BHXH</span><strong class="tabular-nums">{{ taxEmployeeRatesFor(tp).bhxh | number:'0.0-2' }}%</strong></div>
              <div class="flex justify-between"><span class="text-lark-subtext">BHYT</span><strong class="tabular-nums">{{ taxEmployeeRatesFor(tp).bhyt | number:'0.0-2' }}%</strong></div>
              <div class="flex justify-between"><span class="text-lark-subtext">BHTN</span><strong class="tabular-nums">{{ taxEmployeeRatesFor(tp).bhtn | number:'0.0-2' }}%</strong></div>
            </div>
            <div class="p-3 rounded-[8px] border border-lark-border space-y-1.5">
              <div class="font-semibold">Doanh nghiệp đóng</div>
              <div class="flex justify-between"><span class="text-lark-subtext">BHXH</span><strong class="tabular-nums">{{ taxEmployerRatesFor(tp).bhxh | number:'0.0-2' }}%</strong></div>
              <div class="flex justify-between"><span class="text-lark-subtext">BHYT</span><strong class="tabular-nums">{{ taxEmployerRatesFor(tp).bhyt | number:'0.0-2' }}%</strong></div>
              <div class="flex justify-between"><span class="text-lark-subtext">BHTN</span><strong class="tabular-nums">{{ taxEmployerRatesFor(tp).bhtn | number:'0.0-2' }}%</strong></div>
              <div class="flex justify-between"><span class="text-lark-subtext">Công đoàn</span><strong class="tabular-nums">{{ taxEmployerRatesFor(tp).unionFee | number:'0.0-2' }}%</strong></div>
            </div>
          </div>
          <details class="rounded-[8px] border border-lark-border overflow-hidden">
            <summary class="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-lark-subtext hover:bg-lark-canvas/60">
              Xem dữ liệu gốc — dành cho kỹ thuật
            </summary>
            <div class="p-3.5 border-t border-lark-border space-y-3">
              <div>
                <div class="font-semibold mb-1">Biểu thuế</div>
                <pre class="p-2.5 rounded-[8px] bg-lark-canvas/50 border border-lark-border text-[12px] overflow-x-auto">{{ host.formatJson(tp.taxBracketsJson) }}</pre>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <div class="font-semibold mb-1">Tỷ lệ người lao động</div>
                  <pre class="p-2.5 rounded-[8px] bg-lark-canvas/50 border border-lark-border text-[12px] overflow-x-auto">{{ host.formatJson(tp.employeeRatesJson) }}</pre>
                </div>
                <div>
                  <div class="font-semibold mb-1">Tỷ lệ doanh nghiệp</div>
                  <pre class="p-2.5 rounded-[8px] bg-lark-canvas/50 border border-lark-border text-[12px] overflow-x-auto">{{ host.formatJson(tp.employerRatesJson) }}</pre>
                </div>
              </div>
            </div>
          </details>
        </div>
        }
      }
      @if (showCreateTaxPolicyDrawer()) {
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showCreateTaxPolicyDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="host.saving()" (click)="submitCreateTaxPolicy()">Lưu phiên bản mới</lark-button>
        </div>
      }
    </lark-drawer>
  `
})
export class SettingsTaxPoliciesComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  private readonly taxPolicyService = inject(TaxPolicyService);
  private readonly toastService = inject(ToastService);
  readonly TrashIcon = Trash2;
  readonly PlusIcon = Plus;

  readonly selectedTaxPolicy = signal<TaxInsurancePolicyItem | null>(null);
  readonly today = new Date().toLocaleDateString('sv-SE');
  /** Danh sách đã sắp theo ngày hiệu lực giảm dần, nên bản đầu tiên đã tới ngày hiệu lực là bản đang áp dụng. */
  readonly currentTaxPolicyId = computed(() => this.host.taxPolicies().find((p) => p.isActive && p.effectiveFrom <= this.today)?.id ?? null);
  readonly showCreateTaxPolicyDrawer = signal(false);
  taxPolicyForm = {
    versionName: '',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    personalDeduction: 15_500_000,
    dependentDeduction: 6_200_000,
    flatTaxThreshold: 5_000_000,
    flatTaxRate: 10,
    lunchAllowanceTaxFreeCap: 1_200_000,
    phoneAllowanceTaxFreeCap: 500_000,
    overtimeFullyExempt: true,
    socialInsuranceCap: 50_600_000,
    unemploymentInsuranceCap: 106_200_000
  };
  taxBracketRows: TaxBracketFormRow[] = defaultTaxBracketRows();
  taxEmployeeRates: EmployeeRateForm = defaultTaxEmployeeRates();
  taxEmployerRates: EmployerRateForm = defaultTaxEmployerRates();

  openNewTaxPolicyDrawer(): void {
    this.selectedTaxPolicy.set(null);
    this.cloneCurrentTaxPolicy();
    this.showCreateTaxPolicyDrawer.set(true);
  }

  cloneCurrentTaxPolicy(): void {
    const cur = this.host.taxPolicies().find((p) => p.id === this.currentTaxPolicyId()) ?? this.host.taxPolicies()[0];
    if (!cur) {
      this.resetTaxPolicyForm();
      return;
    }
    this.taxPolicyForm = {
      versionName: `${cur.versionName}-Copy`,
      effectiveFrom: new Date().toISOString().slice(0, 10),
      personalDeduction: cur.personalDeduction,
      dependentDeduction: cur.dependentDeduction,
      flatTaxThreshold: cur.flatTaxThreshold,
      flatTaxRate: cur.flatTaxRate,
      lunchAllowanceTaxFreeCap: cur.lunchAllowanceTaxFreeCap,
      phoneAllowanceTaxFreeCap: cur.phoneAllowanceTaxFreeCap,
      overtimeFullyExempt: cur.overtimeFullyExempt ?? false,
      socialInsuranceCap: cur.socialInsuranceCap,
      unemploymentInsuranceCap: cur.unemploymentInsuranceCap
    };
    this.taxBracketRows = this.parseTaxBrackets(cur.taxBracketsJson);
    this.taxEmployeeRates = this.parseEmployeeRates(cur.employeeRatesJson);
    this.taxEmployerRates = this.parseEmployerRates(cur.employerRatesJson);
  }

  submitCreateTaxPolicy(): void {
    if (!this.taxPolicyForm.versionName.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập tên phiên bản chính sách.', 'warning');
      return;
    }
    const validationError = this.validateTaxPolicyForm();
    if (validationError) {
      this.toastService.show('Chính sách chưa hợp lệ', validationError, 'warning');
      return;
    }
    this.host.saving.set(true);
    this.taxPolicyService.createPolicy(this.buildTaxPolicyPayload()).subscribe({
      next: (res) => {
        this.host.saving.set(false);
        if (res.success) {
          this.showCreateTaxPolicyDrawer.set(false);
          this.toastService.show('Thành công', res.message || 'Đã tạo phiên bản chính sách mới.', 'success');
          this.host.loadTaxPolicies();
        }
      },
      error: (err) => {
        this.host.saving.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo chính sách.', 'danger');
      }
    });
  }

  taxBracketsFor(policy: TaxInsurancePolicyItem): TaxBracketFormRow[] {
    return this.parseTaxBrackets(policy.taxBracketsJson);
  }

  taxEmployeeRatesFor(policy: TaxInsurancePolicyItem): EmployeeRateForm {
    return this.parseEmployeeRates(policy.employeeRatesJson);
  }

  taxEmployerRatesFor(policy: TaxInsurancePolicyItem): EmployerRateForm {
    return this.parseEmployerRates(policy.employerRatesJson);
  }

  addTaxBracketRow(): void {
    const last = [...this.taxBracketRows].sort((a, b) => Number(a.from) - Number(b.from)).at(-1);
    const from = last?.to ?? (last ? Number(last.from) + 1_000_000 : 0);
    this.taxBracketRows.push({ from, to: null, ratePercent: 0 });
  }

  removeTaxBracketRow(index: number): void {
    this.taxBracketRows.splice(index, 1);
  }

  private resetTaxPolicyForm(): void {
    this.taxPolicyForm = {
      versionName: '',
      effectiveFrom: new Date().toISOString().slice(0, 10),
      personalDeduction: 15_500_000,
      dependentDeduction: 6_200_000,
      flatTaxThreshold: 5_000_000,
      flatTaxRate: 10,
      lunchAllowanceTaxFreeCap: 1_200_000,
      phoneAllowanceTaxFreeCap: 500_000,
      overtimeFullyExempt: true,
      socialInsuranceCap: 50_600_000,
      unemploymentInsuranceCap: 106_200_000
    };
    this.taxBracketRows = defaultTaxBracketRows();
    this.taxEmployeeRates = defaultTaxEmployeeRates();
    this.taxEmployerRates = defaultTaxEmployerRates();
  }

  private parseTaxBrackets(raw?: string): TaxBracketFormRow[] {
    const parsed = this.host.parseAuditValue(raw);
    if (!Array.isArray(parsed)) return defaultTaxBracketRows();
    const rows: TaxBracketFormRow[] = [];
    for (const item of parsed) {
      if (!isAuditRecord(item)) continue;
      const from = this.toTaxNumber(this.host.auditProp(item, 'MinIncome')) ?? this.toTaxNumber(this.host.auditProp(item, 'from')) ?? 0;
      const to = this.toTaxNumber(this.host.auditProp(item, 'MaxIncome') ?? this.host.auditProp(item, 'to'));
      const rawRate = this.toTaxNumber(this.host.auditProp(item, 'Rate')) ?? this.toTaxNumber(this.host.auditProp(item, 'rate')) ?? 0;
      const ratePercent = rawRate <= 1 ? rawRate * 100 : rawRate;
      if (!Number.isFinite(from) || !Number.isFinite(ratePercent)) continue;
      rows.push({ from, to, ratePercent });
    }
    if (rows.length === 0) return defaultTaxBracketRows();
    return rows.sort((a, b) => a.from - b.from);
  }

  private parseEmployeeRates(raw?: string): EmployeeRateForm {
    const parsed = this.host.parseAuditValue(raw);
    const defaults = defaultTaxEmployeeRates();
    if (!isAuditRecord(parsed)) return defaults;
    return {
      bhxh: this.taxRateToPercent(this.host.auditProp(parsed, 'bhxh'), defaults.bhxh),
      bhyt: this.taxRateToPercent(this.host.auditProp(parsed, 'bhyt'), defaults.bhyt),
      bhtn: this.taxRateToPercent(this.host.auditProp(parsed, 'bhtn'), defaults.bhtn)
    };
  }

  private parseEmployerRates(raw?: string): EmployerRateForm {
    const parsed = this.host.parseAuditValue(raw);
    const defaults = defaultTaxEmployerRates();
    if (!isAuditRecord(parsed)) return defaults;
    return {
      bhxh: this.taxRateToPercent(this.host.auditProp(parsed, 'bhxh'), defaults.bhxh),
      bhyt: this.taxRateToPercent(this.host.auditProp(parsed, 'bhyt'), defaults.bhyt),
      bhtn: this.taxRateToPercent(this.host.auditProp(parsed, 'bhtn'), defaults.bhtn),
      unionFee: this.taxRateToPercent(this.host.auditProp(parsed, 'unionFee'), defaults.unionFee)
    };
  }

  private taxRateToPercent(value: unknown, fallback: number): number {
    const parsed = this.toTaxNumber(value);
    if (parsed === null) return fallback;
    return parsed <= 1 ? parsed * 100 : parsed;
  }

  private toTaxNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private isBlankTaxValue(value: unknown): boolean {
    return value === null || value === undefined || String(value).trim() === '';
  }

  private validateTaxPolicyForm(): string | null {
    const rows = [...this.taxBracketRows]
      .map((row) => ({
        from: this.toTaxNumber(row.from),
        to: this.isBlankTaxValue(row.to) ? null : this.toTaxNumber(row.to),
        ratePercent: this.toTaxNumber(row.ratePercent)
      }))
      .sort((a, b) => (a.from ?? 0) - (b.from ?? 0));

    if (rows.length === 0) return 'Biểu thuế lũy tiến cần ít nhất 1 bậc.';
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      if (row.from === null || row.from < 0) return `Bậc ${index + 1}: mức "Từ" không hợp lệ.`;
      if (row.ratePercent === null || row.ratePercent < 0 || row.ratePercent > 100) {
        return `Bậc ${index + 1}: thuế suất phải trong khoảng 0–100%.`;
      }
      if (row.to !== null && row.to <= row.from) return `Bậc ${index + 1}: mức "Đến" phải lớn hơn mức "Từ".`;
      if (index === 0 && row.from !== 0) return 'Bậc đầu tiên phải bắt đầu từ 0 VNĐ.';
      if (index > 0) {
        const previous = rows[index - 1];
        if (previous.to === null) return 'Chỉ bậc cuối cùng được để trống "Đến".';
        if (previous.to !== row.from) {
          return 'Các bậc thuế phải liên tục: mức "Từ" của bậc sau phải bằng mức "Đến" của bậc trước.';
        }
      }
    }
    if (rows[rows.length - 1].to !== null) return 'Bậc cuối cùng phải để trống "Đến" (không giới hạn).';

    const rateFields: Array<[string, number]> = [
      ['BHXH người lao động', this.taxEmployeeRates.bhxh],
      ['BHYT người lao động', this.taxEmployeeRates.bhyt],
      ['BHTN người lao động', this.taxEmployeeRates.bhtn],
      ['BHXH doanh nghiệp', this.taxEmployerRates.bhxh],
      ['BHYT doanh nghiệp', this.taxEmployerRates.bhyt],
      ['BHTN doanh nghiệp', this.taxEmployerRates.bhtn],
      ['Công đoàn doanh nghiệp', this.taxEmployerRates.unionFee]
    ];
    for (const [label, value] of rateFields) {
      const parsed = this.toTaxNumber(value);
      if (parsed === null || parsed < 0 || parsed > 100) return `${label} phải trong khoảng 0–100%.`;
    }
    return null;
  }

  private buildTaxPolicyPayload(): Record<string, unknown> {
    const sorted = [...this.taxBracketRows].sort((a, b) => Number(a.from) - Number(b.from));
    let previousRate = 0;
    let quickSubtract = 0;
    const brackets = sorted.map((row, index) => {
      const from = Number(row.from);
      const rate = Number(row.ratePercent) / 100;
      if (index > 0) quickSubtract += from * (rate - previousRate);
      previousRate = rate;
      return {
        MinIncome: from,
        MaxIncome: this.isBlankTaxValue(row.to) ? null : Number(row.to),
        Rate: rate,
        QuickSubtract: Math.round(quickSubtract)
      };
    });

    return {
      ...this.taxPolicyForm,
      taxBracketsJson: JSON.stringify(brackets),
      employeeRatesJson: JSON.stringify({
        bhxh: Number(this.taxEmployeeRates.bhxh) / 100,
        bhyt: Number(this.taxEmployeeRates.bhyt) / 100,
        bhtn: Number(this.taxEmployeeRates.bhtn) / 100
      }),
      employerRatesJson: JSON.stringify({
        bhxh: Number(this.taxEmployerRates.bhxh) / 100,
        bhyt: Number(this.taxEmployerRates.bhyt) / 100,
        bhtn: Number(this.taxEmployerRates.bhtn) / 100,
        unionFee: Number(this.taxEmployerRates.unionFee) / 100
      })
    };
  }
}
