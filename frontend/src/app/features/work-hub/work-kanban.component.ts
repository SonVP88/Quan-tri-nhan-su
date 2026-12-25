import { CommonModule } from '@angular/common';
import { Component, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckSquare, GitBranch, MessageSquare, LucideAngularModule } from 'lucide-angular';
import { WorkTask } from '../../core/models/work-task.model';
import type { WorkHubComponent } from './work-hub.component';

/** Dự án: bảng kéo thả. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-work-kanban',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  host: { class: 'block' },
  template: `
    @if (host.activeView() === 'kanban') {
      @if (host.loadingTasks()) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-8 text-center text-[13px] text-lark-muted">
          Đang tải bảng công việc...
        </div>
      } @else {
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 items-start">
          @for (col of kanbanColumns; track col.key) {
            <div
              (dragover)="onColDragOver($event, col.key)"
              (dragleave)="onColDragLeave(col.key)"
              (drop)="onColDrop($event, col.key)"
              [ngClass]="dragOverCol() === col.key ? 'border-lark-primary bg-lark-light/40' : 'border-lark-border bg-lark-canvas'"
              class="border rounded-[8px] p-2.5 min-h-[260px] transition-colors"
            >
              <div class="flex items-center justify-between px-1 mb-2.5">
                <div class="flex items-center gap-1.5">
                  <span class="w-2 h-2 rounded-full" [ngClass]="col.dotClass"></span>
                  <span class="text-[13px] font-semibold text-lark-text">{{ col.label }}</span>
                </div>
                <span class="text-[11.5px] font-medium px-1.5 py-0.5 rounded bg-lark-surface border border-lark-border text-lark-subtext">
                  {{ tasksInColumn(col.key).length }}
                </span>
              </div>

              <div class="space-y-2">
                @for (t of tasksInColumn(col.key); track t.id) {
                  <div
                    draggable="true"
                    (dragstart)="onCardDragStart($event, t)"
                    (dragend)="onCardDragEnd()"
                    (click)="host.openTaskDetail(t.id)"
                    [class.opacity-50]="draggingTaskId() === t.id"
                    class="bg-lark-surface border border-lark-border rounded-[7px] p-3 hover:border-lark-primary/60 hover:shadow-xs cursor-grab active:cursor-grabbing transition-all"
                  >
                    <div class="flex items-center justify-between gap-1 mb-1.5">
                      <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" [ngClass]="host.taskTypeClass(t.taskType)">
                        {{ host.taskTypeLabel(t.taskType) }}
                      </span>
                      <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" [ngClass]="host.priorityClass(t.priority)">
                        {{ host.priorityLabel(t.priority) }}
                      </span>
                    </div>

                    <div class="text-[13.5px] font-medium text-lark-text leading-snug line-clamp-2">
                      #{{ t.id }} {{ t.title }}
                    </div>

                    @if (t.parentTaskId) {
                      <div class="mt-1 flex items-center gap-1 text-[11px] text-lark-muted truncate">
                        <lucide-icon [img]="GitBranchIcon" class="w-3 h-3 shrink-0"></lucide-icon>
                        <span class="truncate">Con của #{{ t.parentTaskId }}</span>
                      </div>
                    }

                    @if (t.projectName) {
                      <div class="mt-1.5 text-[11.5px] text-lark-subtext truncate">
                        <span class="font-medium text-lark-primary">[{{ t.projectCode }}]</span>
                        {{ t.phaseName ? ' · ' + t.phaseName : '' }}
                      </div>
                    }

                    <div class="mt-2.5 pt-2 border-t border-lark-border/70 flex items-center justify-between gap-2 text-[11.5px] text-lark-subtext">
                      <span class="truncate">{{ t.assigneeName || 'Chưa giao' }}</span>
                      @if (t.deadline) {
                        <span class="shrink-0 font-medium" [ngClass]="host.deadlineClass(t.deadlineState)">
                          {{ host.formatDate(t.deadline) }}
                        </span>
                      }
                    </div>

                    <div class="mt-1.5 flex items-center justify-between text-[11px] text-lark-muted">
                      <div class="flex items-center gap-2.5">
                        @if (t.subTaskCount > 0) {
                          <span class="inline-flex items-center gap-0.5">
                            <lucide-icon [img]="GitBranchIcon" class="w-3 h-3"></lucide-icon>
                            {{ t.subTaskDoneCount }}/{{ t.subTaskCount }}
                          </span>
                        }
                        @if (t.checklistCount > 0) {
                          <span class="inline-flex items-center gap-0.5">
                            <lucide-icon [img]="CheckSquareIcon" class="w-3 h-3"></lucide-icon>
                            {{ t.checklistDoneCount }}/{{ t.checklistCount }}
                          </span>
                        }
                        @if (t.commentCount > 0) {
                          <span class="inline-flex items-center gap-0.5">
                            <lucide-icon [img]="MessageIcon" class="w-3 h-3"></lucide-icon>
                            {{ t.commentCount }}
                          </span>
                        }
                      </div>

                      <select
                        [ngModel]="t.status"
                        (click)="$event.stopPropagation()"
                        (ngModelChange)="host.quickChangeStatus(t, $event)"
                        class="text-[11px] bg-lark-canvas border border-lark-border rounded px-1 py-0.5 text-lark-text"
                      >
                        @for (s of host.statusesFor(t.taskType); track s) {
                          <option [value]="s">{{ host.statusLabel(s) }}</option>
                        }
                      </select>
                    </div>
                  </div>
                }

                @if (tasksInColumn(col.key).length === 0) {
                  <div class="text-center py-6 text-[12px] text-lark-muted">Không có công việc</div>
                }
              </div>
            </div>
          }
        </div>
      }
    }
  `
})
export class WorkKanbanComponent {
  @Input({ required: true }) host!: WorkHubComponent;

  readonly GitBranchIcon = GitBranch;
  readonly CheckSquareIcon = CheckSquare;
  readonly MessageIcon = MessageSquare;

  readonly kanbanColumns = [
    { key: 'Todo', label: 'Chờ làm', dotClass: 'bg-slate-400' },
    { key: 'InProgress', label: 'Đang làm', dotClass: 'bg-blue-500' },
    { key: 'Review', label: 'Chờ duyệt / Kiểm thử', dotClass: 'bg-amber-500' },
    { key: 'Done', label: 'Hoàn thành', dotClass: 'bg-emerald-500' },
    { key: 'Cancelled', label: 'Đã huỷ', dotClass: 'bg-rose-400' }
  ];
  readonly draggingTaskId = signal<number | null>(null);
  readonly dragOverCol = signal<string | null>(null);

  tasksInColumn(colKey: string): WorkTask[] {
    return this.host.tasks().filter((t) => {
      if (colKey === 'Review') return ['Review', 'Fixed', 'Testing'].includes(t.status);
      if (colKey === 'InProgress') return ['InProgress', 'Reopened'].includes(t.status);
      return t.status === colKey;
    });
  }

  onCardDragStart(event: DragEvent, task: WorkTask) {
    this.draggingTaskId.set(task.id);
    event.dataTransfer?.setData('text/plain', String(task.id));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onCardDragEnd() {
    this.draggingTaskId.set(null);
    this.dragOverCol.set(null);
  }

  onColDragOver(event: DragEvent, colKey: string) {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    if (this.dragOverCol() !== colKey) this.dragOverCol.set(colKey);
  }

  onColDragLeave(colKey: string) {
    if (this.dragOverCol() === colKey) this.dragOverCol.set(null);
  }

  onColDrop(event: DragEvent, colKey: string) {
    event.preventDefault();
    const idStr = event.dataTransfer?.getData('text/plain');
    const id = idStr ? Number(idStr) : this.draggingTaskId();
    this.draggingTaskId.set(null);
    this.dragOverCol.set(null);
    if (!id) return;
    const task = this.host.tasks().find((t) => t.id === id);
    if (!task) return;
    const targetStatus = colKey === 'Review' && task.taskType === 'Bug' ? 'Testing' : colKey;
    if (task.status === targetStatus) return;
    this.host.quickChangeStatus(task, targetStatus);
  }
}
