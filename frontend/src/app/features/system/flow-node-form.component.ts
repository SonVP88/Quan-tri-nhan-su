import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChevronDown, LucideAngularModule, Trash2, X } from 'lucide-angular';
import { ApprovalConditionRule, ApprovalFormFieldRule, ApprovalNodeRule } from '../../core/services/admin-settings.service';
import { EmployeePickerComponent } from '../../shared/components/employee-picker/employee-picker.component';
import {
  FlowLookups, MODES, NUMBER_OPS, TEXT_OPS, approverGroups, approverLabel, conditionFields, conditionValues, hideableFields, mayHaveMany, toggled
} from './flow-config';

/** Cài đặt của một bước duyệt: ai duyệt, duyệt thế nào, khi nào cần và được làm gì. */
@Component({
  selector: 'app-flow-node-form',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, EmployeePickerComponent],
  host: { class: 'block text-[13px] space-y-4', 'data-testid': 'node-form' },
  template: `
    <div>
      <div class="font-medium text-lark-text mb-1.5">Ai duyệt</div>
      <div class="flex flex-wrap items-center gap-1.5">
        @for (a of node.approvers; track a) {
          <span class="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-lark-light text-lark-primary font-medium">
            {{ label(a) }}
            <button type="button" (click)="removeApprover(a)" [attr.aria-label]="'Bỏ ' + label(a)" class="w-5 h-5 rounded-full hover:bg-lark-surface flex items-center justify-center">
              <lucide-icon [img]="XIcon" class="w-3 h-3"></lucide-icon>
            </button>
          </span>
        } @empty { <span class="text-lark-danger">Chưa chọn người duyệt</span> }
        @if (node.approvers[0] !== 'RequesterChoice') {
          <select #add aria-label="Thêm người duyệt vào bước" data-testid="add-approver" (change)="addApprover(add.value); add.value = ''" class="w-[200px] sm:w-[160px] h-7 px-2 rounded-full border border-lark-border bg-lark-surface text-[12px]">
            <option value="">+ Thêm người duyệt</option>
            @for (g of groups; track g.label) {
              <optgroup [label]="g.label">
                @for (o of g.items; track o.value) {
                  @if (!node.approvers.includes(o.value)) { <option [value]="o.value">{{ o.label }}</option> }
                }
              </optgroup>
            }
          </select>
        }
      </div>
      @if (pickingUser) {
        <app-employee-picker class="block mt-2 max-w-sm" placeholder="Gõ tên người duyệt..." [options]="lookups.people" [ngModel]="null" (ngModelChange)="pickUser($event)" />
      }
    </div>

    @if (many()) {
      <label class="block">
        <span class="block font-medium text-lark-text mb-1.5">Khi bước có nhiều người</span>
        <select [(ngModel)]="node.mode" (ngModelChange)="changed.emit()" data-testid="node-mode" class="w-full max-w-sm h-[36px] px-3 border border-lark-border rounded-[6px] bg-lark-surface">
          @for (m of modes; track m.value) { <option [value]="m.value">{{ m.label }}</option> }
        </select>
      </label>
    }

    <div>
      <div class="font-medium text-lark-text mb-1.5">Khi nào cần bước này</div>
      @for (group of node.conditions; track group; let gi = $index) {
        @if (gi > 0) { <div class="my-1.5 text-[12px] font-medium text-lark-subtext">hoặc</div> }
        <div class="space-y-2 p-2.5 rounded-[6px] border border-lark-border bg-lark-surface">
          @for (c of group; track c; let ci = $index) {
            <div class="flex flex-wrap items-center gap-1.5">
              @if (ci > 0) { <span class="text-[12px] text-lark-subtext">và</span> }
              <select [ngModel]="c.field" (ngModelChange)="setField(c, $event)" aria-label="Điều kiện theo" data-testid="cond-field" class="h-[32px] px-2 border border-lark-border rounded-[6px] bg-lark-surface">
                @for (f of fields(); track f.value) { <option [value]="f.value">{{ f.label }}</option> }
              </select>
              <select [(ngModel)]="c.op" (ngModelChange)="changed.emit()" aria-label="So sánh" class="h-[32px] px-2 border border-lark-border rounded-[6px] bg-lark-surface">
                @for (o of ops(c); track o.value) { <option [value]="o.value">{{ o.label }}</option> }
              </select>
              @switch (kind(c)) {
                @case ('choice') {
                  <select [(ngModel)]="c.value" (ngModelChange)="changed.emit()" aria-label="Giá trị" class="flex-1 min-w-[130px] h-[32px] px-2 border border-lark-border rounded-[6px] bg-lark-surface">
                    <option value="">Chọn</option>
                    @for (v of values(c); track v.value) { <option [value]="v.value">{{ v.label }}</option> }
                  </select>
                }
                @case ('money') {
                  <input type="text" inputmode="numeric" [value]="money(c.value)" (change)="setMoney(c, $event)" aria-label="Số tiền" data-testid="cond-money" class="w-32 h-[32px] px-2 border border-lark-border rounded-[6px] text-right" /> ₫
                }
                @default {
                  <input [type]="kind(c) === 'number' ? 'number' : 'text'" step="0.5" [ngModel]="c.value" (ngModelChange)="c.value = text($event); changed.emit()" aria-label="Giá trị" data-testid="cond-value" class="w-28 h-[32px] px-2 border border-lark-border rounded-[6px]" />
                }
              }
              <button type="button" (click)="removeCondition(gi, ci)" aria-label="Bỏ điều kiện" class="w-7 h-7 rounded-[6px] text-lark-subtext hover:text-lark-danger hover:bg-lark-dangerBg flex items-center justify-center">
                <lucide-icon [img]="TrashIcon" class="w-3.5 h-3.5"></lucide-icon>
              </button>
            </div>
          }
          <button type="button" (click)="group.push(blank()); changed.emit()" class="text-[12px] font-medium text-lark-primary hover:underline">+ và điều kiện khác</button>
        </div>
      } @empty {
        <p class="text-lark-subtext">Luôn cần, với mọi đơn.</p>
      }
      <button type="button" (click)="node.conditions.push([blank()]); changed.emit()" data-testid="add-condition" class="mt-1.5 text-[13px] font-medium text-lark-primary hover:underline">
        {{ node.conditions.length ? '+ hoặc nhóm điều kiện khác' : '+ Chỉ cần khi có điều kiện' }}
      </button>
    </div>

    <details class="group border-t border-lark-border pt-3">
      <summary class="flex items-center gap-1.5 cursor-pointer list-none font-medium text-lark-text">
        <lucide-icon [img]="DownIcon" class="w-4 h-4 transition-transform -rotate-90 group-open:rotate-0"></lucide-icon>
        Quyền và trường hợp đặc biệt
        @if (specials(); as n) { <span class="text-[12px] font-normal text-lark-subtext">({{ n }} mục khác mặc định)</span> }
      </summary>
      <div class="pt-3 space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label class="block">
            <span class="block text-[12px] text-lark-subtext mb-1">Không tìm được người duyệt thì</span>
            <select [ngModel]="node.whenEmpty.startsWith('User') ? 'User' : node.whenEmpty" (ngModelChange)="node.whenEmpty = $event; changed.emit()" data-testid="when-empty" class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] bg-lark-surface">
              <option value="Admin">Chuyển cho quản trị viên</option>
              <option value="Skip">Bỏ qua bước này</option>
              <option value="User">Chuyển cho người cụ thể</option>
            </select>
            @if (node.whenEmpty.startsWith('User')) {
              <app-employee-picker class="block mt-1.5" placeholder="Gõ tên người duyệt thay..." [options]="lookups.people" [ngModel]="emptyUser()" (ngModelChange)="node.whenEmpty = $event ? 'User:' + $event : 'User'; changed.emit()" />
            }
          </label>
          <label class="block">
            <span class="block text-[12px] text-lark-subtext mb-1">Người duyệt chính là người gửi thì</span>
            <select [(ngModel)]="node.whenRequester" (ngModelChange)="changed.emit()" class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] bg-lark-surface">
              <option value="Skip">Bỏ qua người đó</option>
              <option value="DirectManager">Chuyển cho quản lý trực tiếp của họ</option>
              <option value="DepartmentHead">Chuyển cho trưởng phòng</option>
            </select>
          </label>
        </div>
        <fieldset>
          <legend class="text-[12px] text-lark-subtext mb-1.5">Người duyệt bước này</legend>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
            @for (r of rights; track r.key) {
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="node[r.key]" (ngModelChange)="changed.emit()" class="rounded border-lark-border" /> {{ r.label }}
              </label>
            }
          </div>
        </fieldset>
        <fieldset>
          <legend class="text-[12px] text-lark-subtext mb-1.5">Không cho người duyệt bước này thấy</legend>
          <div class="flex flex-wrap gap-x-4 gap-y-2">
            @for (f of hideable(); track f.value) {
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [checked]="node.hiddenFields.includes(f.value)" (change)="node.hiddenFields = toggle(node.hiddenFields, f.value); changed.emit()" class="rounded border-lark-border" /> {{ f.label }}
              </label>
            }
          </div>
        </fieldset>
        @if (editable().length > 0) {
          <fieldset>
            <legend class="text-[12px] text-lark-subtext mb-1.5">Được sửa khi duyệt</legend>
            <div class="flex flex-wrap gap-x-4 gap-y-2">
              @for (f of editable(); track f.value) {
                <label class="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" [checked]="node.editableFields.includes(f.value)" (change)="node.editableFields = toggle(node.editableFields, f.value); changed.emit()" class="rounded border-lark-border" /> {{ f.label }}
                </label>
              }
            </div>
          </fieldset>
        }
      </div>
    </details>
  `
})
export class FlowNodeFormComponent {
  readonly XIcon = X;
  readonly TrashIcon = Trash2;
  readonly DownIcon = ChevronDown;
  readonly modes = MODES;
  readonly toggle = toggled;
  readonly rights = [
    { key: 'allowTransfer', label: 'Được chuyển người khác duyệt', usual: true },
    { key: 'allowAddApprover', label: 'Được thêm người duyệt', usual: true },
    { key: 'allowReturn', label: 'Được trả lại đơn', usual: true },
    { key: 'requireComment', label: 'Phải ghi ý kiến khi duyệt', usual: false },
    { key: 'requireSignature', label: 'Phải ký tên khi duyệt', usual: false }
  ] as const;

  @Input({ required: true }) node!: ApprovalNodeRule;
  @Input({ required: true }) requestType = '';
  @Input() formFields: ApprovalFormFieldRule[] = [];
  @Input({ required: true }) set lookupData(value: FlowLookups) {
    this.lookups = value;
    this.groups = approverGroups(value);
  }
  @Output() readonly changed = new EventEmitter<void>();

  lookups!: FlowLookups;
  groups: ReturnType<typeof approverGroups> = [];
  pickingUser = false;

  label(source: string): string { return approverLabel(source, this.lookups); }
  many(): boolean { return mayHaveMany(this.node); }
  fields() { return conditionFields(this.requestType, this.formFields); }
  values(c: ApprovalConditionRule) { return conditionValues(c.field, this.formFields, this.lookups); }
  hideable() { return hideableFields(this.requestType, this.formFields); }
  editable() { return this.hideable().filter((f) => f.value.startsWith('extra:') && !this.node.hiddenFields.includes(f.value)); }
  kind(c: ApprovalConditionRule) { return this.fields().find((f) => f.value === c.field)?.kind ?? 'text'; }
  ops(c: ApprovalConditionRule) { return ['number', 'money'].includes(this.kind(c)) ? NUMBER_OPS : TEXT_OPS; }
  text(value: unknown): string { return value === null || value === undefined ? '' : String(value); }
  money(value: string): string { return value ? Number(value).toLocaleString('vi-VN') : ''; }
  emptyUser(): number | null { return Number(this.node.whenEmpty.split(':')[1]) || null; }

  specials(): number {
    const n = this.node;
    return this.rights.filter((r) => n[r.key] !== r.usual).length + (n.hiddenFields.length ? 1 : 0) + (n.editableFields.length ? 1 : 0);
  }

  blank(): ApprovalConditionRule {
    const first = this.fields()[0];
    return { field: first.value, op: first.kind === 'number' || first.kind === 'money' ? 'gt' : 'eq', value: '' };
  }

  setField(c: ApprovalConditionRule, field: string): void {
    c.field = field;
    c.op = this.ops(c)[0].value;
    c.value = '';
    this.changed.emit();
  }

  setMoney(c: ApprovalConditionRule, event: Event): void {
    const input = event.target as HTMLInputElement;
    c.value = input.value.replace(/\D/g, '');
    input.value = this.money(c.value);
    this.changed.emit();
  }

  removeCondition(gi: number, ci: number): void {
    this.node.conditions[gi].splice(ci, 1);
    if (this.node.conditions[gi].length === 0) this.node.conditions.splice(gi, 1);
    this.changed.emit();
  }

  addApprover(source: string): void {
    if (!source) return;
    this.pickingUser = source === 'User';
    if (this.pickingUser) return;
    // Người gửi tự chọn thì không ghép với người duyệt định sẵn
    this.node.approvers = source === 'RequesterChoice' ? [source] : [...this.node.approvers, source];
    this.changed.emit();
  }

  pickUser(id: number | null): void {
    if (!id) return;
    this.pickingUser = false;
    const source = `User:${id}`;
    if (!this.node.approvers.includes(source)) this.node.approvers = [...this.node.approvers, source];
    this.changed.emit();
  }

  removeApprover(source: string): void {
    this.node.approvers = this.node.approvers.filter((a) => a !== source);
    this.changed.emit();
  }
}
