import { Component, ElementRef, ViewChild, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { History, Users } from 'lucide-angular';
import {
  WorkTaskChecklistItem,
  WorkTaskComment,
  WorkTaskRequest,
  WorkUser,
  statusesForTaskType
} from '../../core/models/work-task.model';
import { WorkTaskService } from '../../core/services/work-task.service';
import { LarkModalComponent } from '../../shared/lark-ui/lark-modal.component';
import { LarkButtonComponent } from '../../shared/lark-ui/lark-button.component';
import { ConfirmService } from '../../core/services/confirm.service';
import type { WorkHubComponent } from './work-hub.component';

/** Dự án: cửa sổ công việc. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-work-task-dialog',
  standalone: true,
  imports: [FormsModule, LarkModalComponent, LarkButtonComponent],
  host: { class: 'contents' },
  template: `
    <!-- =================================================================== -->
    <!-- TASK CREATE / DETAIL / EDIT MODAL                                   -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="host.showTaskModal()"
      [title]="host.editingTaskId() ? ('Chi tiết công việc #' + host.editingTaskId()) : (host.taskForm.parentTaskId ? 'Tạo công việc con' : 'Tạo công việc mới')"
      [maxWidth]="host.editingTaskId() ? '980px' : '740px'"
      (closed)="closeTaskModal()"
    >
      <div [class]="host.editingTaskId() ? 'grid grid-cols-1 lg:grid-cols-12 gap-5' : ''">
        <!-- Left / Main Form -->
        <div [class]="host.editingTaskId() ? 'lg:col-span-7 space-y-3' : 'space-y-3'">
          @if (host.taskError()) {
            <div class="p-2.5 rounded-[6px] bg-red-50 border border-red-200 text-[12.5px] text-red-700">
              {{ host.taskError() }}
            </div>
          }

          @if (host.taskForm.parentTaskId) {
            <div class="px-3 py-2 rounded-[6px] bg-lark-light/70 border border-lark-primary/20 text-[12.5px] text-lark-primary">
              Công việc con của <strong>#{{ host.taskForm.parentTaskId }}</strong>
              @if (host.taskForm.parentTaskTitle) {
                <span> — {{ host.taskForm.parentTaskTitle }}</span>
              }
            </div>
          }

          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Tiêu đề công việc <span class="text-lark-danger">*</span></label>
            <input
              type="text"
              [(ngModel)]="host.taskForm.title"
              placeholder="Nhập tiêu đề công việc..."
              class="w-full h-[36px] px-3 rounded-[6px] border border-lark-border bg-lark-surface text-[13.5px] focus:outline-none focus:border-lark-primary"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Dự án</label>
              <select
                [(ngModel)]="host.taskForm.projectId"
                [disabled]="!!host.taskForm.parentTaskId"
                (ngModelChange)="host.onFormProjectChange()"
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
                Giai đoạn @if (host.formProjectPhases().length > 0) { <span class="text-lark-danger">*</span> }
              </label>
              <select
                [(ngModel)]="host.taskForm.phaseId"
                [disabled]="host.formProjectPhases().length === 0"
                class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] disabled:bg-lark-canvas"
              >
                <option [ngValue]="null">{{ host.formProjectPhases().length ? '— Chọn giai đoạn —' : 'Dự án chưa có giai đoạn' }}</option>
                @for (ph of host.formProjectPhases(); track ph.id) {
                  <option [ngValue]="ph.id">{{ ph.name }}</option>
                }
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Loại công việc</label>
              <select
                [(ngModel)]="host.taskForm.taskType"
                (ngModelChange)="onFormTaskTypeChange()"
                class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
              >
                @for (t of host.taskTypes; track t) {
                  <option [value]="t">{{ host.taskTypeLabel(t) }}</option>
                }
              </select>
            </div>

            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Trạng thái</label>
              <select
                [(ngModel)]="host.taskForm.status"
                class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
              >
                @for (s of host.statusesFor(host.taskForm.taskType); track s) {
                  <option [value]="s">{{ host.statusLabel(s) }}</option>
                }
              </select>
            </div>

            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Độ ưu tiên</label>
              <select
                [(ngModel)]="host.taskForm.priority"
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
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Lặp lại</label>
              <select [(ngModel)]="host.taskForm.recurrenceRule" class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]">
                <option value="None">Không lặp lại</option>
                <option value="Daily">Hàng ngày</option>
                <option value="Weekly">Hàng tuần</option>
                <option value="Monthly">Hàng tháng</option>
              </select>
            </div>
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Trường tùy chỉnh</label>
              <input type="text" [(ngModel)]="host.taskForm.customFieldsJson" placeholder='{"module":"HRM","sprint":"S1"}' class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]" />
            </div>
          </div>

          <!-- Assignees (Primary + Co-assignees) -->
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">
              Người phụ trách <span class="text-[11px] font-normal text-lark-muted">(người đầu tiên = phụ trách chính, còn lại = đồng phụ trách)</span>
            </label>
            <div class="flex flex-wrap gap-1.5 mb-1.5">
              @for (uid of host.taskForm.assigneeIds; track uid; let idx = $index) {
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] bg-lark-light text-lark-primary">
                  {{ idx === 0 ? '★ ' : '' }}{{ host.userName(uid) }}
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
                @if (!host.taskForm.assigneeIds.includes(u.id)) {
                  <option [ngValue]="u.id">{{ u.fullName }} {{ u.departmentName ? '(' + u.departmentName + ')' : '' }}</option>
                }
              }
            </select>
          </div>

          <!-- CC Users & Creator -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Người theo dõi</label>
              <div class="flex flex-wrap gap-1 mb-1">
                @for (uid of host.taskForm.ccUserIds; track uid) {
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] bg-lark-canvas border border-lark-border text-lark-subtext">
                    {{ host.userName(uid) }}
                    <button type="button" (click)="removeCc(uid)" class="hover:text-lark-danger">×</button>
                  </span>
                }
              </div>
              <select
                [ngModel]="null"
                (ngModelChange)="addCc($event)"
                class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
              >
                <option [ngValue]="null">+ Thêm người theo dõi...</option>
                @for (u of host.users(); track u.id) {
                  @if (!host.taskForm.ccUserIds.includes(u.id) && !host.taskForm.assigneeIds.includes(u.id)) {
                    <option [ngValue]="u.id">{{ u.fullName }}</option>
                  }
                }
              </select>
            </div>

            <div>
              <label class="block text-[12.5px] font-medium text-lark-text mb-1">Người giao việc</label>
              <select
                [(ngModel)]="host.taskForm.createdBy"
                [disabled]="!host.canManage()"
                class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] disabled:bg-lark-canvas"
              >
                @for (u of host.users(); track u.id) {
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
                [(ngModel)]="host.taskForm.startDate"
                (ngModelChange)="onDateRangeChange()"
                class="w-full h-[34px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
              />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-text mb-1">Đến ngày</label>
              <input
                type="date"
                [(ngModel)]="host.taskForm.endDate"
                (ngModelChange)="onDateRangeChange()"
                class="w-full h-[34px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
              />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-text mb-1">Hạn chót</label>
              <input
                type="date"
                [(ngModel)]="host.taskForm.deadline"
                class="w-full h-[34px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
              />
            </div>
            <div>
              <label class="block text-[12px] font-medium text-lark-text mb-1">Giờ dự kiến</label>
              <input
                type="number"
                min="0"
                step="0.5"
                [(ngModel)]="host.taskForm.estimatedHours"
                placeholder="Tự tính"
                class="w-full h-[34px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
              />
            </div>
          </div>

          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Mô tả chi tiết</label>
            <textarea
              [(ngModel)]="host.taskForm.description"
              rows="3"
              placeholder="Mô tả yêu cầu, tiêu chí hoàn thành..."
              class="w-full p-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] focus:outline-none focus:border-lark-primary"
            ></textarea>
          </div>

          <!-- Subtasks (when editing) -->
          @if (host.editingTaskId() && host.taskDetail()) {
            <div class="pt-2 border-t border-lark-border">
              <div class="flex items-center justify-between mb-1.5">
                <span class="text-[12.5px] font-semibold text-lark-text">
                  Việc con ({{ host.taskDetail()!.subTasks.length }})
                </span>
                <button
                  type="button"
                  (click)="host.openCreateSubTask(host.taskDetail()!.task)"
                  class="text-[12px] text-lark-primary hover:underline font-medium"
                >
                  + Thêm công việc con
                </button>
              </div>
              <div class="space-y-1">
                @for (sub of host.taskDetail()!.subTasks; track sub.id) {
                  <div
                    (click)="host.openTaskDetail(sub.id)"
                    class="flex items-center justify-between px-2.5 py-1.5 rounded bg-lark-canvas hover:bg-lark-rowHover cursor-pointer text-[12.5px]"
                  >
                    <span class="truncate">#{{ sub.id }} {{ sub.title }}</span>
                    <span class="text-[11px] px-1.5 py-0.5 rounded bg-lark-surface border border-lark-border shrink-0">
                      {{ host.statusLabel(sub.status) }}
                    </span>
                  </div>
                }
                @if (host.taskDetail()!.subTasks.length === 0) {
                  <div class="text-[12px] text-lark-muted">Chưa có công việc con.</div>
                }
              </div>
            </div>
          }

          <div class="pt-3 border-t border-lark-border flex items-center justify-between gap-2">
            <div>
              @if (host.editingTaskId() && (host.canManage() || host.taskDetail()?.task?.createdBy === host.currentUserId())) {
                <lark-button variant="danger" (click)="onDeleteTask()">Xoá công việc</lark-button>
              }
            </div>
            <div class="flex items-center gap-2">
              <lark-button variant="secondary" (click)="closeTaskModal()">Đóng</lark-button>
              <lark-button variant="primary" [loading]="savingTask()" (click)="onSaveTask()">
                {{ host.editingTaskId() ? 'Lưu thay đổi' : 'Tạo công việc' }}
              </lark-button>
            </div>
          </div>
        </div>

        <!-- Right side: Comments / Checklist / History (Edit mode) -->
        @if (host.editingTaskId() && host.taskDetail()) {
          <div class="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-lark-border pt-4 lg:pt-0 lg:pl-4 flex flex-col">
            <div class="flex items-center gap-1 border-b border-lark-border pb-2 mb-3">
              <button
                type="button"
                (click)="host.detailTab.set('comments')"
                [class]="host.detailTab() === 'comments' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:bg-lark-rowHover'"
                class="px-2.5 py-1 rounded-[5px] text-[12.5px]"
              >
                Bình luận ({{ host.taskDetail()!.comments.length }})
              </button>
              <button
                type="button"
                (click)="host.detailTab.set('checklist')"
                [class]="host.detailTab() === 'checklist' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:bg-lark-rowHover'"
                class="px-2.5 py-1 rounded-[5px] text-[12.5px]"
              >
                Việc cần làm ({{ checklistDoneCount() }}/{{ host.taskDetail()!.checklist.length }})
              </button>
              <button
                type="button"
                (click)="host.detailTab.set('history')"
                [class]="host.detailTab() === 'history' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:bg-lark-rowHover'"
                class="px-2.5 py-1 rounded-[5px] text-[12.5px]"
              >
                Lịch sử ({{ host.taskDetail()!.history.length }})
              </button>
            </div>

            <!-- Comments -->
            @if (host.detailTab() === 'comments') {
              <div class="flex-1 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                @for (c of host.taskDetail()!.comments; track c.id) {
                  <div class="p-2.5 rounded-[6px] bg-lark-canvas border border-lark-border/70">
                    <div class="flex items-center justify-between text-[11.5px] text-lark-muted mb-1">
                      <strong class="text-lark-text">{{ c.userName }}</strong>
                      <div class="flex items-center gap-1.5">
                        <span>{{ formatDateTime(c.createdAt) }}</span>
                        @if (host.canManage() || c.userId === host.currentUserId()) {
                          <button type="button" (click)="deleteComment(c)" class="text-lark-danger hover:underline">Xoá</button>
                        }
                      </div>
                    </div>
                    <div class="text-[12.5px] text-lark-text whitespace-pre-wrap">{{ c.content }}</div>
                  </div>
                }
                @if (host.taskDetail()!.comments.length === 0) {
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
                      placeholder="Viết bình luận... Gõ @ để nhắc người"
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
            @if (host.detailTab() === 'checklist') {
              <div class="flex-1 space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                @for (item of host.taskDetail()!.checklist; track item.id) {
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
                @if (host.taskDetail()!.checklist.length === 0) {
                  <div class="text-center py-6 text-[12px] text-lark-muted">Chưa có việc cần làm nào.</div>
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
            @if (host.detailTab() === 'history') {
              <div class="flex-1 space-y-2 max-h-[380px] overflow-y-auto pr-1">
                @for (h of host.taskDetail()!.history; track h.id) {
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
  `
})
export class WorkTaskDialogComponent {
  @Input({ required: true }) host!: WorkHubComponent;

  private readonly confirmService = inject(ConfirmService);
  private readonly api = inject(WorkTaskService);

  readonly activeProjects = computed(() =>
    this.host.projects().filter((p) => p.active && p.status === 'Active')
  );
  readonly savingTask = signal(false);
  newCommentText = '';
  @ViewChild('commentInput') commentInputRef?: ElementRef<HTMLInputElement>;
  readonly showMentionMenu = signal(false);
  readonly mentionQuery = signal('');
  readonly commentMentions = signal<{ id: number; name: string }[]>([]);
  readonly mentionCandidates = computed(() => {
    const q = this.mentionQuery().trim().toLowerCase();
    const me = this.host.currentUserId();
    return this.host.users()
      .filter((u) => u.id !== me)
      .filter((u) => !q || u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .slice(0, 8);
  });
  newChecklistTitle = '';

  readonly checklistDoneCount = computed(() =>
    (this.host.taskDetail()?.checklist ?? []).filter((i) => i.isDone).length
  );

  assignableUsers(): WorkUser[] {
    const pid = this.host.taskForm.projectId;
    if (!pid) return this.host.users();
    const proj = this.host.projects().find((p) => p.id === pid);
    if (!proj || proj.memberUserIds.length === 0) return this.host.users();
    return this.host.users().filter((u) => proj.memberUserIds.includes(u.id) || this.host.taskForm.assigneeIds.includes(u.id));
  }

  closeTaskModal() {
    this.host.showTaskModal.set(false);
    this.host.editingTaskId.set(null);
    this.host.taskDetail.set(null);
    this.newCommentText = '';
    this.commentMentions.set([]);
    this.showMentionMenu.set(false);
    this.mentionQuery.set('');
  }

  onFormTaskTypeChange() {
    const valid = statusesForTaskType(this.host.taskForm.taskType);
    if (!valid.includes(this.host.taskForm.status)) {
      this.host.taskForm.status = 'Todo';
    }
  }

  onDateRangeChange() {
    if (this.host.taskForm.startDate && this.host.taskForm.endDate && this.host.taskForm.endDate < this.host.taskForm.startDate) {
      this.host.taskForm.endDate = this.host.taskForm.startDate;
    }
    if (!this.host.taskForm.deadline && this.host.taskForm.endDate) {
      this.host.taskForm.deadline = this.host.taskForm.endDate;
    }
  }

  addAssignee(uid: number | null) {
    if (!uid || this.host.taskForm.assigneeIds.includes(uid)) return;
    this.host.taskForm.assigneeIds = [...this.host.taskForm.assigneeIds, uid];
    this.host.taskForm.ccUserIds = this.host.taskForm.ccUserIds.filter((id) => id !== uid);
  }

  removeAssignee(uid: number) {
    this.host.taskForm.assigneeIds = this.host.taskForm.assigneeIds.filter((id) => id !== uid);
  }

  addCc(uid: number | null) {
    if (!uid || this.host.taskForm.ccUserIds.includes(uid)) return;
    this.host.taskForm.ccUserIds = [...this.host.taskForm.ccUserIds, uid];
  }

  removeCc(uid: number) {
    this.host.taskForm.ccUserIds = this.host.taskForm.ccUserIds.filter((id) => id !== uid);
  }

  onSaveTask() {
    this.host.taskError.set('');
    const f = this.host.taskForm;
    if (!f.title.trim()) {
      this.host.taskError.set('Vui lòng nhập tiêu đề công việc.');
      return;
    }
    if (this.host.formProjectPhases().length > 0 && !f.phaseId) {
      this.host.taskError.set('Dự án này đã có chu trình. Vui lòng chọn giai đoạn cho công việc.');
      return;
    }

    const payload: WorkTaskRequest = {
      title: f.title.trim(),
      description: f.description.trim(),
      projectId: f.projectId,
      phaseId: this.host.formProjectPhases().length > 0 ? f.phaseId : null,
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
    const id = this.host.editingTaskId();
    const req$ = id ? this.api.updateTask(id, payload) : this.api.createTask(payload);
    req$.subscribe({
      next: () => {
        this.savingTask.set(false);
        this.host.toastSuccess(id ? 'Đã lưu thay đổi.' : 'Đã tạo công việc mới.');
        this.closeTaskModal();
        this.host.loadTasks();
        this.host.loadLookups();
      },
      error: (err) => {
        this.savingTask.set(false);
        this.host.taskError.set(err?.error?.message || 'Không thể lưu công việc.');
      }
    });
  }

  async onDeleteTask() {
    const id = this.host.editingTaskId();
    if (!id) return;
    const ok = await this.confirmService.ask({
      title: `Xoá công việc #${id}?`,
      message: 'Công việc và các việc con (nếu có) sẽ bị xoá vĩnh viễn, không thể khôi phục.',
      confirmLabel: 'Xoá công việc',
      danger: true
    });
    if (!ok) return;
    this.api.deleteTask(id).subscribe({
      next: () => {
        this.host.toastSuccess('Đã xoá công việc.');
        this.closeTaskModal();
        this.host.loadTasks();
        this.host.loadLookups();
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể xoá công việc.')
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
    const id = this.host.editingTaskId();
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
        if (res.data && this.host.taskDetail()) {
          this.host.taskDetail.update((d) => (d ? { ...d, comments: [...d.comments, res.data!] } : d));
          this.host.loadTasks();
        }
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể gửi bình luận.')
    });
  }

  deleteComment(c: WorkTaskComment) {
    const id = this.host.editingTaskId();
    if (!id) return;
    this.api.deleteComment(id, c.id).subscribe({
      next: () => {
        this.host.taskDetail.update((d) => (d ? { ...d, comments: d.comments.filter((x) => x.id !== c.id) } : d));
        this.host.loadTasks();
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể xoá bình luận.')
    });
  }

  addChecklistItem() {
    const id = this.host.editingTaskId();
    const title = this.newChecklistTitle.trim();
    if (!id || !title) return;
    this.api.addChecklistItem(id, title).subscribe({
      next: (res) => {
        this.newChecklistTitle = '';
        if (res.data && this.host.taskDetail()) {
          this.host.taskDetail.update((d) => (d ? { ...d, checklist: [...d.checklist, res.data!] } : d));
          this.host.loadTasks();
        }
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể thêm việc cần làm.')
    });
  }

  toggleChecklistItem(item: WorkTaskChecklistItem) {
    const id = this.host.editingTaskId();
    if (!id) return;
    this.api.updateChecklistItem(id, item.id, { isDone: !item.isDone }).subscribe({
      next: (res) => {
        if (res.data) {
          this.host.taskDetail.update((d) =>
            d ? { ...d, checklist: d.checklist.map((x) => (x.id === item.id ? res.data! : x)) } : d
          );
          this.host.loadTasks();
        }
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể cập nhật danh sách việc cần làm.')
    });
  }

  deleteChecklistItem(item: WorkTaskChecklistItem) {
    const id = this.host.editingTaskId();
    if (!id) return;
    this.api.deleteChecklistItem(id, item.id).subscribe({
      next: () => {
        this.host.taskDetail.update((d) => (d ? { ...d, checklist: d.checklist.filter((x) => x.id !== item.id) } : d));
        this.host.loadTasks();
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể xoá việc cần làm.')
    });
  }

  formatDateTime(iso: string) {
    if (!iso) return '';
    const dt = new Date(iso);
    return dt.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
}
