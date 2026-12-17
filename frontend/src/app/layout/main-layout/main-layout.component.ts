import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileText,
  FolderKanban,
  History,
  Home,
  KeyRound,
  LogOut,
  LucideAngularModule,
  LucideIconData,
  Maximize2,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Sparkles,
  User,
  Users,
  Wallet,
  X
} from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { AiAgentService, AiConversationItem } from '../../core/services/ai-agent.service';
import { ApprovalService } from '../../core/services/approval.service';
import { SignalRService } from '../../core/services/signalr.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ChatTaskService } from '../../core/services/chat-task.service';
import { ProbationReviewService } from '../../core/services/probation-review.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkModalComponent } from '../../shared/lark-ui/lark-modal.component';
import { LarkButtonComponent } from '../../shared/lark-ui/lark-button.component';
import { AiChatWorkspaceComponent } from '../../features/ai-assistant/ai-chat-workspace.component';
import { CommandPaletteComponent } from '../../shared/components/command-palette/command-palette.component';

interface NavItem {
  label: string;
  route: string;
  queryParams?: Record<string, string>;
  icon: LucideIconData;
  roles?: string[];
  permissions?: string[];
  badgeType?: 'approval' | 'contract' | 'messages' | 'tasks' | 'probation';
}

interface NavGroup {
  groupTitle: string;
  items: NavItem[];
}

interface NotificationView {
  id: number;
  title: string;
  message: string;
  time: string;
  isRead: boolean;
  type: 'Approval' | 'ContractAlert';
}

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    LucideAngularModule,
    LarkModalComponent,
    LarkButtonComponent,
    AiChatWorkspaceComponent,
    CommandPaletteComponent
  ],
  template: `
    <div class="min-h-screen flex bg-lark-canvas text-lark-text">
      <!-- Left Sidebar (Fixed 240px, collapsible to 64px) -->
      <aside
        [class]="sidebarCollapsed() ? 'w-[64px]' : 'w-[240px]'"
        class="bg-lark-surface border-r border-lark-border flex flex-col transition-all duration-200 shrink-0 select-none"
      >
        <!-- Logo Header -->
        <div class="h-[56px] px-3.5 flex items-center justify-between border-b border-lark-border">
          <a routerLink="/dashboard" class="flex items-center gap-2.5 overflow-hidden">
            <div class="w-8 h-8 rounded-[6px] bg-lark-primary text-white flex items-center justify-center font-bold text-[13px] shrink-0">
              QT
            </div>
            @if (!sidebarCollapsed()) {
              <div class="leading-tight truncate">
                <div class="font-semibold text-[14px] text-lark-text">QTNSHRM</div>
                <div class="text-[11px] text-lark-muted">Lark People Suite</div>
              </div>
            }
          </a>
          <button
            type="button"
            (click)="toggleSidebar()"
            class="p-1.5 rounded-[6px] text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
            title="Thu gọn / Mở rộng"
          >
            <lucide-icon [img]="MenuIcon" class="w-4 h-4"></lucide-icon>
          </button>
        </div>

        <!-- Grouped Navigation -->
        <nav class="flex-1 overflow-y-auto py-3 px-2 space-y-5">
          @for (group of visibleNavGroups(); track group.groupTitle) {
            <div>
              @if (!sidebarCollapsed()) {
                <div class="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-lark-muted">
                  {{ group.groupTitle }}
                </div>
              }
              <ul class="space-y-0.5">
                @for (item of group.items; track item.label) {
                  <li>
                    <a
                      [routerLink]="item.route"
                      [queryParams]="item.queryParams || null"
                      routerLinkActive="bg-lark-light text-lark-primary font-medium"
                      [routerLinkActiveOptions]="{ exact: item.route === '/dashboard' }"
                      [title]="sidebarCollapsed() ? item.label : ''"
                      class="flex items-center gap-2.5 px-2.5 h-[36px] rounded-[6px] text-[13.5px] text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
                    >
                      <lucide-icon [img]="item.icon" class="w-[17px] h-[17px] shrink-0"></lucide-icon>
                      @if (!sidebarCollapsed()) {
                        <span class="truncate flex-1">{{ item.label }}</span>
                        @if (item.badgeType === 'approval' && pendingApprovalCount() > 0) {
                          <span class="px-1.5 py-0.5 text-[11px] font-semibold rounded-full bg-lark-danger text-white leading-none">
                            {{ pendingApprovalCount() }}
                          </span>
                        }
                        @if (item.badgeType === 'messages' && chatUnreadCount() > 0) {
                          <span class="px-1.5 py-0.5 text-[11px] font-semibold rounded-full bg-lark-danger text-white leading-none">
                            {{ chatUnreadCount() > 99 ? '99+' : chatUnreadCount() }}
                          </span>
                        }
                        @if (item.badgeType === 'tasks' && taskPendingCount() > 0) {
                          <span class="px-1.5 py-0.5 text-[11px] font-semibold rounded-full bg-lark-primary text-white leading-none">
                            {{ taskPendingCount() > 99 ? '99+' : taskPendingCount() }}
                          </span>
                        }
                        @if (item.badgeType === 'probation' && probationPendingCount() > 0) {
                          <span class="px-1.5 py-0.5 text-[11px] font-semibold rounded-full bg-amber-500 text-white leading-none">
                            {{ probationPendingCount() > 99 ? '99+' : probationPendingCount() }}
                          </span>
                        }
                      }
                    </a>
                  </li>
                }
              </ul>
            </div>
          }
        </nav>

        @if (!sidebarCollapsed() && currentUser()) {
          <div class="p-3 border-t border-lark-border bg-lark-canvas/50">
            <div class="flex items-center justify-between text-[12px]">
              <span class="text-lark-muted">Vai trò</span>
              <span class="px-2 py-0.5 rounded-[5px] bg-lark-light text-lark-primary font-medium">
                {{ currentUser()?.role }}
              </span>
            </div>
          </div>
        }
      </aside>

      <!-- Main Workspace -->
      <div class="flex-1 flex flex-col min-w-0">
        <!-- Real-time Toast Container -->
        <div class="fixed bottom-5 right-5 z-[70] space-y-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          @for (t of toastService.toasts(); track t.id) {
            <div class="pointer-events-auto bg-lark-surface border border-lark-border rounded-[8px] shadow-sm p-3.5 flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-[13px] font-semibold text-lark-text">{{ t.title }}</div>
                <div class="text-[12.5px] text-lark-subtext mt-0.5">{{ t.message }}</div>
              </div>
              <button type="button" (click)="toastService.dismiss(t.id)" class="text-lark-muted hover:text-lark-text shrink-0">
                <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
              </button>
            </div>
          }
        </div>

        <!-- Topbar (56px, white, bottom border #DEE0E3) -->
        <header class="h-[56px] bg-lark-surface border-b border-lark-border px-5 flex items-center justify-between gap-4 shrink-0">
          <!-- Left: Breadcrumb + Ctrl+K Quick Search -->
          <div class="flex items-center gap-4 min-w-0">
            <div class="hidden lg:flex items-center gap-1.5 text-[13px] text-lark-subtext whitespace-nowrap">
              <span>QTNSHRM</span>
              <lucide-icon [img]="ChevronRightIcon" class="w-3.5 h-3.5 text-lark-muted"></lucide-icon>
              <span class="font-medium text-lark-text">{{ currentBreadcrumb() }}</span>
            </div>

            <button
              type="button"
              (click)="openCommandPalette()"
              class="w-64 sm:w-80 hidden md:flex items-center justify-between h-[36px] px-3 text-[13px] bg-lark-canvas border border-transparent hover:border-lark-border rounded-[6px] text-lark-muted transition-colors"
            >
              <span class="inline-flex items-center gap-2">
                <lucide-icon [img]="SearchIcon" class="w-4 h-4"></lucide-icon>
                <span>Tìm kiếm nhanh...</span>
              </span>
              <kbd class="px-1.5 py-0.5 text-[10px] font-medium text-lark-muted bg-white border border-lark-border rounded">
                Ctrl K
              </kbd>
            </button>
          </div>

          <!-- Right: Quick Create, Notification Bell Popover, User Profile Dropdown -->
          <div class="flex items-center gap-2.5 ml-auto">
            <a
              routerLink="/approvals"
              class="inline-flex items-center gap-1.5 h-[36px] px-3 rounded-[6px] bg-lark-light hover:bg-lark-primary text-lark-primary hover:text-white text-[13px] font-medium transition-colors"
            >
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
              <span class="hidden sm:inline">Tạo đơn nhanh</span>
            </a>

            <!-- AI Copilot Sparkles Button -->
            <button
              type="button"
              (click)="toggleAiDrawer()"
              class="w-9 h-9 rounded-[6px] flex items-center justify-center bg-[#EBF2FF] text-lark-primary hover:bg-lark-primary hover:text-white transition-colors"
              title="Trợ lý AI Nhân sự"
            >
              <lucide-icon [img]="SparklesIcon" class="w-[18px] h-[18px]"></lucide-icon>
            </button>

            <!-- Internal Messages Button -->
            <a
              routerLink="/messages"
              class="relative w-9 h-9 rounded-[6px] flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
              title="Tin nhắn nội bộ"
            >
              <lucide-icon [img]="MessageSquareIcon" class="w-[18px] h-[18px]"></lucide-icon>
              @if (chatUnreadCount() > 0) {
                <span class="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-lark-danger text-white text-[10px] font-semibold flex items-center justify-center">
                  {{ chatUnreadCount() > 99 ? '99+' : chatUnreadCount() }}
                </span>
              }
            </a>

            <!-- Notification Bell -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleNotifications()"
                class="relative w-9 h-9 rounded-[6px] flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
                title="Thông báo"
              >
                <lucide-icon [img]="BellIcon" class="w-[18px] h-[18px]"></lucide-icon>
                @if (unreadCount() > 0) {
                  <span class="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-lark-danger text-white text-[10px] font-semibold flex items-center justify-center">
                    {{ unreadCount() }}
                  </span>
                }
              </button>

              @if (showNotifications()) {
                <div class="absolute right-0 mt-2 w-80 sm:w-96 bg-lark-surface border border-lark-border rounded-[8px] shadow-sm z-50 overflow-hidden">
                  <div class="px-4 py-3 border-b border-lark-border flex items-center justify-between">
                    <div class="flex items-center gap-2">
                      <span class="font-semibold text-[13.5px]">Thông báo</span>
                      <div class="flex bg-lark-canvas rounded-[5px] p-0.5 text-[11px]">
                        <button
                          type="button"
                          (click)="notifFilter.set('all')"
                          class="px-2 py-0.5 rounded-[4px]"
                          [ngClass]="notifFilter() === 'all' ? 'bg-white text-lark-text font-medium shadow-sm' : 'text-lark-subtext'"
                        >
                          Tất cả
                        </button>
                        <button
                          type="button"
                          (click)="notifFilter.set('unread')"
                          class="px-2 py-0.5 rounded-[4px]"
                          [ngClass]="notifFilter() === 'unread' ? 'bg-white text-lark-text font-medium shadow-sm' : 'text-lark-subtext'"
                        >
                          Chưa đọc ({{ unreadCount() }})
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      (click)="markAllRead()"
                      class="text-[12px] text-lark-primary hover:underline"
                    >
                      Đánh dấu đã đọc
                    </button>
                  </div>
                  <div class="max-h-80 overflow-y-auto divide-y divide-lark-border">
                    @if (filteredNotifications().length === 0) {
                      <div class="py-8 text-center text-[12.5px] text-lark-muted">Không có thông báo nào.</div>
                    } @else {
                      @for (n of filteredNotifications(); track n.id) {
                        <div class="px-4 py-3 hover:bg-lark-rowHover transition-colors" [ngClass]="{ 'bg-lark-light/40': !n.isRead }">
                          <div class="flex items-start justify-between gap-2">
                            <p class="text-[12.5px] font-semibold text-lark-text">{{ n.title }}</p>
                            <span class="text-[11px] text-lark-muted shrink-0">{{ n.time }}</span>
                          </div>
                          <p class="text-[12px] text-lark-subtext mt-1">{{ n.message }}</p>
                        </div>
                      }
                    }
                  </div>
                </div>
              }
            </div>

            <div class="h-5 w-px bg-lark-border"></div>

            <!-- User Profile Dropdown -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleProfileMenu()"
                class="flex items-center gap-2 py-1 px-2 rounded-[6px] hover:bg-lark-rowHover transition-colors"
              >
                <div class="w-8 h-8 rounded-full bg-lark-primary text-white font-semibold text-[12px] flex items-center justify-center">
                  {{ userInitials() }}
                </div>
                <div class="text-left hidden md:block">
                  <div class="text-[13px] font-medium text-lark-text leading-tight">
                    {{ currentUser()?.fullName || 'Người dùng' }}
                  </div>
                  <div class="text-[11px] text-lark-muted leading-tight">
                    {{ currentUser()?.positionName || currentUser()?.roleName }}
                  </div>
                </div>
                <lucide-icon [img]="ChevronDownIcon" class="w-4 h-4 text-lark-muted"></lucide-icon>
              </button>

              @if (showProfileMenu()) {
                <div class="absolute right-0 mt-2 w-56 bg-lark-surface border border-lark-border rounded-[8px] shadow-sm z-50 py-1.5">
                  <div class="px-3.5 py-2 border-b border-lark-border">
                    <div class="text-[13px] font-semibold text-lark-text truncate">{{ currentUser()?.fullName }}</div>
                    <div class="text-[11px] text-lark-muted truncate">{{ currentUser()?.email }}</div>
                  </div>
                  <a
                    routerLink="/profile"
                    (click)="showProfileMenu.set(false)"
                    class="flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-lark-text hover:bg-lark-rowHover"
                  >
                    <lucide-icon [img]="UserIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
                    Hồ sơ cá nhân
                  </a>
                  <button
                    type="button"
                    (click)="openChangePassword()"
                    class="w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-lark-text hover:bg-lark-rowHover"
                  >
                    <lucide-icon [img]="KeyIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
                    Đổi mật khẩu
                  </button>
                  <div class="my-1 border-t border-lark-border"></div>
                  <button
                    type="button"
                    (click)="logout()"
                    class="w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-lark-danger hover:bg-lark-dangerBg/50"
                  >
                    <lucide-icon [img]="LogOutIcon" class="w-4 h-4"></lucide-icon>
                    Đăng xuất
                  </button>
                </div>
              }
            </div>
          </div>
        </header>

        <!-- Page Content -->
        <main class="flex-1 p-5 sm:p-6 overflow-y-auto">
          <router-outlet></router-outlet>
        </main>
      </div>

      <!-- Change Password Modal -->
      <lark-modal
        [open]="showPasswordModal()"
        title="Đổi mật khẩu"
        maxWidth="420px"
        (closed)="showPasswordModal.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          @if (pwdError()) {
            <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ pwdError() }}</div>
          }
          <div>
            <label class="block font-medium mb-1">Mật khẩu hiện tại</label>
            <input type="password" [(ngModel)]="pwdForm.currentPassword" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Mật khẩu mới (≥ 6 ký tự)</label>
            <input type="password" [(ngModel)]="pwdForm.newPassword" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">Xác nhận mật khẩu mới</label>
            <input type="password" [(ngModel)]="pwdForm.confirmPassword" class="w-full px-3 border border-lark-border" />
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <lark-button variant="secondary" (click)="showPasswordModal.set(false)">Hủy</lark-button>
            <lark-button variant="primary" [loading]="pwdSaving()" (click)="submitChangePassword()">Lưu mật khẩu</lark-button>
          </div>
        </div>
      </lark-modal>

      <!-- AI Copilot Side Panel Drawer (440px) -->
      @if (showAiDrawer()) {
        <div class="fixed inset-0 z-50 flex justify-end bg-black/20 backdrop-blur-[1px]" (click)="showAiDrawer.set(false)">
          <div
            class="w-full max-w-[440px] h-full bg-white border-l border-lark-border shadow-xl flex flex-col"
            (click)="$event.stopPropagation()"
          >
            <div class="h-[52px] px-4 border-b border-lark-border flex items-center justify-between gap-2 shrink-0">
              <div class="flex items-center gap-2 min-w-0">
                <lucide-icon [img]="SparklesIcon" class="w-4 h-4 text-lark-primary shrink-0"></lucide-icon>
                <span class="font-semibold text-[14px] text-lark-text shrink-0">HRM AI Copilot</span>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  (click)="startNewDrawerChat()"
                  class="h-[28px] px-2 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[11.5px] font-medium text-lark-primary inline-flex items-center gap-1"
                  title="Đoạn chat mới"
                >
                  <lucide-icon [img]="PlusIcon" class="w-3 h-3"></lucide-icon>
                  Mới
                </button>
                <a
                  routerLink="/ai-assistant"
                  (click)="showAiDrawer.set(false)"
                  class="h-[28px] px-2 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[11.5px] font-medium text-lark-subtext inline-flex items-center gap-1"
                  title="Mở rộng toàn màn hình"
                >
                  <lucide-icon [img]="ExpandIcon" class="w-3.5 h-3.5"></lucide-icon>
                  Mở rộng
                </a>
                <button
                  type="button"
                  (click)="showAiDrawer.set(false)"
                  class="p-1.5 rounded-[6px] text-lark-muted hover:bg-lark-rowHover hover:text-lark-text"
                >
                  <lucide-icon [img]="XIcon" class="w-4 h-4"></lucide-icon>
                </button>
              </div>
            </div>
            @if (drawerConversations().length > 0) {
              <div class="px-4 py-2 border-b border-lark-border bg-lark-canvas/50 flex items-center gap-2 shrink-0">
                <span class="text-[11.5px] text-lark-muted shrink-0">Lịch sử:</span>
                <select
                  [ngModel]="drawerConversationId()"
                  (ngModelChange)="drawerConversationId.set($event)"
                  class="flex-1 min-w-0 h-[28px] px-2 rounded-[5px] border border-lark-border bg-white text-[12px] text-lark-text"
                >
                  <option [ngValue]="null">— Đoạn chat mới —</option>
                  @for (c of drawerConversations(); track c.id) {
                    <option [ngValue]="c.id">{{ c.title }} ({{ c.updatedAt | date:'dd/MM HH:mm' }})</option>
                  }
                </select>
              </div>
            }
            <div class="flex-1 min-h-0">
              <app-ai-chat-workspace
                [conversationId]="drawerConversationId()"
                (conversationCreated)="onDrawerConversationCreated($event)"
              ></app-ai-chat-workspace>
            </div>
          </div>
        </div>
      }
      <app-command-palette
        [open]="showCommandPalette()"
        (closed)="showCommandPalette.set(false)"
      ></app-command-palette>
    </div>
  `
})
export class MainLayoutComponent implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly aiAgentService = inject(AiAgentService);
  private readonly approvalService = inject(ApprovalService);
  private readonly signalRService = inject(SignalRService);
  private readonly chatSignalRService = inject(ChatSignalRService);
  private readonly chatTaskService = inject(ChatTaskService);
  private readonly probationReviewService = inject(ProbationReviewService);
  private readonly router = inject(Router);
  readonly toastService = inject(ToastService);

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  private pollTimer?: ReturnType<typeof setInterval>;

  readonly currentUser = this.authService.currentUser;
  readonly sidebarCollapsed = signal(false);
  readonly showNotifications = signal(false);
  readonly showProfileMenu = signal(false);
  readonly notifFilter = signal<'all' | 'unread'>('all');
  readonly pendingApprovalCount = signal(0);
  readonly currentBreadcrumb = signal('Trang chủ');

  readonly showPasswordModal = signal(false);
  readonly showCommandPalette = signal(false);
  readonly showAiDrawer = signal(false);
  readonly drawerConversations = signal<AiConversationItem[]>([]);
  readonly drawerConversationId = signal<number | null>(null);
  readonly pwdSaving = signal(false);
  readonly pwdError = signal<string | null>(null);
  pwdForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
  quickSearch = '';

  // Icons
  readonly MenuIcon = Menu;
  readonly SearchIcon = Search;
  readonly BellIcon = Bell;
  readonly ChevronDownIcon = ChevronDown;
  readonly ChevronRightIcon = ChevronRight;
  readonly PlusIcon = Plus;
  readonly UserIcon = User;
  readonly KeyIcon = KeyRound;
  readonly LogOutIcon = LogOut;
  readonly XIcon = X;
  readonly SparklesIcon = Sparkles;
  readonly ExpandIcon = Maximize2;
  readonly MessageSquareIcon = MessageSquare;
  readonly chatUnreadCount = this.chatSignalRService.totalUnreadCount;
  readonly taskPendingCount = this.chatTaskService.myPendingCount;
  readonly probationPendingCount = this.probationReviewService.pendingMyActionCount;

  readonly notifications = signal<NotificationView[]>([]);

  readonly unreadCount = computed(() => this.notifications().filter((n) => !n.isRead).length);
  readonly filteredNotifications = computed(() =>
    this.notifFilter() === 'unread'
      ? this.notifications().filter((n) => !n.isRead)
      : this.notifications()
  );

  readonly userInitials = computed(() => {
    const name = this.currentUser()?.fullName?.trim();
    if (!name) return 'U';
    const parts = name.split(/\s+/);
    return parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : name.slice(0, 2).toUpperCase();
  });

  private readonly navGroups: NavGroup[] = [
    {
      groupTitle: 'Không gian cá nhân (ESS)',
      items: [
        { label: 'Trang chủ', route: '/dashboard', icon: Home },
        { label: 'Tin nhắn', route: '/messages', icon: MessageSquare, badgeType: 'messages' },
        { label: 'Công việc', route: '/tasks', icon: CheckSquare, badgeType: 'tasks' },
        { label: 'Dự án (WorkHub)', route: '/work-hub', icon: FolderKanban },
        { label: 'Trợ lý AI', route: '/ai-assistant', icon: Sparkles },
        { label: 'Chấm công của tôi', route: '/attendance/my-timesheet', icon: Clock },
        { label: 'Phê duyệt', route: '/approvals', icon: CheckSquare, badgeType: 'approval' },
        { label: 'Phiếu lương của tôi', route: '/payroll/my-payslips', icon: Wallet }
      ]
    },
    {
      groupTitle: 'Quản trị nhân sự (HR)',
      items: [
        { label: 'Hồ sơ nhân viên', route: '/hr/employees', icon: Users, permissions: ['employees.view'] },
        { label: 'Đánh giá thử việc', route: '/hr/probation', icon: ClipboardCheck, roles: ['Manager', 'HR', 'SuperAdmin'], badgeType: 'probation' },
        { label: 'Sơ đồ tổ chức', route: '/hr/org-chart', icon: Building2 },
        { label: 'Quản lý hợp đồng', route: '/hr/contracts', icon: FileText, permissions: ['contracts.view'] }
      ]
    },
    {
      groupTitle: 'Vận hành',
      items: [
        { label: 'Bảng công tổng hợp', route: '/attendance/summary', icon: Clock, permissions: ['employees.view'] },
        { label: 'Quỹ phép & Ca làm việc', route: '/attendance/settings', icon: CalendarClock },
        { label: 'Kỳ lương & Bảng lương', route: '/payroll/periods', icon: Wallet, permissions: ['payroll.manage', 'payroll.approve'] }
      ]
    },
    {
      groupTitle: 'Báo cáo & Hệ thống',
      items: [
        { label: 'HR Analytics', route: '/analytics', icon: BarChart3, permissions: ['analytics.view'] },
        { label: 'Cài đặt & Phân quyền', route: '/admin/settings', icon: Settings, permissions: ['system.roles_manage'] },
        { label: 'Nhật ký hệ thống', route: '/audit-logs', icon: History, permissions: ['system.audit_view'] }
      ]
    }
  ];

  readonly visibleNavGroups = computed(() => {
    this.currentUser();
    return this.navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (!item.roles?.length && !item.permissions?.length) return true;
          if (item.roles?.length && this.authService.hasRole(item.roles)) return true;
          return !!item.permissions?.some((p) => this.authService.hasPermission(p));
        })
      }))
      .filter((group) => group.items.length > 0);
  });

  constructor() {
    effect(() => {
      const incoming = this.signalRService.incomingNotification();
      if (incoming) {
        this.notifications.update((list) => [
          {
            id: incoming.id,
            title: incoming.title,
            message: incoming.message,
            time: 'Vừa xong',
            isRead: false,
            type: incoming.type === 'ContractAlert' ? 'ContractAlert' : 'Approval'
          },
          ...list.filter((x) => x.id !== incoming.id)
        ]);
        this.loadPendingApprovalsCount();
      }
    }, { allowSignalWrites: true });
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.showCommandPalette.update((v) => !v);
    }
  }

  openCommandPalette(): void {
    this.showCommandPalette.set(true);
  }

  ngOnInit(): void {
    this.updateBreadcrumb(this.router.url);
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      this.updateBreadcrumb((e as NavigationEnd).urlAfterRedirects);
    });

    this.fetchNotifications();
    this.loadPendingApprovalsCount();
    this.signalRService.startConnection();
    this.chatSignalRService.startConnection();
    this.chatTaskService.refreshMyPendingCount();
    this.probationReviewService.refreshPendingCount();
    this.pollTimer = setInterval(() => this.fetchNotifications(), 30000);
  }

  ngOnDestroy(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.signalRService.stopConnection();
    this.chatSignalRService.stopConnection();
  }

  private updateBreadcrumb(url: string): void {
    if (url.startsWith('/profile')) this.currentBreadcrumb.set('Hồ sơ cá nhân');
    else if (url.startsWith('/work-hub')) this.currentBreadcrumb.set('Quản lý công việc (Work Hub)');
    else if (url.startsWith('/hr/probation')) this.currentBreadcrumb.set('Đánh giá thử việc');
    else if (url.startsWith('/hr/employees') || url.startsWith('/employees')) this.currentBreadcrumb.set('Hồ sơ nhân viên');
    else if (url.startsWith('/hr/org-chart') || url.startsWith('/org-chart')) this.currentBreadcrumb.set('Sơ đồ tổ chức');
    else if (url.startsWith('/hr/contracts') || url.startsWith('/contracts')) this.currentBreadcrumb.set('Quản lý hợp đồng');
    else if (url.startsWith('/analytics')) this.currentBreadcrumb.set('HR Analytics');
    else if (url.startsWith('/attendance')) this.currentBreadcrumb.set('Bảng chấm công');
    else if (url.startsWith('/messages')) this.currentBreadcrumb.set('Tin nhắn nội bộ');
    else if (url.startsWith('/tasks')) this.currentBreadcrumb.set('Công việc (Lark Tasks)');
    else if (url.startsWith('/leaves')) this.currentBreadcrumb.set('Quỹ phép & Ca làm việc');
    else if (url.startsWith('/approvals')) this.currentBreadcrumb.set('Trung tâm phê duyệt');
    else if (url.startsWith('/my-payslips')) this.currentBreadcrumb.set('Phiếu lương của tôi');
    else if (url.startsWith('/payroll')) this.currentBreadcrumb.set('Kỳ lương & Bảng lương');
    else if (url.startsWith('/settings') || url.startsWith('/audit-logs')) this.currentBreadcrumb.set('Cài đặt & Hệ thống');
    else this.currentBreadcrumb.set('Trang chủ');
  }

  private fetchNotifications(): void {
    this.approvalService.getNotifications().subscribe({
      next: (res) => {
        if (res.success) {
          this.notifications.set(res.data.map((n) => ({
            id: n.id,
            title: n.title,
            message: n.message,
            time: new Date(n.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            isRead: n.isRead,
            type: n.type === 'ContractAlert' ? 'ContractAlert' : 'Approval'
          })));
        }
      }
    });
  }

  private loadPendingApprovalsCount(): void {
    this.approvalService.getCenter().subscribe({
      next: (res) => {
        if (res.success) this.pendingApprovalCount.set(res.data.pendingApprovalCount);
      }
    });
  }

  onQuickSearch(): void {
    const q = this.quickSearch.trim();
    if (!q) return;
    this.router.navigate(['/employees']);
  }

  toggleAiDrawer(): void {
    const next = !this.showAiDrawer();
    this.showAiDrawer.set(next);
    if (next) {
      this.aiAgentService.getConversations().subscribe((r) => {
        if (r.success) {
          this.drawerConversations.set(r.data);
          if (!this.drawerConversationId() && r.data.length > 0) {
            this.drawerConversationId.set(r.data[0].id);
          }
        }
      });
    }
  }

  startNewDrawerChat(): void {
    this.drawerConversationId.set(null);
  }

  onDrawerConversationCreated(id: number): void {
    this.drawerConversationId.set(id);
    this.aiAgentService.getConversations().subscribe((r) => {
      if (r.success) this.drawerConversations.set(r.data);
    });
  }

  toggleSidebar(): void {
    this.sidebarCollapsed.update((v) => !v);
  }

  toggleNotifications(): void {
    this.showProfileMenu.set(false);
    this.showNotifications.update((v) => !v);
  }

  toggleProfileMenu(): void {
    this.showNotifications.set(false);
    this.showProfileMenu.update((v) => !v);
  }

  markAllRead(): void {
    this.notifications.update((list) => list.map((item) => ({ ...item, isRead: true })));
    this.approvalService.markAllNotificationsRead().subscribe();
  }

  openChangePassword(): void {
    this.showProfileMenu.set(false);
    this.pwdError.set(null);
    this.pwdForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
    this.showPasswordModal.set(true);
  }

  submitChangePassword(): void {
    this.pwdSaving.set(true);
    this.pwdError.set(null);
    this.authService.changePassword(this.pwdForm).subscribe({
      next: (res) => {
        this.pwdSaving.set(false);
        if (res.success) {
          this.showPasswordModal.set(false);
          this.toastService.show('Thành công', 'Đổi mật khẩu thành công.', 'success');
        }
      },
      error: (err) => {
        this.pwdSaving.set(false);
        this.pwdError.set(err?.error?.message || 'Không thể đổi mật khẩu.');
      }
    });
  }

  logout(): void {
    this.showProfileMenu.set(false);
    this.authService.logout();
  }
}
