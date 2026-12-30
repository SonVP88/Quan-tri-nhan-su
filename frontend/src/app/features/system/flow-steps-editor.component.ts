import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { ArrowDown, ArrowUp, Flag, GripVertical, LucideAngularModule, Pencil, Plus, Send, Trash2 } from 'lucide-angular';
import { ApprovalFormFieldRule, ApprovalNodeRule } from '../../core/services/admin-settings.service';
import { FlowNodeFormComponent } from './flow-node-form.component';
import { FlowLookups, MODES, approverLabel, conditionText, mayHaveMany, newNode } from './flow-config';

/** Sơ đồ các bước duyệt: mỗi bước là một thẻ tóm tắt, bấm Sửa để mở phần cài đặt của bước. */
@Component({
  selector: 'app-flow-steps-editor',
  standalone: true,
  imports: [LucideAngularModule, FlowNodeFormComponent],
  host: { class: 'block text-[13px]' },
  template: `
    <div class="flex items-center gap-3">
      <span class="w-8 h-8 rounded-full bg-lark-canvas text-lark-subtext flex items-center justify-center shrink-0"><lucide-icon [img]="SendIcon" class="w-4 h-4"></lucide-icon></span>
      <span class="font-medium text-lark-text">Nhân viên gửi đơn</span>
    </div>
    @for (node of nodes; track node.id; let i = $index) {
      <div class="ml-[15px] h-9 border-l-2 border-lark-border flex items-center">
        <button type="button" (click)="insert(i)" [attr.aria-label]="'Chèn bước trước bước ' + (i + 1)" title="Chèn bước vào đây"
          class="relative after:absolute after:-inset-2 -ml-[11px] w-5 h-5 rounded-full bg-lark-surface border border-lark-border text-lark-muted hover:border-lark-primary hover:text-lark-primary flex items-center justify-center">
          <lucide-icon [img]="PlusIcon" class="w-3 h-3"></lucide-icon>
        </button>
      </div>
      <div
        data-testid="flow-step"
        class="rounded-[8px] border bg-lark-surface transition-colors"
        [class]="(over() === i && dragging() !== i) || editing() === node.id ? 'border-lark-primary' : 'border-lark-border'"
        [class.opacity-50]="dragging() === i"
        [draggable]="grabbed() === i"
        (dragstart)="dragging.set(i); $event.dataTransfer?.setData('text/plain', '' + i)"
        (dragover)="$event.preventDefault(); over.set(i)"
        (drop)="$event.preventDefault(); drop(i)"
        (dragend)="endDrag()"
      >
        <div class="p-3 flex flex-wrap sm:flex-nowrap gap-2.5">
          <span (mousedown)="grabbed.set(i)" (mouseup)="grabbed.set(null)" title="Kéo để đổi thứ tự" class="hidden sm:flex items-center text-lark-muted cursor-grab shrink-0">
            <lucide-icon [img]="GripIcon" class="w-4 h-4"></lucide-icon>
          </span>
          <button type="button" (click)="toggle(node.id)" [attr.aria-expanded]="editing() === node.id" class="basis-full sm:basis-auto flex-1 min-w-0 text-left">
            <span class="block text-[12px] text-lark-subtext">Bước {{ i + 1 }}</span>
            <span class="block font-semibold" [class]="node.approvers.length ? 'text-lark-text' : 'text-lark-danger'">{{ names(node) || 'Chưa chọn người duyệt' }}</span>
            @if (many(node)) { <span class="block text-[12px] text-lark-subtext">{{ modeText(node) }}</span> }
            @if (node.conditions.length) { <span class="block text-[12px] text-lark-warning font-medium">Chỉ khi {{ when(node) }}</span> }
          </button>
          <div class="flex items-start gap-0.5 shrink-0 text-lark-subtext ml-auto">
            <button type="button" (click)="toggle(node.id)" data-testid="edit-step" class="h-7 px-2 rounded-[6px] text-lark-primary font-medium hover:bg-lark-light inline-flex items-center gap-1">
              @if (editing() !== node.id) { <lucide-icon [img]="EditIcon" class="w-3.5 h-3.5"></lucide-icon> }
              {{ editing() === node.id ? 'Xong' : 'Sửa' }}
            </button>
            <button type="button" title="Đưa lên trước" aria-label="Đưa lên trước" [disabled]="i === 0" (click)="move(i, i - 1)" class="w-7 h-7 rounded-[6px] hover:bg-lark-rowHover disabled:opacity-30 flex items-center justify-center"><lucide-icon [img]="UpIcon" class="w-4 h-4"></lucide-icon></button>
            <button type="button" title="Đưa xuống sau" aria-label="Đưa xuống sau" [disabled]="i === nodes.length - 1" (click)="move(i, i + 1)" class="w-7 h-7 rounded-[6px] hover:bg-lark-rowHover disabled:opacity-30 flex items-center justify-center"><lucide-icon [img]="DownIcon" class="w-4 h-4"></lucide-icon></button>
            @if (nodes.length > 1) {
              <button type="button" title="Xóa bước" aria-label="Xóa bước" (click)="remove(i)" class="w-7 h-7 rounded-[6px] hover:bg-lark-dangerBg hover:text-lark-danger flex items-center justify-center"><lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon></button>
            }
          </div>
        </div>
        @if (editing() === node.id) {
          <app-flow-node-form class="p-3 sm:p-4 border-t border-lark-border bg-lark-canvas/40 rounded-b-[8px]" [node]="node" [requestType]="requestType" [formFields]="formFields" [lookupData]="lookups" (changed)="nodesChange.emit(nodes)"></app-flow-node-form>
        }
      </div>
    }
    <div class="ml-[15px] h-11 border-l-2 border-lark-border flex items-center">
      <button type="button" (click)="insert(nodes.length)" class="ml-4 h-7 px-2.5 rounded-[6px] text-lark-primary font-medium hover:bg-lark-light inline-flex items-center gap-1">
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
  readonly EditIcon = Pencil;
  readonly FlagIcon = Flag;

  @Input({ required: true }) nodes: ApprovalNodeRule[] = [];
  @Input({ required: true }) requestType = '';
  @Input() formFields: ApprovalFormFieldRule[] = [];
  @Input({ required: true }) lookups!: FlowLookups;
  @Output() readonly nodesChange = new EventEmitter<ApprovalNodeRule[]>();

  readonly editing = signal<string | null>(null);
  /** Chỉ cho kéo khi nhấn vào tay nắm, để vẫn bấm và chọn được ô bên trong. */
  readonly grabbed = signal<number | null>(null);
  readonly dragging = signal<number | null>(null);
  readonly over = signal<number | null>(null);
  readonly many = mayHaveMany;

  names(node: ApprovalNodeRule): string { return node.approvers.map((a) => approverLabel(a, this.lookups)).join(', '); }
  modeText(node: ApprovalNodeRule): string { return MODES.find((m) => m.value === node.mode)?.label ?? ''; }
  when(node: ApprovalNodeRule): string { return conditionText(node.conditions, this.requestType, this.formFields, this.lookups); }
  toggle(id: string): void { this.editing.set(this.editing() === id ? null : id); }

  insert(at: number): void {
    const node = newNode();
    this.emit([...this.nodes.slice(0, at), node, ...this.nodes.slice(at)]);
    this.editing.set(node.id);
  }

  remove(i: number): void { this.emit(this.nodes.filter((_, x) => x !== i)); }

  move(from: number, to: number): void {
    const next = [...this.nodes];
    next.splice(to, 0, ...next.splice(from, 1));
    this.emit(next);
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

  private emit(nodes: ApprovalNodeRule[]): void {
    this.nodes = nodes;
    this.nodesChange.emit(nodes);
  }
}
