import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Edit3,
  GitFork,
  ListTree,
  LucideAngularModule,
  MessageSquare,
  Plus,
  Users,
  ZoomIn,
  ZoomOut
} from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ToastService } from '../../core/services/toast.service';
import { DepartmentTree, EmployeeListItem } from '../../core/models/core-hr.model';
import {
  LarkBadgeComponent,
  LarkButtonComponent,
  LarkDrawerComponent,
  LarkEmptyStateComponent,
  LarkSkeletonComponent
} from '../../shared/lark-ui';

@Component({
  selector: 'app-org-chart',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent,
    LarkEmptyStateComponent,
    LarkSkeletonComponent
  ],
  template: `
    <div class="space-y-4">
      <!-- Header & View Mode Toggle -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Sơ đồ tổ chức (Org Chart)</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Quản lý cây phòng ban, trưởng bộ phận và nhân sự trực thuộc
          </p>
        </div>

        <div class="flex items-center gap-2">
          <div class="inline-flex bg-lark-surface border border-lark-border rounded-[6px] p-0.5 text-[12.5px]">
            <button
              type="button"
              (click)="viewMode.set('tree')"
              class="px-3 h-[32px] rounded-[5px] inline-flex items-center gap-1.5 font-medium transition-colors"
              [ngClass]="viewMode() === 'tree' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:text-lark-text'"
            >
              <lucide-icon [img]="ListTreeIcon" class="w-3.5 h-3.5"></lucide-icon>
              Danh sách cây
            </button>
            <button
              type="button"
              (click)="viewMode.set('visual')"
              class="px-3 h-[32px] rounded-[5px] inline-flex items-center gap-1.5 font-medium transition-colors"
              [ngClass]="viewMode() === 'visual' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:text-lark-text'"
            >
              <lucide-icon [img]="GitForkIcon" class="w-3.5 h-3.5"></lucide-icon>
              Sơ đồ nhánh trực quan
            </button>
          </div>
        </div>
      </div>

      <!-- MODE 1: Split-View (30% Tree - 70% Detail) -->
      @if (viewMode() === 'tree') {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <!-- Left 30% (4/12): Department Tree -->
          <div class="lg:col-span-4 bg-lark-surface border border-lark-border rounded-[8px] p-4">
            <div class="flex items-center justify-between pb-3 mb-3 border-b border-lark-border">
              <div class="flex items-center gap-2">
                <lucide-icon [img]="BuildingIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                <span class="text-[13.5px] font-semibold text-lark-text">Cấu trúc phòng ban</span>
              </div>
              @if (canManage()) {
                <button
                  type="button"
                  (click)="openAddDeptDrawer(null, $event)"
                  class="text-[12px] text-lark-primary hover:underline font-medium"
                >
                  + Thêm gốc
                </button>
              }
            </div>

            @if (loadingTree()) {
              <lark-skeleton [rows]="5"></lark-skeleton>
            } @else {
              <ng-template #treeNodes let-nodes="nodes" let-depth="depth">
                <div class="space-y-1" [style.padding-left.px]="depth > 0 ? 14 : 0">
                  @for (node of nodes; track node.id) {
                    <div>
                      <div
                        (click)="selectDepartment(node)"
                        class="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-[6px] cursor-pointer transition-colors"
                        [ngClass]="selectedDepartment()?.id === node.id
                          ? 'bg-lark-light text-lark-primary font-medium'
                          : 'hover:bg-lark-rowHover text-lark-text'"
                      >
                        <div class="flex items-center gap-1.5 min-w-0">
                          @if (node.children.length > 0) {
                            <button
                              type="button"
                              (click)="toggleNode(node.id, $event)"
                              class="p-0.5 rounded hover:bg-black/5 text-lark-subtext"
                            >
                              <lucide-icon [img]="isExpanded(node.id) ? ChevronDownIcon : ChevronRightIcon" class="w-3.5 h-3.5"></lucide-icon>
                            </button>
                          } @else {
                            <span class="w-4"></span>
                          }
                          <span class="text-[13px] truncate">{{ node.departmentName }}</span>
                        </div>

                        <div class="flex items-center gap-1.5 shrink-0">
                          @if (canManage()) {
                            <button
                              type="button"
                              (click)="openAddDeptDrawer(node.id, $event)"
                              class="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-lark-primary hover:text-white text-lark-primary transition-opacity"
                              title="Thêm phòng ban con"
                            >
                              <lucide-icon [img]="PlusIcon" class="w-3.5 h-3.5"></lucide-icon>
                            </button>
                          }
                          <span class="px-1.5 py-0.5 rounded-[4px] text-[11px] bg-lark-canvas text-lark-subtext">
                            {{ node.totalEmployeeCount }}
                          </span>
                        </div>
                      </div>

                      @if (node.children.length > 0 && isExpanded(node.id)) {
                        <div class="mt-1 border-l border-dashed border-lark-border ml-3">
                          <ng-container
                            [ngTemplateOutlet]="treeNodes"
                            [ngTemplateOutletContext]="{ nodes: node.children, depth: depth + 1 }"
                          ></ng-container>
                        </div>
                      }
                    </div>
                  }
                </div>
              </ng-template>

              <ng-container
                [ngTemplateOutlet]="treeNodes"
                [ngTemplateOutletContext]="{ nodes: tree(), depth: 0 }"
              ></ng-container>
            }
          </div>

          <!-- Right 70% (8/12): Department Info Header + Employees -->
          <div class="lg:col-span-8 space-y-4">
            @if (selectedDepartment()) {
              <div class="bg-lark-surface border border-lark-border rounded-[8px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div class="flex items-center gap-2">
                    <h2 class="text-[16px] font-semibold text-lark-text">{{ selectedDepartment()!.departmentName }}</h2>
                    <lark-badge variant="info">{{ selectedDepartment()!.departmentCode }}</lark-badge>
                  </div>
                  <div class="flex items-center gap-3 mt-2 text-[13px] text-lark-subtext">
                    @if (selectedDepartment()!.managerName) {
                      <div class="flex items-center gap-2">
                        <span class="w-6 h-6 rounded-full bg-lark-primary text-white text-[10px] font-semibold flex items-center justify-center">
                          {{ getInitials(selectedDepartment()!.managerName!) }}
                        </span>
                        <span>Trưởng phòng: <strong class="text-lark-text">{{ selectedDepartment()!.managerName }}</strong></span>
                      </div>
                    } @else {
                      <span>Chưa gán trưởng phòng</span>
                    }
                    <span>·</span>
                    <span>Tổng nhân sự: <strong class="text-lark-text">{{ selectedDepartment()!.totalEmployeeCount }}</strong></span>
                  </div>
                </div>

                @if (canManage()) {
                  <lark-button variant="secondary" (click)="openEditDeptDrawer()">
                    <lucide-icon [img]="EditIcon" class="w-4 h-4"></lucide-icon>
                    Sửa phòng ban
                  </lark-button>
                }
              </div>
            }

            <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
              <div class="px-5 py-3.5 border-b border-lark-border flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <lucide-icon [img]="UsersIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                  <span class="text-[14px] font-semibold text-lark-text">Nhân sự trực thuộc</span>
                </div>
                <span class="text-[12px] text-lark-muted">{{ employees().length }} nhân viên</span>
              </div>

              @if (loadingEmployees()) {
                <lark-skeleton [rows]="4"></lark-skeleton>
              } @else if (employees().length === 0) {
                <lark-empty-state
                  title="Chưa có nhân viên"
                  description="Phòng ban này chưa có nhân sự hoặc ngoài phạm vi quản lý."
                ></lark-empty-state>
              } @else {
                <div class="divide-y divide-lark-border">
                  @for (emp of employees(); track emp.id) {
                    <div class="px-5 py-3 flex items-center justify-between gap-3 hover:bg-lark-rowHover transition-colors">
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="w-9 h-9 rounded-full bg-lark-primary/15 text-lark-primary font-semibold text-[12px] flex items-center justify-center shrink-0">
                          {{ getInitials(emp.fullName) }}
                        </div>
                        <div class="min-w-0">
                          <div class="text-[13.5px] font-medium text-lark-text truncate">{{ emp.fullName }}</div>
                          <div class="text-[12px] text-lark-muted truncate">{{ emp.employeeCode }} · {{ emp.positionName }}</div>
                        </div>
                      </div>
                      <div class="flex items-center gap-2.5 shrink-0">
                        <lark-badge [variant]="emp.status === 'Official' ? 'success' : 'warning'">
                          {{ emp.status === 'Official' ? 'Chính thức' : 'Thử việc' }}
                        </lark-badge>
                        @if (emp.userId && emp.userId !== currentUser()?.userId) {
                          <button
                            type="button"
                            (click)="messageEmployee(emp)"
                            class="px-2.5 py-1 rounded-[6px] text-[12px] font-medium text-lark-text border border-lark-border bg-white hover:bg-lark-rowHover inline-flex items-center gap-1 transition-colors"
                          >
                            <lucide-icon [img]="MessageSquareIcon" class="w-3.5 h-3.5 text-lark-primary"></lucide-icon>
                            Nhắn tin
                          </button>
                        }
                        @if (canViewProfiles()) {
                          <a
                            [routerLink]="['/hr/employees', emp.id]"
                            class="px-2.5 py-1 rounded-[6px] text-[12px] font-medium text-lark-primary bg-lark-light hover:bg-lark-primary hover:text-white transition-colors"
                          >
                            Hồ sơ 360°
                          </a>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
          </div>
        </div>
      }

      <!-- MODE 2: Visual Org Chart with Zoom In / Zoom Out -->
      @if (viewMode() === 'visual') {
        <div class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
          <div class="px-4 py-2.5 border-b border-lark-border flex items-center justify-between bg-lark-canvas/50">
            <span class="text-[12.5px] text-lark-subtext">Kéo ngang/dọc hoặc dùng nút Zoom để quan sát sơ đồ nhánh</span>
            <div class="flex items-center gap-1.5">
              <button type="button" (click)="zoomOut()" class="p-1.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover" title="Thu nhỏ">
                <lucide-icon [img]="ZoomOutIcon" class="w-4 h-4"></lucide-icon>
              </button>
              <span class="text-[12px] font-medium px-2">{{ (zoomLevel() * 100) | number:'1.0-0' }}%</span>
              <button type="button" (click)="zoomIn()" class="p-1.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover" title="Phóng to">
                <lucide-icon [img]="ZoomInIcon" class="w-4 h-4"></lucide-icon>
              </button>
            </div>
          </div>

          <div class="p-8 overflow-auto min-h-[460px] bg-lark-canvas/30">
            <div class="inline-block min-w-full origin-top-left transition-transform" [style.transform]="'scale(' + zoomLevel() + ')'">
              <ng-template #visualNodes let-nodes="nodes">
                <div class="flex justify-center gap-6">
                  @for (node of nodes; track node.id) {
                    <div class="flex flex-col items-center">
                      <div
                        (click)="selectDepartment(node); viewMode.set('tree')"
                        class="w-56 p-3.5 rounded-[8px] bg-white border cursor-pointer transition-colors shadow-sm text-center"
                        [ngClass]="selectedDepartment()?.id === node.id ? 'border-lark-primary ring-2 ring-lark-primary/20' : 'border-lark-border hover:border-lark-primary/50'"
                      >
                        <div class="text-[11px] font-semibold text-lark-primary">{{ node.departmentCode }}</div>
                        <div class="text-[13.5px] font-semibold text-lark-text mt-0.5">{{ node.departmentName }}</div>
                        <div class="text-[12px] text-lark-subtext mt-1">{{ node.managerName || 'Chưa gán trưởng phòng' }}</div>
                        <div class="mt-2">
                          <lark-badge variant="info">{{ node.totalEmployeeCount }} nhân sự</lark-badge>
                        </div>
                      </div>

                      @if (node.children.length > 0) {
                        <div class="w-px h-6 bg-lark-border"></div>
                        <div class="pt-4 border-t border-lark-border">
                          <ng-container [ngTemplateOutlet]="visualNodes" [ngTemplateOutletContext]="{ nodes: node.children }"></ng-container>
                        </div>
                      }
                    </div>
                  }
                </div>
              </ng-template>
              <ng-container [ngTemplateOutlet]="visualNodes" [ngTemplateOutletContext]="{ nodes: tree() }"></ng-container>
            </div>
          </div>
        </div>
      }

      <!-- Add / Edit Department Drawer -->
      <lark-drawer
        [open]="showDeptDrawer()"
        [title]="isEditDept() ? 'Chỉnh sửa phòng ban' : 'Thêm phòng ban mới'"
        size="520px"
        (closed)="showDeptDrawer.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          @if (!isEditDept()) {
            <div>
              <label class="block font-medium mb-1">Mã phòng ban *</label>
              <input [(ngModel)]="deptForm.departmentCode" placeholder="QA_TEAM" class="w-full px-3 border border-lark-border" />
            </div>
          }
          <div>
            <label class="block font-medium mb-1">Tên phòng ban *</label>
            <input [(ngModel)]="deptForm.departmentName" placeholder="Team Kiểm thử (QA)" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Phòng ban cha</label>
            <select [(ngModel)]="deptForm.parentId" class="w-full px-3 border border-lark-border bg-white">
              <option [ngValue]="null">— Không (Phòng ban gốc) —</option>
              @for (d of availableParentDepartments(); track d.id) {
                <option [ngValue]="d.id">{{ d.departmentName }} ({{ d.departmentCode }})</option>
              }
            </select>
          </div>
        </div>
        <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showDeptDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="savingDept()" [disabled]="savingDept() || !deptForm.departmentName.trim()" (click)="submitDept()">Lưu phòng ban</lark-button>
        </div>
      </lark-drawer>
    </div>
  `
})
export class OrgChartComponent implements OnInit {
  private readonly coreHrService = inject(CoreHrService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  readonly BuildingIcon = Building2;
  readonly UsersIcon = Users;
  readonly ChevronDownIcon = ChevronDown;
  readonly ChevronRightIcon = ChevronRight;
  readonly PlusIcon = Plus;
  readonly EditIcon = Edit3;
  readonly ListTreeIcon = ListTree;
  readonly GitForkIcon = GitFork;
  readonly ZoomInIcon = ZoomIn;
  readonly ZoomOutIcon = ZoomOut;

  readonly tree = signal<DepartmentTree[]>([]);
  readonly selectedDepartment = signal<DepartmentTree | null>(null);
  readonly employees = signal<EmployeeListItem[]>([]);
  readonly loadingTree = signal(true);
  readonly loadingEmployees = signal(false);
  readonly expandedIds = signal<Set<number>>(new Set([1, 2, 3]));
  readonly viewMode = signal<'tree' | 'visual'>('tree');
  readonly zoomLevel = signal(1);

  readonly showDeptDrawer = signal(false);
  readonly isEditDept = signal(false);
  readonly savingDept = signal(false);
  deptForm = { id: 0, departmentCode: '', departmentName: '', parentId: null as number | null, managerId: null as number | null };

  availableParentDepartments(): DepartmentTree[] {
    const flat: DepartmentTree[] = [];
    const excluded = new Set<number>();
    const collectExcluded = (nodes: DepartmentTree[], underTarget: boolean) => {
      for (const n of nodes) {
        const isTargetOrChild = underTarget || (this.isEditDept() && n.id === this.deptForm.id);
        if (isTargetOrChild) excluded.add(n.id);
        else flat.push(n);
        if (n.children?.length) collectExcluded(n.children, isTargetOrChild);
      }
    };
    collectExcluded(this.tree(), false);
    return flat;
  }

  readonly canManage = computed(() => this.authService.hasPermission('orgchart.manage'));
  readonly currentUser = this.authService.currentUser;
  private readonly router = inject(Router);
  private readonly chatSignalRService = inject(ChatSignalRService);
  readonly MessageSquareIcon = MessageSquare;

  messageEmployee(emp: EmployeeListItem): void {
    if (!emp.userId) return;
    this.chatSignalRService.getOrCreateDirectRoom(emp.userId).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.router.navigate(['/messages'], { queryParams: { roomId: res.data.id } });
        }
      },
      error: (err) => {
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể mở hộp thoại.', 'danger');
      }
    });
  }

  ngOnInit(): void {
    this.loadTree();
  }

  private loadTree(): void {
    this.loadingTree.set(true);
    this.coreHrService.getDepartmentTree().subscribe({
      next: (res) => {
        this.loadingTree.set(false);
        if (res.success && res.data.length > 0) {
          this.tree.set(res.data);
          this.selectDepartment(this.selectedDepartment() ?? res.data[0]);
        }
      },
      error: () => this.loadingTree.set(false)
    });
  }

  isExpanded(id: number): boolean {
    return this.expandedIds().has(id);
  }

  toggleNode(id: number, event: Event): void {
    event.stopPropagation();
    this.expandedIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  selectDepartment(dept: DepartmentTree): void {
    this.selectedDepartment.set(dept);
    this.loadingEmployees.set(true);
    this.coreHrService.getDepartmentMembers(dept.id).subscribe({
      next: (res) => {
        this.loadingEmployees.set(false);
        this.employees.set(res.success ? res.data : []);
      },
      error: () => {
        this.loadingEmployees.set(false);
        this.employees.set([]);
      }
    });
  }

  canViewProfiles(): boolean {
    return this.authService.hasRole(['SuperAdmin', 'HR', 'CB', 'Manager']);
  }

  openAddDeptDrawer(parentId: number | null, event: Event): void {
    event.stopPropagation();
    this.isEditDept.set(false);
    this.deptForm = { id: 0, departmentCode: '', departmentName: '', parentId, managerId: null };
    this.showDeptDrawer.set(true);
  }

  openEditDeptDrawer(): void {
    const d = this.selectedDepartment();
    if (!d) return;
    this.isEditDept.set(true);
    this.deptForm = {
      id: d.id,
      departmentCode: d.departmentCode,
      departmentName: d.departmentName,
      parentId: d.parentId ?? null,
      managerId: d.managerId ?? null
    };
    this.showDeptDrawer.set(true);
  }

  submitDept(): void {
    if (!this.deptForm.departmentName.trim()) return;
    this.savingDept.set(true);

    const obs$ = this.isEditDept()
      ? this.coreHrService.updateDepartment(this.deptForm.id, {
          departmentName: this.deptForm.departmentName,
          parentId: this.deptForm.parentId,
          managerId: this.deptForm.managerId,
          sortOrder: 0,
          isActive: true
        })
      : this.coreHrService.createDepartment({
          departmentCode: this.deptForm.departmentCode,
          departmentName: this.deptForm.departmentName,
          parentId: this.deptForm.parentId
        });

    obs$.subscribe({
      next: (res) => {
        this.savingDept.set(false);
        if (res.success) {
          this.showDeptDrawer.set(false);
          this.toastService.show('Thành công', res.message, 'success');
          this.loadTree();
        }
      },
      error: (err) => {
        this.savingDept.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể lưu phòng ban.', 'danger');
      }
    });
  }

  zoomIn(): void {
    this.zoomLevel.update((z) => Math.min(1.5, Number((z + 0.1).toFixed(1))));
  }

  zoomOut(): void {
    this.zoomLevel.update((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))));
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/);
    return parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  }
}
