import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FolderKanban,
  Kanban,
  List,
  Plus,
  Search,
  LucideAngularModule
} from 'lucide-angular';
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  TASK_TYPE_LABELS,
  WORK_PRIORITIES,
  WORK_TASK_TYPES,
  WorkHubLookups,
  WorkPhase,
  WorkTask,
  WorkTaskDetail,
  statusesForTaskType
} from '../../core/models/work-task.model';
import { WorkTaskService } from '../../core/services/work-task.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent } from '../../shared/lark-ui/lark-button.component';
import { WorkTabsComponent } from '../../shared/components/work-tabs.component';
import { WorkKanbanComponent } from './work-kanban.component';
import { WorkListComponent } from './work-list.component';
import { WorkReportsComponent } from './work-reports.component';
import { WorkProjectsComponent } from './work-projects.component';
import { WorkTaskDialogComponent } from './work-task-dialog.component';
import { TaskFormModel, ProjectFormModel } from './work-hub.shared';


@Component({
  selector: 'app-work-hub',
  standalone: true,
  imports: [
    WorkTabsComponent,
    FormsModule,
    LucideAngularModule,
    LarkButtonComponent,
    WorkKanbanComponent,
    WorkListComponent,
    WorkReportsComponent,
    WorkProjectsComponent,
    WorkTaskDialogComponent
  ],
  template: `
    <div class="space-y-4">
      <app-work-tabs />
      <!-- Header -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-[20px] font-semibold text-lark-text">Quản lý công việc</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Theo dõi công việc, phân cấp công việc con, dự án &amp; giai đoạn (không bao gồm đơn làm thêm giờ).
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <!-- View switcher -->
          <div class="inline-flex max-w-full overflow-x-auto whitespace-nowrap bg-lark-surface border border-lark-border rounded-[6px] p-0.5">
            <button
              type="button"
              (click)="activeView.set('kanban')"
              [class]="activeView() === 'kanban' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              <lucide-icon [img]="KanbanIcon" class="w-3.5 h-3.5"></lucide-icon>
              Bảng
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
              Tiến độ
            </button>
            <button
              type="button"
              (click)="switchToDashboard()"
              [class]="activeView() === 'dashboard' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              Tổng quan
            </button>
            <button
              type="button"
              (click)="switchToAutomations()"
              [class]="activeView() === 'automations' ? 'bg-lark-light text-lark-primary font-medium' : 'text-lark-subtext hover:text-lark-text'"
              class="inline-flex items-center gap-1.5 px-3 h-[30px] rounded-[5px] text-[13px] transition-colors"
            >
              Tự động hóa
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
              Tạo công việc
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
      <app-work-kanban [host]="this" />
      <!-- ================================================================= -->
      <!-- LIST VIEW                                                         -->
      <!-- ================================================================= -->
      <app-work-list [host]="this" />
      <!-- ================================================================= -->
      <!-- CALENDAR / GANTT / DASHBOARD / AUTOMATION VIEWS (P2.1) -->
      <app-work-reports [host]="this" />
      <!-- PROJECTS & PHASES VIEW                                            -->
      <!-- ================================================================= -->
      <app-work-projects [host]="this" />
    </div>

    <app-work-task-dialog [host]="this" />
  `
})
export class WorkHubComponent implements OnInit {
  private readonly api = inject(WorkTaskService);
  private readonly toast = inject(ToastService);

  // Icons
  readonly PlusIcon = Plus;
  readonly KanbanIcon = Kanban;
  readonly ListIcon = List;
  readonly FolderIcon = FolderKanban;
  readonly SearchIcon = Search;

  readonly taskTypes = WORK_TASK_TYPES;
  readonly priorities = WORK_PRIORITIES;

  // State
  readonly activeView = signal<'kanban' | 'list' | 'projects' | 'calendar' | 'gantt' | 'dashboard' | 'automations'>('kanban');
  readonly whDashboard = signal<any | null>(null);
  readonly whAutomations = signal<any[]>([]);
  readonly lookups = signal<WorkHubLookups | null>(null);
  readonly tasks = signal<WorkTask[]>([]);
  readonly loadingTasks = signal(false);

  readonly users = computed(() => this.lookups()?.users ?? []);
  readonly projects = computed(() => this.lookups()?.projects ?? []);
  readonly canManage = computed(() => this.lookups()?.canManage ?? false);
  readonly currentUserId = computed(() => this.lookups()?.currentUserId ?? 0);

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
  readonly taskError = signal('');
  taskForm: TaskFormModel = this.emptyTaskForm();

  // Project Modal
  readonly showProjectModal = signal(false);
  readonly projectError = signal('');
  projectForm: ProjectFormModel = this.emptyProjectForm();

  toastSuccess(message: string) {
    this.toast.show('Thành công', message, 'success');
  }

  toastError(message: string) {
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
          this.toastError(err?.error?.message || 'Không tải được danh sách công việc.');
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
      error: (err) => this.toastError(err?.error?.message || 'Không tải được chi tiết công việc.')
    });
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

  // =========================================================================
  // Projects & Phases
  // =========================================================================

  openCreateProject() {
    this.projectError.set('');
    this.projectForm = this.emptyProjectForm();
    this.showProjectModal.set(true);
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
    this.api.getDashboard().subscribe({
      next: (res) => { if (res.success) this.whDashboard.set(res.data); }
    });
  }

  switchToAutomations(): void {
    this.activeView.set('automations');
    this.api.getAutomations().subscribe({
      next: (res) => { if (res.success && res.data) this.whAutomations.set(res.data); }
    });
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
