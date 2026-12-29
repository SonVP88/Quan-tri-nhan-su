import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { ArrowDown, ArrowUp, Flag, GripVertical, LucideAngularModule, Plus, Send, Trash2, X } from 'lucide-angular';

export const APPROVER_ROLES = [
  { value: 'DirectManager', label: 'Quản lý trực tiếp' },
  { value: 'DepartmentHead', label: 'Trưởng phòng' },
  { value: 'HR', label: 'Nhân sự' },
  { value: 'CB', label: 'Lương & Phúc lợi' },
  { value: 'SuperAdmin', label: 'Giám đốc' }
] as const;

/** Sửa chuỗi bước duyệt trên sơ đồ. Mỗi bước lưu dạng "HR" hoặc "DirectManager|HR" (duyệt song song). */
@Component({
  selector: 'app-flow-steps-editor',
  standalone: true,
  imports: [LucideAngularModule],
  host: { class: 'block text-[13px]' },
  template: `
    <div class="flex items-center gap-3">
      <span class="w-8 h-8 rounded-full bg-lark-canvas text-lark-subtext flex items-center justify-center shrink-0"><lucide-icon [img]="SendIcon" class="w-4 h-4"></lucide-icon></span>
      <span class="font-medium text-lark-text">Nhân viên gửi đơn</span>
    </div>
    @for (step of steps; track $index; let i = $index) {
      <div class="ml-[15px] h-9 border-l-2 border-lark-border flex items-center">
        <button type="button" (click)="insert(i)" [attr.aria-label]="'Chèn bước trước bước ' + (i + 1)" title="Chèn bước vào đây"
          class="relative after:absolute after:-inset-2 -ml-[11px] w-5 h-5 rounded-full bg-lark-surface border border-lark-border text-lark-muted hover:border-lark-primary hover:text-lark-primary flex items-center justify-center">
          <lucide-icon [img]="PlusIcon" class="w-3 h-3"></lucide-icon>
        </button>
      </div>
      <div
        data-testid="flow-step"
        class="rounded-[8px] border bg-lark-surface p-3 flex gap-2.5 transition-colors"
        [class]="over() === i && dragging() !== i ? 'border-lark-primary bg-lark-light/50' : 'border-lark-border'"
        [class.opacity-50]="dragging() === i"
        [draggable]="grabbed() === i"
        (dragstart)="dragging.set(i); $event.dataTransfer?.setData('text/plain', '' + i)"
        (dragover)="$event.preventDefault(); over.set(i)"
        (drop)="$event.preventDefault(); drop(i)"
        (dragend)="endDrag()"
      >
        <span (mousedown)="grabbed.set(i)" (mouseup)="grabbed.set(null)" title="Kéo để đổi thứ tự" class="hidden sm:flex items-center text-lark-muted cursor-grab shrink-0">
          <lucide-icon [img]="GripIcon" class="w-4 h-4"></lucide-icon>
        </span>
        <div class="flex-1 min-w-0 space-y-2">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span class="font-semibold text-lark-text">Bước {{ i + 1 }}</span>
            @if (roles(step).length > 1) {
              <span class="text-[12px] text-lark-subtext">cần cả {{ roles(step).length }} người đồng ý</span>
            }
            @if (noteFor?.(step, i); as note) {
              <span class="text-[12px] text-lark-warning font-medium">{{ note }}</span>
            }
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            @for (role of roles(step); track role) {
              <span class="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-lark-light text-lark-primary font-medium">
                {{ label(role) }}
                @if (roles(step).length > 1) {
                  <button type="button" (click)="removeRole(i, role)" class="w-5 h-5 rounded-full hover:bg-lark-surface flex items-center justify-center" [attr.aria-label]="'Bỏ người duyệt khỏi bước ' + (i + 1)">
                    <lucide-icon [img]="XIcon" class="w-3 h-3"></lucide-icon>
                  </button>
                } @else { <span class="w-1.5"></span> }
              </span>
            }
            <select [attr.aria-label]="'Đổi người duyệt bước ' + (i + 1)" data-testid="step-change" (change)="pick($event, i, false)" class="w-[104px] h-7 px-2 rounded-full border border-lark-border bg-lark-surface text-[12px] text-lark-subtext">
              <option value="">Đổi người</option>
              @for (r of available(step); track r.value) { <option [value]="r.value">{{ r.label }}</option> }
            </select>
            <select [attr.aria-label]="'Thêm người duyệt song song ở bước ' + (i + 1)" data-testid="step-parallel" (change)="pick($event, i, true)" class="w-[118px] h-7 px-2 rounded-full border border-lark-border bg-lark-surface text-[12px] text-lark-subtext">
              <option value="">+ Cùng duyệt</option>
              @for (r of available(step); track r.value) { <option [value]="r.value">{{ r.label }}</option> }
            </select>
          </div>
        </div>
        <div class="flex items-start gap-0.5 shrink-0 text-lark-subtext">
          <button type="button" title="Đưa lên trước" aria-label="Đưa lên trước" [disabled]="i === 0" (click)="move(i, i - 1)" class="w-7 h-7 rounded-[6px] hover:bg-lark-rowHover disabled:opacity-30 flex items-center justify-center"><lucide-icon [img]="UpIcon" class="w-4 h-4"></lucide-icon></button>
          <button type="button" title="Đưa xuống sau" aria-label="Đưa xuống sau" [disabled]="i === steps.length - 1" (click)="move(i, i + 1)" class="w-7 h-7 rounded-[6px] hover:bg-lark-rowHover disabled:opacity-30 flex items-center justify-center"><lucide-icon [img]="DownIcon" class="w-4 h-4"></lucide-icon></button>
          @if (steps.length > 1) {
            <button type="button" title="Xóa bước" aria-label="Xóa bước" (click)="remove(i)" class="w-7 h-7 rounded-[6px] hover:bg-lark-dangerBg hover:text-lark-danger flex items-center justify-center"><lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon></button>
          }
        </div>
      </div>
    }
    <div class="ml-[15px] h-11 border-l-2 border-lark-border flex items-center">
      <button type="button" (click)="insert(steps.length)" class="ml-4 h-7 px-2.5 rounded-[6px] text-lark-primary font-medium hover:bg-lark-light inline-flex items-center gap-1">
        <lucide-icon [img]="PlusIcon" class="w-3.5 h-3.5"></lucide-icon> Thêm bước duyệt
      </button>
    </div>
    <div class="flex items-center gap-3">
      <span class="w-8 h-8 rounded-full bg-lark-successBg text-lark-success flex items-center justify-center shrink-0"><lucide-icon [img]="FlagIcon" class="w-4 h-4"></lucide-icon></span>
      <span class="font-medium text-lark-text">Hoàn tất</span>
    </div>
  `
})
export class FlowStepsEditorComponent {
  readonly SendIcon = Send;
  readonly PlusIcon = Plus;
  readonly GripIcon = GripVertical;
  readonly UpIcon = ArrowUp;
  readonly DownIcon = ArrowDown;
  readonly TrashIcon = Trash2;
  readonly XIcon = X;
  readonly FlagIcon = Flag;

  @Input({ required: true }) steps: string[] = [];
  /** Điều kiện riêng của một bước, ví dụ "Chỉ khi nghỉ trên 2 ngày". */
  @Input() noteFor?: (step: string, index: number) => string;
  @Output() readonly stepsChange = new EventEmitter<string[]>();

  /** Chỉ cho kéo khi nhấn vào tay nắm, để vẫn bấm và chọn được ô bên trong. */
  readonly grabbed = signal<number | null>(null);
  readonly dragging = signal<number | null>(null);
  readonly over = signal<number | null>(null);

  roles(step: string): string[] {
    return step.split('|').map((r) => r.trim()).filter(Boolean);
  }

  label(role: string): string {
    return role === 'Director' ? 'Giám đốc' : APPROVER_ROLES.find((r) => r.value === role)?.label ?? 'Vai trò không còn dùng';
  }

  available(step: string) {
    const used = this.roles(step);
    return APPROVER_ROLES.filter((r) => !used.includes(r.value));
  }

  insert(at: number): void {
    const unused = APPROVER_ROLES.find((r) => ['HR', 'CB', 'SuperAdmin'].includes(r.value) && !this.steps.some((s) => this.roles(s).includes(r.value)));
    this.emit([...this.steps.slice(0, at), unused?.value ?? 'HR', ...this.steps.slice(at)]);
  }

  remove(i: number): void {
    this.emit(this.steps.filter((_, x) => x !== i));
  }

  move(from: number, to: number): void {
    const next = [...this.steps];
    next.splice(to, 0, ...next.splice(from, 1));
    this.emit(next);
  }

  pick(event: Event, i: number, parallel: boolean): void {
    const select = event.target as HTMLSelectElement;
    const role = select.value;
    select.value = '';
    if (role) this.replace(i, parallel ? [...this.roles(this.steps[i]), role] : [role]);
  }

  removeRole(i: number, role: string): void {
    this.replace(i, this.roles(this.steps[i]).filter((r) => r !== role));
  }

  drop(to: number): void {
    const from = this.dragging();
    this.endDrag();
    if (from !== null && from !== to) this.move(from, to);
  }

  endDrag(): void {
    this.grabbed.set(null);
    this.dragging.set(null);
    this.over.set(null);
  }

  private replace(i: number, roles: string[]): void {
    this.emit(this.steps.map((s, x) => (x === i ? roles.join('|') : s)));
  }

  private emit(steps: string[]): void {
    this.steps = steps;
    this.stepsChange.emit(steps);
  }
}
