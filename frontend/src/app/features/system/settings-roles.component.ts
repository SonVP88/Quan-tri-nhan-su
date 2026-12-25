import { CommonModule } from '@angular/common';
import { Component, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Save, LucideAngularModule } from 'lucide-angular';
import { AdminSettingsService } from '../../core/services/admin-settings.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent, LarkModalComponent } from '../../shared/lark-ui';
import type { SystemSettingsComponent } from './system-settings.component';

/** Cài đặt: quyền của từng vai trò. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-roles',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, LarkModalComponent],
  host: { class: 'contents' },
  template: `
          @if (host.activeTab() === 'rbac') {
            <div class="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 text-[13px]">
              <div class="border border-lark-border rounded-[8px] p-3 space-y-2 bg-lark-canvas/30">
                <div class="flex items-center justify-between px-1 pb-2 border-b border-lark-border">
                  <span class="font-semibold text-lark-text">Danh sách Vai trò</span>
                  <button type="button" (click)="showNewRoleModal.set(true)" class="text-[12px] font-medium text-lark-primary hover:underline">
                    + Tạo mới
                  </button>
                </div>
                @for (r of host.roles(); track r.id) {
                  <button
                    type="button"
                    (click)="host.selectRole(r)"
                    class="w-full text-left px-3 py-2 rounded-[6px] transition-colors"
                    [ngClass]="host.selectedRole()?.id === r.id ? 'bg-lark-light text-lark-primary font-semibold' : 'hover:bg-lark-rowHover text-lark-text'"
                  >
                    <div>{{ r.roleName }}</div>
                    <div class="text-[11px] text-lark-muted">{{ roleNote(r.roleCode) }}</div>
                  </button>
                }
              </div>

              @if (host.selectedRole()) {
                <div class="space-y-4">
                  <div class="p-4 rounded-[8px] border border-lark-border bg-lark-canvas/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div class="flex flex-wrap items-center gap-4">
                      <div>
                        <label class="block text-[11.5px] text-lark-muted mb-1">Phạm vi dữ liệu</label>
                        <select
                          [(ngModel)]="host.roleDraft.dataScope"
                          [disabled]="host.selectedRole()!.roleCode === 'SuperAdmin'"
                          class="h-[34px] px-3 border border-lark-border bg-white text-[13px]"
                        >
                          <option value="Self">Chỉ bản thân</option>
                          <option value="DepartmentSubtree">Phòng ban &amp; nhánh con</option>
                          <option value="All">Toàn công ty</option>
                        </select>
                      </div>
                      <label class="inline-flex items-center gap-2 pt-4 cursor-pointer">
                        <input
                          type="checkbox"
                          [checked]="hasDraftPerm('employees.hide_salary')"
                          [disabled]="host.selectedRole()!.roleCode === 'SuperAdmin'"
                          (change)="toggleDraftPerm('employees.hide_salary')"
                          class="rounded border-lark-border text-lark-primary"
                        />
                        Ẩn thông tin lương
                      </label>
                    </div>

                    <lark-button
                      variant="primary"
                      [disabled]="host.selectedRole()!.roleCode === 'SuperAdmin'"
                      [loading]="host.saving()"
                      (click)="saveSelectedRole()"
                    >
                      <lucide-icon [img]="SaveIcon" class="w-4 h-4"></lucide-icon>
                      Lưu phân quyền vai trò
                    </lark-button>
                  </div>

                  <div class="border border-lark-border rounded-[8px] overflow-hidden">
                    <table class="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr class="border-b border-lark-border bg-lark-canvas text-[12px] font-semibold text-lark-subtext">
                          <th class="py-3 px-4">Phân hệ</th>
                          <th class="py-3 px-4 text-center">Xem</th>
                          <th class="py-3 px-4 text-center">Tạo / Sửa / Xóa</th>
                          <th class="py-3 px-4 text-center">Phê duyệt</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-lark-border">
                        @for (row of permissionRows; track row.moduleName) {
                          <tr class="h-[44px] hover:bg-[#F7F8FA]">
                            <td class="py-2 px-4 font-medium text-lark-text">{{ row.moduleName }}</td>
                            <td class="py-2 px-4 text-center">
                              @if (row.viewPerm) {
                                <input type="checkbox" [checked]="hasDraftPerm(row.viewPerm)" (change)="toggleDraftPerm(row.viewPerm)" [disabled]="host.selectedRole()!.roleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                              } @else { — }
                            </td>
                            <td class="py-2 px-4 text-center">
                              @if (row.managePerm) {
                                <input type="checkbox" [checked]="hasDraftPerm(row.managePerm)" (change)="toggleDraftPerm(row.managePerm)" [disabled]="host.selectedRole()!.roleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                              } @else { — }
                            </td>
                            <td class="py-2 px-4 text-center">
                              @if (row.approvePerm) {
                                <input type="checkbox" [checked]="hasDraftPerm(row.approvePerm)" (change)="toggleDraftPerm(row.approvePerm)" [disabled]="host.selectedRole()!.roleCode === 'SuperAdmin'" class="rounded border-lark-border text-lark-primary" />
                              } @else { — }
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              }
            </div>
          }

    <!-- Create Role Modal -->
    <lark-modal [open]="showNewRoleModal()" title="Tạo vai trò mới" maxWidth="460px" (closed)="showNewRoleModal.set(false)">
      <div class="space-y-3 text-[13px]">
        <div>
          <label class="block font-medium mb-1">Mã vai trò *</label>
          <input [(ngModel)]="newRoleForm.roleCode" placeholder="VD: TroLyNhanSu" class="w-full px-3 border border-lark-border" />
        </div>
        <div>
          <label class="block font-medium mb-1">Tên hiển thị *</label>
          <input [(ngModel)]="newRoleForm.roleName" placeholder="Kế toán trưởng" class="w-full px-3 border border-lark-border" />
        </div>
        <div>
          <label class="block font-medium mb-1">Phạm vi dữ liệu</label>
          <select [(ngModel)]="newRoleForm.dataScope" class="w-full px-3 border border-lark-border">
            <option value="Self">Chỉ bản thân</option>
            <option value="DepartmentSubtree">Phòng ban &amp; nhánh con</option>
            <option value="All">Toàn công ty</option>
          </select>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <lark-button variant="secondary" (click)="showNewRoleModal.set(false)">Hủy</lark-button>
          <lark-button variant="primary" (click)="createNewRole()">Tạo vai trò</lark-button>
        </div>
      </div>
    </lark-modal>
  `
})
export class SettingsRolesComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  private readonly adminSettingsService = inject(AdminSettingsService);
  private readonly toastService = inject(ToastService);
  readonly SaveIcon = Save;

  readonly permissionRows = [
    { moduleName: 'Hồ sơ nhân sự (Nhân viên & Sơ đồ tổ chức)', viewPerm: 'employees.view', managePerm: 'employees.manage', approvePerm: null },
    { moduleName: 'Hợp đồng lao động', viewPerm: 'contracts.view', managePerm: 'contracts.manage', approvePerm: null },
    { moduleName: 'Chấm công & Ca làm việc', viewPerm: 'attendance.view', managePerm: 'attendance.manage', approvePerm: null },
    { moduleName: 'Phê duyệt', viewPerm: 'approvals.view', managePerm: 'approvals.submit', approvePerm: 'approvals.approve' },
    { moduleName: 'Tính lương & Thanh toán', viewPerm: 'payroll.view_self', managePerm: 'payroll.manage', approvePerm: 'payroll.approve' },
    { moduleName: 'Chi trả lương & tệp ngân hàng', viewPerm: null, managePerm: 'payroll.pay', approvePerm: null },
    { moduleName: 'Phân tích nhân sự', viewPerm: 'analytics.view', managePerm: null, approvePerm: null },
    { moduleName: 'Quản lý công việc', viewPerm: null, managePerm: 'tasks.manage', approvePerm: null },
    { moduleName: 'Quản trị & nhật ký hệ thống', viewPerm: 'system.audit_view', managePerm: 'system.roles_manage', approvePerm: null }
  ];
  readonly showNewRoleModal = signal(false);
  newRoleForm = { roleCode: '', roleName: '', dataScope: 'Self' };

  roleNote(code: string): string {
    if (code === 'Employee') return 'Ai cũng có sẵn';
    if (code === 'Manager') return 'Tự có theo sơ đồ tổ chức';
    if (code === 'Leader' || code === 'SuperAdmin') return 'Chỉ dùng cho tài khoản cũ';
    return 'Gán theo tài khoản';
  }

  hasDraftPerm(perm: string): boolean {
    return this.host.roleDraft.permissions.includes(perm);
  }

  toggleDraftPerm(perm: string): void {
    if (this.hasDraftPerm(perm)) {
      this.host.roleDraft.permissions = this.host.roleDraft.permissions.filter((p) => p !== perm);
    } else {
      this.host.roleDraft.permissions = [...this.host.roleDraft.permissions, perm];
    }
  }

  saveSelectedRole(): void {
    const r = this.host.selectedRole();
    if (!r) return;
    this.host.saving.set(true);
    this.adminSettingsService.updateRole(r.id, {
      roleCode: r.roleCode,
      roleName: r.roleName,
      description: r.description,
      permissions: this.host.roleDraft.permissions,
      dataScope: this.host.roleDraft.dataScope
    }).subscribe({
      next: (res) => {
        this.host.saving.set(false);
        if (res.success) {
          this.toastService.show('Thành công', res.message, 'success');
          this.host.loadRoles();
        }
      },
      error: () => this.host.saving.set(false)
    });
  }

  createNewRole(): void {
    if (!this.newRoleForm.roleCode.trim() || !this.newRoleForm.roleName.trim()) return;
    this.adminSettingsService.createRole({
      roleCode: this.newRoleForm.roleCode.trim(),
      roleName: this.newRoleForm.roleName.trim(),
      permissions: ['attendance.view', 'approvals.view', 'approvals.submit', 'payroll.view_self'],
      dataScope: this.newRoleForm.dataScope
    }).subscribe((res) => {
      if (res.success) {
        this.showNewRoleModal.set(false);
        this.newRoleForm = { roleCode: '', roleName: '', dataScope: 'Self' };
        this.toastService.show('Thành công', res.message, 'success');
        this.host.loadRoles();
      }
    });
  }
}
