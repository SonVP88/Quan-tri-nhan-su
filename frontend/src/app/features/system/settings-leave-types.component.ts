import { Component, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Edit3, Plus, LucideAngularModule } from 'lucide-angular';
import { LeaveTypeConfigItem, UpsertLeaveTypeConfigPayload } from '../../core/models/attendance-leave.model';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkSkeletonComponent } from '../../shared/lark-ui';
import { LanguageService } from '../../core/services/language.service';
import type { SystemSettingsComponent } from './system-settings.component';

/** Cài đặt: loại nghỉ phép. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-leave-types',
  standalone: true,
  imports: [
    FormsModule,
    TranslateModule,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkSkeletonComponent
  ],
  host: { class: 'contents' },
  template: `
          @if (host.activeTab() === 'leaveTypes') {
            <div class="space-y-4 text-[13px]">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-lark-border">
                <div>
                  <h3 class="text-[16px] font-semibold text-lark-text">{{ 'LEAVE_TYPES.TAB_TITLE' | translate }}</h3>
                  <p class="text-[12px] text-lark-subtext">{{ 'LEAVE_TYPES.SUBTITLE' | translate }}</p>
                </div>
                <lark-button variant="primary" (click)="openLeaveTypeDrawer(null)">
                  <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
                  {{ 'LEAVE_TYPES.ADD_BTN' | translate }}
                </lark-button>
              </div>

              @if (host.loadingLeaveTypes()) {
                <lark-skeleton [rows]="5"></lark-skeleton>
              } @else {
                <div class="overflow-x-auto border border-lark-border rounded-[8px]">
                  <table class="card-table w-full text-left border-collapse">
                    <thead class="bg-lark-canvas/60 text-lark-subtext text-[12px]">
                      <tr class="border-b border-lark-border">
                        <th class="py-2.5 px-3">{{ 'LEAVE_TYPES.COL_NAME' | translate }}</th>
                        <th class="py-2.5 px-3">{{ 'LEAVE_TYPES.COL_CODE' | translate }}</th>
                        <th class="py-2.5 px-3">{{ 'LEAVE_TYPES.COL_MIN_UNIT' | translate }}</th>
                        <th class="py-2.5 px-3">{{ 'LEAVE_TYPES.COL_COUNT_METHOD' | translate }}</th>
                        <th class="py-2.5 px-3">{{ 'LEAVE_TYPES.COL_SCOPE' | translate }}</th>
                        <th class="py-2.5 px-3">{{ 'LEAVE_TYPES.COL_PAID' | translate }}</th>
                        <th class="py-2.5 px-3">{{ 'LEAVE_TYPES.COL_DOC' | translate }}</th>
                        <th class="py-2.5 px-3 text-center">{{ 'LEAVE_TYPES.COL_STATUS' | translate }}</th>
                        <th class="py-2.5 px-3 text-right">{{ 'LEAVE_TYPES.COL_ACTION' | translate }}</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-lark-border">
                      @for (lt of host.adminLeaveTypes(); track lt.id) {
                        <tr class="hover:bg-lark-canvas/40" [class.opacity-50]="!lt.isActive">
                          <td class="card-title py-2.5 px-3">
                            <div class="font-medium text-lark-text">{{ lt.nameVi }}</div>
                            @if (languageService.currentLang() === 'en') { <div class="text-[12px] text-lark-muted">{{ lt.nameEn }}</div> }
                          </td>
                          <td [attr.data-label]="'LEAVE_TYPES.COL_CODE' | translate" class="py-2.5 px-3 font-mono text-[12px] text-lark-primary">{{ lt.code }}</td>
                          <td [attr.data-label]="'LEAVE_TYPES.COL_MIN_UNIT' | translate" class="py-2.5 px-3">{{ minUnitLabel(lt.minUnit) | translate }}</td>
                          <td [attr.data-label]="'LEAVE_TYPES.COL_COUNT_METHOD' | translate" class="py-2.5 px-3 text-[12px]">
                            {{ (lt.countMethod === 'CalendarDays' ? 'LEAVE_TYPES.COUNT_CALENDAR' : 'LEAVE_TYPES.COUNT_WORKING') | translate }}
                          </td>
                          <td [attr.data-label]="'LEAVE_TYPES.COL_SCOPE' | translate" class="py-2.5 px-3">
                            <div class="flex flex-wrap gap-1">
                              @if (lt.genderRestriction === 'Female') {
                                <lark-badge variant="warning">{{ 'LEAVE_TYPES.SCOPE_FEMALE' | translate }}</lark-badge>
                              } @else if (lt.genderRestriction === 'Male') {
                                <lark-badge variant="info">{{ 'LEAVE_TYPES.SCOPE_MALE' | translate }}</lark-badge>
                              }
                              @if (!lt.allowProbation) {
                                <lark-badge variant="neutral">{{ 'LEAVE_TYPES.SCOPE_OFFICIAL_ONLY' | translate }}</lark-badge>
                              }
                              @if (lt.genderRestriction === 'All' && lt.allowProbation) {
                                <span class="text-[12px] text-lark-muted">{{ 'LEAVE_TYPES.SCOPE_ALL' | translate }}</span>
                              }
                            </div>
                          </td>
                          <td [attr.data-label]="'LEAVE_TYPES.COL_PAID' | translate" class="py-2.5 px-3">
                            <lark-badge [variant]="lt.isPaid ? 'success' : 'neutral'">
                              {{ (lt.isPaid ? 'LEAVE_TYPES.PAID_YES' : 'LEAVE_TYPES.PAID_NO') | translate }}
                            </lark-badge>
                          </td>
                          <td [attr.data-label]="'LEAVE_TYPES.COL_DOC' | translate" class="py-2.5 px-3 text-[12px]">
                            @if (lt.requireDocThresholdDays === null || lt.requireDocThresholdDays === undefined) {
                              <span class="text-lark-muted">{{ 'LEAVE_TYPES.DOC_NONE' | translate }}</span>
                            } @else if (lt.requireDocThresholdDays === 0) {
                              <span class="text-lark-warning font-medium">{{ 'LEAVE_TYPES.DOC_ALWAYS' | translate }}</span>
                            } @else {
                              <span class="text-lark-primary font-medium">{{ 'LEAVE_TYPES.DOC_THRESHOLD' | translate:{ days: lt.requireDocThresholdDays } }}</span>
                            }
                          </td>
                          <td [attr.data-label]="'LEAVE_TYPES.COL_STATUS' | translate" class="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              [checked]="lt.isActive"
                              [disabled]="togglingLeaveTypeId() === lt.id"
                              (change)="toggleLeaveType(lt)"
                              class="w-4 h-4 accent-lark-primary cursor-pointer"
                            />
                          </td>
                          <td [attr.data-label]="'LEAVE_TYPES.COL_ACTION' | translate" class="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              (click)="openLeaveTypeDrawer(lt)"
                              class="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-lark-border text-[12px] text-lark-primary hover:bg-lark-light"
                            >
                              <lucide-icon [img]="EditIcon" class="w-3.5 h-3.5"></lucide-icon>
                              {{ 'COMMON.EDIT' | translate }}
                            </button>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </div>
          }

    <!-- Drawer Tạo/Sửa Loại nghỉ phép (4 nhóm chuẩn Lark) -->
    <lark-drawer
      [open]="showLeaveTypeDrawer()"
      [title]="(editingLeaveTypeId() ? 'LEAVE_TYPES.EDIT_TITLE' : 'LEAVE_TYPES.CREATE_TITLE') | translate"
      width="560px"
      (closed)="showLeaveTypeDrawer.set(false)"
    >
      <div class="space-y-5 text-[13px]">
        <!-- Nhóm 1: Thông tin & Phạm vi -->
        <div class="border border-lark-border rounded-[8px] p-4 space-y-3 bg-lark-canvas/30">
          <div class="font-semibold text-lark-text">{{ 'LEAVE_TYPES.SEC_1_TITLE' | translate }}</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.NAME_VI' | translate }} *</label>
              <input [(ngModel)]="leaveTypeForm.nameVi" class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]" />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.NAME_EN' | translate }} *</label>
              <input [(ngModel)]="leaveTypeForm.nameEn" class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]" />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.CODE_LABEL' | translate }} *</label>
              <input [(ngModel)]="leaveTypeForm.code" [disabled]="!!editingLeaveTypeId()" class="w-full h-9 px-3 rounded border border-lark-border bg-white font-mono text-[13px] disabled:bg-lark-canvas" />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.GENDER_LABEL' | translate }}</label>
              <select [(ngModel)]="leaveTypeForm.genderRestriction" class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]">
                <option value="All">{{ 'LEAVE_TYPES.SCOPE_ALL' | translate }}</option>
                <option value="Female">{{ 'LEAVE_TYPES.SCOPE_FEMALE' | translate }}</option>
                <option value="Male">{{ 'LEAVE_TYPES.SCOPE_MALE' | translate }}</option>
              </select>
            </div>
          </div>
          <label class="flex items-center gap-2 cursor-pointer pt-1">
            <input type="checkbox" [(ngModel)]="leaveTypeForm.allowProbation" class="w-4 h-4 accent-lark-primary" />
            <span class="text-[13px] text-lark-text">{{ 'LEAVE_TYPES.ALLOW_PROBATION' | translate }}</span>
          </label>
        </div>

        <!-- Nhóm 2: Đơn vị & Cách tính -->
        <div class="border border-lark-border rounded-[8px] p-4 space-y-3 bg-lark-canvas/30">
          <div class="font-semibold text-lark-text">{{ 'LEAVE_TYPES.SEC_2_TITLE' | translate }}</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.MIN_UNIT_LABEL' | translate }}</label>
              <select [(ngModel)]="leaveTypeForm.minUnit" class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]">
                <option value="Day">{{ 'LEAVE_TYPES.UNIT_DAY' | translate }}</option>
                <option value="HalfDay">{{ 'LEAVE_TYPES.UNIT_HALF_DAY' | translate }}</option>
                <option value="Hour">{{ 'LEAVE_TYPES.UNIT_HOUR' | translate }}</option>
              </select>
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.COUNT_METHOD_LABEL' | translate }}</label>
              <select [(ngModel)]="leaveTypeForm.countMethod" class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]">
                <option value="WorkingDays">{{ 'LEAVE_TYPES.COUNT_WORKING' | translate }}</option>
                <option value="CalendarDays">{{ 'LEAVE_TYPES.COUNT_CALENDAR' | translate }}</option>
              </select>
            </div>
          </div>
          <label class="flex items-center gap-2 cursor-pointer pt-1">
            <input type="checkbox" [(ngModel)]="leaveTypeForm.isPaid" class="w-4 h-4 accent-lark-primary" />
            <span class="text-[13px] text-lark-text">{{ 'LEAVE_TYPES.IS_PAID_LABEL' | translate }}</span>
          </label>
        </div>

        <!-- Nhóm 3: Quỹ phép & Hạn mức -->
        <div class="border border-lark-border rounded-[8px] p-4 space-y-3 bg-lark-canvas/30">
          <div class="font-semibold text-lark-text">{{ 'LEAVE_TYPES.SEC_3_TITLE' | translate }}</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.BALANCE_TYPE' | translate }}</label>
              <select
                [(ngModel)]="leaveTypeForm.balanceType"
                (ngModelChange)="leaveTypeForm.deductsLeaveBalance = $event !== 'None'"
                class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]"
              >
                <option value="None">{{ 'LEAVE_TYPES.BAL_NONE' | translate }}</option>
                <option value="Annual">{{ 'LEAVE_TYPES.BAL_ANNUAL' | translate }}</option>
                <option value="Compensatory">{{ 'LEAVE_TYPES.BAL_COMP' | translate }}</option>
              </select>
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.RETRO_DAYS' | translate }}</label>
              <input type="number" min="0" [(ngModel)]="leaveTypeForm.allowRetroactiveDays" class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]" />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.MAX_PER_REQUEST' | translate }}</label>
              <input type="number" min="0" step="0.5" [(ngModel)]="leaveTypeForm.maxDaysPerRequest" class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]" />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-subtext mb-1">{{ 'LEAVE_TYPES.MAX_PER_YEAR' | translate }}</label>
              <input type="number" min="0" step="0.5" [(ngModel)]="leaveTypeForm.maxDaysPerYear" class="w-full h-9 px-3 rounded border border-lark-border bg-white text-[13px]" />
            </div>
          </div>
        </div>

        <!-- Nhóm 4: Chứng từ đính kèm -->
        <div class="border border-lark-border rounded-[8px] p-4 space-y-2.5 bg-lark-canvas/30">
          <div class="font-semibold text-lark-text">{{ 'LEAVE_TYPES.SEC_4_TITLE' | translate }}</div>
          <div class="space-y-2">
            <label class="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="docRuleMode" value="none" [(ngModel)]="leaveTypeDocMode" class="accent-lark-primary" />
              <span>{{ 'LEAVE_TYPES.DOC_RULE_NONE' | translate }}</span>
            </label>
            <label class="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="docRuleMode" value="always" [(ngModel)]="leaveTypeDocMode" class="accent-lark-primary" />
              <span>{{ 'LEAVE_TYPES.DOC_RULE_ALWAYS' | translate }}</span>
            </label>
            <div class="flex items-center gap-3">
              <label class="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="docRuleMode" value="threshold" [(ngModel)]="leaveTypeDocMode" class="accent-lark-primary" />
                <span>{{ 'LEAVE_TYPES.DOC_RULE_THRESHOLD' | translate }}</span>
              </label>
              @if (leaveTypeDocMode === 'threshold') {
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  [(ngModel)]="leaveTypeDocThreshold"
                  class="w-24 h-8 px-2.5 rounded border border-lark-border bg-white text-[13px]"
                />
              }
            </div>
          </div>
        </div>
      </div>

      <div drawer-footer class="flex items-center justify-end gap-2">
        <lark-button variant="secondary" [disabled]="savingLeaveType()" (click)="showLeaveTypeDrawer.set(false)">{{ 'COMMON.CANCEL' | translate }}</lark-button>
        <lark-button variant="primary" [loading]="savingLeaveType()" [disabled]="savingLeaveType()" (click)="submitLeaveType()">{{ 'COMMON.SAVE' | translate }}</lark-button>
      </div>
    </lark-drawer>
  `
})
export class SettingsLeaveTypesComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  readonly languageService = inject(LanguageService);
  private readonly attendanceService = inject(AttendanceLeaveService);
  private readonly toastService = inject(ToastService);
  private readonly translate = inject(TranslateService);
  readonly PlusIcon = Plus;
  readonly EditIcon = Edit3;

  readonly savingLeaveType = signal(false);
  readonly togglingLeaveTypeId = signal<number | null>(null);
  readonly showLeaveTypeDrawer = signal(false);
  readonly editingLeaveTypeId = signal<number | null>(null);
  leaveTypeDocMode: 'none' | 'always' | 'threshold' = 'none';
  leaveTypeDocThreshold = 1;
  leaveTypeForm: UpsertLeaveTypeConfigPayload = {
    code: '',
    nameVi: '',
    nameEn: '',
    minUnit: 'HalfDay',
    countMethod: 'WorkingDays',
    isPaid: true,
    deductsLeaveBalance: false,
    balanceType: 'None',
    allowProbation: true,
    genderRestriction: 'All',
    maxDaysPerRequest: null,
    maxDaysPerYear: null,
    requireDocThresholdDays: null,
    allowRetroactiveDays: 7,
    displayOrder: 20
  };

  minUnitLabel(unit: string): string {
    if (unit === 'Day') return 'LEAVE_TYPES.UNIT_DAY';
    if (unit === 'Hour') return 'LEAVE_TYPES.UNIT_HOUR';
    return 'LEAVE_TYPES.UNIT_HALF_DAY';
  }

  openLeaveTypeDrawer(item: LeaveTypeConfigItem | null): void {
    if (item) {
      this.editingLeaveTypeId.set(item.id);
      this.leaveTypeForm = {
        code: item.code,
        nameVi: item.nameVi,
        nameEn: item.nameEn,
        minUnit: item.minUnit,
        countMethod: item.countMethod,
        isPaid: item.isPaid,
        deductsLeaveBalance: item.deductsLeaveBalance,
        balanceType: item.balanceType,
        allowProbation: item.allowProbation,
        genderRestriction: item.genderRestriction,
        maxDaysPerRequest: item.maxDaysPerRequest ?? null,
        maxDaysPerYear: item.maxDaysPerYear ?? null,
        requireDocThresholdDays: item.requireDocThresholdDays ?? null,
        allowRetroactiveDays: item.allowRetroactiveDays,
        displayOrder: item.displayOrder
      };
      if (item.requireDocThresholdDays === null || item.requireDocThresholdDays === undefined) {
        this.leaveTypeDocMode = 'none';
        this.leaveTypeDocThreshold = 1;
      } else if (item.requireDocThresholdDays === 0) {
        this.leaveTypeDocMode = 'always';
        this.leaveTypeDocThreshold = 1;
      } else {
        this.leaveTypeDocMode = 'threshold';
        this.leaveTypeDocThreshold = item.requireDocThresholdDays;
      }
    } else {
      this.editingLeaveTypeId.set(null);
      this.leaveTypeDocMode = 'none';
      this.leaveTypeDocThreshold = 1;
      this.leaveTypeForm = {
        code: '',
        nameVi: '',
        nameEn: '',
        minUnit: 'HalfDay',
        countMethod: 'WorkingDays',
        isPaid: true,
        deductsLeaveBalance: false,
        balanceType: 'None',
        allowProbation: true,
        genderRestriction: 'All',
        maxDaysPerRequest: null,
        maxDaysPerYear: null,
        requireDocThresholdDays: null,
        allowRetroactiveDays: 7,
        displayOrder: (this.host.adminLeaveTypes().length || 10) + 1
      };
    }
    this.showLeaveTypeDrawer.set(true);
  }

  submitLeaveType(): void {
    if (!this.leaveTypeForm.code.trim() || !this.leaveTypeForm.nameVi.trim() || !this.leaveTypeForm.nameEn.trim()) {
      this.toastService.show('Lỗi', this.translate.instant('VALIDATION.REQUIRED'), 'danger');
      return;
    }
    const payload: UpsertLeaveTypeConfigPayload = {
      ...this.leaveTypeForm,
      code: this.leaveTypeForm.code.trim(),
      nameVi: this.leaveTypeForm.nameVi.trim(),
      nameEn: this.leaveTypeForm.nameEn.trim(),
      deductsLeaveBalance: this.leaveTypeForm.balanceType !== 'None',
      requireDocThresholdDays:
        this.leaveTypeDocMode === 'none'
          ? null
          : this.leaveTypeDocMode === 'always'
            ? 0
            : Number(this.leaveTypeDocThreshold || 1)
    };
    this.savingLeaveType.set(true);
    const id = this.editingLeaveTypeId();
    const obs = id
      ? this.attendanceService.updateAdminLeaveType(id, payload)
      : this.attendanceService.createAdminLeaveType(payload);
    obs.subscribe({
      next: (res) => {
        this.savingLeaveType.set(false);
        if (res.success) {
          this.toastService.show('Thành công', this.translate.instant('LEAVE_TYPES.SAVED_MSG'), 'success');
          this.showLeaveTypeDrawer.set(false);
          this.host.loadAdminLeaveTypes();
        }
      },
      error: (err) => {
        this.savingLeaveType.set(false);
        this.toastService.show('Lỗi', err?.error?.message ?? this.translate.instant('VALIDATION.INVALID'), 'danger');
      }
    });
  }

  toggleLeaveType(item: LeaveTypeConfigItem): void {
    this.togglingLeaveTypeId.set(item.id);
    this.attendanceService.toggleAdminLeaveType(item.id).subscribe({
      next: (res) => {
        this.togglingLeaveTypeId.set(null);
        if (res.success && res.data) {
          this.host.adminLeaveTypes.update((list) => list.map((x) => (x.id === item.id ? res.data! : x)));
          this.toastService.show('Thành công', this.translate.instant('LEAVE_TYPES.TOGGLED_MSG'), 'success');
        }
      },
      error: () => this.togglingLeaveTypeId.set(null)
    });
  }
}
