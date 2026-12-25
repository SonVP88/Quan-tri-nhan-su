import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, Subscription, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import {
  Building2,
  CheckSquare,
  Clock,
  CornerDownLeft,
  FileCheck2,
  Home,
  Loader2,
  MessageSquare,
  Search,
  Settings,
  Sparkles,
  UserCheck,
  Users,
  Wallet,
  X,
  LucideAngularModule,
  LucideIconData
} from 'lucide-angular';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';
import { GlobalSearchResult, GlobalSearchService } from '../../../core/services/global-search.service';

export interface PaletteItem {
  key: string;
  group: string;
  title: string;
  subtitle?: string;
  badge?: string;
  icon: LucideIconData;
  route: string;
  queryParams?: Record<string, string | number>;
}

interface QuickActionDef {
  key: string;
  title: string;
  subtitle: string;
  icon: LucideIconData;
  route: string;
  roles?: string[];
  permissions?: string[];
}

const QUICK_ACTIONS: QuickActionDef[] = [
  { key: 'qa_home', title: 'NAV.DASHBOARD', subtitle: 'NAV.GROUP_ESS', icon: Home, route: '/dashboard' },
  { key: 'qa_msg', title: 'NAV.MESSAGES', subtitle: 'MESSAGES.TITLE', icon: MessageSquare, route: '/messages' },
  { key: 'qa_tasks', title: 'NAV.TASKS', subtitle: 'TASKS.TITLE', icon: CheckSquare, route: '/tasks' },
  { key: 'qa_approvals', title: 'NAV.APPROVALS', subtitle: 'APPROVALS.CENTER_TITLE', icon: FileCheck2, route: '/approvals' },
  { key: 'qa_att', title: 'NAV.MY_TIMESHEET', subtitle: 'ATTENDANCE.MY_TIMESHEET', icon: Clock, route: '/attendance/my-timesheet' },
  { key: 'qa_ai', title: 'NAV.AI_ASSISTANT', subtitle: 'AI_AGENT.TITLE', icon: Sparkles, route: '/ai-assistant' },
  { key: 'qa_payslip', title: 'NAV.MY_PAYSLIPS', subtitle: 'PAYROLL.MY_PAYSLIPS_TITLE', icon: Wallet, route: '/payroll/my-payslips' },
  { key: 'qa_emp', title: 'NAV.EMPLOYEES', subtitle: 'CORE_HR.EMPLOYEE_360', icon: Users, route: '/hr/employees', permissions: ['employees.view'] },
  { key: 'qa_probation', title: 'NAV.PROBATION', subtitle: 'PROBATION.TITLE', icon: UserCheck, route: '/hr/probation', roles: ['Manager'], permissions: ['employees.manage'] },
  { key: 'qa_org', title: 'NAV.ORG_CHART', subtitle: 'CORE_HR.ORG_CHART_TITLE', icon: Building2, route: '/hr/org-chart' },
  { key: 'qa_admin', title: 'NAV.ADMIN_SETTINGS', subtitle: 'ADMIN.SETTINGS_TITLE', icon: Settings, route: '/admin/settings', permissions: ['system.roles_manage', 'employees.manage', 'payroll.manage', 'payroll.pay'] }
];

@Component({
  selector: 'app-command-palette',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, LucideAngularModule],
  template: `
    @if (open) {
      <div
        class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-start justify-center pt-[10vh] px-4"
        (click)="close()"
      >
        <div
          class="w-full max-w-[600px] bg-white border border-[#DEE0E3] rounded-[12px] shadow-2xl overflow-hidden flex flex-col"
          (click)="$event.stopPropagation()"
        >
          <!-- Search Input Bar -->
          <div class="px-4 h-[52px] border-b border-[#DEE0E3] flex items-center gap-3">
            <lucide-icon [img]="SearchIcon" class="w-4 h-4 text-lark-muted shrink-0"></lucide-icon>
            <input
              #paletteInput
              type="text"
              [ngModel]="queryText()"
              (ngModelChange)="onQueryChange($event)"
              (keydown)="onInputKeyDown($event)"
              placeholder="Tìm nhân viên, đơn phê duyệt, công việc, phòng trò chuyện hoặc mở nhanh..."
              class="flex-1 text-[14px] text-[#1F2329] placeholder:text-lark-muted focus:outline-none bg-transparent"
            />
            @if (loading()) {
              <lucide-icon [img]="LoaderIcon" class="w-4 h-4 text-lark-primary animate-spin shrink-0"></lucide-icon>
            } @else if (queryText()) {
              <button
                type="button"
                (click)="clearQuery()"
                class="p-1 rounded hover:bg-lark-rowHover text-lark-muted hover:text-[#1F2329]"
                title="Xóa"
              >
                <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
              </button>
            }
          </div>

          <!-- Results / Quick Actions Body -->
          <div class="max-h-[420px] overflow-y-auto py-2">
            @if (flatItems().length === 0 && !loading()) {
              <div class="py-10 px-4 text-center text-[13px] text-lark-muted">
                @if (queryText().trim().length >= 2) {
                  Không tìm thấy kết quả nào cho "<strong class="text-[#1F2329]">{{ queryText().trim() }}</strong>".
                } @else {
                  Nhập ít nhất 2 ký tự để tìm kiếm toàn hệ thống.
                }
              </div>
            } @else {
              @for (grp of groupedItems(); track grp.group) {
                <div class="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-lark-muted">
                  {{ grp.group | translate }}
                </div>
                @for (item of grp.items; track item.key) {
                  <button
                    type="button"
                    (mouseenter)="activeIndex.set(item.index)"
                    (click)="selectItem(item.data)"
                    [ngClass]="activeIndex() === item.index ? 'bg-[#EBF2FF] text-lark-primary' : 'text-[#1F2329] hover:bg-lark-rowHover'"
                    class="w-full px-4 py-2 flex items-center gap-3 text-left transition-colors"
                  >
                    <div
                      [ngClass]="activeIndex() === item.index ? 'bg-white text-lark-primary' : 'bg-lark-canvas text-lark-subtext'"
                      class="w-8 h-8 rounded-[6px] flex items-center justify-center shrink-0"
                    >
                      <lucide-icon [img]="item.data.icon" class="w-4 h-4"></lucide-icon>
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="text-[13.5px] font-medium truncate">
                        @for (seg of highlightSegments(item.data.title | translate); track $index) {
                          <span [ngClass]="seg.match ? 'bg-amber-200/80 text-[#1F2329] rounded px-0.5' : ''">{{ seg.text }}</span>
                        }
                      </div>
                      @if (item.data.subtitle) {
                        <div class="text-[11.5px] text-lark-muted truncate">{{ item.data.subtitle | translate }}</div>
                      }
                    </div>
                    @if (item.data.badge) {
                      <span class="px-2 py-0.5 rounded bg-lark-canvas border border-[#DEE0E3] text-[11px] text-lark-subtext shrink-0">
                        {{ item.data.badge }}
                      </span>
                    }
                    @if (activeIndex() === item.index) {
                      <lucide-icon [img]="EnterIcon" class="w-3.5 h-3.5 text-lark-primary shrink-0"></lucide-icon>
                    }
                  </button>
                }
              }
            }
          </div>

          <!-- Footer Keyboard Hints -->
          <div class="px-4 py-2 border-t border-[#DEE0E3] bg-lark-canvas/60 flex items-center justify-between text-[11.5px] text-lark-muted">
            <div class="flex items-center gap-3">
              <span><kbd class="px-1.5 py-0.5 rounded bg-white border border-[#DEE0E3] font-mono text-[10px]">↑↓</kbd> Di chuyển</span>
              <span><kbd class="px-1.5 py-0.5 rounded bg-white border border-[#DEE0E3] font-mono text-[10px]">Enter</kbd> Mở</span>
              <span><kbd class="px-1.5 py-0.5 rounded bg-white border border-[#DEE0E3] font-mono text-[10px]">Esc</kbd> Đóng</span>
            </div>
            <span>Tìm kiếm nhanh</span>
          </div>
        </div>
      </div>
    }
  `
})
export class CommandPaletteComponent implements OnInit, OnChanges, OnDestroy {
  private readonly searchService = inject(GlobalSearchService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  @Input() open = false;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('paletteInput') paletteInput?: ElementRef<HTMLInputElement>;

  readonly SearchIcon = Search;
  readonly LoaderIcon = Loader2;
  readonly XIcon = X;
  readonly EnterIcon = CornerDownLeft;

  readonly queryText = signal('');
  readonly loading = signal(false);
  readonly activeIndex = signal(0);
  readonly searchResult = signal<GlobalSearchResult | null>(null);

  private readonly query$ = new Subject<string>();
  private sub?: Subscription;

  readonly quickActionItems = computed<PaletteItem[]>(() => {
    this.authService.currentUser();
    return QUICK_ACTIONS.filter((qa) => {
      if (!qa.roles?.length && !qa.permissions?.length) return true;
      if (qa.roles?.length && this.authService.hasRole(qa.roles)) return true;
      return !!qa.permissions?.some((p) => this.authService.hasPermission(p));
    }).map((qa) => ({
      key: qa.key,
      group: 'Truy cập nhanh',
      title: qa.title,
      subtitle: qa.subtitle,
      icon: qa.icon,
      route: qa.route
    }));
  });

  readonly flatItems = computed<PaletteItem[]>(() => {
    const q = this.queryText().trim();
    if (q.length < 2) {
      return this.quickActionItems();
    }

    const res = this.searchResult();
    if (!res) return [];

    const list: PaletteItem[] = [];
    for (const e of res.employees) {
      list.push({
        key: `emp_${e.id}`,
        group: 'Nhân sự',
        title: `${e.fullName} (${e.employeeCode})`,
        subtitle: `${e.positionName} · ${e.departmentName}`,
        icon: Users,
        route: `/hr/employees/${e.id}`
      });
    }
    for (const a of res.approvals) {
      list.push({
        key: `apr_${a.id}`,
        group: 'Đơn phê duyệt',
        title: `${a.requestCode} · ${a.title}`,
        subtitle: `${a.requesterName} · ${a.category}`,
        badge: a.status,
        icon: FileCheck2,
        route: '/approvals',
        queryParams: { requestId: a.id }
      });
    }
    for (const t of res.tasks) {
      list.push({
        key: `tsk_${t.id}`,
        group: 'Công việc',
        title: t.title,
        subtitle: `Thực hiện: ${t.assigneeName}`,
        badge: t.status,
        icon: CheckSquare,
        route: '/tasks',
        queryParams: { taskId: t.id }
      });
    }
    for (const c of res.chatRooms) {
      list.push({
        key: `rm_${c.id}`,
        group: 'Tin nhắn',
        title: c.name,
        subtitle: c.roomType === 'Direct' ? 'Trò chuyện 1-1' : `${c.memberCount} thành viên`,
        icon: MessageSquare,
        route: '/messages',
        queryParams: { roomId: c.id }
      });
    }
    return list;
  });

  readonly groupedItems = computed(() => {
    const items = this.flatItems();
    const groups: { group: string; items: { key: string; index: number; data: PaletteItem }[] }[] = [];
    const map = new Map<string, { key: string; index: number; data: PaletteItem }[]>();

    items.forEach((item, idx) => {
      if (!map.has(item.group)) {
        const arr: { key: string; index: number; data: PaletteItem }[] = [];
        map.set(item.group, arr);
        groups.push({ group: item.group, items: arr });
      }
      map.get(item.group)!.push({ key: item.key, index: idx, data: item });
    });

    return groups;
  });

  ngOnInit(): void {
    this.sub = this.query$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((raw) => {
          const q = raw.trim();
          if (q.length < 2) {
            this.loading.set(false);
            this.searchResult.set(null);
            return of(null);
          }
          this.loading.set(true);
          return this.searchService.search(q);
        })
      )
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          if (res?.success && res.data) {
            this.searchResult.set(res.data);
            this.activeIndex.set(0);
          }
        },
        error: () => {
          this.loading.set(false);
        }
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open) {
      this.activeIndex.set(0);
      setTimeout(() => this.paletteInput?.nativeElement.focus(), 20);
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  onQueryChange(val: string): void {
    this.queryText.set(val);
    this.activeIndex.set(0);
    this.query$.next(val);
  }

  clearQuery(): void {
    this.queryText.set('');
    this.searchResult.set(null);
    this.activeIndex.set(0);
    this.query$.next('');
    setTimeout(() => this.paletteInput?.nativeElement.focus(), 10);
  }

  onInputKeyDown(event: KeyboardEvent): void {
    const total = this.flatItems().length;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (total > 0) this.activeIndex.update((i) => (i + 1) % total);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (total > 0) this.activeIndex.update((i) => (i - 1 + total) % total);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const target = this.flatItems()[this.activeIndex()];
      if (target) this.selectItem(target);
    }
  }

  selectItem(item: PaletteItem): void {
    this.close();
    this.router.navigate([item.route], { queryParams: item.queryParams || undefined });
  }

  close(): void {
    this.closed.emit();
  }

  highlightSegments(text: string): { text: string; match: boolean }[] {
    const q = this.queryText().trim();
    if (q.length < 2 || !text) return [{ text, match: false }];

    const lowerText = text.toLowerCase();
    const lowerQ = q.toLowerCase();
    const idx = lowerText.indexOf(lowerQ);
    if (idx < 0) return [{ text, match: false }];

    const segments: { text: string; match: boolean }[] = [];
    if (idx > 0) segments.push({ text: text.slice(0, idx), match: false });
    segments.push({ text: text.slice(idx, idx + q.length), match: true });
    if (idx + q.length < text.length) segments.push({ text: text.slice(idx + q.length), match: false });
    return segments;
  }
}
