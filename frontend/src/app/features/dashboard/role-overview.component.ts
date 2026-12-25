import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { DashboardOverview, DashboardPerson } from '../../core/services/dashboard.service';

interface PeopleList { title: string; people: DashboardPerson[]; }

/** Phần đầu trang chủ, khác nhau theo vai trò: đội của quản lý, việc của HR, số liệu của giám đốc. */
@Component({
  selector: 'app-role-overview',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink],
  template: `
    @if (data().executive; as ex) {
      <section class="bg-lark-surface border border-lark-border rounded-[8px] p-5" data-testid="overview-executive">
        <h2 class="text-[14px] font-semibold text-lark-text mb-3">Tình hình công ty</h2>
        <dl class="grid grid-cols-2 lg:grid-cols-5 gap-x-6 gap-y-4">
          @for (item of executiveItems(); track item.label) {
            <div>
              <dt class="text-[12px] text-lark-subtext">{{ item.label }}</dt>
              <dd class="text-[22px] font-semibold text-lark-text tabular-nums leading-tight mt-0.5">
                @if (item.link && item.value > 0) {
                  <a [routerLink]="item.link" class="text-lark-primary hover:underline">{{ item.value }}</a>
                } @else { {{ item.value }} }
              </dd>
            </div>
          }
        </dl>
      </section>
    }

    <div class="grid grid-cols-1 gap-5" [class.xl:grid-cols-2]="!!data().team && !!data().hr">
      @if (data().team; as team) {
        <section class="bg-lark-surface border border-lark-border rounded-[8px] p-5" data-testid="overview-team">
          <div class="flex items-center justify-between gap-3 mb-3">
            <h2 class="text-[14px] font-semibold text-lark-text">Hôm nay ai vắng</h2>
            <span class="text-[12px] text-lark-subtext">
              @if (team.isWorkingDay) {
                {{ team.checkedIn }}/{{ team.total }} người đã chấm công{{ team.late ? ', ' + team.late + ' đi muộn' : '' }}
              } @else { Ngày nghỉ, {{ team.total }} người }
            </span>
          </div>
          <ng-container *ngTemplateOutlet="lists; context: { $implicit: teamLists(), empty: team.isWorkingDay ? 'Mọi người đều có mặt.' : 'Hôm nay không phải ngày làm việc.' }" />
        </section>
      }
      @if (data().hr; as hr) {
        <section class="bg-lark-surface border border-lark-border rounded-[8px] p-5" data-testid="overview-hr">
          <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-3">
            <h2 class="text-[14px] font-semibold text-lark-text">Hồ sơ cần xử lý trong 30 ngày</h2>
            <span class="flex gap-4 text-[12px]">
              <a routerLink="/hr/contracts" class="text-lark-primary hover:underline">Hợp đồng</a>
              <a routerLink="/hr/probation" class="text-lark-primary hover:underline">Thử việc</a>
            </span>
          </div>
          <ng-container *ngTemplateOutlet="lists; context: { $implicit: hrLists(), empty: 'Không có hồ sơ nào sắp đến hạn.' }" />
          @if (hr.overdueChecklistItems > 0) {
            <p class="mt-3 text-[12.5px] text-lark-danger">{{ hr.overdueChecklistItems }} việc nhận việc hoặc nghỉ việc đã quá hạn.</p>
          }
        </section>
      }
    </div>

    <ng-template #lists let-items let-empty="empty">
      @if (items.length === 0) {
        <p class="text-[12.5px] text-lark-muted">{{ empty }}</p>
      }
      <div class="space-y-3">
        @for (list of items; track list.title) {
          <div>
            <h3 class="text-[12.5px] font-medium text-lark-subtext mb-1">{{ list.title }} ({{ list.people.length }})</h3>
            <ul class="divide-y divide-lark-border/70">
              @for (p of list.people.slice(0, 4); track p.employeeId) {
                <li class="py-1.5 flex items-center justify-between gap-3 text-[13px]">
                  @if (canOpenProfile()) {
                    <a [routerLink]="['/hr/employees', p.employeeId]" class="min-w-0 truncate text-lark-text hover:text-lark-primary">{{ p.fullName }}</a>
                  } @else { <span class="min-w-0 truncate text-lark-text">{{ p.fullName }}</span> }
                  <span class="shrink-0 text-[12px]" [class]="p.detail.startsWith('Quá hạn') ? 'text-lark-danger font-medium' : 'text-lark-subtext'">{{ p.detail }}</span>
                </li>
              }
            </ul>
            @if (list.people.length > 4) {
              <p class="text-[12px] text-lark-muted mt-1">và {{ list.people.length - 4 }} người khác</p>
            }
          </div>
        }
      </div>
    </ng-template>
  `
})
export class RoleOverviewComponent {
  private readonly auth = inject(AuthService);
  readonly data = input.required<DashboardOverview>();
  readonly canOpenProfile = computed(() => this.auth.hasPermission('employees.view'));

  readonly executiveItems = computed(() => {
    const e = this.data().executive;
    if (!e) return [];
    return [
      { label: 'Đang làm việc', value: e.headcount, link: null },
      { label: 'Vào làm tháng này', value: e.hiredThisMonth, link: null },
      { label: 'Nghỉ việc tháng này', value: e.leftThisMonth, link: null },
      { label: 'Đơn đang chờ duyệt', value: e.pendingRequests, link: '/approvals' },
      { label: 'Kỳ lương chờ duyệt', value: e.payrollWaitingApproval, link: '/payroll/periods' }
    ];
  });

  readonly teamLists = computed<PeopleList[]>(() => {
    const t = this.data().team;
    return !t ? [] : [
      { title: 'Nghỉ phép', people: t.onLeave },
      { title: 'Làm từ xa hoặc công tác', people: t.remote },
      { title: 'Chưa chấm công', people: t.notCheckedIn }
    ].filter((l) => l.people.length > 0);
  });

  readonly hrLists = computed<PeopleList[]>(() => {
    const h = this.data().hr;
    return !h ? [] : [
      { title: 'Hợp đồng hết hạn', people: h.contracts },
      { title: 'Hết thử việc', people: h.probations },
      { title: 'Sắp nghỉ việc', people: h.leaving }
    ].filter((l) => l.people.length > 0);
  });
}
