import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { WorkHubComponent } from './work-hub.component';

/** Dự án: danh sách công việc. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-work-list',
  standalone: true,
  imports: [CommonModule, FormsModule],
  host: { class: 'block' },
  template: `
    @if (host.activeView() === 'list') {
      <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-lark-border bg-lark-canvas/60 text-[12px] font-semibold text-lark-subtext">
              <th class="py-2.5 px-3">Công việc</th>
              <th class="py-2.5 px-3">Dự án / Giai đoạn</th>
              <th class="py-2.5 px-3">Loại &amp; Ưu tiên</th>
              <th class="py-2.5 px-3">Phụ trách</th>
              <th class="py-2.5 px-3">Hạn chót</th>
              <th class="py-2.5 px-3">Trạng thái</th>
              <th class="py-2.5 px-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-lark-border text-[13px]">
            @for (t of host.tasks(); track t.id) {
              <tr class="hover:bg-lark-rowHover transition-colors">
                <td class="py-2.5 px-3 max-w-[320px]">
                  <button
                    type="button"
                    (click)="host.openTaskDetail(t.id)"
                    class="text-left font-medium text-lark-text hover:text-lark-primary block truncate max-w-full"
                  >
                    #{{ t.id }} {{ t.title }}
                  </button>
                  <div class="flex items-center gap-2.5 mt-0.5 text-[11.5px] text-lark-muted">
                    @if (t.parentTaskId) {
                      <span>↳ Con của #{{ t.parentTaskId }}</span>
                    }
                    @if (t.subTaskCount > 0) {
                      <span>{{ t.subTaskDoneCount }}/{{ t.subTaskCount }} việc con</span>
                    }
                    @if (t.checklistCount > 0) {
                      <span>Việc cần làm {{ t.checklistDoneCount }}/{{ t.checklistCount }}</span>
                    }
                    @if (t.commentCount > 0) {
                      <span>{{ t.commentCount }} bình luận</span>
                    }
                  </div>
                </td>
                <td class="py-2.5 px-3 text-[12.5px]">
                  @if (t.projectName) {
                    <div class="font-medium text-lark-text">[{{ t.projectCode }}] {{ t.projectName }}</div>
                    @if (t.phaseName) {
                      <div class="text-[11.5px] text-lark-muted">{{ t.phaseName }}</div>
                    }
                  } @else {
                    <span class="text-lark-muted">—</span>
                  }
                </td>
                <td class="py-2.5 px-3">
                  <div class="flex items-center gap-1.5">
                    <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" [ngClass]="host.taskTypeClass(t.taskType)">
                      {{ host.taskTypeLabel(t.taskType) }}
                    </span>
                    <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" [ngClass]="host.priorityClass(t.priority)">
                      {{ host.priorityLabel(t.priority) }}
                    </span>
                  </div>
                </td>
                <td class="py-2.5 px-3 text-[12.5px]">
                  <div>{{ t.assigneeName || 'Chưa giao' }}</div>
                  @if (t.assignees.length > 1) {
                    <div class="text-[11px] text-lark-muted">+{{ t.assignees.length - 1 }} đồng phụ trách</div>
                  }
                </td>
                <td class="py-2.5 px-3 text-[12.5px]">
                  @if (t.deadline) {
                    <span class="font-medium" [ngClass]="host.deadlineClass(t.deadlineState)">{{ host.formatDate(t.deadline) }}</span>
                  } @else {
                    <span class="text-lark-muted">—</span>
                  }
                </td>
                <td class="py-2.5 px-3">
                  <select
                    [ngModel]="t.status"
                    (ngModelChange)="host.quickChangeStatus(t, $event)"
                    class="h-[28px] px-2 rounded-[5px] border border-lark-border bg-lark-surface text-[12px]"
                  >
                    @for (s of host.statusesFor(t.taskType); track s) {
                      <option [value]="s">{{ host.statusLabel(s) }}</option>
                    }
                  </select>
                </td>
                <td class="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    (click)="host.openCreateSubTask(t)"
                    class="px-2 py-1 text-[12px] text-lark-primary hover:bg-lark-light rounded-[5px]"
                    title="Thêm công việc con"
                  >
                    + Con
                  </button>
                  <button
                    type="button"
                    (click)="host.openTaskDetail(t.id)"
                    class="px-2 py-1 text-[12px] text-lark-subtext hover:bg-lark-rowHover rounded-[5px]"
                  >
                    Chi tiết
                  </button>
                </td>
              </tr>
            }
            @if (!host.loadingTasks() && host.tasks().length === 0) {
              <tr>
                <td colspan="7" class="py-10 text-center text-[13px] text-lark-muted">
                  Chưa có công việc nào khớp bộ lọc. Nhấn «Tạo công việc» để bắt đầu.
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `
})
export class WorkListComponent {
  @Input({ required: true }) host!: WorkHubComponent;

}
