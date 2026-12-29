import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountItem, AdminSettingsService, AssignableRole } from '../../core/services/admin-settings.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

/** Gán vai trò cho từng tài khoản. Quyền Quản lý không gán tay mà lấy theo sơ đồ tổ chức. */
@Component({
  selector: 'app-account-roles',
  standalone: true,
  imports: [FormsModule, LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkSkeletonComponent],
  template: `
    <div class="space-y-4 text-[13px]">
      <div>
        <h3 class="text-[16px] font-semibold text-lark-text">Tài khoản &amp; Vai trò</h3>
        <p class="text-[13px] text-lark-subtext mt-0.5">
          Ai cũng có sẵn quyền Nhân viên. Người có cấp dưới hoặc là trưởng phòng tự có thêm quyền Quản lý.
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <input type="search" [ngModel]="search()" (ngModelChange)="search.set($event)" aria-label="Tìm tài khoản"
          placeholder="Tìm theo tên, mã hoặc email" class="w-full sm:w-[280px] px-3 border border-lark-border" />
        <select [ngModel]="roleFilter()" (ngModelChange)="roleFilter.set($event)" aria-label="Lọc theo vai trò" class="w-full sm:w-[220px] px-3 border border-lark-border bg-white">
          <option [ngValue]="0">Tất cả vai trò</option>
          @for (r of roles(); track r.id) { <option [ngValue]="r.id">{{ r.roleName }}</option> }
          <option [ngValue]="-1">Quản lý</option>
        </select>
      </div>

      @if (vacantRoles().length > 0) {
        <p class="p-3 rounded-[6px] border border-amber-200 bg-amber-50 text-amber-800" data-testid="vacant-roles">
          Chưa có ai giữ vai trò: {{ vacantRoles().join(', ') }}.
        </p>
      }

      @if (loading()) {
        <lark-skeleton [rows]="6"></lark-skeleton>
      } @else {
        <div class="overflow-x-auto border border-lark-border rounded-[8px]">
          <table class="card-table w-full md:min-w-[640px] text-left border-collapse">
            <thead class="bg-lark-canvas/60 text-lark-subtext text-[12px]">
              <tr>
                <th class="py-2.5 px-3">Người dùng</th>
                <th class="py-2.5 px-3">Phòng ban, chức danh</th>
                <th class="py-2.5 px-3">Vai trò</th>
                <th class="py-2.5 px-3"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-lark-border">
              @for (a of filtered(); track a.userId) {
                <tr>
                  <td class="card-title py-2.5 px-3">
                    <div class="font-medium text-lark-text">{{ a.fullName }}</div>
                    <div class="text-[12px] text-lark-muted">{{ a.employeeCode }} · {{ a.email }}</div>
                  </td>
                  <td data-label="Phòng ban, chức danh" class="py-2.5 px-3 text-lark-subtext">{{ a.departmentName }}<br />{{ a.positionName }}</td>
                  <td data-label="Vai trò" class="py-2.5 px-3">
                    <div class="flex flex-wrap gap-1.5">
                      @for (name of a.roleNames; track name) { <lark-badge variant="info">{{ name }}</lark-badge> }
                      @if (a.isManager) { <lark-badge variant="success">Quản lý</lark-badge> }
                      @if (!a.roleNames.length && !a.isManager) { <span class="text-lark-muted">Nhân viên</span> }
                      @if (!a.isActive) { <lark-badge variant="danger">Đã khóa</lark-badge> }
                    </div>
                  </td>
                  <td class="card-full py-2.5 px-3 text-right">
                    @if (a.canEdit) {
                      <button type="button" (click)="edit(a)" class="font-medium text-lark-primary hover:underline whitespace-nowrap" [attr.aria-label]="'Đổi vai trò của ' + a.fullName">Đổi vai trò</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="py-8 text-center text-lark-muted">Không có tài khoản nào khớp.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>

    <lark-drawer [open]="!!editing()" title="Đổi vai trò" [subtitle]="editing()?.fullName ?? ''" size="520px" (closed)="editing.set(null)">
      <div class="space-y-4 text-[13px]" data-testid="account-role-form">
        @for (r of roles(); track r.id) {
          <label class="flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" [checked]="draft().includes(r.id)" (change)="toggle(r.id)" class="mt-0.5 rounded border-lark-border text-lark-primary" />
            <span><span class="block font-medium text-lark-text">{{ r.roleName }}</span><span class="text-[12px] text-lark-subtext">{{ r.description }}</span></span>
          </label>
        }
        @if (editing()?.isManager) {
          <p class="text-[13px] text-lark-subtext">Người này đang có quyền Quản lý theo sơ đồ tổ chức.</p>
        }
        @if (editing()?.isSuperAdmin) {
          <p class="p-3 rounded-[6px] border border-amber-200 bg-amber-50 text-amber-800">Lưu xong, tài khoản này không còn là Quản trị viên cao nhất và không lấy lại được ở đây.</p>
        }
        @if (preparesAndApproves()) {
          <p class="p-3 rounded-[6px] border border-amber-200 bg-amber-50 text-amber-800">Người này vừa tính vừa duyệt được lương. Hệ thống vẫn chặn họ tự duyệt kỳ lương mình đã tính.</p>
        }
      </div>
      <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
        <lark-button variant="secondary" (click)="editing.set(null)">Hủy</lark-button>
        <lark-button variant="primary" [loading]="saving()" (click)="save()">Lưu vai trò</lark-button>
      </div>
    </lark-drawer>
  `
})
export class AccountRolesComponent implements OnInit {
  private readonly api = inject(AdminSettingsService);
  private readonly toast = inject(ToastService);

  readonly accounts = signal<AccountItem[]>([]);
  readonly roles = signal<AssignableRole[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly search = signal('');
  readonly roleFilter = signal(0);
  readonly editing = signal<AccountItem | null>(null);
  readonly draft = signal<number[]>([]);

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const role = this.roleFilter();
    return this.accounts().filter((a) =>
      (!q || [a.fullName, a.employeeCode, a.email].some((v) => v?.toLowerCase().includes(q)))
      && (role === 0 || (role === -1 ? a.isManager : a.roleIds.includes(role))));
  });
  readonly vacantRoles = computed(() => this.roles()
    .filter((r) => !this.accounts().some((a) => a.isActive && a.roleIds.includes(r.id)))
    .map((r) => r.roleName));
  readonly preparesAndApproves = computed(() => {
    const codes = this.roles().filter((r) => this.draft().includes(r.id)).map((r) => r.roleCode);
    return codes.includes('CB') && codes.includes('Director');
  });

  ngOnInit(): void {
    this.api.getAccounts().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (!res.success) return;
        this.accounts.set(res.data.accounts);
        this.roles.set(res.data.roles);
      },
      error: () => this.loading.set(false)
    });
  }

  edit(a: AccountItem): void {
    this.draft.set([...a.roleIds]);
    this.editing.set(a);
  }

  toggle(id: number): void {
    this.draft.update((d) => d.includes(id) ? d.filter((x) => x !== id) : [...d, id]);
  }

  save(): void {
    const a = this.editing();
    if (!a) return;
    this.saving.set(true);
    this.api.updateAccountRoles(a.userId, this.draft()).subscribe({
      next: (res) => {
        this.saving.set(false);
        if (!res.success) return;
        this.accounts.update((list) => list.map((x) => (x.userId === a.userId ? res.data : x)));
        this.editing.set(null);
        this.toast.show('Thành công', res.message, 'success');
      },
      error: () => this.saving.set(false)
    });
  }
}
