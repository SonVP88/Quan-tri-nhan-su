import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Pencil, Trash2, LucideAngularModule } from 'lucide-angular';
import { PROJECT_STATUS_LABELS, WorkPhase, WorkProject, WorkProjectRequest } from '../../core/models/work-task.model';
import { WorkTaskService } from '../../core/services/work-task.service';
import { LarkModalComponent } from '../../shared/lark-ui/lark-modal.component';
import { LarkButtonComponent } from '../../shared/lark-ui/lark-button.component';
import { ConfirmService } from '../../core/services/confirm.service';
import type { WorkHubComponent } from './work-hub.component';

/** Dự án: danh sách dự án và giai đoạn. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-work-projects',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkModalComponent, LarkButtonComponent],
  host: { class: 'block' },
  template: `
      @if (host.activeView() === 'projects') {
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          @for (p of host.projects(); track p.id) {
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

                @if (host.canManage() || p.managerUserId === host.currentUserId()) {
                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      (click)="openEditProject(p)"
                      class="p-1.5 rounded hover:bg-lark-rowHover text-lark-subtext"
                      title="Sửa dự án"
                    >
                      <lucide-icon [img]="PencilIcon" class="w-4 h-4"></lucide-icon>
                    </button>
                    @if (host.canManage()) {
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
                    Xem công việc dự án →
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
                      @if (host.canManage() || p.managerUserId === host.currentUserId()) {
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

                @if (host.canManage() || p.managerUserId === host.currentUserId()) {
                  <div class="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      [(ngModel)]="newPhaseNames[p.id]"
                      (keyup.enter)="addPhase(p.id)"
                      placeholder="Thêm giai đoạn mới (vd. Phân tích, Phát triển, Nghiệm thu)..."
                      class="flex-1 h-[30px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[12.5px]"
                    />
                    <lark-button variant="secondary" (click)="addPhase(p.id)">Thêm</lark-button>
                  </div>
                }
              </div>
            </div>
          }

          @if (host.projects().length === 0) {
            <div class="lg:col-span-2 bg-lark-surface border border-lark-border rounded-[8px] p-10 text-center text-[13px] text-lark-muted">
              Chưa có dự án nào. {{ host.canManage() ? 'Nhấn «Tạo dự án» để khởi tạo dự án đầu tiên.' : '' }}
            </div>
          }
        </div>
      }
    <!-- =================================================================== -->
    <!-- PROJECT CREATE / EDIT MODAL                                         -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="host.showProjectModal()"
      [title]="host.projectForm.id ? 'Cập nhật dự án' : 'Tạo dự án mới'"
      maxWidth="620px"
      (closed)="host.showProjectModal.set(false)"
    >
      <div class="space-y-3">
        @if (host.projectError()) {
          <div class="p-2.5 rounded-[6px] bg-red-50 border border-red-200 text-[12.5px] text-red-700">
            {{ host.projectError() }}
          </div>
        }

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Mã dự án <span class="text-lark-danger">*</span></label>
            <input
              type="text"
              [(ngModel)]="host.projectForm.projectCode"
              placeholder="VD: HRM-2026"
              class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px] uppercase"
            />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Tên dự án <span class="text-lark-danger">*</span></label>
            <input
              type="text"
              [(ngModel)]="host.projectForm.name"
              placeholder="Nhập tên dự án..."
              class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Trạng thái</label>
            <select
              [(ngModel)]="host.projectForm.status"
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
              [(ngModel)]="host.projectForm.managerUserId"
              class="w-full h-[36px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            >
              @for (u of host.users(); track u.id) {
                <option [ngValue]="u.id">{{ u.fullName }}</option>
              }
            </select>
          </div>
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Phòng ban</label>
            <select
              [(ngModel)]="host.projectForm.departmentId"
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
              [(ngModel)]="host.projectForm.startDate"
              class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            />
          </div>
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">Ngày kết thúc</label>
            <input
              type="date"
              [(ngModel)]="host.projectForm.endDate"
              class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            />
          </div>
        </div>

        <div>
          <label class="block text-[12.5px] font-medium text-lark-text mb-1">Thành viên dự án</label>
          <div class="flex flex-wrap gap-1.5 mb-1.5">
            @for (uid of host.projectForm.memberUserIds; track uid) {
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] bg-lark-light text-lark-primary">
                {{ host.userName(uid) }}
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
            @for (u of host.users(); track u.id) {
              @if (!host.projectForm.memberUserIds.includes(u.id)) {
                <option [ngValue]="u.id">{{ u.fullName }}</option>
              }
            }
          </select>
        </div>

        @if (!host.projectForm.id) {
          <div>
            <label class="block text-[12.5px] font-medium text-lark-text mb-1">
              Giai đoạn khởi tạo <span class="text-[11px] font-normal text-lark-muted">(ngăn cách bằng dấu phẩy, không bắt buộc)</span>
            </label>
            <input
              type="text"
              [(ngModel)]="host.projectForm.initialPhasesText"
              placeholder="VD: Khảo sát, Thiết kế, Phát triển, Kiểm thử"
              class="w-full h-[34px] px-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
            />
          </div>
        }

        <div>
          <label class="block text-[12.5px] font-medium text-lark-text mb-1">Mô tả</label>
          <textarea
            [(ngModel)]="host.projectForm.description"
            rows="2"
            class="w-full p-2.5 rounded-[6px] border border-lark-border bg-lark-surface text-[13px]"
          ></textarea>
        </div>

        <div class="pt-3 border-t border-lark-border flex justify-end gap-2">
          <lark-button variant="secondary" (click)="host.showProjectModal.set(false)">Huỷ</lark-button>
          <lark-button variant="primary" [loading]="savingProject()" (click)="onSaveProject()">
            {{ host.projectForm.id ? 'Lưu dự án' : 'Tạo dự án' }}
          </lark-button>
        </div>
      </div>
    </lark-modal>
  `
})
export class WorkProjectsComponent {
  @Input({ required: true }) host!: WorkHubComponent;

  private readonly confirmService = inject(ConfirmService);
  private readonly api = inject(WorkTaskService);
  readonly PencilIcon = Pencil;
  readonly TrashIcon = Trash2;

  readonly departments = computed(() => this.host.lookups()?.departments ?? []);
  readonly savingProject = signal(false);
  newPhaseNames: Record<number, string> = {};

  openEditProject(p: WorkProject) {
    this.host.projectError.set('');
    this.host.projectForm = {
      id: p.id,
      projectCode: p.projectCode,
      name: p.name,
      description: p.description || '',
      status: p.status,
      managerUserId: p.managerUserId ?? this.host.currentUserId(),
      departmentId: p.departmentId ?? null,
      startDate: p.startDate || '',
      endDate: p.endDate || '',
      memberUserIds: [...p.memberUserIds],
      initialPhasesText: ''
    };
    this.host.showProjectModal.set(true);
  }

  addProjectMember(uid: number | null) {
    if (!uid || this.host.projectForm.memberUserIds.includes(uid)) return;
    this.host.projectForm.memberUserIds = [...this.host.projectForm.memberUserIds, uid];
  }

  removeProjectMember(uid: number) {
    this.host.projectForm.memberUserIds = this.host.projectForm.memberUserIds.filter((id) => id !== uid);
  }

  onSaveProject() {
    this.host.projectError.set('');
    const f = this.host.projectForm;
    if (!f.projectCode.trim() || !f.name.trim()) {
      this.host.projectError.set('Vui lòng nhập đầy đủ mã và tên dự án.');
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
        this.host.showProjectModal.set(false);
        this.host.toastSuccess(f.id ? 'Đã cập nhật dự án.' : 'Đã tạo dự án mới.');
        this.host.loadLookups();
      },
      error: (err) => {
        this.savingProject.set(false);
        this.host.projectError.set(err?.error?.message || 'Không thể lưu dự án.');
      }
    });
  }

  async onDeleteProject(p: WorkProject) {
    const ok = await this.confirmService.ask({
      title: 'Xoá hoặc ngừng sử dụng dự án?',
      message: `Dự án "${p.name}" sẽ bị xoá, hoặc chuyển sang ngừng sử dụng nếu đã có công việc.`,
      confirmLabel: 'Xoá dự án',
      danger: true
    });
    if (!ok) return;
    this.api.deleteProject(p.id).subscribe({
      next: () => {
        this.host.toastSuccess('Đã cập nhật trạng thái dự án.');
        this.host.loadLookups();
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể xoá dự án.')
    });
  }

  addPhase(projectId: number) {
    const name = (this.newPhaseNames[projectId] || '').trim();
    if (!name) return;
    this.api.addPhase(projectId, { name }).subscribe({
      next: () => {
        this.newPhaseNames[projectId] = '';
        this.host.toastSuccess('Đã thêm giai đoạn.');
        this.host.loadLookups();
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể thêm giai đoạn.')
    });
  }

  togglePhaseStatus(projectId: number, ph: WorkPhase) {
    const next = ph.status === 'Completed' ? 'Active' : 'Completed';
    this.api.updatePhase(projectId, ph.id, { status: next }).subscribe({
      next: () => {
        this.host.toastSuccess(next === 'Completed' ? 'Đã hoàn tất giai đoạn.' : 'Đã mở lại giai đoạn.');
        this.host.loadLookups();
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể cập nhật giai đoạn.')
    });
  }

  async deletePhase(projectId: number, ph: WorkPhase) {
    const ok = await this.confirmService.ask({
      title: 'Xoá giai đoạn?',
      message: `Giai đoạn "${ph.name}" sẽ bị xoá khỏi dự án.`,
      confirmLabel: 'Xoá giai đoạn',
      danger: true
    });
    if (!ok) return;
    this.api.deletePhase(projectId, ph.id).subscribe({
      next: () => {
        this.host.toastSuccess('Đã xoá giai đoạn.');
        this.host.loadLookups();
      },
      error: (err) => this.host.toastError(err?.error?.message || 'Không thể xoá giai đoạn.')
    });
  }

  openTasksOfProject(projectId: number) {
    this.host.filterProjectId = projectId;
    this.host.filterPhaseId = null;
    this.host.activeView.set('kanban');
    this.host.loadTasks();
  }
  projectStatusLabel(s: string) {
    return PROJECT_STATUS_LABELS[s] || s;
  }

  projectStatusClass(s: string) {
    switch (s) {
      case 'On Hold': return 'bg-amber-100 text-amber-800';
      case 'Completed': return 'bg-emerald-100 text-emerald-800';
      default: return 'bg-blue-50 text-blue-700';
    }
  }
}
