import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Kanban,
  List,
  MessageSquare,
  Plus,
  Search,
  Trash2,
  LucideAngularModule
} from 'lucide-angular';
import { ChatMember } from '../../core/models/chat.model';
import {
  ChatTask,
  ChatTaskPriority,
  ChatTaskScope,
  ChatTaskStatus
} from '../../core/models/chat-task.model';
import { AuthService } from '../../core/services/auth.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ChatTaskService } from '../../core/services/chat-task.service';
import { ToastService } from '../../core/services/toast.service';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkModalComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';
import { WorkTabsComponent } from '../../shared/components/work-tabs.component';

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [
    WorkTabsComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkBadgeComponent,
    LarkButtonComponent,
    LarkDrawerComponent,
    LarkModalComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-4">
      <app-work-tabs />
      <!-- Header & Scope Tabs -->
      <div class="bg-white border border-[#DEE0E3] rounded-[8px] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <!-- Left: 4 Scope Tabs -->
        <div class="flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            (click)="setScope('assigned_to_me')"
            [class]="scope() === 'assigned_to_me' ? 'bg-[#EBF2FF] text-lark-primary font-semibold' : 'text-lark-subtext hover:bg-lark-rowHover'"
            class="px-3 h-[34px] rounded-[6px] text-[13px] whitespace-nowrap transition-colors"
          >
            Việc của tôi
          </button>
          <button
            type="button"
            (click)="setScope('created_by_me')"
            [class]="scope() === 'created_by_me' ? 'bg-[#EBF2FF] text-lark-primary font-semibold' : 'text-lark-subtext hover:bg-lark-rowHover'"
            class="px-3 h-[34px] rounded-[6px] text-[13px] whitespace-nowrap transition-colors"
          >
            Tôi đã giao
          </button>
          <button
            type="button"
            (click)="setScope('following')"
            [class]="scope() === 'following' ? 'bg-[#EBF2FF] text-lark-primary font-semibold' : 'text-lark-subtext hover:bg-lark-rowHover'"
            class="px-3 h-[34px] rounded-[6px] text-[13px] whitespace-nowrap transition-colors"
          >
            Đang theo dõi
          </button>
          @if (canViewTeam()) {
            <button
              type="button"
              (click)="setScope('team')"
              [class]="scope() === 'team' ? 'bg-[#EBF2FF] text-lark-primary font-semibold' : 'text-lark-subtext hover:bg-lark-rowHover'"
              class="px-3 h-[34px] rounded-[6px] text-[13px] whitespace-nowrap transition-colors"
            >
              Việc của nhóm
            </button>
          }
        </div>

        <!-- Right: View Switch, Filters & Create -->
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative">
            <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted absolute left-2.5 top-1/2 -translate-y-1/2"></lucide-icon>
            <input
              type="text"
              [(ngModel)]="keyword"
              (ngModelChange)="loadTasks()"
              placeholder="Tìm công việc..."
              class="h-[34px] w-44 pl-8 pr-2.5 rounded-[6px] border border-[#DEE0E3] text-[12.5px] focus:outline-none focus:border-lark-primary"
            />
          </div>

          <select
            [(ngModel)]="priorityFilter"
            (ngModelChange)="loadTasks()"
            class="h-[34px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white text-[12.5px]"
          >
            <option value="">Tất cả ưu tiên</option>
            <option value="Urgent">Khẩn cấp</option>
            <option value="High">Cao</option>
            <option value="Medium">Trung bình</option>
            <option value="Low">Thấp</option>
          </select>

          <label class="inline-flex items-center gap-1.5 h-[34px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white text-[12.5px] cursor-pointer select-none">
            <input type="checkbox" [(ngModel)]="overdueOnly" (ngModelChange)="loadTasks()" class="rounded border-[#DEE0E3] text-lark-danger" />
            <span [class]="overdueOnly ? 'text-lark-danger font-medium' : 'text-lark-subtext'">Chỉ hiện quá hạn</span>
          </label>

          <div class="inline-flex rounded-[6px] border border-[#DEE0E3] bg-lark-canvas p-0.5">
            <button
              type="button"
              (click)="viewMode.set('list')"
              [class]="viewMode() === 'list' ? 'bg-white text-lark-primary shadow-xs font-medium' : 'text-lark-subtext'"
              class="h-[28px] px-2.5 rounded-[5px] text-[12px] inline-flex items-center gap-1"
            >
              <lucide-icon [img]="ListIcon" class="w-3.5 h-3.5"></lucide-icon>
              Danh sách
            </button>
            <button
              type="button"
              (click)="viewMode.set('kanban')"
              [class]="viewMode() === 'kanban' ? 'bg-white text-lark-primary shadow-xs font-medium' : 'text-lark-subtext'"
              class="h-[28px] px-2.5 rounded-[5px] text-[12px] inline-flex items-center gap-1"
            >
              <lucide-icon [img]="KanbanIcon" class="w-3.5 h-3.5"></lucide-icon>
              Bảng
            </button>
          </div>

          <lark-button variant="primary" (click)="openCreateModal()">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Tạo công việc
          </lark-button>
        </div>
      </div>

      <!-- Summary Counters -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div class="bg-white border border-[#DEE0E3] rounded-[8px] px-4 py-2.5 flex items-center justify-between">
          <span class="text-[12.5px] text-lark-subtext">Chờ làm</span>
          <span class="text-[17px] font-bold text-[#1F2329] tabular-nums">{{ taskService.summary().todoCount }}</span>
        </div>
        <div class="bg-white border border-[#DEE0E3] rounded-[8px] px-4 py-2.5 flex items-center justify-between">
          <span class="text-[12.5px] text-lark-subtext">Đang làm</span>
          <span class="text-[17px] font-bold text-lark-primary tabular-nums">{{ taskService.summary().inProgressCount }}</span>
        </div>
        <div class="bg-white border border-[#DEE0E3] rounded-[8px] px-4 py-2.5 flex items-center justify-between">
          <span class="text-[12.5px] text-lark-danger font-medium">Quá hạn</span>
          <span class="text-[17px] font-bold text-lark-danger tabular-nums">{{ taskService.summary().overdueCount }}</span>
        </div>
        <div class="bg-white border border-[#DEE0E3] rounded-[8px] px-4 py-2.5 flex items-center justify-between">
          <span class="text-[12.5px] text-lark-subtext">Đã hoàn thành</span>
          <span class="text-[17px] font-bold text-emerald-600 tabular-nums">{{ taskService.summary().doneCount }}</span>
        </div>
      </div>

      @if (loading()) {
        <div class="bg-white border border-[#DEE0E3] rounded-[8px] p-4">
          <lark-skeleton [rows]="5"></lark-skeleton>
        </div>
      } @else if (viewMode() === 'list') {
        <!-- LIST VIEW -->
        <div class="space-y-3">
          @if (overdueTasks().length > 0) {
            <div class="bg-white border border-[#DEE0E3] rounded-[8px] overflow-hidden">
              <div class="px-4 py-2.5 bg-red-50/70 border-b border-[#DEE0E3] flex items-center gap-2 text-[13px] font-semibold text-lark-danger">
                <lucide-icon [img]="AlertIcon" class="w-4 h-4"></lucide-icon>
                <span>Quá hạn ({{ overdueTasks().length }})</span>
              </div>
              <div class="divide-y divide-[#F0F1F5]">
                @for (t of overdueTasks(); track t.id) {
                  <ng-container *ngTemplateOutlet="taskRowTpl; context: { $implicit: t }"></ng-container>
                }
              </div>
            </div>
          }

          @if (todayTasks().length > 0) {
            <div class="bg-white border border-[#DEE0E3] rounded-[8px] overflow-hidden">
              <div class="px-4 py-2.5 bg-[#EBF2FF]/60 border-b border-[#DEE0E3] text-[13px] font-semibold text-lark-primary">
                Hôm nay ({{ todayTasks().length }})
              </div>
              <div class="divide-y divide-[#F0F1F5]">
                @for (t of todayTasks(); track t.id) {
                  <ng-container *ngTemplateOutlet="taskRowTpl; context: { $implicit: t }"></ng-container>
                }
              </div>
            </div>
          }

          <div class="bg-white border border-[#DEE0E3] rounded-[8px] overflow-hidden">
            <div class="px-4 py-2.5 bg-lark-canvas border-b border-[#DEE0E3] text-[13px] font-semibold text-[#1F2329]">
              Sắp tới &amp; Đang mở ({{ upcomingTasks().length }})
            </div>
            @if (upcomingTasks().length === 0) {
              <div class="px-4 py-6 text-center text-[12.5px] text-lark-muted">Không có công việc nào trong mục này.</div>
            } @else {
              <div class="divide-y divide-[#F0F1F5]">
                @for (t of upcomingTasks(); track t.id) {
                  <ng-container *ngTemplateOutlet="taskRowTpl; context: { $implicit: t }"></ng-container>
                }
              </div>
            }
          </div>

          <div class="bg-white border border-[#DEE0E3] rounded-[8px] overflow-hidden">
            <button
              type="button"
              (click)="showCompleted.set(!showCompleted())"
              class="w-full px-4 py-2.5 bg-lark-canvas flex items-center justify-between text-[13px] font-semibold text-lark-subtext hover:text-[#1F2329]"
            >
              <span class="inline-flex items-center gap-1.5">
                <lucide-icon [img]="showCompleted() ? ChevronDownIcon : ChevronRightIcon" class="w-4 h-4"></lucide-icon>
                Đã hoàn thành ({{ doneTasks().length }})
              </span>
            </button>
            @if (showCompleted() && doneTasks().length > 0) {
              <div class="divide-y divide-[#F0F1F5] border-t border-[#DEE0E3]">
                @for (t of doneTasks(); track t.id) {
                  <ng-container *ngTemplateOutlet="taskRowTpl; context: { $implicit: t }"></ng-container>
                }
              </div>
            }
          </div>
        </div>
      } @else {
        <!-- KANBAN VIEW (3 columns) -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          @for (col of kanbanColumns; track col.status) {
            <div
              (dragover)="$event.preventDefault()"
              (drop)="onDropTask($event, col.status)"
              class="bg-[#F5F6F7] border border-[#DEE0E3] rounded-[8px] p-3 flex flex-col min-h-[420px]"
            >
              <div class="flex items-center justify-between mb-3 px-1">
                <span class="text-[13px] font-semibold text-[#1F2329]">{{ col.label }}</span>
                <span class="px-2 py-0.5 rounded-full bg-white border border-[#DEE0E3] text-[11px] font-semibold text-lark-subtext">
                  {{ tasksByStatus(col.status).length }}
                </span>
              </div>
              <div class="space-y-2.5 flex-1">
                @for (t of tasksByStatus(col.status); track t.id) {
                  <div
                    draggable="true"
                    (dragstart)="onDragStart($event, t)"
                    (click)="openDetailDrawer(t)"
                    class="bg-white border border-[#DEE0E3] rounded-[8px] p-3 cursor-pointer hover:border-lark-primary/60 shadow-2xs space-y-2"
                  >
                    <div class="flex items-start justify-between gap-2">
                      <span
                        class="text-[13px] font-medium text-[#1F2329] leading-snug"
                        [ngClass]="t.status === 'Done' ? 'line-through text-lark-muted' : ''"
                      >
                        {{ t.title }}
                      </span>
                      <lark-badge [variant]="priorityVariant(t.priority)">{{ priorityLabel(t.priority) }}</lark-badge>
                    </div>

                    <div class="flex items-center justify-between text-[11.5px] text-lark-subtext pt-1">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="w-5 h-5 rounded-full bg-[#EBF2FF] text-lark-primary text-[9px] font-bold flex items-center justify-center shrink-0">
                          {{ initials(t.assigneeName) }}
                        </span>
                        <span class="truncate">{{ t.assigneeName }}</span>
                      </div>
                      @if (t.dueDate) {
                        <span [ngClass]="t.isOverdue ? 'text-lark-danger font-semibold' : ''">
                          {{ t.dueDate | date:'dd/MM HH:mm' }}
                        </span>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>
          }
        </div>
      }
    </div>

    <!-- Reusable Task Row Template -->
    <ng-template #taskRowTpl let-t>
      <div
        (click)="openDetailDrawer(t)"
        class="px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 hover:bg-[#F7F8FA] cursor-pointer transition-colors"
      >
        <button
          type="button"
          (click)="toggleQuickDone(t, $event)"
          [ngClass]="t.status === 'Done' ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 hover:border-lark-primary'"
          class="w-[18px] h-[18px] rounded-full border flex items-center justify-center shrink-0 transition-colors"
          title="Đánh dấu hoàn thành"
        >
          @if (t.status === 'Done') {
            <lucide-icon [img]="CheckIcon" class="w-3 h-3"></lucide-icon>
          }
        </button>

        <div class="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0 flex items-center gap-2">
          <span
            class="text-[13.5px] font-medium text-[#1F2329] truncate"
            [ngClass]="t.status === 'Done' ? 'line-through text-lark-muted' : ''"
          >
            {{ t.title }}
          </span>
          @if (t.sourceRoomId) {
            <a
              [routerLink]="['/messages']"
              [queryParams]="{ roomId: t.sourceRoomId }"
              (click)="$event.stopPropagation()"
              class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EBF2FF] text-lark-primary text-[11px] hover:underline shrink-0"
              title="Mở tin nhắn gốc trong Tin nhắn"
            >
              <lucide-icon [img]="ChatIcon" class="w-3 h-3"></lucide-icon>
              Tin nhắn
            </a>
          }
        </div>

        <lark-badge [variant]="priorityVariant(t.priority)">{{ priorityLabel(t.priority) }}</lark-badge>

        <div class="hidden sm:flex items-center gap-1.5 w-36 shrink-0">
          <span class="w-6 h-6 rounded-full bg-slate-200 text-slate-700 text-[10px] font-semibold flex items-center justify-center shrink-0">
            {{ initials(t.assigneeName) }}
          </span>
          <span class="text-[12px] text-lark-subtext truncate">{{ t.assigneeName }}</span>
        </div>

        <div class="w-28 text-right text-[12px] shrink-0" [ngClass]="t.isOverdue ? 'text-lark-danger font-semibold' : 'text-lark-subtext'">
          {{ t.dueDate ? (t.dueDate | date:'dd/MM HH:mm') : '—' }}
        </div>

        <div class="w-24 text-right shrink-0">
          <lark-badge [variant]="statusVariant(t.status)">{{ statusLabel(t.status) }}</lark-badge>
        </div>
      </div>
    </ng-template>

    <!-- CREATE TASK MODAL -->
    <lark-modal
      [open]="showCreateModal()"
      title="Tạo công việc mới"
      maxWidth="480px"
      (closed)="showCreateModal.set(false)"
    >
      <div class="space-y-3 text-[13px]">
        <div>
          <label class="block font-medium mb-1">Tiêu đề công việc <span class="text-lark-danger">*</span></label>
          <input
            type="text"
            [(ngModel)]="createForm.title"
            placeholder="VD: Hoàn thiện báo cáo tuần..."
            class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]"
          />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-medium mb-1">Người thực hiện</label>
            <select [(ngModel)]="createForm.assigneeUserId" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
              @for (c of contacts(); track c.userId) {
                <option [ngValue]="c.userId">{{ c.fullName }}</option>
              }
            </select>
          </div>
          <div>
            <label class="block font-medium mb-1">Mức ưu tiên</label>
            <select [(ngModel)]="createForm.priority" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
              <option value="Low">Thấp</option>
              <option value="Medium">Trung bình</option>
              <option value="High">Cao</option>
              <option value="Urgent">Khẩn cấp</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block font-medium mb-1">Hạn chót</label>
          <div class="flex flex-wrap gap-1.5 mb-1.5">
            <button type="button" (click)="applyQuickDue('today', createForm)" class="px-2 py-0.5 rounded bg-lark-canvas hover:bg-[#EBF2FF] text-[11.5px] text-lark-primary">Hôm nay 17:30</button>
            <button type="button" (click)="applyQuickDue('tomorrow', createForm)" class="px-2 py-0.5 rounded bg-lark-canvas hover:bg-[#EBF2FF] text-[11.5px] text-lark-primary">Ngày mai</button>
            <button type="button" (click)="applyQuickDue('weekend', createForm)" class="px-2 py-0.5 rounded bg-lark-canvas hover:bg-[#EBF2FF] text-[11.5px] text-lark-primary">Cuối tuần</button>
          </div>
          <input type="datetime-local" [min]="minDueDateTime" [(ngModel)]="createForm.dueDateLocal" class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]" />
        </div>
        <div>
          <label class="block font-medium mb-1">Mô tả chi tiết</label>
          <textarea rows="3" [(ngModel)]="createForm.description" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]"></textarea>
        </div>
      </div>
      <div modal-footer class="flex justify-end gap-2">
        <lark-button variant="secondary" (click)="showCreateModal.set(false)">Hủy</lark-button>
        <lark-button variant="primary" [loading]="saving()" [disabled]="saving() || !createForm.title.trim()" (click)="submitCreate()">Tạo công việc</lark-button>
      </div>
    </lark-modal>

    <!-- TASK DETAIL / EDIT DRAWER -->
    <lark-drawer
      [open]="selectedTask() !== null"
      title="Chi tiết công việc"
      [subtitle]="selectedTask() ? ('Giao bởi ' + selectedTask()!.creatorName) : ''"
      size="520px"
      (closed)="selectedTask.set(null)"
    >
      @if (selectedTask(); as task) {
        <div class="space-y-4 text-[13px]">
          @if (task.sourceRoomId) {
            <div class="p-2.5 rounded-[6px] bg-[#EBF2FF] flex items-center justify-between text-[12px]">
              <span class="text-lark-primary font-medium">Tạo từ cuộc trò chuyện nội bộ</span>
              <a [routerLink]="['/messages']" [queryParams]="{ roomId: task.sourceRoomId }" class="font-semibold text-lark-primary hover:underline">
                Mở phòng trò chuyện →
              </a>
            </div>
          }

          <div>
            <label class="block font-medium mb-1">Tiêu đề *</label>
            <input type="text" [(ngModel)]="editForm.title" class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]" />
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Trạng thái</label>
              <select [(ngModel)]="editForm.status" (ngModelChange)="onDrawerStatusChange($event)" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
                <option value="Todo">Chờ làm</option>
                <option value="InProgress">Đang làm</option>
                <option value="Done">Hoàn thành</option>
                <option value="Cancelled">Đã hủy</option>
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Mức ưu tiên</label>
              <select [(ngModel)]="editForm.priority" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
                <option value="Low">Thấp</option>
                <option value="Medium">Trung bình</option>
                <option value="High">Cao</option>
                <option value="Urgent">Khẩn cấp</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-medium mb-1">Người thực hiện</label>
              <select [(ngModel)]="editForm.assigneeUserId" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
                @for (c of contacts(); track c.userId) {
                  <option [ngValue]="c.userId">{{ c.fullName }}</option>
                }
              </select>
            </div>
            <div>
              <label class="block font-medium mb-1">Hạn chót</label>
              <input type="datetime-local" [(ngModel)]="editForm.dueDateLocal" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3]" />
            </div>
          </div>

          <div>
            <label class="block font-medium mb-1">Người theo dõi</label>
            <div class="max-h-32 overflow-y-auto border border-[#DEE0E3] rounded-[6px] divide-y divide-[#F0F1F5]">
              @for (c of contacts(); track c.userId) {
                <label class="px-3 py-1.5 flex items-center gap-2 hover:bg-lark-rowHover cursor-pointer text-[12px]">
                  <input
                    type="checkbox"
                    [checked]="editForm.followerUserIds.includes(c.userId)"
                    (change)="toggleFollower(c.userId)"
                  />
                  <span>{{ c.fullName }}</span>
                </label>
              }
            </div>
          </div>

          <div>
            <label class="block font-medium mb-1">Mô tả</label>
            <textarea rows="3" [(ngModel)]="editForm.description" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]"></textarea>
          </div>
        </div>
      }

      <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex items-center justify-between">
        @if (selectedTask(); as task) {
          @if (canDeleteTask(task)) {
            <lark-button variant="danger" (click)="deleteSelectedTask()">
              <lucide-icon [img]="TrashIcon" class="w-4 h-4"></lucide-icon>
              Xóa
            </lark-button>
          } @else {
            <span></span>
          }
        }
        <div class="flex gap-2">
          <lark-button variant="secondary" (click)="selectedTask.set(null)">Đóng</lark-button>
          <lark-button variant="primary" (click)="saveTaskDetail()">Lưu thay đổi</lark-button>
        </div>
      </div>
    </lark-drawer>
  `
})
export class TasksComponent implements OnInit {
  readonly taskService = inject(ChatTaskService);
  private readonly chatService = inject(ChatSignalRService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly route = inject(ActivatedRoute);

  readonly PlusIcon = Plus;
  readonly SearchIcon = Search;
  readonly ListIcon = List;
  readonly KanbanIcon = Kanban;
  readonly CheckIcon = Check;
  readonly ChatIcon = MessageSquare;
  readonly AlertIcon = AlertTriangle;
  readonly ChevronDownIcon = ChevronDown;
  readonly ChevronRightIcon = ChevronRight;
  readonly TrashIcon = Trash2;

  readonly scope = signal<ChatTaskScope>('assigned_to_me');
  readonly viewMode = signal<'list' | 'kanban'>('list');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly minDueDateTime = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  readonly tasks = signal<ChatTask[]>([]);
  readonly contacts = signal<ChatMember[]>([]);
  readonly showCompleted = signal(false);
  readonly showCreateModal = signal(false);
  readonly selectedTask = signal<ChatTask | null>(null);

  keyword = '';
  priorityFilter = '';
  overdueOnly = false;
  private draggedTaskId: number | null = null;

  readonly kanbanColumns: { status: ChatTaskStatus; label: string }[] = [
    { status: 'Todo', label: 'Chờ làm' },
    { status: 'InProgress', label: 'Đang làm' },
    { status: 'Done', label: 'Hoàn thành' }
  ];

  createForm = {
    title: '',
    description: '',
    assigneeUserId: 0,
    priority: 'Medium' as ChatTaskPriority,
    dueDateLocal: ''
  };

  editForm = {
    title: '',
    description: '',
    assigneeUserId: 0,
    priority: 'Medium' as ChatTaskPriority,
    status: 'Todo' as ChatTaskStatus,
    dueDateLocal: '',
    followerUserIds: [] as number[]
  };

  readonly currentUserId = computed(() => this.authService.currentUser()?.userId ?? 0);
  readonly canViewTeam = computed(() => this.authService.hasRole(['Manager']) || this.authService.hasPermission('employees.manage'));

  readonly overdueTasks = computed(() =>
    this.tasks().filter((t) => t.isOverdue && t.status !== 'Done' && t.status !== 'Cancelled')
  );

  readonly todayTasks = computed(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return this.tasks().filter(
      (t) => !t.isOverdue && t.status !== 'Done' && t.status !== 'Cancelled' && (t.dueDate ?? '').slice(0, 10) === todayStr
    );
  });

  readonly upcomingTasks = computed(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return this.tasks().filter(
      (t) => !t.isOverdue && t.status !== 'Done' && t.status !== 'Cancelled' && (t.dueDate ?? '').slice(0, 10) !== todayStr
    );
  });

  readonly doneTasks = computed(() =>
    this.tasks().filter((t) => t.status === 'Done' || t.status === 'Cancelled')
  );

  ngOnInit(): void {
    this.chatService.getContacts().subscribe((res) => {
      if (res.success && res.data) this.contacts.set(res.data);
    });
    this.loadTasks(Number(this.route.snapshot.queryParamMap.get('taskId')) || undefined);
  }

  setScope(s: ChatTaskScope): void {
    this.scope.set(s);
    this.loadTasks();
  }

  loadTasks(openTaskId?: number): void {
    this.loading.set(true);
    this.taskService
      .getTasks({
        scope: this.scope(),
        priority: this.priorityFilter || undefined,
        overdueOnly: this.overdueOnly,
        keyword: this.keyword.trim() || undefined
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          if (res.success && res.data) {
            this.tasks.set(res.data.items);
            if (openTaskId) {
              const found = res.data.items.find((x) => x.id === openTaskId);
              if (found) this.openDetailDrawer(found);
            }
          }
        },
        error: () => this.loading.set(false)
      });
  }

  tasksByStatus(status: ChatTaskStatus): ChatTask[] {
    return this.tasks().filter((t) => t.status === status);
  }

  toggleQuickDone(t: ChatTask, event: Event): void {
    event.stopPropagation();
    const next: ChatTaskStatus = t.status === 'Done' ? 'Todo' : 'Done';
    this.taskService.updateStatus(t.id, next).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.tasks.update((list) => list.map((x) => (x.id === t.id ? res.data! : x)));
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể đổi trạng thái.', 'danger')
    });
  }

  onDragStart(event: DragEvent, t: ChatTask): void {
    this.draggedTaskId = t.id;
    event.dataTransfer?.setData('text/plain', String(t.id));
  }

  onDropTask(event: DragEvent, status: ChatTaskStatus): void {
    event.preventDefault();
    const id = this.draggedTaskId ?? Number(event.dataTransfer?.getData('text/plain'));
    this.draggedTaskId = null;
    if (!id) return;
    const target = this.tasks().find((x) => x.id === id);
    if (!target || target.status === status) return;
    this.taskService.updateStatus(id, status).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.tasks.update((list) => list.map((x) => (x.id === id ? res.data! : x)));
        }
      }
    });
  }

  openCreateModal(): void {
    this.createForm = {
      title: '',
      description: '',
      assigneeUserId: this.currentUserId() || this.contacts()[0]?.userId || 0,
      priority: 'Medium',
      dueDateLocal: ''
    };
    this.showCreateModal.set(true);
  }

  submitCreate(): void {
    if (!this.createForm.title.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập tiêu đề công việc.', 'warning');
      return;
    }
    this.taskService
      .createTask({
        title: this.createForm.title.trim(),
        description: this.createForm.description.trim() || null,
        assigneeUserId: this.createForm.assigneeUserId || this.currentUserId(),
        priority: this.createForm.priority,
        dueDate: this.createForm.dueDateLocal ? new Date(this.createForm.dueDateLocal).toISOString() : null
      })
      .subscribe({
        next: (res) => {
          if (res.success) {
            this.showCreateModal.set(false);
            this.toastService.show('Thành công', res.message, 'success');
            this.loadTasks();
          }
        },
        error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo công việc.', 'danger')
      });
  }

  openDetailDrawer(t: ChatTask): void {
    this.selectedTask.set(t);
    this.editForm = {
      title: t.title,
      description: t.description ?? '',
      assigneeUserId: t.assigneeUserId,
      priority: t.priority,
      status: t.status,
      dueDateLocal: t.dueDate ? this.toLocalDateTimeInput(t.dueDate) : '',
      followerUserIds: [...(t.followerUserIds ?? [])]
    };
  }

  onDrawerStatusChange(next: ChatTaskStatus): void {
    const t = this.selectedTask();
    if (!t) return;
    this.taskService.updateStatus(t.id, next).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.selectedTask.set(res.data);
          this.tasks.update((list) => list.map((x) => (x.id === t.id ? res.data! : x)));
        }
      }
    });
  }

  toggleFollower(uid: number): void {
    const list = this.editForm.followerUserIds;
    this.editForm.followerUserIds = list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid];
  }

  saveTaskDetail(): void {
    const t = this.selectedTask();
    if (!t || !this.editForm.title.trim()) return;
    this.taskService
      .updateTask(t.id, {
        title: this.editForm.title.trim(),
        description: this.editForm.description.trim(),
        assigneeUserId: this.editForm.assigneeUserId,
        priority: this.editForm.priority,
        followerUserIds: this.editForm.followerUserIds,
        dueDate: this.editForm.dueDateLocal ? new Date(this.editForm.dueDateLocal).toISOString() : null
      })
      .subscribe({
        next: (res) => {
          if (res.success && res.data) {
            this.tasks.update((list) => list.map((x) => (x.id === t.id ? res.data! : x)));
            this.selectedTask.set(null);
            this.toastService.show('Thành công', res.message, 'success');
          }
        },
        error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật.', 'danger')
      });
  }

  canDeleteTask(t: ChatTask): boolean {
    return t.creatorUserId === this.currentUserId() || this.authService.userRole() === 'SuperAdmin';
  }

  deleteSelectedTask(): void {
    const t = this.selectedTask();
    if (!t) return;
    this.taskService.deleteTask(t.id).subscribe({
      next: (res) => {
        if (res.success) {
          this.tasks.update((list) => list.filter((x) => x.id !== t.id));
          this.selectedTask.set(null);
          this.toastService.show('Đã xóa', res.message, 'info');
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể xóa công việc.', 'danger')
    });
  }

  applyQuickDue(preset: 'today' | 'tomorrow' | 'weekend', form: { dueDateLocal: string }): void {
    const d = new Date();
    if (preset === 'tomorrow') d.setDate(d.getDate() + 1);
    else if (preset === 'weekend') {
      const daysUntilSun = (7 - d.getDay()) % 7 || 7;
      d.setDate(d.getDate() + daysUntilSun);
    }
    d.setHours(17, 30, 0, 0);
    form.dueDateLocal = this.toLocalDateTimeInput(d.toISOString());
  }

  private toLocalDateTimeInput(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  initials(name: string): string {
    const p = (name || 'U').trim().split(/\s+/);
    return p.length >= 2 ? `${p[0][0]}${p[p.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  }

  priorityLabel(p: string): string {
    return p === 'Urgent' ? 'Khẩn cấp' : p === 'High' ? 'Cao' : p === 'Low' ? 'Thấp' : 'Trung bình';
  }

  priorityVariant(p: string): 'danger' | 'warning' | 'info' | 'neutral' {
    return p === 'Urgent' ? 'danger' : p === 'High' ? 'warning' : p === 'Medium' ? 'info' : 'neutral';
  }

  statusLabel(s: string): string {
    return s === 'InProgress' ? 'Đang làm' : s === 'Done' ? 'Hoàn thành' : s === 'Cancelled' ? 'Đã hủy' : 'Chờ làm';
  }

  statusVariant(s: string): 'success' | 'info' | 'warning' | 'neutral' {
    return s === 'Done' ? 'success' : s === 'InProgress' ? 'info' : s === 'Cancelled' ? 'neutral' : 'warning';
  }
}

