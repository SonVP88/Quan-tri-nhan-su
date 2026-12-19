import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { Chart, registerables } from 'chart.js';
import { FormsModule } from '@angular/forms';
import {
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  FolderKanban,
  GitBranch,
  History,
  Kanban,
  List,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  LucideAngularModule
} from 'lucide-angular';
import {
  PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  STATUS_LABELS,
  TASK_TYPE_LABELS,
  WORK_PRIORITIES,
  WORK_STANDARD_STATUSES,
  WORK_TASK_TYPES,
  WorkHubLookups,
  WorkPhase,
  WorkProject,
  WorkProjectRequest,
  WorkTask,
  WorkTaskChecklistItem,
  WorkTaskComment,
  WorkTaskDetail,
  WorkTaskHistory,
  WorkTaskRequest,
  WorkUser,
  statusesForTaskType
} from '../../core/models/work-task.model';
import { WorkTaskService } from '../../core/services/work-task.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkModalComponent } from '../../shared/lark-ui/lark-modal.component';
import { LarkButtonComponent } from '../../shared/lark-ui/lark-button.component';

Chart.register(...registerables);

interface TaskFormModel {
  title: string;
  description: string;
  projectId: number | null;
  phaseId: number | null;
  parentTaskId: number | null;
  parentTaskTitle: string;
  taskType: string;
  status: string;
  priority: string;
  assigneeIds: number[];
  ccUserIds: number[];
  createdBy: number | null;
  startDate: string;
  endDate: string;
  deadline: string;
  estimatedHours: number | null;
  actualHours: number | null;
  recurrenceRule: string;
  customFieldsJson: string;
}

interface ProjectFormModel {
  id: number | null;
  projectCode: string;
  name: string;
  description: string;
  status: string;
  managerUserId: number | null;
  departmentId: number | null;
  startDate: string;
  endDate: string;
  memberUserIds: number[];
  initialPhasesText: string;
}

@Component({
  selector: 'app-work-hub',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkModalComponent, LarkButtonComponent],
  template: `
    <div class="space-y-4">
      <!-- Header -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-[20px] font-semibold text-lark-text">Quản lý công việc (Work Hub)</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Theo dõi công việc, phân cấp task con, dự án &amp; giai đoạn (không bao gồm đơn OT).
          </p>
        </div>

        <div class="flex items-center gap-2">
          <!-- View switcher -->
          <div class="inline-flex bg-lark-surface border border-lark-border rounded-[6px] p-0.5">
            <button
              type="button"
              (click)="activeView.set('kanban')"
              [class]="activeView() === 'kanban' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              <lucide-icon [img]="KanbanIcon" class="w-3.5 h-3.5"></lucide-icon>
              Kanban
            </button>
            <button
              type="button"
              (click)="activeView.set('list')"
              [class]="activeView() === 'list' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              <lucide-icon [img]="ListIcon" class="w-3.5 h-3.5"></lucide-icon>
              Danh sách
            </button>
            <button
              type="button"
              (click)="activeView.set('projects')"
              [class]="activeView() === 'projects' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              <lucide-icon [img]="FolderIcon" class="w-3.5 h-3.5"></lucide-icon>
              Dự án ({{ projects().length }})
            </button>
            <button
              type="button"
              (click)="activeView.set('calendar')"
              [class]="activeView() === 'calendar' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              Lịch
            </button>
            <button
              type="button"
              (click)="activeView.set('gantt')"
              [class]="activeView() === 'gantt' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              Gantt
            </button>
            <button
              type="button"
              (click)="switchToDashboard()"
              [class]="activeView() === 'dashboard' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              Dashboard
            </button>
            <button
              type="button"
              (click)="switchToAutomations()"
              [class]="activeView() === 'automations' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              Automation
            </button>
          </div>

          @if (activeView() === 'projects' && canManage()) {
            <lark-button variant="primary" (click)="openCreateProject()">
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
              Tạo dự án
            </lark-button>
          } @else {
            <lark-button variant="primary" (click)="openCreateTask()">
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
              Tạo task
            </lark-button>
          }
        </div>
      </div>

      <!-- Summary cards (Tasks view) -->
      @if (activeView() !== 'projects') {
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-3">
            <div class="text-[12px] text-lark-muted">Tổng công việc</div>
            <div class="text-[22px] font-semibold text-lark-text mt-0.5">{{ tasks().length }}</div>
          </div>
          <div class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-3">
            <div class="text-[12px] text-lark-muted">Đang thực hiện</div>
            <div class="text-[22px] font-semibold text-lark-primary mt-0.5">{{ inProgressCount() }}</div>
          </div>
          <div class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-3">
            <div class="text-[12px] text-lark-muted">Hoàn thành</div>
            <div class="text-[22px] font-semibold text-emerald-600 mt-0.5">{{ doneCount() }}</div>
          </div>
          <div class="bg-lark-surface border border-lark-border rounded-[8px] px-4 py-3">
            <div class="text-[12px] text-lark-muted">Quá hạn</div>
            <div class="text-[22px] font-semibold text-lark-danger mt-0.5">{{ overdueCount() }}</div>
          </div>
        </div>

        <!-- Filters -->
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3 flex flex-wrap items-center gap-2.5">
          <!-- Scope tabs -->
          <div class="inline-flex bg-lark-canvas rounded-[6px] p-0.5 border border-lark-border">
            <button
              type="button"
              (click)="setScope('all')"
              [class]="filterScope === 'all' ? 'bg-lark-surface text-lark-primary shadow-xs font-medium' : 'text-lark-subtext'"
              class="px-2.5 h-[28px] rounded-[5px] text-[12.5px]"
            >
              Tất cả
            </button>
            <button
              type="button"
              (click)="setScope('mine')"
              [class]="filterScope === 'mine' ? 'bg-lark-surface text-lark-primary shadow-xs font-medium' : 'text-lark-subtext'"
              class="px-2.5 h-[28px] rounded-[5px] text-[12.5px]"
            >
              Việc của tôi
            </button>
            <button
              type="button"
              (click)="setScope('created')"
              [class]="filterScope === 'created' ? 'bg-lark-surface text-lark-primary shadow-xs font-medium' : 'text-lark-subtext'"
              class="px-2.5 h-[28px] rounded-[5px] text-[12.5px]"
            >
              Tôi giao
            </button>
          </div>

          <select
            [(ngModel)]="filterProjectId"
            (ngModelChange)="onFilterProjectChange()"
            class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] text-lark-text"
          >
            <option [ngValue]="null">Tất cả dự án</option>
            @for (p of projects(); track p.id) {
              <option [ngValue]="p.id">[{{ p.projectCode }}] {{ p.name }}</option>
            }
          </select>

          @if (filterProjectPhases().length > 0) {
            <select
              [(ngModel)]="filterPhaseId"
              (ngModelChange)="loadTasks()"
              class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] text-lark-text"
            >
              <option [ngValue]="null">Tất cả giai đoạn</option>
              @for (ph of filterProjectPhases(); track ph.id) {
                <option [ngValue]="ph.id">{{ ph.name }}</option>
              }
            </select>
          }

          <select
            [(ngModel)]="filterAssigneeId"
            (ngModelChange)="loadTasks()"
            class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] text-lark-text"
          >
            <option [ngValue]="null">Tất cả người phụ trách</option>
            @for (u of users(); track u.id) {
              <option [ngValue]="u.id">{{ u.fullName }}</option>
            }
          </select>

          <select
            [(ngModel)]="filterTaskType"
            (ngModelChange)="loadTasks()"
            class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] text-lark-text"
          >
            <option value="">Tất cả loại</option>
            @for (t of taskTypes; track t) {
              <option [value]="t">{{ taskTypeLabel(t) }}</option>
            }
          </select>

          <select
            [(ngModel)]="filterPriority"
            (ngModelChange)="loadTasks()"
            class="h-[32px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] text-lark-text"
          >
            <option value="">Tất cả ưu tiên</option>
            @for (p of priorities; track p) {
              <option [value]="p">{{ priorityLabel(p) }}</option>
            }
          </select>

          <div class="relative flex-1 min-w-[180px]">
            <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted absolute left-2.5 top-1/2 -translate-y-1/2"></lucide-icon>
            <input
              type="text"
              [(ngModel)]="filterQuery"
              (keyup.enter)="loadTasks()"
              placeholder="Tìm tiêu đề, mô tả..."
              class="w-full h-[32px] pl-8 pr-3 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] focus:outline-none focus:border-lark-primary"
            />
          </div>
        </div>
      }

      <!-- ================================================================= -->
      <!-- KANBAN VIEW                                                       -->
      <!-- ================================================================= -->
      @if (activeView() === 'kanban') {
        @if (loadingTasks()) {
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
                      (click)="openTaskDetail(t.id)"
                      [class.opacity-50]="draggingTaskId() === t.id"
                      class="bg-lark-surface border border-lark-border rounded-[7px] p-3 hover:border-lark-primary/60 hover:shadow-xs cursor-grab active:cursor-grabbing transition-all"
                    >
                      <div class="flex items-center justify-between gap-1 mb-1.5">
                        <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" [ngClass]="taskTypeClass(t.taskType)">
                          {{ taskTypeLabel(t.taskType) }}
                        </span>
                        <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" [ngClass]="priorityClass(t.priority)">
                          {{ priorityLabel(t.priority) }}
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
                          <span class="shrink-0 font-medium" [ngClass]="deadlineClass(t.deadlineState)">
                            {{ formatDate(t.deadline) }}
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
                          (ngModelChange)="quickChangeStatus(t, $event)"
                          class="text-[11px] bg-lark-canvas border border-lark-border rounded px-1 py-0.5 text-lark-text"
                        >
                          @for (s of statusesFor(t.taskType); track s) {
                            <option [value]="s">{{ statusLabel(s) }}</option>
                          }
                        </select>
                      </div>
                    </div>
                  }

                  @if (tasksInColumn(col.key).length === 0) {
                    <div class="text-center py-6 text-[12px] text-lark-muted">Không có task</div>
                  }
                </div>
              </div>
            }
          </div>
        }
      }

      <!-- ================================================================= -->
      <!-- LIST VIEW                                                         -->
      <!-- ================================================================= -->
      @if (activeView() === 'list') {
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
              @for (t of tasks(); track t.id) {
                <tr class="hover:bg-lark-rowHover transition-colors">
                  <td class="py-2.5 px-3 max-w-[320px]">
                    <button
                      type="button"
                      (click)="openTaskDetail(t.id)"
                      class="text-left font-medium text-lark-text hover:text-lark-primary block truncate max-w-full"
                    >
                      #{{ t.id }} {{ t.title }}
                    </button>
                    <div class="flex items-center gap-2.5 mt-0.5 text-[11.5px] text-lark-muted">
                      @if (t.parentTaskId) {
                        <span>↳ Con của #{{ t.parentTaskId }}</span>
                      }
                      @if (t.subTaskCount > 0) {
                        <span>{{ t.subTaskDoneCount }}/{{ t.subTaskCount }} task con</span>
                      }
                      @if (t.checklistCount > 0) {
                        <span>Checklist {{ t.checklistDoneCount }}/{{ t.checklistCount }}</span>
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
                      <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" [ngClass]="taskTypeClass(t.taskType)">
                        {{ taskTypeLabel(t.taskType) }}
                      </span>
                      <span class="text-[11px] font-medium px-1.5 py-0.5 rounded" [ngClass]="priorityClass(t.priority)">
                        {{ priorityLabel(t.priority) }}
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
                      <span class="font-medium" [ngClass]="deadlineClass(t.deadlineState)">{{ formatDate(t.deadline) }}</span>
                    } @else {
                      <span class="text-lark-muted">—</span>
                    }
                  </td>
                  <td class="py-2.5 px-3">
                    <select
                      [ngModel]="t.status"
                      (ngModelChange)="quickChangeStatus(t, $event)"
                      class="h-[28px] px-2 rounded-[5px] border border-lark-border bg-lark-surface text-[12px]"
                    >
                      @for (s of statusesFor(t.taskType); track s) {
                        <option [value]="s">{{ statusLabel(s) }}</option>
                      }
                    </select>
                  </td>
                  <td class="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      (click)="openCreateSubTask(t)"
                      class="px-2 py-1 text-[12px] text-lark-primary hover:bg-lark-light rounded-[5px]"
                      title="Thêm task con"
                    >
                      + Con
                    </button>
                    <button
                      type="button"
                      (click)="openTaskDetail(t.id)"
                      class="px-2 py-1 text-[12px] text-lark-subtext hover:bg-lark-rowHover rounded-[5px]"
                    >
                      Chi tiết
                    </button>
                  </td>
                </tr>
              }
              @if (!loadingTasks() && tasks().length === 0) {
                <tr>
                  <td colspan="7" class="py-10 text-center text-[13px] text-lark-muted">
                    Chưa có công việc nào khớp bộ lọc. Nhấn «Tạo task» để bắt đầu.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      <!-- ================================================================= -->
      <!-- CALENDAR / GANTT / DASHBOARD / AUTOMATION VIEWS (P2.1) -->
      @if (activeView() === 'calendar') {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-[14px] font-semibold text-lark-text">Lịch công việc theo hạn chót</h3>
            <span class="text-[12px] text-lark-muted">{{ tasks().length }} công việc</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            @for (t of tasks(); track t.id) {
              <div (click)="openTaskDetail(t.id)" class="p-3 rounded-[6px] border border-lark-border hover:border-lark-primary cursor-pointer space-y-1">
                <div class="text-[11px] font-semibold text-lark-primary">{{ t.deadline || t.endDate || 'Chưa đặt hạn' }}</div>
                <div class="text-[13px] font-medium text-lark-text truncate">{{ t.title }}</div>
                <div class="text-[11.5px] text-lark-subtext">{{ statusLabel(t.status) }} · {{ t.assigneeName || 'Chưa giao' }}</div>
              </div>
            }
          </div>
        </div>
      }

      @if (activeView() === 'gantt') {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3 overflow-x-auto">
          <h3 class="text-[14px] font-semibold text-lark-text">Biểu đồ tiến độ Gantt</h3>
          <div class="space-y-2 min-w-[640px]">
            @for (t of tasks(); track t.id) {
              <div class="flex items-center gap-3 text-[12.5px]">
                <div class="w-56 truncate font-medium text-lark-text cursor-pointer hover:text-lark-primary" (click)="openTaskDetail(t.id)">
                  {{ t.title }}
                </div>
                <div class="flex-1 h-6 bg-lark-canvas rounded relative overflow-hidden flex items-center px-2">
                  <div
                    class="h-4 rounded px-2 text-[10.5px] text-white font-medium flex items-center truncate"
                    [ngClass]="t.status === 'Done' ? 'bg-lark-success w-full' : t.status === 'InProgress' ? 'bg-lark-primary w-2/3' : 'bg-slate-400 w-1/3'"
                  >
                    {{ t.startDate || '...' }} → {{ t.deadline || t.endDate || '...' }}
                  </div>
                </div>
              </div>
            }
          </div>
        </div>
      }

      @if (activeView() === 'dashboard' && whDashboard(); as db) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-[15px] font-semibold text-lark-text">Work Hub Analytics Dashboard</h3>
            <span class="text-[13px] font-semibold text-lark-primary">Hoàn thành: {{ db.completionRate }}%</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[11px] text-lark-muted">Tổng</div><div class="text-[18px] font-bold">{{ db.totalTasks }}</div></div>
            <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[11px] text-lark-muted">Chờ làm</div><div class="text-[18px] font-bold">{{ db.todoCount }}</div></div>
            <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[11px] text-lark-muted">Đang làm</div><div class="text-[18px] font-bold text-lark-primary">{{ db.inProgressCount }}</div></div>
            <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[11px] text-lark-muted">Hoàn thành</div><div class="text-[18px] font-bold text-lark-success">{{ db.doneCount }}</div></div>
            <div class="p-3 rounded-[6px] bg-lark-canvas/60 border border-lark-border"><div class="text-[11px] text-lark-muted">Quá hạn</div><div class="text-[18px] font-bold text-lark-danger">{{ db.overdueCount }}</div></div>
          </div>

          <!-- Charts -->
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
              <div class="text-[13px] font-semibold text-lark-text mb-2">Phân bổ theo trạng thái</div>
              <div class="relative h-[230px]"><canvas #statusChartCanvas></canvas></div>
            </div>
            <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
              <div class="text-[13px] font-semibold text-lark-text mb-2">Phân bổ theo mức ưu tiên</div>
              <div class="relative h-[230px]"><canvas #priorityChartCanvas></canvas></div>
            </div>
            <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
              <div class="text-[13px] font-semibold text-lark-text mb-2">Hạn chót 14 ngày tới</div>
              <div class="relative h-[230px]"><canvas #dueChartCanvas></canvas></div>
            </div>
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
              <div class="text-[13px] font-semibold text-lark-text mb-2">Khối lượng công việc theo người thực hiện</div>
              <div class="relative h-[260px]"><canvas #workloadChartCanvas></canvas></div>
            </div>
            <div class="p-4 rounded-[8px] border border-lark-border bg-lark-surface">
              <div class="text-[13px] font-semibold text-lark-text mb-3">Tiến độ theo dự án</div>
              @if (db.projectProgress?.length) {
                <div class="space-y-3">
                  @for (p of db.projectProgress; track p.projectId) {
                    <div>
                      <div class="flex items-center justify-between text-[12px] mb-1">
                        <span class="font-medium text-lark-text truncate">{{ p.projectName }}</span>
                        <span class="text-lark-subtext">{{ p.done }}/{{ p.total }} ({{ p.total ? (p.done * 100 / p.total | number:'1.0-0') : 0 }}%)</span>
                      </div>
                      <div class="h-2 rounded-full bg-lark-canvas overflow-hidden">
                        <div class="h-full bg-lark-success rounded-full transition-all" [style.width.%]="p.total ? (p.done * 100 / p.total) : 0"></div>
                      </div>
                    </div>
                  }
                </div>
              } @else {
                <div class="text-[12.5px] text-lark-muted py-10 text-center">Chưa có công việc nào thuộc dự án.</div>
              }
            </div>
          </div>
        </div>
      }

      @if (activeView() === 'automations') {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-[14px] font-semibold text-lark-text">Quy tắc Tự động hóa (Work Hub Automation)</h3>
            <div class="flex flex-wrap items-center gap-2 text-[12.5px]">
              <input type="text" [(ngModel)]="newAutomation.name" placeholder="Tên quy tắc..." class="h-[32px] px-2.5 border border-lark-border rounded-[6px]" />
              <select [(ngModel)]="newAutomation.conditionStatus" class="h-[32px] px-2 border border-lark-border rounded-[6px]">
                <option value="Review">Khi chuyển Review</option>
                <option value="Done">Khi chuyển Done</option>
                <option value="InProgress">Khi chuyển InProgress</option>
              </select>
              <lark-button variant="primary" (click)="addAutomation()">+ Thêm quy tắc</lark-button>
            </div>
          </div>
          <div class="space-y-2">
            @for (a of whAutomations(); track a.id) {
              <div class="p-3 rounded-[6px] border border-lark-border flex items-center justify-between gap-3 text-[13px]">
                <div>
                  <div class="font-medium text-lark-text">{{ a.name }}</div>
                  <div class="text-[11.5px] text-lark-muted">{{ a.triggerEvent }} ({{ a.conditionStatus || 'Mọi trạng thái' }}) → {{ a.actionType }}</div>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" (click)="toggleAutomation(a.id)" class="px-2.5 py-1 rounded text-[12px] border border-lark-border">
                    {{ a.isActive ? 'Đang bật' : 'Đang tắt' }}
                  </button>
                  <button type="button" (click)="deleteAutomation(a.id)" class="text-lark-danger text-[12px] hover:underline">Xóa</button>
                </div>
              </div>
            }
          </div>
        </div>
      }

      <!-- PROJECTS & PHASES VIEW                                            -->
      <!-- ================================================================= -->
      @if (activeView() === 'projects') {
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          @for (p of projects(); track p.id) {
            <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="px-2 py-0.5 rounded bg-lark-light text-lark-primary text-[11.5px] font-semibold">
                      {{ p.projectCode }}
                    </span>
                    <span class="px-2 py-0.5 rounded text-[11.5px] font-medium" [ngClass]="projectStatusClass(p.status)">
                      {{ projectStatusLabel(p.status) }}
                    </span>
                  </div>
                  <h3 class="text-[15.5px] font-semibold text-lark-text mt-1">{{ p.name }}</h3>
                  @if (p.description) {
                    <p class="text-[12.5px] text-lark-subtext mt-0.5">{{ p.description }}</p>
                  }
                </div>

                @if (canManage() || p.managerUserId === currentUserId()) {
                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      (click)="openEditProject(p)"
                      class="p-1.5 rounded hover:bg-lark-rowHover text-lark-subtext"
                      title="Sửa dự án"
                    >
                      <lucide-icon [img]="PencilIcon" class="w-4 h-4"></lucide-icon>
                    </button>
                    @if (canManage()) {
                      <button
                        type="button"
                        (click)="onDeleteProject(p)"
                        class="p-1.5 rounded hover:bg-red-50 text-lark-danger"
                        title="Xoá/Ngừng dự án"
                      >
                        <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
                      </button>
                    }
                  </div>
                }
              </div>

              <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-lark-subtext">
                <span>Quản lý: <strong class="text-lark-text">{{ p.managerName || '—' }}</strong></span>
                @if (p.departmentName) {
                  <span>Phòng ban: <strong class="text-lark-text">{{ p.departmentName }}</strong></span>
                }
                <span>Thành viên: <strong class="text-lark-text">{{ p.members.length }}</strong></span>
                <span>Tiến độ: <strong class="text-lark-text">{{ p.doneTaskCount }}/{{ p.taskCount }} task</strong></span>
              </div>

              <!-- Phases -->
              <div class="pt-2.5 border-t border-lark-border">
                <div class="flex items-center justify-between mb-2">
                  <span class="text-[12.5px] font-semibold text-lark-text">Giai đoạn ({{ p.phases.length }})</span>
                  <button
                    type="button"
                    (click)="openTasksOfProject(p.id)"
                    class="text-[12px] text-lark-primary hover:underline"
                  >
                    Xem task dự án →
                  </button>
                </div>

                <div class="space-y-1.5">
                  @for (ph of p.phases; track ph.id) {
                    <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] bg-lark-canvas text-[12.5px]">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class="text-lark-muted text-[11px]">#{{ ph.sortOrder }}</span>
                        <span class="font-medium truncate" [class.line-through]="ph.status === 'Completed'">{{ ph.name }}</span>
                        <span class="text-[11px] text-lark-muted">({{ ph.doneCount }}/{{ ph.taskCount }})</span>
                      </div>
                      @if (canManage() || p.managerUserId === currentUserId()) {
                        <div class="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            (click)="togglePhaseStatus(p.id, ph)"
                            class="text-[11px] px-1.5 py-0.5 rounded border border-lark-border bg-lark-surface hover:bg-lark-rowHover"
                          >
                            {{ ph.status === 'Completed' ? 'Mở lại' : 'Hoàn tất' }}
                          </button>
                          <button
                            type="button"
                            (click)="deletePhase(p.id, ph)"
                            class="text-lark-danger hover:opacity-80 p-0.5"
                            title="Xoá giai đoạn"
                          >
                            <lucide-icon [img]="TrashIcon" class="w-3.5 h-3.5"></lucide-icon>
                          </button>
                        </div>
                      }
                    </div>
                  }
                </div>

                @if (canManage() || p.managerUserId === currentUserId()) {
                  <div class="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      [(ngModel)]="newPhaseNames[p.id]"
                      (keyup.enter)="addPhase(p.id)"
                      placeholder="Thêm giai đoạn mới (vd. Phân tích, Dev, UAT)..."
                      class="flex-1 h-[30px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
                    />
                    <lark-button variant="secondary" (click)="addPhase(p.id)">Thêm</lark-button>
                  </div>
                }
              </div>
            </div>
          }

          @if (projects().length === 0) {
            <div class="lg:col-span-2 bg-lark-surface border border-lark-border rounded-[8px] p-10 text-center text-[13px] text-lark-muted">
              Chưa có dự án nào. {{ canManage() ? 'Nhấn «Tạo dự án» để khởi tạo dự án đầu tiên.' : '' }}
            </div>
          }
        </div>
      }
    </div>

    <!-- =================================================================== -->
    <!-- TASK CREATE / DETAIL / EDIT MODAL                                   -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="showTaskModal()"
      [title]="editingTaskId() ? ('Chi tiết task #' + editingTaskId()) : (taskForm.parentTaskId ? 'Tạo task con' : 'Tạo task mới')"
      [maxWidth]="editingTaskId() ? '980px' : '740px'"
      (closed)="closeTaskModal()"
    >
      <div [class]="editingTaskId() ? 'grid grid-cols-1 lg:grid-cols-12 gap-5' : ''">
        <!-- Left / Main Form -->
        <div [class]="editingTaskId() ? 'lg:col-span-7 space-y-3' : 'space-y-3'">
          @if (taskError()) {
            <div class="p-2.5 rounded-[6px] bg-red-50 border border-red-200 text-[12.5px] text-red-700">
              {{ taskError() }}
            </div>
          }

          @if (taskForm.parentTaskId) {
            <div class="px-3 py-2 rounded-[6px] bg-lark-light/70 border border-lark-primary/20 text-[12.5px] text-lark-primary">
              Task con của <strong>#{{ taskForm.parentTaskId }}</strong>
              @if (taskForm.parentTaskTitle) {
                <span> — {{ taskForm.parentTaskTitle }}</span>
              }
            </div>
          }

          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Tiêu đề task <span class="text-lark-danger">*</span></label>
            <input
              type="text"
              [(ngModel)]="taskForm.title"
              placeholder="Nhập tiêu đề công việc..."
              class="w-full h-[36px] px-3 rounded-[6px] border border-lark-border bg-lark-surface text-[13.5px] focus:outline-none focus:border-lark-primary"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Dự án</label>
              <select
                [(ngModel)]="taskForm.projectId"
                [disabled]="!!taskForm.parentTaskId"
                (ngModelChange)="onFormProjectChange()"
                class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] disabled:bg-lark-canvas"
              >
                <option [ngValue]="null">— Không gắn dự án —</option>
                @for (p of activeProjects(); track p.id) {
                  <option [ngValue]="p.id">[{{ p.projectCode }}] {{ p.name }}</option>
                }
              </select>
            </div>

            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">
                Giai đoạn @if (formProjectPhases().length > 0) { <span class="text-lark-danger">*</span> }
              </label>
              <select
                [(ngModel)]="taskForm.phaseId"
                [disabled]="formProjectPhases().length === 0"
                class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] disabled:bg-lark-canvas"
              >
                <option [ngValue]="null">{{ formProjectPhases().length ? '— Chọn giai đoạn —' : 'Dự án chưa có giai đoạn' }}</option>
                @for (ph of formProjectPhases(); track ph.id) {
                  <option [ngValue]="ph.id">{{ ph.name }}</option>
                }
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Loại task</label>
              <select
                [(ngModel)]="taskForm.taskType"
                (ngModelChange)="onFormTaskTypeChange()"
                class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
              >
                @for (t of taskTypes; track t) {
                  <option [value]="t">{{ taskTypeLabel(t) }}</option>
                }
              </select>
            </div>

            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Trạng thái</label>
              <select
                [(ngModel)]="taskForm.status"
                class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
              >
                @for (s of statusesFor(taskForm.taskType); track s) {
                  <option [value]="s">{{ statusLabel(s) }}</option>
                }
              </select>
            </div>

            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Độ ưu tiên</label>
              <select
                [(ngModel)]="taskForm.priority"
                class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
              >
                <option value="Low">Thấp</option>
                <option value="Medium">Trung bình</option>
                <option value="High">Cao</option>
                <option value="Urgent">Khẩn cấp</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Lặp lại (Recurring)</label>
              <select [(ngModel)]="taskForm.recurrenceRule" class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]">
                <option value="None">Không lặp lại</option>
                <option value="Daily">Hàng ngày</option>
                <option value="Weekly">Hàng tuần</option>
                <option value="Monthly">Hàng tháng</option>
              </select>
            </div>
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Trường tùy chỉnh (Custom Fields JSON)</label>
              <input type="text" [(ngModel)]="taskForm.customFieldsJson" placeholder='{"module":"HRM","sprint":"S1"}' class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]" />
            </div>
          </div>

          <!-- Assignees (Primary + Co-assignees) -->
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">
              Người phụ trách <span class="text-[11px] font-normal text-lark-muted">(người đầu tiên = phụ trách chính, còn lại = đồng phụ trách)</span>
            </label>
            <div class="flex flex-wrap gap-1.5 mb-1.5">
              @for (uid of taskForm.assigneeIds; track uid; let idx = $index) {
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] bg-lark-light text-lark-primary">
                  {{ idx === 0 ? '★ ' : '' }}{{ userName(uid) }}
                  <button type="button" (click)="removeAssignee(uid)" class="hover:text-lark-danger">×</button>
                </span>
              }
            </div>
            <select
              [ngModel]="null"
              (ngModelChange)="addAssignee($event)"
              class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            >
              <option [ngValue]="null">+ Chọn thêm người phụ trách...</option>
              @for (u of assignableUsers(); track u.id) {
                @if (!taskForm.assigneeIds.includes(u.id)) {
                  <option [ngValue]="u.id">{{ u.fullName }} {{ u.departmentName ? '(' + u.departmentName + ')' : '' }}</option>
                }
              }
            </select>
          </div>

          <!-- CC Users & Creator -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Người theo dõi (CC)</label>
              <div class="flex flex-wrap gap-1 mb-1">
                @for (uid of taskForm.ccUserIds; track uid) {
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] bg-lark-canvas border border-lark-border text-lark-subtext">
                    {{ userName(uid) }}
                    <button type="button" (click)="removeCc(uid)" class="hover:text-lark-danger">×</button>
                  </span>
                }
              </div>
              <select
                [ngModel]="null"
                (ngModelChange)="addCc($event)"
                class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
              >
                <option [ngValue]="null">+ Thêm CC...</option>
                @for (u of users(); track u.id) {
                  @if (!taskForm.ccUserIds.includes(u.id) && !taskForm.assigneeIds.includes(u.id)) {
                    <option [ngValue]="u.id">{{ u.fullName }}</option>
                  }
                }
              </select>
            </div>

            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Người giao việc</label>
              <select
                [(ngModel)]="taskForm.createdBy"
                [disabled]="!canManage()"
                class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] disabled:bg-lark-canvas"
              >
                @for (u of users(); track u.id) {
                  <option [ngValue]="u.id">{{ u.fullName }}</option>
                }
              </select>
            </div>
          </div>

          <!-- Dates & Hours -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label class="block text-[12px] font-medium text-lark-text mb-1">Từ ngày</label>
              <input
                type="date"
                [(ngModel)]="taskForm.startDate"
                (ngModelChange)="onDateRangeChange()"
                class="w-full h-[34px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
              />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-text mb-1">Đến ngày</label>
              <input
                type="date"
                [(ngModel)]="taskForm.endDate"
                (ngModelChange)="onDateRangeChange()"
                class="w-full h-[34px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
              />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-text mb-1">Hạn chót</label>
              <input
                type="date"
                [(ngModel)]="taskForm.deadline"
                class="w-full h-[34px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
              />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-text mb-1">Giờ dự kiến</label>
              <input
                type="number"
                min="0"
                step="0.5"
                [(ngModel)]="taskForm.estimatedHours"
                placeholder="Tự tính"
                class="w-full h-[34px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
              />
            </div>
          </div>

          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Mô tả chi tiết</label>
            <textarea
              [(ngModel)]="taskForm.description"
              rows="3"
              placeholder="Mô tả yêu cầu, tiêu chí hoàn thành..."
              class="w-full p-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] focus:outline-none focus:border-lark-primary"
            ></textarea>
          </div>

          <!-- Subtasks (when editing) -->
          @if (editingTaskId() && taskDetail()) {
            <div class="pt-2 border-t border-lark-border">
              <div class="flex items-center justify-between mb-1.5">
                <span class="text-[12.5px] font-semibold text-lark-text">
                  Task con ({{ taskDetail()!.subTasks.length }})
                </span>
                <button
                  type="button"
                  (click)="openCreateSubTask(taskDetail()!.task)"
                  class="text-[12px] text-lark-primary hover:underline font-medium"
                >
                  + Thêm task con
                </button>
              </div>
              <div class="space-y-1">
                @for (sub of taskDetail()!.subTasks; track sub.id) {
                  <div
                    (click)="openTaskDetail(sub.id)"
                    class="flex items-center justify-between px-2.5 py-1.5 rounded bg-lark-canvas hover:bg-lark-rowHover cursor-pointer text-[12.5px]"
                  >
                    <span class="truncate">#{{ sub.id }} {{ sub.title }}</span>
                    <span class="text-[11px] px-1.5 py-0.5 rounded bg-lark-surface border border-lark-border shrink-0">
                      {{ statusLabel(sub.status) }}
                    </span>
                  </div>
                }
                @if (taskDetail()!.subTasks.length === 0) {
                  <div class="text-[12px] text-lark-muted">Chưa có task con.</div>
                }
              </div>
            </div>
          }

          <div class="pt-3 border-t border-lark-border flex items-center justify-between gap-2">
            <div>
              @if (editingTaskId() && (canManage() || taskDetail()?.task?.createdBy === currentUserId())) {
                <lark-button variant="danger" (click)="onDeleteTask()">Xoá task</lark-button>
              }
            </div>
            <div class="flex items-center gap-2">
              <lark-button variant="secondary" (click)="closeTaskModal()">Đóng</lark-button>
              <lark-button variant="primary" [loading]="savingTask()" (click)="onSaveTask()">
                {{ editingTaskId() ? 'Lưu thay đổi' : 'Tạo task' }}
              </lark-button>
            </div>
          </div>
        </div>

        <!-- Right side: Comments / Checklist / History (Edit mode) -->
        @if (editingTaskId() && taskDetail()) {
          <div class="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-lark-border pt-4 lg:pt-0 lg:pl-4 flex flex-col">
            <div class="flex items-center gap-1 border-b border-lark-border pb-2 mb-3">
              <button
                type="button"
                (click)="detailTab.set('comments')"
                [class]="detailTab() === 'comments' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:bg-lark-rowHover'"
                class="px-2.5 py-1 rounded-[5px] text-[12.5px]"
              >
                Bình luận ({{ taskDetail()!.comments.length }})
              </button>
              <button
                type="button"
                (click)="detailTab.set('checklist')"
                [class]="detailTab() === 'checklist' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:bg-lark-rowHover'"
                class="px-2.5 py-1 rounded-[5px] text-[12.5px]"
              >
                Checklist ({{ checklistDoneCount() }}/{{ taskDetail()!.checklist.length }})
              </button>
              <button
                type="button"
                (click)="detailTab.set('history')"
                [class]="detailTab() === 'history' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:bg-lark-rowHover'"
                class="px-2.5 py-1 rounded-[5px] text-[12.5px]"
              >
                Lịch sử ({{ taskDetail()!.history.length }})
              </button>
            </div>

            <!-- Comments -->
            @if (detailTab() === 'comments') {
              <div class="flex-1 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                @for (c of taskDetail()!.comments; track c.id) {
                  <div class="p-2.5 rounded-[6px] bg-lark-canvas border border-lark-border/70">
                    <div class="flex items-center justify-between text-[11.5px] text-lark-muted mb-1">
                      <strong class="text-lark-text">{{ c.userName }}</strong>
                      <div class="flex items-center gap-1.5">
                        <span>{{ formatDateTime(c.createdAt) }}</span>
                        @if (canManage() || c.userId === currentUserId()) {
                          <button type="button" (click)="deleteComment(c)" class="text-lark-danger hover:underline">Xoá</button>
                        }
                      </div>
                    </div>
                    <div class="text-[12.5px] text-lark-text whitespace-pre-wrap">{{ c.content }}</div>
                  </div>
                }
                @if (taskDetail()!.comments.length === 0) {
                  <div class="text-center py-6 text-[12px] text-lark-muted">Chưa có bình luận nào.</div>
                }
              </div>
              <div class="mt-3">
                <div class="flex gap-2">
                  <div class="relative flex-1">
                    <input
                      #commentInput
                      type="text"
                      [(ngModel)]="newCommentText"
                      (input)="onCommentInput(commentInput)"
                      (blur)="showMentionMenu.set(false)"
                      (keyup.enter)="addComment()"
                      placeholder="Viết bình luận... Gõ @ để tag người"
                      class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
                    />
                    @if (showMentionMenu() && mentionCandidates().length > 0) {
                      <div class="absolute left-0 right-0 bottom-full mb-1 z-30 max-h-48 overflow-y-auto rounded-[6px] border border-lark-border bg-lark-surface shadow-lg">
                        @for (u of mentionCandidates(); track u.id) {
                          <button
                            type="button"
                            (mousedown)="$event.preventDefault(); selectMention(u)"
                            class="w-full text-left px-2.5 py-1.5 hover:bg-lark-rowHover transition-colors"
                          >
                            <div class="text-[12.5px] font-medium text-lark-text">{{ u.fullName }}</div>
                            <div class="text-[11px] text-lark-muted">{{ u.email }}</div>
                          </button>
                        }
                      </div>
                    }
                  </div>
                  <lark-button variant="primary" (click)="addComment()">Gửi</lark-button>
                </div>
                @if (commentMentions().length > 0) {
                  <div class="mt-2 flex flex-wrap gap-1.5">
                    @for (m of commentMentions(); track m.id) {
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-lark-light text-lark-primary text-[11px] font-medium">
                        &#64;{{ m.name }}
                        <button type="button" (click)="removeMention(m.id)" class="hover:text-lark-danger">×</button>
                      </span>
                    }
                  </div>
                }
              </div>
            }

            <!-- Checklist -->
            @if (detailTab() === 'checklist') {
              <div class="flex-1 space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                @for (item of taskDetail()!.checklist; track item.id) {
                  <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-lark-canvas text-[12.5px]">
                    <label class="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        [checked]="item.isDone"
                        (change)="toggleChecklistItem(item)"
                        class="rounded border-lark-border"
                      />
                      <span class="truncate" [class.line-through]="item.isDone" [class.text-lark-muted]="item.isDone">
                        {{ item.title }}
                      </span>
                    </label>
                    <button type="button" (click)="deleteChecklistItem(item)" class="text-lark-muted hover:text-lark-danger text-[12px]">
                      ×
                    </button>
                  </div>
                }
                @if (taskDetail()!.checklist.length === 0) {
                  <div class="text-center py-6 text-[12px] text-lark-muted">Chưa có mục checklist nào.</div>
                }
              </div>
              <div class="mt-3 flex gap-2">
                <input
                  type="text"
                  [(ngModel)]="newChecklistTitle"
                  (keyup.enter)="addChecklistItem()"
                  placeholder="Thêm việc cần làm..."
                  class="flex-1 h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
                />
                <lark-button variant="primary" (click)="addChecklistItem()">Thêm</lark-button>
              </div>
            }

            <!-- History -->
            @if (detailTab() === 'history') {
              <div class="flex-1 space-y-2 max-h-[380px] overflow-y-auto pr-1">
                @for (h of taskDetail()!.history; track h.id) {
                  <div class="text-[12px] pb-2 border-b border-lark-border/60">
                    <div class="flex items-center justify-between text-lark-muted text-[11px]">
                      <strong class="text-lark-text">{{ h.changedByName }}</strong>
                      <span>{{ formatDateTime(h.createdAt) }}</span>
                    </div>
                    <div class="mt-0.5 text-lark-subtext">
                      <span class="font-medium">{{ h.action }}</span>:
                      @if (h.oldValue) {
                        <span class="line-through text-lark-muted">{{ h.oldValue }}</span> →
                      }
                      <span class="text-lark-text">{{ h.newValue }}</span>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        }
      </div>
    </lark-modal>

    <!-- =================================================================== -->
    <!-- PROJECT CREATE / EDIT MODAL                                         -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="showProjectModal()"
      [title]="projectForm.id ? 'Cập nhật dự án' : 'Tạo dự án mới'"
      maxWidth="620px"
      (closed)="showProjectModal.set(false)"
    >
      <div class="space-y-3">
        @if (projectError()) {
          <div class="p-2.5 rounded-[6px] bg-red-50 border border-red-200 text-[12.5px] text-red-700">
            {{ projectError() }}
          </div>
        }

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Mã dự án <span class="text-lark-danger">*</span></label>
            <input
              type="text"
              [(ngModel)]="projectForm.projectCode"
              placeholder="VD: HRM-2026"
              class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] uppercase"
            />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Tên dự án <span class="text-lark-danger">*</span></label>
            <input
              type="text"
              [(ngModel)]="projectForm.name"
              placeholder="Nhập tên dự án..."
              class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Trạng thái</label>
            <select
              [(ngModel)]="projectForm.status"
              class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            >
              <option value="Active">Đang triển khai</option>
              <option value="On Hold">Tạm dừng</option>
              <option value="Completed">Hoàn thành</option>
            </select>
          </div>
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Quản lý dự án</label>
            <select
              [(ngModel)]="projectForm.managerUserId"
              class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            >
              @for (u of users(); track u.id) {
                <option [ngValue]="u.id">{{ u.fullName }}</option>
              }
            </select>
          </div>
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Phòng ban</label>
            <select
              [(ngModel)]="projectForm.departmentId"
              class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            >
              <option [ngValue]="null">— Chung —</option>
              @for (d of departments(); track d.id) {
                <option [ngValue]="d.id">{{ d.departmentName }}</option>
              }
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Ngày bắt đầu</label>
            <input
              type="date"
              [(ngModel)]="projectForm.startDate"
              class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            />
          </div>
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Ngày kết thúc</label>
            <input
              type="date"
              [(ngModel)]="projectForm.endDate"
              class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            />
          </div>
        </div>

        <div>
          <label class="block text-[12.5px] font-medium text-lark-text mb-1">Thành viên dự án</label>
          <div class="flex flex-wrap gap-1.5 mb-1.5">
            @for (uid of projectForm.memberUserIds; track uid) {
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] bg-lark-light text-lark-primary">
                {{ userName(uid) }}
                <button type="button" (click)="removeProjectMember(uid)" class="hover:text-lark-danger">×</button>
              </span>
            }
          </div>
          <select
            [ngModel]="null"
            (ngModelChange)="addProjectMember($event)"
            class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
          >
            <option [ngValue]="null">+ Thêm thành viên...</option>
            @for (u of users(); track u.id) {
              @if (!projectForm.memberUserIds.includes(u.id)) {
                <option [ngValue]="u.id">{{ u.fullName }}</option>
              }
            }
          </select>
        </div>

        @if (!projectForm.id) {
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">
              Giai đoạn khởi tạo <span class="text-[11px] font-normal text-lark-muted">(ngăn cách bằng dấu phẩy, không bắt buộc)</span>
            </label>
            <input
              type="text"
              [(ngModel)]="projectForm.initialPhasesText"
              placeholder="VD: Khảo sát, Thiết kế, Phát triển, Kiểm thử"
              class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            />
          </div>
        }

        <div>
          <label class="block text-[12.5px] font-medium text-lark-text mb-1">Mô tả</label>
          <textarea
            [(ngModel)]="projectForm.description"
            rows="2"
            class="w-full p-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
          ></textarea>
        </div>

        <div class="pt-3 border-t border-lark-border flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showProjectModal.set(false)">Huỷ</lark-button>
          <lark-button variant="primary" [loading]="savingProject()" (click)="onSaveProject()">
            {{ projectForm.id ? 'Lưu dự án' : 'Tạo dự án' }}
          </lark-button>
        </div>
      </div>
    </lark-modal>
  `
})
export class WorkHubComponent implements OnInit, OnDestroy {
  @ViewChild('statusChartCanvas') statusChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('priorityChartCanvas') priorityChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('dueChartCanvas') dueChartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('workloadChartCanvas') workloadChartCanvas?: ElementRef<HTMLCanvasElement>;
  private dashCharts: Chart[] = [];
  private readonly dashboardChartEffect = effect(() => {
    const view = this.activeView();
    const db = this.whDashboard();
    this.tasks();
    if (view === 'dashboard' && db) {
      setTimeout(() => {
        if (this.activeView() === 'dashboard' && this.statusChartCanvas) this.renderDashboardCharts();
      }, 80);
    } else {
      this.destroyCharts();
    }
  });
  private readonly api = inject(WorkTaskService);
  private readonly toast = inject(ToastService);

  // Icons
  readonly PlusIcon = Plus;
  readonly KanbanIcon = Kanban;
  readonly ListIcon = List;
  readonly FolderIcon = FolderKanban;
  readonly SearchIcon = Search;
  readonly GitBranchIcon = GitBranch;
  readonly CheckSquareIcon = CheckSquare;
  readonly MessageIcon = MessageSquare;
  readonly PencilIcon = Pencil;
  readonly TrashIcon = Trash2;
  readonly CalendarIcon = Calendar;
  readonly ClockIcon = Clock;
  readonly HistoryIcon = History;
  readonly UsersIcon = Users;
  readonly CheckCircleIcon = CheckCircle2;

  readonly taskTypes = WORK_TASK_TYPES;
  readonly priorities = WORK_PRIORITIES;
  readonly kanbanColumns = [
    { key: 'Todo', label: 'Chờ làm', dotClass: 'bg-slate-400' },
    { key: 'InProgress', label: 'Đang làm', dotClass: 'bg-blue-500' },
    { key: 'Review', label: 'Chờ duyệt / Test', dotClass: 'bg-amber-500' },
    { key: 'Done', label: 'Hoàn thành', dotClass: 'bg-emerald-500' },
    { key: 'Cancelled', label: 'Đã huỷ', dotClass: 'bg-rose-400' }
  ];

  // State
  readonly activeView = signal<'kanban' | 'list' | 'projects' | 'calendar' | 'gantt' | 'dashboard' | 'automations'>('kanban');
  readonly whDashboard = signal<any | null>(null);
  readonly whAutomations = signal<any[]>([]);
  newAutomation = { name: '', conditionStatus: 'Review' };
  readonly draggingTaskId = signal<number | null>(null);
  readonly dragOverCol = signal<string | null>(null);
  readonly lookups = signal<WorkHubLookups | null>(null);
  readonly tasks = signal<WorkTask[]>([]);
  readonly loadingTasks = signal(false);

  readonly users = computed(() => this.lookups()?.users ?? []);
  readonly projects = computed(() => this.lookups()?.projects ?? []);
  readonly departments = computed(() => this.lookups()?.departments ?? []);
  readonly canManage = computed(() => this.lookups()?.canManage ?? false);
  readonly currentUserId = computed(() => this.lookups()?.currentUserId ?? 0);

  readonly activeProjects = computed(() =>
    this.projects().filter((p) => p.active && p.status === 'Active')
  );

  readonly inProgressCount = computed(() =>
    this.tasks().filter((t) => ['InProgress', 'Review', 'Fixed', 'Testing', 'Reopened'].includes(t.status)).length
  );
  readonly doneCount = computed(() => this.tasks().filter((t) => t.status === 'Done').length);
  readonly overdueCount = computed(() => this.tasks().filter((t) => t.deadlineState === 'overdue').length);

  // Filters
  filterScope: 'all' | 'mine' | 'created' = 'all';
  filterProjectId: number | null = null;
  filterPhaseId: number | null = null;
  filterAssigneeId: number | null = null;
  filterTaskType = '';
  filterPriority = '';
  filterQuery = '';

  // Task Modal
  readonly showTaskModal = signal(false);
  readonly editingTaskId = signal<number | null>(null);
  readonly taskDetail = signal<WorkTaskDetail | null>(null);
  readonly detailTab = signal<'comments' | 'checklist' | 'history'>('comments');
  readonly savingTask = signal(false);
  readonly taskError = signal('');
  taskForm: TaskFormModel = this.emptyTaskForm();
  newCommentText = '';
  @ViewChild('commentInput') commentInputRef?: ElementRef<HTMLInputElement>;
  readonly showMentionMenu = signal(false);
  readonly mentionQuery = signal('');
  readonly commentMentions = signal<{ id: number; name: string }[]>([]);
  readonly mentionCandidates = computed(() => {
    const q = this.mentionQuery().trim().toLowerCase();
    const me = this.currentUserId();
    return this.users()
      .filter((u) => u.id !== me)
      .filter((u) => !q || u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .slice(0, 8);
  });
  newChecklistTitle = '';

  // Project Modal
  readonly showProjectModal = signal(false);
  readonly savingProject = signal(false);
  readonly projectError = signal('');
  projectForm: ProjectFormModel = this.emptyProjectForm();
  newPhaseNames: Record<number, string> = {};

  readonly checklistDoneCount = computed(() =>
    (this.taskDetail()?.checklist ?? []).filter((i) => i.isDone).length
  );

  private toastSuccess(message: string) {
    this.toast.show('Thành công', message, 'success');
  }

  private toastError(message: string) {
    this.toast.show('Lỗi', message, 'danger');
  }

  ngOnInit(): void {
    this.loadLookups();
    this.loadTasks();
  }

  loadLookups() {
    this.api.getLookups().subscribe({
      next: (res) => {
        if (res.success && res.data) this.lookups.set(res.data);
      },
      error: (err) => this.toastError(err?.error?.message || 'Không tải được dữ liệu danh mục.')
    });
  }

  loadTasks() {
    this.loadingTasks.set(true);
    this.api
      .getTasks({
        scope: this.filterScope,
        projectId: this.filterProjectId,
        phaseId: this.filterPhaseId,
        assigneeId: this.filterAssigneeId,
        taskType: this.filterTaskType || undefined,
        priority: this.filterPriority || undefined,
        q: this.filterQuery || undefined
      })
      .subscribe({
        next: (res) => {
          this.tasks.set(res.data ?? []);
          this.loadingTasks.set(false);
        },
        error: (err) => {
          this.loadingTasks.set(false);
          this.toastError(err?.error?.message || 'Không tải được danh sách task.');
        }
      });
  }

  setScope(scope: 'all' | 'mine' | 'created') {
    this.filterScope = scope;
    this.loadTasks();
  }

  onFilterProjectChange() {
    this.filterPhaseId = null;
    this.loadTasks();
  }

  filterProjectPhases(): WorkPhase[] {
    if (!this.filterProjectId) return [];
    return this.projects().find((p) => p.id === this.filterProjectId)?.phases ?? [];
  }

  formProjectPhases(): WorkPhase[] {
    if (!this.taskForm.projectId) return [];
    return this.projects().find((p) => p.id === this.taskForm.projectId)?.phases ?? [];
  }

  assignableUsers(): WorkUser[] {
    const pid = this.taskForm.projectId;
    if (!pid) return this.users();
    const proj = this.projects().find((p) => p.id === pid);
    if (!proj || proj.memberUserIds.length === 0) return this.users();
    return this.users().filter((u) => proj.memberUserIds.includes(u.id) || this.taskForm.assigneeIds.includes(u.id));
  }

  tasksInColumn(colKey: string): WorkTask[] {
    return this.tasks().filter((t) => {
      if (colKey === 'Review') return ['Review', 'Fixed', 'Testing'].includes(t.status);
      if (colKey === 'InProgress') return ['InProgress', 'Reopened'].includes(t.status);
      return t.status === colKey;
    });
  }

  // =========================================================================
  // Task Actions
  // =========================================================================

  openCreateTask() {
    this.editingTaskId.set(null);
    this.taskDetail.set(null);
    this.taskError.set('');
    this.taskForm = this.emptyTaskForm();
    if (this.filterProjectId) {
      this.taskForm.projectId = this.filterProjectId;
      this.onFormProjectChange();
    }
    this.showTaskModal.set(true);
  }

  openCreateSubTask(parent: WorkTask) {
    this.editingTaskId.set(null);
    this.taskDetail.set(null);
    this.taskError.set('');
    const form = this.emptyTaskForm();
    form.parentTaskId = parent.id;
    form.parentTaskTitle = parent.title;
    form.projectId = parent.projectId ?? null;
    form.phaseId = parent.phaseId ?? null;
    form.taskType = parent.taskType;
    form.priority = parent.priority;
    form.assigneeIds = parent.assignees.length ? parent.assignees.map((a) => a.id) : (parent.assigneeId ? [parent.assigneeId] : []);
    form.startDate = parent.startDate || this.todayStr();
    form.endDate = parent.endDate || '';
    form.deadline = parent.deadline || '';
    this.taskForm = form;
    this.showTaskModal.set(true);
  }

  openTaskDetail(id: number) {
    this.taskError.set('');
    this.detailTab.set('comments');
    this.api.getTaskDetail(id).subscribe({
      next: (res) => {
        if (!res.data) return;
        const d = res.data;
        this.editingTaskId.set(d.task.id);
        this.taskDetail.set(d);
        this.taskForm = {
          title: d.task.title,
          description: d.task.description || '',
          projectId: d.task.projectId ?? null,
          phaseId: d.task.phaseId ?? null,
          parentTaskId: d.task.parentTaskId ?? null,
          parentTaskTitle: d.task.parentTaskTitle || '',
          taskType: d.task.taskType,
          status: d.task.status,
          priority: d.task.priority,
          assigneeIds: d.task.assignees.map((a) => a.id),
          ccUserIds: d.task.ccUsers.map((u) => u.id),
          createdBy: d.task.createdBy,
          startDate: d.task.startDate || '',
          endDate: d.task.endDate || '',
          deadline: d.task.deadline || '',
          estimatedHours: d.task.estimatedHours,
          actualHours: d.task.actualHours,
          recurrenceRule: (d.task as any).recurrenceRule || 'None',
          customFieldsJson: (d.task as any).customFieldsJson || ''
        };
        this.showTaskModal.set(true);
      },
      error: (err) => this.toastError(err?.error?.message || 'Không tải được chi tiết task.')
    });
  }

  closeTaskModal() {
    this.showTaskModal.set(false);
    this.editingTaskId.set(null);
    this.taskDetail.set(null);
    this.newCommentText = '';
    this.commentMentions.set([]);
    this.showMentionMenu.set(false);
    this.mentionQuery.set('');
  }

  onFormProjectChange() {
    const phases = this.formProjectPhases();
    if (phases.length > 0 && !phases.some((p) => p.id === this.taskForm.phaseId)) {
      const active = phases.find((p) => p.status === 'Active') ?? phases[0];
      this.taskForm.phaseId = active.id;
    } else if (phases.length === 0) {
      this.taskForm.phaseId = null;
    }

    // Keep assignees aligned with selected project members if project defines members
    if (this.taskForm.projectId) {
      const proj = this.projects().find((p) => p.id === this.taskForm.projectId);
      if (proj && proj.memberUserIds.length > 0) {
        this.taskForm.assigneeIds = this.taskForm.assigneeIds.filter((id) => proj.memberUserIds.includes(id));
      }
    }
  }

  onFormTaskTypeChange() {
    const valid = statusesForTaskType(this.taskForm.taskType);
    if (!valid.includes(this.taskForm.status)) {
      this.taskForm.status = 'Todo';
    }
  }

  onDateRangeChange() {
    if (this.taskForm.startDate && this.taskForm.endDate && this.taskForm.endDate < this.taskForm.startDate) {
      this.taskForm.endDate = this.taskForm.startDate;
    }
    if (!this.taskForm.deadline && this.taskForm.endDate) {
      this.taskForm.deadline = this.taskForm.endDate;
    }
  }

  addAssignee(uid: number | null) {
    if (!uid || this.taskForm.assigneeIds.includes(uid)) return;
    this.taskForm.assigneeIds = [...this.taskForm.assigneeIds, uid];
    this.taskForm.ccUserIds = this.taskForm.ccUserIds.filter((id) => id !== uid);
  }

  removeAssignee(uid: number) {
    this.taskForm.assigneeIds = this.taskForm.assigneeIds.filter((id) => id !== uid);
  }

  addCc(uid: number | null) {
    if (!uid || this.taskForm.ccUserIds.includes(uid)) return;
    this.taskForm.ccUserIds = [...this.taskForm.ccUserIds, uid];
  }

  removeCc(uid: number) {
    this.taskForm.ccUserIds = this.taskForm.ccUserIds.filter((id) => id !== uid);
  }

  onSaveTask() {
    this.taskError.set('');
    const f = this.taskForm;
    if (!f.title.trim()) {
      this.taskError.set('Vui lòng nhập tiêu đề task.');
      return;
    }
    if (this.formProjectPhases().length > 0 && !f.phaseId) {
      this.taskError.set('Dự án này đã có chu trình. Vui lòng chọn giai đoạn cho task.');
      return;
    }

    const payload: WorkTaskRequest = {
      title: f.title.trim(),
      description: f.description.trim(),
      projectId: f.projectId,
      phaseId: this.formProjectPhases().length > 0 ? f.phaseId : null,
      parentTaskId: f.parentTaskId,
      taskType: f.taskType,
      status: f.status,
      priority: f.priority,
      assigneeId: f.assigneeIds[0] ?? null,
      assigneeIds: f.assigneeIds,
      ccUserIds: f.ccUserIds,
      createdBy: f.createdBy,
      startDate: f.startDate || null,
      endDate: f.endDate || null,
      deadline: f.deadline || f.endDate || null,
      estimatedHours: f.estimatedHours,
      actualHours: f.actualHours,
      recurrenceRule: f.recurrenceRule === 'None' ? null : f.recurrenceRule,
      customFieldsJson: f.customFieldsJson?.trim() || null
    } as any;

    this.savingTask.set(true);
    const id = this.editingTaskId();
    const req$ = id ? this.api.updateTask(id, payload) : this.api.createTask(payload);
    req$.subscribe({
      next: () => {
        this.savingTask.set(false);
        this.toastSuccess(id ? 'Đã lưu thay đổi.' : 'Đã tạo task mới.');
        this.closeTaskModal();
        this.loadTasks();
        this.loadLookups();
      },
      error: (err) => {
        this.savingTask.set(false);
        this.taskError.set(err?.error?.message || 'Không thể lưu task.');
      }
    });
  }

  quickChangeStatus(task: WorkTask, nextStatus: string) {
    if (task.status === nextStatus) return;
    this.api.changeStatus(task.id, nextStatus).subscribe({
      next: (res) => {
        if (res.data) {
          this.tasks.update((list) => list.map((item) => (item.id === task.id ? res.data! : item)));
        }
        this.toastSuccess(`Đã chuyển sang «${this.statusLabel(nextStatus)}».`);
        this.loadLookups();
      },
      error: (err) => {
        this.toastError(err?.error?.message || 'Không thể đổi trạng thái.');
        this.loadTasks();
      }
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
    const task = this.tasks().find((t) => t.id === id);
    if (!task) return;
    const targetStatus = colKey === 'Review' && task.taskType === 'Bug' ? 'Testing' : colKey;
    if (task.status === targetStatus) return;
    this.quickChangeStatus(task, targetStatus);
  }

  onDeleteTask() {
    const id = this.editingTaskId();
    if (!id || !confirm(`Xoá vĩnh viễn task #${id} cùng các task con (nếu có)?`)) return;
    this.api.deleteTask(id).subscribe({
      next: () => {
        this.toastSuccess('Đã xoá task.');
        this.closeTaskModal();
        this.loadTasks();
        this.loadLookups();
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể xoá task.')
    });
  }

  // =========================================================================
  // Comments & Checklist
  // =========================================================================

  onCommentInput(input: HTMLInputElement) {
    const pos = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, pos);
    const match = before.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      this.mentionQuery.set(match[1]);
      this.showMentionMenu.set(true);
    } else {
      this.mentionQuery.set('');
      this.showMentionMenu.set(false);
    }
  }

  selectMention(user: WorkUser) {
    const input = this.commentInputRef?.nativeElement;
    const text = this.newCommentText;
    const caret = input?.selectionStart ?? text.length;
    const before = text.slice(0, caret);
    const match = before.match(/(?:^|\s)@([^\s@]*)$/);
    const atIndex = match ? caret - match[1].length - 1 : caret;
    const after = text.slice(caret);
    const insert = `@${user.fullName} `;
    this.newCommentText = text.slice(0, atIndex) + insert + after;
    if (!this.commentMentions().some((m) => m.id === user.id)) {
      this.commentMentions.update((list) => [...list, { id: user.id, name: user.fullName }]);
    }
    this.showMentionMenu.set(false);
    this.mentionQuery.set('');
    setTimeout(() => {
      if (!input) return;
      input.focus();
      const pos = atIndex + insert.length;
      input.setSelectionRange(pos, pos);
    });
  }

  removeMention(id: number) {
    this.commentMentions.update((list) => list.filter((m) => m.id !== id));
  }

  addComment() {
    const id = this.editingTaskId();
    const content = this.newCommentText.trim();
    if (!id || !content) return;
    const mentionedUserIds = this.commentMentions()
      .filter((m) => content.includes(`@${m.name}`))
      .map((m) => m.id);
    this.api.addComment(id, content, mentionedUserIds).subscribe({
      next: (res) => {
        this.newCommentText = '';
        this.commentMentions.set([]);
        this.showMentionMenu.set(false);
        this.mentionQuery.set('');
        if (res.data && this.taskDetail()) {
          this.taskDetail.update((d) => (d ? { ...d, comments: [...d.comments, res.data!] } : d));
          this.loadTasks();
        }
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể gửi bình luận.')
    });
  }

  deleteComment(c: WorkTaskComment) {
    const id = this.editingTaskId();
    if (!id) return;
    this.api.deleteComment(id, c.id).subscribe({
      next: () => {
        this.taskDetail.update((d) => (d ? { ...d, comments: d.comments.filter((x) => x.id !== c.id) } : d));
        this.loadTasks();
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể xoá bình luận.')
    });
  }

  addChecklistItem() {
    const id = this.editingTaskId();
    const title = this.newChecklistTitle.trim();
    if (!id || !title) return;
    this.api.addChecklistItem(id, title).subscribe({
      next: (res) => {
        this.newChecklistTitle = '';
        if (res.data && this.taskDetail()) {
          this.taskDetail.update((d) => (d ? { ...d, checklist: [...d.checklist, res.data!] } : d));
          this.loadTasks();
        }
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể thêm mục checklist.')
    });
  }

  toggleChecklistItem(item: WorkTaskChecklistItem) {
    const id = this.editingTaskId();
    if (!id) return;
    this.api.updateChecklistItem(id, item.id, { isDone: !item.isDone }).subscribe({
      next: (res) => {
        if (res.data) {
          this.taskDetail.update((d) =>
            d ? { ...d, checklist: d.checklist.map((x) => (x.id === item.id ? res.data! : x)) } : d
          );
          this.loadTasks();
        }
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể cập nhật checklist.')
    });
  }

  deleteChecklistItem(item: WorkTaskChecklistItem) {
    const id = this.editingTaskId();
    if (!id) return;
    this.api.deleteChecklistItem(id, item.id).subscribe({
      next: () => {
        this.taskDetail.update((d) => (d ? { ...d, checklist: d.checklist.filter((x) => x.id !== item.id) } : d));
        this.loadTasks();
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể xoá mục checklist.')
    });
  }

  // =========================================================================
  // Projects & Phases
  // =========================================================================

  openCreateProject() {
    this.projectError.set('');
    this.projectForm = this.emptyProjectForm();
    this.showProjectModal.set(true);
  }

  openEditProject(p: WorkProject) {
    this.projectError.set('');
    this.projectForm = {
      id: p.id,
      projectCode: p.projectCode,
      name: p.name,
      description: p.description || '',
      status: p.status,
      managerUserId: p.managerUserId ?? this.currentUserId(),
      departmentId: p.departmentId ?? null,
      startDate: p.startDate || '',
      endDate: p.endDate || '',
      memberUserIds: [...p.memberUserIds],
      initialPhasesText: ''
    };
    this.showProjectModal.set(true);
  }

  addProjectMember(uid: number | null) {
    if (!uid || this.projectForm.memberUserIds.includes(uid)) return;
    this.projectForm.memberUserIds = [...this.projectForm.memberUserIds, uid];
  }

  removeProjectMember(uid: number) {
    this.projectForm.memberUserIds = this.projectForm.memberUserIds.filter((id) => id !== uid);
  }

  onSaveProject() {
    this.projectError.set('');
    const f = this.projectForm;
    if (!f.projectCode.trim() || !f.name.trim()) {
      this.projectError.set('Vui lòng nhập đầy đủ mã và tên dự án.');
      return;
    }

    const payload: WorkProjectRequest = {
      projectCode: f.projectCode.trim().toUpperCase(),
      name: f.name.trim(),
      description: f.description.trim() || null,
      status: f.status,
      managerUserId: f.managerUserId,
      departmentId: f.departmentId,
      startDate: f.startDate || null,
      endDate: f.endDate || null,
      memberUserIds: f.memberUserIds,
      initialPhases: !f.id && f.initialPhasesText.trim()
        ? f.initialPhasesText.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined
    };

    this.savingProject.set(true);
    const req$ = f.id ? this.api.updateProject(f.id, payload) : this.api.createProject(payload);
    req$.subscribe({
      next: () => {
        this.savingProject.set(false);
        this.showProjectModal.set(false);
        this.toastSuccess(f.id ? 'Đã cập nhật dự án.' : 'Đã tạo dự án mới.');
        this.loadLookups();
      },
      error: (err) => {
        this.savingProject.set(false);
        this.projectError.set(err?.error?.message || 'Không thể lưu dự án.');
      }
    });
  }

  onDeleteProject(p: WorkProject) {
    if (!confirm(`Xoá hoặc ngừng sử dụng dự án "${p.name}"?`)) return;
    this.api.deleteProject(p.id).subscribe({
      next: () => {
        this.toastSuccess('Đã cập nhật trạng thái dự án.');
        this.loadLookups();
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể xoá dự án.')
    });
  }

  addPhase(projectId: number) {
    const name = (this.newPhaseNames[projectId] || '').trim();
    if (!name) return;
    this.api.addPhase(projectId, { name }).subscribe({
      next: () => {
        this.newPhaseNames[projectId] = '';
        this.toastSuccess('Đã thêm giai đoạn.');
        this.loadLookups();
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể thêm giai đoạn.')
    });
  }

  togglePhaseStatus(projectId: number, ph: WorkPhase) {
    const next = ph.status === 'Completed' ? 'Active' : 'Completed';
    this.api.updatePhase(projectId, ph.id, { status: next }).subscribe({
      next: () => {
        this.toastSuccess(next === 'Completed' ? 'Đã hoàn tất giai đoạn.' : 'Đã mở lại giai đoạn.');
        this.loadLookups();
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể cập nhật giai đoạn.')
    });
  }

  deletePhase(projectId: number, ph: WorkPhase) {
    if (!confirm(`Xoá giai đoạn "${ph.name}"?`)) return;
    this.api.deletePhase(projectId, ph.id).subscribe({
      next: () => {
        this.toastSuccess('Đã xoá giai đoạn.');
        this.loadLookups();
      },
      error: (err) => this.toastError(err?.error?.message || 'Không thể xoá giai đoạn.')
    });
  }

  openTasksOfProject(projectId: number) {
    this.filterProjectId = projectId;
    this.filterPhaseId = null;
    this.activeView.set('kanban');
    this.loadTasks();
  }

  // =========================================================================
  // Helpers & Labels
  // =========================================================================

  statusesFor(type: string) {
    return statusesForTaskType(type);
  }
  statusLabel(s: string) {
    return STATUS_LABELS[s] || s;
  }
  taskTypeLabel(t: string) {
    return TASK_TYPE_LABELS[t] || t;
  }
  priorityLabel(p: string) {
    return PRIORITY_LABELS[p] || p;
  }
  projectStatusLabel(s: string) {
    return PROJECT_STATUS_LABELS[s] || s;
  }
  userName(uid: number) {
    return this.users().find((u) => u.id === uid)?.fullName || `User #${uid}`;
  }

  taskTypeClass(t: string) {
    switch (t) {
      case 'Bug': return 'bg-rose-50 text-rose-700';
      case 'Feature': return 'bg-indigo-50 text-indigo-700';
      case 'Support': return 'bg-teal-50 text-teal-700';
      default: return 'bg-slate-100 text-slate-700';
    }
  }

  priorityClass(p: string) {
    switch (p) {
      case 'Urgent': return 'bg-red-100 text-red-700';
      case 'High': return 'bg-orange-100 text-orange-700';
      case 'Low': return 'bg-slate-100 text-slate-600';
      default: return 'bg-blue-50 text-blue-700';
    }
  }

  projectStatusClass(s: string) {
    switch (s) {
      case 'On Hold': return 'bg-amber-100 text-amber-800';
      case 'Completed': return 'bg-emerald-100 text-emerald-800';
      default: return 'bg-blue-50 text-blue-700';
    }
  }

  deadlineClass(state: string) {
    switch (state) {
      case 'overdue': return 'text-lark-danger';
      case 'soon': return 'text-amber-600';
      case 'done': return 'text-emerald-600';
      default: return 'text-lark-subtext';
    }
  }

  formatDate(d: string) {
    if (!d) return '';
    const parts = d.substring(0, 10).split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : d;
  }

  formatDateTime(iso: string) {
    if (!iso) return '';
    const dt = new Date(iso);
    return dt.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  private todayStr(): string {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  private emptyTaskForm(): TaskFormModel {
    const uid = this.currentUserId();
    return {
      title: '',
      description: '',
      projectId: null,
      phaseId: null,
      parentTaskId: null,
      parentTaskTitle: '',
      taskType: 'Task',
      status: 'Todo',
      priority: 'Medium',
      assigneeIds: !this.canManage() && uid ? [uid] : [],
      ccUserIds: [],
      createdBy: uid || null,
      startDate: this.todayStr(),
      endDate: '',
      deadline: '',
      estimatedHours: null,
      actualHours: 0,
      recurrenceRule: 'None',
      customFieldsJson: ''
    };
  }

  switchToDashboard(): void {
    this.activeView.set('dashboard');
    this.whDashboard.set(null);
    this.destroyCharts();
    this.api.getDashboard().subscribe({
      next: (res) => { if (res.success) this.whDashboard.set(res.data); }
    });
  }

  ngOnDestroy(): void {
    this.destroyCharts();
  }

  private destroyCharts(): void {
    this.dashCharts.forEach((c) => c.destroy());
    this.dashCharts = [];
  }

  private renderDashboardCharts(): void {
    const db = this.whDashboard();
    if (!db) return;
    this.destroyCharts();
    const tick = '#8F959E';
    const grid = 'rgba(143,149,158,0.2)';
    const legend = { position: 'bottom' as const, labels: { color: tick, boxWidth: 10, font: { size: 11 } } };

    if (this.statusChartCanvas) {
      this.dashCharts.push(new Chart(this.statusChartCanvas.nativeElement, {
        type: 'doughnut',
        data: {
          labels: ['Chờ làm', 'Đang làm', 'Review', 'Hoàn thành'],
          datasets: [{ data: [db.todoCount, db.inProgressCount, db.reviewCount ?? 0, db.doneCount], backgroundColor: ['#BBBFC4', '#3370FF', '#FF8800', '#00B42A'], borderWidth: 0 }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend } }
      }));
    }

    if (this.priorityChartCanvas) {
      const order = ['Urgent', 'High', 'Medium', 'Low'];
      const labels: Record<string, string> = { Urgent: 'Khẩn cấp', High: 'Cao', Medium: 'Trung bình', Low: 'Thấp' };
      const colors: Record<string, string> = { Urgent: '#F54A45', High: '#FF8800', Medium: '#3370FF', Low: '#BBBFC4' };
      const byP = (db.byPriority ?? {}) as Record<string, number>;
      const keys = order.filter((k) => byP[k] !== undefined);
      this.dashCharts.push(new Chart(this.priorityChartCanvas.nativeElement, {
        type: 'bar',
        data: { labels: keys.map((k) => labels[k]), datasets: [{ data: keys.map((k) => byP[k]), backgroundColor: keys.map((k) => colors[k]), borderRadius: 4 }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { x: { ticks: { color: tick }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: tick, precision: 0 }, grid: { color: grid } } }
        }
      }));
    }

    const list = this.tasks();

    if (this.dueChartCanvas) {
      const days: string[] = [];
      const counts: number[] = [];
      const today = new Date();
      for (let i = 0; i < 14; i++) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        days.push(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`);
        counts.push(list.filter((t) => t.status !== 'Done' && t.status !== 'Cancelled' && String(t.deadline ?? t.endDate ?? '').slice(0, 10) === key).length);
      }
      this.dashCharts.push(new Chart(this.dueChartCanvas.nativeElement, {
        type: 'line',
        data: { labels: days, datasets: [{ data: counts, borderColor: '#3370FF', backgroundColor: 'rgba(51,112,255,0.15)', fill: true, tension: 0.3, pointRadius: 3 }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { x: { ticks: { color: tick, maxRotation: 0, autoSkip: true }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: tick, precision: 0 }, grid: { color: grid } } }
        }
      }));
    }

    if (this.workloadChartCanvas) {
      const map = new Map<string, { open: number; done: number }>();
      for (const t of list) {
        const names = t.assignees?.length ? t.assignees.map((a: any) => a.fullName ?? a.name) : [t.assigneeName || 'Chưa giao'];
        for (const n of names) {
          const cur = map.get(n) ?? { open: 0, done: 0 };
          if (t.status === 'Done') cur.done++; else cur.open++;
          map.set(n, cur);
        }
      }
      const rows = [...map.entries()].sort((a, b) => (b[1].open + b[1].done) - (a[1].open + a[1].done)).slice(0, 8);
      this.dashCharts.push(new Chart(this.workloadChartCanvas.nativeElement, {
        type: 'bar',
        data: {
          labels: rows.map((r) => r[0]),
          datasets: [
            { label: 'Đang xử lý', data: rows.map((r) => r[1].open), backgroundColor: '#3370FF', borderRadius: 3 },
            { label: 'Hoàn thành', data: rows.map((r) => r[1].done), backgroundColor: '#00B42A', borderRadius: 3 }
          ]
        },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false,
          plugins: { legend },
          scales: { x: { stacked: true, beginAtZero: true, ticks: { color: tick, precision: 0 }, grid: { color: grid } }, y: { stacked: true, ticks: { color: tick }, grid: { display: false } } }
        }
      }));
    }
  }

  switchToAutomations(): void {
    this.activeView.set('automations');
    this.api.getAutomations().subscribe({
      next: (res) => { if (res.success && res.data) this.whAutomations.set(res.data); }
    });
  }

  addAutomation(): void {
    if (!this.newAutomation.name.trim()) return;
    this.api.createAutomation({
      name: this.newAutomation.name.trim(),
      triggerEvent: 'StatusChanged',
      conditionStatus: this.newAutomation.conditionStatus,
      actionType: 'NotifyAssignee'
    }).subscribe({
      next: (res) => {
        if (res.success) {
          this.newAutomation.name = '';
          this.switchToAutomations();
        }
      }
    });
  }

  toggleAutomation(id: number): void {
    this.api.toggleAutomation(id).subscribe({ next: () => this.switchToAutomations() });
  }

  deleteAutomation(id: number): void {
    this.api.deleteAutomation(id).subscribe({ next: () => this.switchToAutomations() });
  }

  private emptyProjectForm(): ProjectFormModel {
    const uid = this.currentUserId();
    return {
      id: null,
      projectCode: '',
      name: '',
      description: '',
      status: 'Active',
      managerUserId: uid || null,
      departmentId: null,
      startDate: this.todayStr(),
      endDate: '',
      memberUserIds: uid ? [uid] : [],
      initialPhasesText: 'Phân tích, Thực hiện, Kiểm thử'
    };
  }
}
