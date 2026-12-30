import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApprovalSubmitScope, ApprovalTemplateRuleItem } from '../../core/services/admin-settings.service';
import { PeopleSelectComponent } from '../../shared/components/people-select/people-select.component';
import { FlowLookups, hideableFields, toggled } from './flow-config';

/** Ai được gửi mẫu đơn, còn được thu hồi, hủy, sửa đến khi nào và người nhận bản sao thấy gì. */
@Component({
  selector: 'app-flow-options',
  standalone: true,
  imports: [FormsModule, PeopleSelectComponent],
  host: { class: 'block text-[13px] space-y-5 max-w-3xl' },
  template: `
    <section>
      <h4 class="font-semibold text-lark-text mb-2">Ai được gửi đơn này</h4>
      <div class="flex flex-wrap gap-x-5 gap-y-2">
        <label class="inline-flex items-center gap-2 cursor-pointer"><input type="radio" name="scope" [checked]="!limited" (change)="setLimited(false)" /> Mọi nhân viên</label>
        <label class="inline-flex items-center gap-2 cursor-pointer"><input type="radio" name="scope" [checked]="limited" (change)="setLimited(true)" data-testid="scope-limited" /> Chỉ những người sau</label>
      </div>
      @if (limited) {
        <div class="mt-3 p-3.5 rounded-[8px] border border-lark-border space-y-4">
          <p class="text-[12px]" [class]="chosen() ? 'text-lark-subtext' : 'text-lark-warning'">{{ chosen() ? 'Thuộc một trong các nhóm dưới đây là gửi được. Phòng ban gồm cả các nhóm trực thuộc.' : 'Chưa chọn ai nên mọi nhân viên vẫn gửi được.' }}</p>
          <fieldset>
            <legend class="text-[12px] text-lark-subtext mb-1.5">Phòng ban</legend>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              @for (d of lookups.departments; track d.value) {
                <label class="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" [checked]="scope.departmentIds.includes(+d.value)" (change)="toggleDepartment(+d.value)" class="rounded border-lark-border" /> {{ d.label }}</label>
              }
            </div>
          </fieldset>
          <fieldset>
            <legend class="text-[12px] text-lark-subtext mb-1.5">Vai trò</legend>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              @for (r of lookups.roles; track r.value) {
                <label class="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" [checked]="scope.roleCodes.includes(r.value)" (change)="scope.roleCodes = toggle(scope.roleCodes, r.value); emit()" class="rounded border-lark-border" /> {{ r.label }}</label>
              }
            </div>
          </fieldset>
          <div>
            <span class="block text-[12px] text-lark-subtext mb-1.5">Người cụ thể</span>
            <app-people-select [options]="lookups.people" [(ngModel)]="scope.employeeIds" (ngModelChange)="emit()" />
          </div>
        </div>
      }
    </section>

    <section class="pt-5 border-t border-lark-border">
      <h4 class="font-semibold text-lark-text mb-2">Sau khi gửi, người gửi được</h4>
      <div class="space-y-2.5">
        <label class="flex items-center gap-2 cursor-pointer"><input type="checkbox" [(ngModel)]="template.allowWithdraw" (ngModelChange)="changed.emit()" class="rounded border-lark-border" /> Thu hồi khi đơn chưa duyệt xong</label>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <label class="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" [(ngModel)]="template.allowRevoke" (ngModelChange)="changed.emit()" class="rounded border-lark-border" /> Xin hủy đơn đã duyệt</label>
          @if (template.allowRevoke) {
            <span class="inline-flex items-center gap-1.5 text-lark-subtext">trong <input type="number" min="0" max="3650" [(ngModel)]="template.revokeWithinDays" (ngModelChange)="changed.emit()" aria-label="Số ngày được xin hủy" data-testid="revoke-days" class="w-16 h-[32px] px-2 border border-lark-border rounded-[6px] text-center text-lark-text" /> ngày sau khi duyệt{{ template.revokeWithinDays ? '' : ' (0 là không giới hạn)' }}</span>
          }
        </div>
        @if (modifiable) {
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <label class="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" [(ngModel)]="template.allowModify" (ngModelChange)="changed.emit()" class="rounded border-lark-border" /> Sửa đơn đã duyệt một lần</label>
            @if (template.allowModify) {
              <span class="inline-flex items-center gap-1.5 text-lark-subtext">trong <input type="number" min="0" max="3650" [(ngModel)]="template.modifyWithinDays" (ngModelChange)="changed.emit()" aria-label="Số ngày được sửa đơn" class="w-16 h-[32px] px-2 border border-lark-border rounded-[6px] text-center text-lark-text" /> ngày sau khi duyệt{{ template.modifyWithinDays ? '' : ' (0 là không giới hạn)' }}</span>
            }
          </div>
        }
      </div>
      <p class="mt-2 text-[12px] text-lark-subtext">Hủy đơn cần mọi người đã duyệt đồng ý. {{ modifiable ? 'Đơn sửa được duyệt lại từ đầu, duyệt xong mới thay đơn cũ.' : '' }}</p>
    </section>

    <section class="pt-5 border-t border-lark-border">
      <h4 class="font-semibold text-lark-text mb-2">Không cho người nhận bản sao thấy</h4>
      <div class="flex flex-wrap gap-x-5 gap-y-2">
        @for (f of hideable(); track f.value) {
          <label class="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" [checked]="(template.ccHiddenFields ?? []).includes(f.value)" (change)="template.ccHiddenFields = toggle(template.ccHiddenFields, f.value); changed.emit()" class="rounded border-lark-border" /> {{ f.label }}</label>
        }
      </div>
    </section>
  `
})
export class FlowOptionsComponent {
  readonly toggle = toggled;
  template!: ApprovalTemplateRuleItem;
  scope: ApprovalSubmitScope = { departmentIds: [], roleCodes: [], employeeIds: [] };
  limited = false;

  @Input({ required: true }) set tpl(value: ApprovalTemplateRuleItem) {
    this.template = value;
    this.scope = value.submitScope ?? { departmentIds: [], roleCodes: [], employeeIds: [] };
    this.limited = this.chosen() > 0;
  }
  @Input({ required: true }) lookups!: FlowLookups;
  @Output() readonly changed = new EventEmitter<void>();

  get modifiable(): boolean { return ['Leave', 'WFH', 'BusinessTrip'].includes(this.template.requestType); }
  chosen(): number { return this.scope.departmentIds.length + this.scope.roleCodes.length + this.scope.employeeIds.length; }
  hideable() { return hideableFields(this.template.requestType, this.template.formFields ?? []); }

  setLimited(value: boolean): void {
    this.limited = value;
    if (value) return;
    this.scope = { departmentIds: [], roleCodes: [], employeeIds: [] };
    this.emit();
  }

  toggleDepartment(id: number): void {
    const list = this.scope.departmentIds;
    this.scope.departmentIds = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    this.emit();
  }

  emit(): void {
    this.template.submitScope = this.scope;
    this.changed.emit();
  }
}
