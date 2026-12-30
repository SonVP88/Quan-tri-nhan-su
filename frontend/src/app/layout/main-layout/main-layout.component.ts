import { LarkAvatarComponent } from '../../shared/lark-ui';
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
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileText,
  Globe,
  History,
  Home,
  KeyRound,
  LogOut,
  LucideAngularModule,
  LucideIconData,
  Maximize2,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  User,
  Users,
  Wallet,
  X
} from 'lucide-angular';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { LanguageService } from '../../core/services/language.service';
import { ThemeService } from '../../core/services/theme.service';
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
import { ConfirmModalComponent } from '../../shared/components/confirm-modal/confirm-modal.component';
import { ConfirmService } from '../../core/services/confirm.service';

interface NavItem {
  /** Đường dẫn khác cũng thuộc mục này */
  alsoActiveOn?: string;
  label: string;
  route: string;
  queryParams?: Record<string, string>;
  icon: LucideIconData;
  roles?: string[];
  permissions?: string[];
  /** Ẩn với người có một trong các quyền này vì họ đã có mục quản lý tương ứng */
  hideFor?: string[];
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
  actionUrl?: string | null;
}

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [
    LarkAvatarComponent,
    ConfirmModalComponent,
    CommonModule,
    FormsModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    TranslateModule,
    LucideAngularModule,
    LarkModalComponent,
    LarkButtonComponent,
    AiChatWorkspaceComponent,
    CommandPaletteComponent
  ],
  template: `
    <div class="min-h-screen flex bg-lark-canvas text-lark-text">
      <!-- Mobile & Tablet: backdrop behind the off-canvas menu -->
      @if (mobileNavOpen()) {
        <div class="fixed inset-0 z-40 bg-black/40 lg:hidden" data-testid="mobile-nav-backdrop" (click)="mobileNavOpen.set(false)"></div>
      }

      <!-- Left Sidebar: off-canvas below lg, fixed 240px (collapsible to 64px) from lg up -->
      <aside
        id="main-nav"
        [class]="(navCollapsed() ? 'w-[64px]' : 'w-[240px]') + (mobileNavOpen() ? ' translate-x-0' : ' -translate-x-full invisible lg:visible')"
        class="bg-lark-surface border-r border-lark-border flex flex-col transition-all duration-200 shrink-0 select-none fixed inset-y-0 left-0 z-50 h-[100dvh] lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:translate-x-0"
      >
        <!-- Logo Header -->
        <div class="h-[56px] shrink-0 flex items-center border-b border-lark-border" [ngClass]="navCollapsed() ? 'justify-center' : 'justify-between px-3.5'">
          @if (!navCollapsed()) {
          <a routerLink="/dashboard" class="flex items-center gap-2.5 overflow-hidden">
            <div class="w-8 h-8 rounded-[6px] bg-lark-primary text-white flex items-center justify-center font-bold text-[13px] shrink-0">
              QT
            </div>
            <div class="leading-tight truncate">
              <div class="font-semibold text-[14px] text-lark-text">QTNSHRM</div>
              <div class="text-[12px] text-lark-muted">Quản trị nhân sự</div>
            </div>
          </a>
          }
          <button
            type="button"
            (click)="toggleSidebar()"
            class="flex items-center justify-center rounded-[6px] text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
            [ngClass]="navCollapsed() ? 'w-10 h-10' : 'p-1.5'"
            [title]="navCollapsed() ? 'Mở rộng menu' : 'Thu gọn menu'"
            [attr.aria-label]="navCollapsed() ? 'Mở rộng menu' : 'Thu gọn hoặc đóng menu'"
            [attr.aria-expanded]="!navCollapsed()"
          >
            <lucide-icon [img]="MenuIcon" [class]="navCollapsed() ? 'w-[18px] h-[18px]' : 'w-4 h-4'"></lucide-icon>
          </button>
        </div>

        <!-- Grouped Navigation -->
        <nav class="flex-1 overflow-y-auto py-3 px-2 space-y-3">
          @for (group of visibleNavGroups(); track group.groupTitle) {
            <div>
              @if (!navCollapsed()) {
                <button
                  type="button"
                  (click)="toggleNavGroup(group.groupTitle)"
                  class="w-full px-2.5 py-1 mb-1 rounded-[5px] flex items-center justify-between text-[12px] font-semibold uppercase tracking-wider text-lark-muted hover:text-lark-text hover:bg-lark-rowHover transition-colors"
                >
                  <span class="truncate">{{ group.groupTitle | translate }}</span>
                  <lucide-icon
                    [img]="ChevronDownIcon"
                    class="w-3.5 h-3.5 shrink-0 transition-transform duration-200"
                    [class.-rotate-90]="isNavGroupCollapsed(group.groupTitle)"
                  ></lucide-icon>
                </button>
              }
              @if (navCollapsed() || !isNavGroupCollapsed(group.groupTitle)) {
                <ul class="space-y-0.5">
                @for (item of group.items; track item.label) {
                  <li>
                    <a
                      [routerLink]="item.route"
                      [queryParams]="item.queryParams || null"
                      routerLinkActive="bg-lark-light text-lark-primary font-medium"
                      [ngClass]="isAlsoActive(item) ? '!bg-lark-light !text-lark-primary !font-medium' : ''"
                      [routerLinkActiveOptions]="{ exact: item.route === '/dashboard' }"
                      [title]="navCollapsed() ? (item.label | translate) : ''"
                      [class.justify-center]="navCollapsed()"
                      class="flex items-center gap-2.5 px-2.5 h-[36px] rounded-[6px] text-[14px] text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
                    >
                      <lucide-icon [img]="item.icon" class="w-[17px] h-[17px] shrink-0"></lucide-icon>
                      @if (!navCollapsed()) {
                        <span class="truncate flex-1">{{ item.label | translate }}</span>
                        @if (item.badgeType === 'approval' && pendingApprovalCount() > 0) {
                          <span class="px-1.5 py-0.5 text-[12px] font-semibold rounded-full bg-lark-danger text-white leading-none">
                            {{ pendingApprovalCount() }}
                          </span>
                        }
                        @if (item.badgeType === 'messages' && chatUnreadCount() > 0) {
                          <span class="px-1.5 py-0.5 text-[12px] font-semibold rounded-full bg-lark-danger text-white leading-none">
                            {{ chatUnreadCount() > 99 ? '99+' : chatUnreadCount() }}
                          </span>
                        }
                        @if (item.badgeType === 'tasks' && taskPendingCount() > 0) {
                          <span class="px-1.5 py-0.5 text-[12px] font-semibold rounded-full bg-lark-primary text-white leading-none">
                            {{ taskPendingCount() > 99 ? '99+' : taskPendingCount() }}
                          </span>
                        }
                        @if (item.badgeType === 'probation' && probationPendingCount() > 0) {
                          <span class="px-1.5 py-0.5 text-[12px] font-semibold rounded-full bg-amber-500 text-white leading-none">
                            {{ probationPendingCount() > 99 ? '99+' : probationPendingCount() }}
                          </span>
                        }
                      }
                    </a>
                  </li>
                }
                </ul>
              }
            </div>
          }
        </nav>

        @if (!navCollapsed() && currentUser()) {
          <div class="p-3 border-t border-lark-border bg-lark-canvas/50">
            <div class="flex items-center justify-between gap-2 text-[12px]">
              <span class="shrink-0 text-lark-muted">{{ 'COMMON.ROLE' | translate }}</span>
              <span class="min-w-0 truncate px-2 py-0.5 rounded-[5px] bg-lark-light text-lark-primary font-medium" [title]="currentUser()?.roleName ?? ''">
                {{ currentUser()?.roleName }}
              </span>
            </div>
          </div>
        }
      </aside>

      <!-- Main Workspace -->
      <div class="flex-1 flex flex-col min-w-0">
        <!-- Real-time Toast Container -->
        <div class="fixed top-[64px] inset-x-3 sm:left-auto sm:right-5 z-[70] space-y-2.5 sm:max-w-sm sm:w-full pointer-events-none">
          @for (t of toastService.toasts(); track t.id) {
            <div class="pointer-events-auto bg-lark-surface border border-lark-border rounded-[8px] shadow-sm p-3.5 flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-[13px] font-semibold text-lark-text">{{ t.title }}</div>
                <div class="text-[13px] text-lark-subtext mt-0.5">{{ t.message }}</div>
              </div>
              <button type="button" (click)="toastService.dismiss(t.id)" aria-label="Đóng thông báo" class="text-lark-muted hover:text-lark-text shrink-0">
                <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
              </button>
            </div>
          }
        </div>

        <!-- Topbar (56px, white, bottom border #DEE0E3) -->
        <header class="h-[56px] bg-lark-surface border-b border-lark-border px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <!-- Left: Breadcrumb + Ctrl+K Quick Search -->
          <div class="flex items-center gap-1 sm:gap-4 min-w-0">
            <button
              type="button"
              data-testid="mobile-nav-toggle"
              (click)="mobileNavOpen.set(true)"
              class="lg:hidden w-10 h-10 rounded-[6px] flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover"
              aria-label="Mở menu"
              aria-controls="main-nav"
              [attr.aria-expanded]="mobileNavOpen()"
            >
              <lucide-icon [img]="MenuIcon" class="w-5 h-5"></lucide-icon>
            </button>
            <button
              type="button"
              (click)="openCommandPalette()"
              class="md:hidden w-10 h-10 rounded-[6px] flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover"
              [attr.aria-label]="'COMMON.QUICK_SEARCH' | translate"
            >
              <lucide-icon [img]="SearchIcon" class="w-[18px] h-[18px]"></lucide-icon>
            </button>
            <div class="hidden lg:flex items-center gap-1.5 text-[13px] text-lark-subtext whitespace-nowrap">
              <span>QTNSHRM</span>
              <lucide-icon [img]="ChevronRightIcon" class="w-3.5 h-3.5 text-lark-muted"></lucide-icon>
              <span class="font-medium text-lark-text">{{ currentBreadcrumb() | translate }}</span>
            </div>

            <button
              type="button"
              (click)="openCommandPalette()"
              class="w-48 xl:w-72 shrink min-w-0 hidden md:flex items-center justify-between h-[36px] px-3 text-[13px] bg-lark-canvas border border-transparent hover:border-lark-border rounded-[6px] text-lark-muted transition-colors"
            >
              <span class="inline-flex items-center gap-2">
                <lucide-icon [img]="SearchIcon" class="w-4 h-4"></lucide-icon>
                <span class="whitespace-nowrap">{{ 'COMMON.QUICK_SEARCH' | translate }}</span>
              </span>
              <kbd class="whitespace-nowrap [@media(pointer:coarse)]:hidden px-1.5 py-0.5 text-[12px] font-medium text-lark-muted bg-white border border-lark-border rounded">
                Ctrl K
              </kbd>
            </button>
          </div>

          <!-- Right: Quick Create, Notification Bell Popover, User Profile Dropdown -->
          <div class="flex items-center gap-1.5 sm:gap-2.5 ml-auto">
            <a
              routerLink="/approvals"
              [queryParams]="{ create: 'menu' }"
              [attr.aria-label]="'NAV.QUICK_CREATE_REQUEST' | translate"
              class="inline-flex items-center gap-1.5 h-[36px] px-3 rounded-[6px] bg-lark-light hover:bg-lark-primary text-lark-primary hover:text-white text-[13px] font-medium transition-colors"
            >
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
              <span class="hidden sm:inline whitespace-nowrap">{{ 'NAV.QUICK_CREATE_REQUEST' | translate }}</span>
            </a>

            <!-- Theme Toggle (Light / Dark Mode) -->
            <button
              type="button"
              data-testid="theme-toggle"
              (click)="themeService.toggleTheme()"
              class="w-9 h-9 rounded-[6px] border border-lark-border bg-lark-surface hover:bg-lark-rowHover text-lark-subtext hover:text-lark-text hidden md:inline-flex items-center justify-center transition-colors"
              [title]="themeService.isDark() ? 'Chuyển sang chế độ sáng (Ban ngày)' : 'Chuyển sang chế độ tối (Ban đêm)'"
              [attr.aria-label]="themeService.isDark() ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'"
            >
              <lucide-icon [img]="themeService.isDark() ? SunIcon : MoonIcon" class="w-[18px] h-[18px]" [class.text-amber-400]="themeService.isDark()"></lucide-icon>
            </button>

            <!-- Language Switcher (VI / EN) -->
            <div class="relative hidden md:block">
              <button
                type="button"
                (click)="showLangMenu.set(!showLangMenu()); showNotifications.set(false); showProfileMenu.set(false)"
                class="h-9 px-2.5 rounded-[6px] border border-lark-border bg-white hover:bg-lark-rowHover text-[13px] font-medium text-lark-text inline-flex items-center gap-1.5 transition-colors"
                title="Ngôn ngữ / Language"
              >
                <lucide-icon [img]="GlobeIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
                <span>{{ langService.currentLang() === 'en' ? 'EN' : 'VI' }}</span>
              </button>
              @if (showLangMenu()) {
                <div class="absolute right-0 mt-1.5 w-44 bg-white border border-lark-border rounded-[8px] shadow-lg py-1 z-50">
                  <button
                    type="button"
                    (click)="selectLanguage('vi')"
                    class="w-full px-3 py-2 text-left text-[13px] hover:bg-lark-rowHover flex items-center justify-between"
                    [class.text-lark-primary]="langService.currentLang() === 'vi'"
                    [class.font-medium]="langService.currentLang() === 'vi'"
                  >
                    <span>Tiếng Việt (VI)</span>
                    @if (langService.currentLang() === 'vi') {
                      <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-[#3370FF]"></lucide-icon>
                    }
                  </button>
                  <button
                    type="button"
                    (click)="selectLanguage('en')"
                    class="w-full px-3 py-2 text-left text-[13px] hover:bg-lark-rowHover flex items-center justify-between"
                    [class.text-lark-primary]="langService.currentLang() === 'en'"
                    [class.font-medium]="langService.currentLang() === 'en'"
                  >
                    <span>English (EN)</span>
                    @if (langService.currentLang() === 'en') {
                      <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-[#3370FF]"></lucide-icon>
                    }
                  </button>
                </div>
              }
            </div>

            <!-- AI Copilot Sparkles Button -->
            <button
              type="button"
              (click)="toggleAiDrawer()"
              [attr.aria-label]="'AI_AGENT.TITLE' | translate"
              class="w-9 h-9 rounded-[6px] flex items-center justify-center bg-[#EBF2FF] text-lark-primary hover:bg-lark-primary hover:text-white transition-colors"
              [title]="'AI_AGENT.TITLE' | translate"
            >
              <lucide-icon [img]="SparklesIcon" class="w-[18px] h-[18px]"></lucide-icon>
            </button>

            <!-- Internal Messages Button -->
            <a
              routerLink="/messages"
              [attr.aria-label]="'MESSAGES.TITLE' | translate"
              class="relative w-9 h-9 rounded-[6px] hidden md:flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover hover:text-lark-text transition-colors"
              [title]="'MESSAGES.TITLE' | translate"
            >
              <lucide-icon [img]="MessageSquareIcon" class="w-[18px] h-[18px]"></lucide-icon>
              @if (chatUnreadCount() > 0) {
                <span class="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-lark-danger text-white text-[12px] font-semibold flex items-center justify-center">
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
                aria-label="Thông báo"
              >
                <lucide-icon [img]="BellIcon" class="w-[18px] h-[18px]"></lucide-icon>
                @if (unreadCount() > 0) {
                  <span class="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-lark-danger text-white text-[12px] font-semibold flex items-center justify-center">
                    {{ unreadCount() }}
                  </span>
                }
              </button>

              @if (showNotifications()) {
                <div class="fixed inset-x-3 top-[60px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-lark-surface border border-lark-border rounded-[8px] shadow-sm z-50 overflow-hidden">
                  <div class="px-3 sm:px-4 py-2 sm:py-3 border-b border-lark-border flex flex-wrap items-center justify-between gap-x-3 whitespace-nowrap">
                    <div class="flex items-center gap-2">
                      <span class="font-semibold text-[14px]">Thông báo</span>
                      <div class="flex bg-lark-canvas rounded-[5px] p-0.5 text-[12px]">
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
                  <div class="max-h-[60dvh] sm:max-h-80 overflow-y-auto divide-y divide-lark-border">
                    @if (filteredNotifications().length === 0) {
                      <div class="py-8 text-center text-[13px] text-lark-muted">Không có thông báo nào.</div>
                    } @else {
                      @for (n of filteredNotifications(); track n.id) {
                        <button type="button" (click)="openNotification(n)" class="w-full text-left px-4 py-3 hover:bg-lark-rowHover transition-colors" [ngClass]="{ 'bg-lark-light/40': !n.isRead }">
                          <div class="flex items-start justify-between gap-2">
                            <p class="text-[13px] font-semibold text-lark-text">{{ n.title }}</p>
                            <span class="text-[12px] text-lark-muted shrink-0">{{ n.time }}</span>
                          </div>
                          <p class="text-[12px] text-lark-subtext mt-1">{{ n.message }}</p>
                        </button>
                      }
                    }
                  </div>
                </div>
              }
            </div>

            <div class="hidden sm:block h-5 w-px bg-lark-border"></div>

            <!-- User Profile Dropdown -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleProfileMenu()"
                aria-label="Tài khoản của tôi"
                class="flex items-center gap-2 py-1 px-2 rounded-[6px] hover:bg-lark-rowHover transition-colors"
              >
                <lark-avatar [name]="currentUser()?.fullName" [url]="currentUser()?.avatarUrl"></lark-avatar>
                <div class="text-left hidden md:block whitespace-nowrap">
                  <div class="text-[13px] font-medium text-lark-text leading-tight">
                    {{ currentUser()?.fullName || 'Người dùng' }}
                  </div>
                  <div class="text-[12px] text-lark-muted leading-tight">
                    {{ currentUser()?.positionName || currentUser()?.roleName }}
                  </div>
                </div>
                <lucide-icon [img]="ChevronDownIcon" class="w-4 h-4 text-lark-muted"></lucide-icon>
              </button>

              @if (showProfileMenu()) {
                <div class="absolute right-0 mt-2 w-56 bg-lark-surface border border-lark-border rounded-[8px] shadow-sm z-50 py-1.5">
                  <div class="px-3.5 py-2 border-b border-lark-border">
                    <div class="text-[13px] font-semibold text-lark-text truncate">{{ currentUser()?.fullName }}</div>
                    <div class="text-[12px] text-lark-muted truncate">{{ currentUser()?.email }}</div>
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
                  <div class="md:hidden my-1 border-t border-lark-border"></div>
                  <button
                    type="button"
                    (click)="themeService.toggleTheme()"
                    class="md:hidden w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-lark-text hover:bg-lark-rowHover"
                  >
                    <lucide-icon [img]="themeService.isDark() ? SunIcon : MoonIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
                    {{ themeService.isDark() ? 'Chế độ sáng' : 'Chế độ tối' }}
                  </button>
                  <button
                    type="button"
                    (click)="selectLanguage(langService.currentLang() === 'en' ? 'vi' : 'en')"
                    class="md:hidden w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] text-lark-text hover:bg-lark-rowHover"
                  >
                    <lucide-icon [img]="GlobeIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
                    {{ langService.currentLang() === 'en' ? 'Tiếng Việt' : 'English' }}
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
        <main class="flex-1 min-w-0 p-3 sm:p-6 pb-[calc(12px+var(--bottom-nav))] sm:pb-[calc(24px+var(--bottom-nav))] overflow-y-auto">
          <router-outlet></router-outlet>
        </main>

        <!-- Điện thoại: các mục dùng hằng ngày nằm ngay dưới ngón tay -->
        <nav class="app-bottom-nav md:hidden fixed inset-x-0 bottom-0 z-30 bg-lark-surface border-t border-lark-border" aria-label="Menu nhanh" data-testid="bottom-nav">
          <div class="h-[56px] grid grid-cols-5">
            @for (item of bottomNav; track item.route) {
              <a [routerLink]="item.route" routerLinkActive="!text-lark-primary" ariaCurrentWhenActive="page" class="flex flex-col items-center justify-center gap-0.5 text-[12px] text-lark-subtext">
                <span class="relative">
                  <lucide-icon [img]="item.icon" class="w-5 h-5 block"></lucide-icon>
                  @if (bottomBadge(item.route); as n) {
                    <span class="absolute -top-1.5 left-3 min-w-[16px] h-4 px-1 rounded-full bg-lark-danger text-white text-[11px] font-semibold flex items-center justify-center">{{ n > 99 ? '99+' : n }}</span>
                  }
                </span>
                {{ item.label }}
              </a>
            }
            <button type="button" (click)="mobileNavOpen.set(true)" class="flex flex-col items-center justify-center gap-0.5 text-[12px] text-lark-subtext">
              <lucide-icon [img]="MenuIcon" class="w-5 h-5 block"></lucide-icon>
              Thêm
            </button>
          </div>
        </nav>
      </div>

      <!-- Change Password Modal -->
      <lark-modal
        [open]="showPasswordModal()"
        [title]="'AUTH.CHANGE_PASSWORD' | translate"
        maxWidth="420px"
        (closed)="showPasswordModal.set(false)"
      >
        <div class="space-y-4 text-[13px]">
          @if (pwdError()) {
            <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger text-[12px]">{{ pwdError() }}</div>
          }
          <div>
            <label class="block font-medium mb-1">{{ 'AUTH.CURRENT_PASSWORD' | translate }}</label>
            <input type="password" [(ngModel)]="pwdForm.currentPassword" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">{{ 'AUTH.NEW_PASSWORD' | translate }}</label>
            <input type="password" [(ngModel)]="pwdForm.newPassword" class="w-full px-3 border border-lark-border" />
          </div>
          <div>
            <label class="block font-medium mb-1">{{ 'AUTH.CONFIRM_PASSWORD' | translate }}</label>
            <input type="password" [(ngModel)]="pwdForm.confirmPassword" class="w-full px-3 border border-lark-border" />
          </div>
          <div class="pt-2 flex justify-end gap-2">
            <lark-button variant="secondary" (click)="showPasswordModal.set(false)">{{ 'COMMON.CANCEL' | translate }}</lark-button>
            <lark-button variant="primary" [loading]="pwdSaving()" (click)="submitChangePassword()">{{ 'AUTH.SAVE_PASSWORD' | translate }}</lark-button>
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
                <span class="font-semibold text-[14px] text-lark-text shrink-0">Trợ lý AI nhân sự</span>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  (click)="startNewDrawerChat()"
                  class="h-[28px] px-2 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[12px] font-medium text-lark-primary inline-flex items-center gap-1"
                  title="Cuộc trò chuyện mới"
                >
                  <lucide-icon [img]="PlusIcon" class="w-3 h-3"></lucide-icon>
                  {{ 'AI_AGENT.NEW_CHAT' | translate }}
                </button>
                <a
                  routerLink="/ai-assistant"
                  (click)="showAiDrawer.set(false)"
                  class="h-[28px] px-2 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext inline-flex items-center gap-1"
                  [title]="'AI_AGENT.EXPAND' | translate"
                >
                  <lucide-icon [img]="ExpandIcon" class="w-3.5 h-3.5"></lucide-icon>
                  {{ 'AI_AGENT.EXPAND' | translate }}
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
                <span class="text-[12px] text-lark-muted shrink-0">{{ 'AI_AGENT.HISTORY' | translate }}:</span>
                <select
                  [ngModel]="drawerConversationId()"
                  (ngModelChange)="drawerConversationId.set($event)"
                  class="flex-1 min-w-0 h-[28px] px-2 rounded-[5px] border border-lark-border bg-white text-[12px] text-lark-text"
                >
                  <option [ngValue]="null">— {{ 'AI_AGENT.NEW_CHAT' | translate }} —</option>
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
      <app-confirm-modal
        [open]="!!confirmService.current()"
        [title]="confirmService.current()?.title || ''"
        [message]="confirmService.current()?.message || ''"
        [confirmLabel]="confirmService.current()?.confirmLabel || 'Xác nhận'"
        [danger]="!!confirmService.current()?.danger"
        (confirmed)="confirmService.answer(true)"
        (cancelled)="confirmService.answer(false)"
      ></app-confirm-modal>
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
  readonly confirmService = inject(ConfirmService);
  readonly langService = inject(LanguageService);
  readonly themeService = inject(ThemeService);

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  private pollTimer?: ReturnType<typeof setInterval>;

  readonly currentUser = this.authService.currentUser;
  readonly sidebarCollapsed = signal(false);
  readonly mobileNavOpen = signal(false);
  // Menu trượt trên điện thoại luôn hiện đủ chữ, kể cả khi máy tính đang thu gọn.
  readonly navCollapsed = computed(() => this.sidebarCollapsed() && !this.mobileNavOpen());
  readonly collapsedNavGroups = signal<Record<string, boolean>>(this.loadCollapsedNavGroups());
  readonly showNotifications = signal(false);
  readonly showProfileMenu = signal(false);
  readonly showLangMenu = signal(false);
  readonly notifFilter = signal<'all' | 'unread'>('all');
  readonly pendingApprovalCount = inject(ApprovalService).pendingCount;
  readonly currentBreadcrumb = signal('NAV.DASHBOARD');

  readonly showPasswordModal = signal(false);
  readonly showCommandPalette = signal(false);
  readonly showAiDrawer = signal(false);
  readonly drawerConversations = signal<AiConversationItem[]>([]);
  readonly drawerConversationId = signal<number | null>(null);
  readonly pwdSaving = signal(false);
  readonly pwdError = signal<string | null>(null);
  pwdForm = { currentPassword: '', newPassword: '', confirmPassword: '' };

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
  readonly GlobeIcon = Globe;
  readonly CheckIcon = Check;
  readonly SunIcon = Sun;
  readonly MoonIcon = Moon;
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


  readonly bottomNav = [
    { label: 'Trang chủ', route: '/dashboard', icon: Home },
    { label: 'Chấm công', route: '/attendance/my-timesheet', icon: Clock },
    { label: 'Phê duyệt', route: '/approvals', icon: ClipboardList },
    { label: 'Tin nhắn', route: '/messages', icon: MessageSquare }
  ];

  bottomBadge(route: string): number {
    return route === '/approvals' ? this.pendingApprovalCount() : route === '/messages' ? this.chatUnreadCount() : 0;
  }

  private readonly navGroups: NavGroup[] = [
    {
      groupTitle: 'NAV.GROUP_ESS',
      items: [
        { label: 'NAV.DASHBOARD', route: '/dashboard', icon: Home },
        { label: 'NAV.MESSAGES', route: '/messages', icon: MessageSquare, badgeType: 'messages' },
        { label: 'NAV.APPROVALS', route: '/approvals', icon: ClipboardList, badgeType: 'approval' },
        { label: 'NAV.TASKS', route: '/tasks', icon: CheckSquare, badgeType: 'tasks', alsoActiveOn: '/work-hub' },
        { label: 'NAV.MY_TIMESHEET', route: '/attendance/my-timesheet', icon: Clock },
        { label: 'NAV.LEAVES', route: '/leaves', icon: CalendarDays },
        { label: 'NAV.MY_PAYSLIPS', route: '/payroll/my-payslips', icon: Wallet },
        { label: 'NAV.SHIFTS_HOLIDAYS', route: '/attendance/settings', icon: CalendarClock, hideFor: ['attendance.manage', 'employees.manage'] },
        { label: 'NAV.ORG_CHART', route: '/hr/org-chart', icon: Building2 },
        { label: 'NAV.AI_ASSISTANT', route: '/ai-assistant', icon: Sparkles }
      ]
    },
    {
      groupTitle: 'NAV.GROUP_HR',
      items: [
        { label: 'NAV.EMPLOYEES', route: '/hr/employees', icon: Users, permissions: ['employees.view'] },
        { label: 'NAV.DOCUMENT_REVIEW', route: '/hr/documents', icon: FileText, permissions: ['employees.manage'] },
        { label: 'NAV.PROBATION', route: '/hr/probation', icon: ClipboardCheck, roles: ['Manager'], permissions: ['employees.manage'], badgeType: 'probation' },
        { label: 'NAV.CONTRACTS', route: '/hr/contracts', icon: FileText, permissions: ['contracts.view'] }
      ]
    },
    {
      groupTitle: 'NAV.GROUP_OPS',
      items: [
        { label: 'NAV.ATTENDANCE_SUMMARY', route: '/attendance/summary', icon: Clock, permissions: ['employees.view'] },
        { label: 'NAV.ATTENDANCE_SETTINGS', route: '/attendance/settings', icon: CalendarClock, permissions: ['attendance.manage', 'employees.manage'] },
        { label: 'NAV.PAYROLL_PERIODS', route: '/payroll/periods', icon: Wallet, permissions: ['payroll.manage', 'payroll.approve', 'payroll.pay'] }
      ]
    },
    {
      groupTitle: 'NAV.GROUP_SYSTEM',
      items: [
        { label: 'NAV.ANALYTICS', route: '/analytics', icon: BarChart3, permissions: ['analytics.view'] },
        { label: 'NAV.ADMIN_SETTINGS', route: '/admin/settings', icon: Settings, permissions: ['system.roles_manage', 'employees.manage', 'payroll.manage', 'payroll.pay'] },
        { label: 'NAV.AUDIT_LOGS', route: '/audit-logs', icon: History, permissions: ['system.audit_view'] }
      ]
    }
  ];

  readonly visibleNavGroups = computed(() => {
    this.currentUser();
    return this.navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (item.hideFor?.some((p) => this.authService.hasPermission(p))) return false;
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
            type: incoming.type === 'ContractAlert' ? 'ContractAlert' : 'Approval',
            actionUrl: incoming.actionUrl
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
    if (event.key === 'Escape') this.mobileNavOpen.set(false);
  }

  openCommandPalette(): void {
    this.showCommandPalette.set(true);
  }

  ngOnInit(): void {
    this.updateBreadcrumb(this.router.url);
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      this.updateBreadcrumb((e as NavigationEnd).urlAfterRedirects);
      this.mobileNavOpen.set(false);
    });

    // Đồng bộ lại role/quyền mới nhất từ server để menu/guard không dùng quyền cũ trong localStorage.
    this.authService.fetchMe().subscribe();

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

  selectLanguage(lang: 'vi' | 'en'): void {
    this.langService.setLanguage(lang, true);
    this.showLangMenu.set(false);
  }

  isAlsoActive(item: NavItem): boolean {
    return !!item.alsoActiveOn && this.router.url.startsWith(item.alsoActiveOn);
  }

  private updateBreadcrumb(url: string): void {
    if (url.startsWith('/profile')) this.currentBreadcrumb.set('NAV.PROFILE');
    else if (url.startsWith('/work-hub')) this.currentBreadcrumb.set('NAV.WORK_HUB');
    else if (url.startsWith('/hr/probation')) this.currentBreadcrumb.set('NAV.PROBATION');
    else if (url.startsWith('/hr/employees') || url.startsWith('/employees')) this.currentBreadcrumb.set('NAV.EMPLOYEES');
    else if (url.startsWith('/hr/org-chart') || url.startsWith('/org-chart')) this.currentBreadcrumb.set('NAV.ORG_CHART');
    else if (url.startsWith('/hr/contracts') || url.startsWith('/contracts')) this.currentBreadcrumb.set('NAV.CONTRACTS');
    else if (url.startsWith('/hr/documents')) this.currentBreadcrumb.set('NAV.DOCUMENT_REVIEW');
    else if (url.startsWith('/analytics')) this.currentBreadcrumb.set('NAV.ANALYTICS');
    else if (url.startsWith('/attendance/summary')) this.currentBreadcrumb.set('NAV.ATTENDANCE_SUMMARY');
    else if (url.startsWith('/attendance/settings')) this.currentBreadcrumb.set('NAV.ATTENDANCE_SETTINGS');
    else if (url.startsWith('/attendance')) this.currentBreadcrumb.set('NAV.MY_TIMESHEET');
    else if (url.startsWith('/messages')) this.currentBreadcrumb.set('NAV.MESSAGES');
    else if (url.startsWith('/tasks')) this.currentBreadcrumb.set('NAV.TASKS');
    else if (url.startsWith('/leaves')) this.currentBreadcrumb.set('NAV.LEAVES');
    else if (url.startsWith('/ai-assistant')) this.currentBreadcrumb.set('NAV.AI_ASSISTANT');
    else if (url.startsWith('/approvals')) this.currentBreadcrumb.set('NAV.APPROVALS');
    else if (url.startsWith('/my-payslips') || url.startsWith('/payroll/my-payslips')) this.currentBreadcrumb.set('NAV.MY_PAYSLIPS');
    else if (url.startsWith('/payroll')) this.currentBreadcrumb.set('NAV.PAYROLL_PERIODS');
    else if (url.startsWith('/admin/settings') || url.startsWith('/settings')) this.currentBreadcrumb.set('NAV.ADMIN_SETTINGS');
    else if (url.startsWith('/audit-logs')) this.currentBreadcrumb.set('NAV.AUDIT_LOGS');
    else this.currentBreadcrumb.set('NAV.DASHBOARD');
  }

  private formatNotificationTime(iso: string): string {
    const normalized = /[zZ]$|[+-]\d{2}:\d{2}$/.test(iso) ? iso : `${iso}Z`;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const isToday =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (isToday) {
      return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit'
    });
  }

  private fetchNotifications(): void {
    this.approvalService.getNotifications().subscribe({
      next: (res) => {
        if (res.success) {
          this.notifications.set(res.data.map((n) => ({
            id: n.id,
            title: n.title,
            message: n.message,
            time: this.formatNotificationTime(n.createdAt),
            isRead: n.isRead,
            type: n.type === 'ContractAlert' ? 'ContractAlert' : 'Approval',
            actionUrl: n.actionUrl
          })));
        }
      }
    });
  }

  private loadPendingApprovalsCount(): void {
    this.approvalService.getCenter().subscribe();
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
    if (this.mobileNavOpen()) {
      this.mobileNavOpen.set(false);
      return;
    }
    this.sidebarCollapsed.update((v) => !v);
  }

  isNavGroupCollapsed(groupTitle: string): boolean {
    return !!this.collapsedNavGroups()[groupTitle];
  }

  toggleNavGroup(groupTitle: string): void {
    this.collapsedNavGroups.update((curr) => {
      const next = { ...curr, [groupTitle]: !curr[groupTitle] };
      try {
        localStorage.setItem('lark_hrm_collapsed_nav_groups', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  private loadCollapsedNavGroups(): Record<string, boolean> {
    try {
      const raw = localStorage.getItem('lark_hrm_collapsed_nav_groups');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  toggleNotifications(): void {
    this.showProfileMenu.set(false);
    this.showNotifications.update((v) => !v);
  }

  toggleProfileMenu(): void {
    this.showNotifications.set(false);
    this.showProfileMenu.update((v) => !v);
  }

  openNotification(notification: NotificationView): void {
    this.showNotifications.set(false);
    const url = notification.actionUrl || (notification.type === 'Approval' ? '/approvals' : null);
    if (url) this.router.navigateByUrl(url);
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
