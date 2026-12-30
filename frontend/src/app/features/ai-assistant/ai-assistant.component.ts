import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { History, MessageSquare, Plus, Search, Sparkles, Trash2, Users, LucideAngularModule } from 'lucide-angular';
import { AiAdminConversationItem, AiAgentService, AiConversationItem } from '../../core/services/ai-agent.service';
import { AuthService } from '../../core/services/auth.service';
import { LarkButtonComponent } from '../../shared/lark-ui';
import { AiChatWorkspaceComponent } from './ai-chat-workspace.component';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';

@Component({
  selector: 'app-ai-assistant',
  standalone: true,
  imports: [StatusTranslatePipe, CommonModule, FormsModule, LucideAngularModule, LarkButtonComponent, AiChatWorkspaceComponent],
  template: `
    <div class="h-[calc(100dvh-80px-var(--bottom-nav))] sm:h-[calc(100dvh-104px-var(--bottom-nav))] bg-lark-surface border border-lark-border rounded-[10px] overflow-hidden grid grid-cols-1 md:grid-cols-[260px_1fr]">
      <!-- Left Column: Conversation History -->
      <aside class="md:border-r border-lark-border bg-lark-canvas/40 flex-col min-h-0" [ngClass]="mobileHistory() ? 'flex' : 'hidden md:flex'">
        <div class="p-3 border-b border-lark-border space-y-2.5 shrink-0">
          <lark-button variant="primary" [fullWidth]="true" (click)="startNewChat()">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Cuộc trò chuyện mới
          </lark-button>

          @if (canViewAllHistory()) {
            <div class="grid grid-cols-2 gap-1 bg-lark-canvas p-0.5 rounded-[6px] border border-lark-border text-[12px]">
              <button
                type="button"
                (click)="switchHistoryTab('mine')"
                [class]="historyTab() === 'mine' ? 'bg-lark-surface text-lark-primary font-medium shadow-xs' : 'text-lark-subtext hover:text-lark-text'"
                class="h-[28px] rounded-[5px] transition-colors"
              >
                Của tôi
              </button>
              <button
                type="button"
                (click)="switchHistoryTab('all')"
                [class]="historyTab() === 'all' ? 'bg-lark-surface text-lark-primary font-medium shadow-xs' : 'text-lark-subtext hover:text-lark-text'"
                class="h-[28px] rounded-[5px] transition-colors flex items-center justify-center gap-1"
              >
                <lucide-icon [img]="UsersIcon" class="w-3.5 h-3.5"></lucide-icon>
                Theo vai trò
              </button>
            </div>
          }
        </div>

        <!-- Filter for Admin "Theo vai trò" tab -->
        @if (historyTab() === 'all' && canViewAllHistory()) {
          <div class="p-2.5 border-b border-lark-border bg-lark-surface/60 space-y-2 shrink-0">
            <select
              [(ngModel)]="roleFilter"
              (ngModelChange)="loadAdminConversations()"
              class="w-full h-[30px] px-2 rounded-[6px] border border-lark-border bg-lark-surface text-[12px] text-lark-text"
            >
              <option value="">Tất cả vai trò</option>
              <option value="SuperAdmin">Quản trị viên cao nhất</option>
              <option value="HR">Nhân sự</option>
              <option value="CB">Lương &amp; Phúc lợi</option>
              <option value="Manager">Quản lý</option>
              <option value="Employee">Nhân viên</option>
            </select>
            <div class="lark-search-box flex items-center gap-1.5 h-[30px] px-2 rounded-[6px] border border-lark-border bg-lark-surface focus-within:border-lark-primary transition-colors">
              <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted shrink-0"></lucide-icon>
              <input
                type="text"
                [(ngModel)]="searchQuery"
                (keyup.enter)="loadAdminConversations()"
                placeholder="Tìm tên, email, tiêu đề..."
                class="lark-search-input flex-1 min-w-0 !h-full !border-0 !bg-transparent !p-0 text-[12px] text-lark-text placeholder:text-lark-muted focus:outline-none"
              />
            </div>
          </div>
        }

        <div class="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-3">
          @if (historyTab() === 'mine') {
            @if (conversations().length === 0) {
              <div class="p-4 text-center text-[12px] text-lark-muted">Chưa có lịch sử hội thoại.</div>
            } @else {
              @for (group of groupedConversations(); track group.label) {
                <div class="space-y-0.5">
                  <div class="px-2.5 py-1 text-[12px] font-semibold uppercase tracking-wider text-lark-muted">
                    {{ group.label }}
                  </div>
                  @for (c of group.items; track c.id) {
                    <div
                      (click)="selectMyConversation(c.id)"
                      class="group px-2.5 py-2 rounded-[7px] cursor-pointer flex items-center justify-between gap-2 text-[13px] transition-colors"
                      [ngClass]="activeConversationId() === c.id ? 'bg-lark-light text-lark-primary font-medium' : 'hover:bg-lark-rowHover text-lark-text'"
                    >
                      <div class="flex items-center gap-2 min-w-0">
                        <lucide-icon [img]="ChatIcon" class="w-3.5 h-3.5 shrink-0 opacity-75"></lucide-icon>
                        <div class="min-w-0">
                          <div class="truncate leading-snug">{{ c.title }}</div>
                          <div class="text-[12px] text-lark-muted font-normal">{{ formatConvTime(c.updatedAt) }}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        (click)="deleteConv(c.id, $event)"
                        class="opacity-0 group-hover:opacity-100 p-1 rounded text-lark-muted hover:text-lark-danger hover:bg-lark-dangerBg/60 shrink-0 transition-opacity"
                        title="Xóa cuộc trò chuyện"
                      >
                        <lucide-icon [img]="TrashIcon" class="w-3.5 h-3.5"></lucide-icon>
                      </button>
                    </div>
                  }
                </div>
              }
            }
          } @else {
            @if (adminConversations().length === 0) {
              <div class="p-4 text-center text-[12px] text-lark-muted">Không tìm thấy lịch sử trò chuyện nào.</div>
            } @else {
              <div class="space-y-1">
                @for (c of adminConversations(); track c.id) {
                  <div
                    (click)="selectAdminConversation(c)"
                    class="px-2.5 py-2 rounded-[7px] cursor-pointer space-y-1 transition-colors border border-transparent"
                    [ngClass]="activeConversationId() === c.id ? 'bg-lark-light border-lark-primary/20' : 'hover:bg-lark-rowHover'"
                  >
                    <div class="flex items-center justify-between gap-1.5">
                      <span class="text-[13px] font-medium text-lark-text truncate">{{ c.title }}</span>
                      <span class="px-1.5 py-0.5 rounded bg-lark-canvas border border-lark-border text-[12px] font-semibold text-lark-primary shrink-0">
                        {{ c.roleCode | statusTranslate: 'ROLE' }}
                      </span>
                    </div>
                    <div class="flex items-center justify-between text-[12px] text-lark-muted">
                      <span class="truncate">{{ c.fullName }}</span>
                      <span class="shrink-0">{{ c.messageCount }} tin · {{ formatConvTime(c.updatedAt) }}</span>
                    </div>
                  </div>
                }
              </div>
            }
          }
        </div>
      </aside>

      <!-- Right Column: Full-bleed Header + Scrollbar, Centered Content Inside -->
      <main class="flex-col min-h-0 min-w-0 bg-lark-surface" [ngClass]="mobileHistory() ? 'hidden md:flex' : 'flex'">
        <div class="px-3 sm:px-5 py-2 sm:py-3 border-b border-lark-border flex items-center justify-between gap-3 shrink-0">
          <div class="flex items-center gap-2.5 min-w-0">
            <button type="button" (click)="mobileHistory.set(true)" aria-label="Xem lịch sử trò chuyện" class="md:hidden w-9 h-9 rounded-[6px] flex items-center justify-center text-lark-subtext shrink-0">
              <lucide-icon [img]="HistoryIcon" class="w-[18px] h-[18px]"></lucide-icon>
            </button>
            <div class="w-7 h-7 rounded-[7px] bg-lark-light text-lark-primary hidden sm:flex items-center justify-center shrink-0">
              <lucide-icon [img]="SparklesIcon" class="w-4 h-4"></lucide-icon>
            </div>
            <h1 class="text-[14px] font-semibold text-lark-text truncate max-[420px]:hidden">Trợ lý AI nhân sự</h1>
            @if (quota(); as q) {
              <span class="px-2 py-0.5 rounded-full bg-lark-light text-lark-primary text-[12px] font-medium shrink-0">
                <span class="hidden sm:inline">Còn </span>{{ q.remainingToday }}/{{ q.dailyLimit }} lượt<span class="hidden sm:inline"> hôm nay</span>
              </span>
            }
          </div>
          <div class="flex items-center gap-2 shrink-0">
            @if (viewingOtherUser()) {
              <span class="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[12px] text-amber-800 font-medium">
                Đang xem: {{ viewingOtherUser()!.fullName }} ({{ viewingOtherUser()!.roleCode | statusTranslate: 'ROLE' }})
              </span>
            }
            <button
              type="button"
              (click)="toggleKnowledgePanel()"
              class="h-[30px] px-3 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[12px] font-medium text-lark-subtext hover:text-lark-text transition-colors"
            >
              Kho tri thức<span class="hidden sm:inline"> &amp; Bộ nhớ</span>
            </button>
          </div>
        </div>

        @if (showKnowledgePanel()) {
          <div class="px-5 py-3 border-b border-lark-border bg-lark-canvas/50 shrink-0">
            <div class="max-w-[820px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
              <div class="space-y-1.5">
                <div class="font-semibold text-lark-text">Kho tri thức theo quyền ({{ knowledgeDocs().length }})</div>
                <div class="max-h-24 overflow-y-auto custom-scrollbar space-y-1">
                  @for (d of knowledgeDocs(); track d.id) {
                    <div class="px-2.5 py-1 rounded bg-lark-surface border border-lark-border truncate">
                      <strong>{{ d.title }}</strong> · <span class="text-lark-muted">{{ d.category | statusTranslate: 'KNOWLEDGE' }}</span>
                    </div>
                  }
                </div>
              </div>
              <div class="space-y-1.5">
                <div class="font-semibold text-lark-text">Bộ nhớ AI cá nhân</div>
                <div class="flex gap-1.5">
                  <input type="text" [(ngModel)]="memKey" placeholder="Khóa (VD: phong_ban)" class="w-28 h-[28px] px-2 border border-lark-border rounded bg-lark-surface text-[12px]" />
                  <input type="text" [(ngModel)]="memVal" placeholder="Giá trị ghi nhớ..." class="flex-1 h-[28px] px-2 border border-lark-border rounded bg-lark-surface text-[12px]" />
                  <button type="button" (click)="saveMemory()" class="px-3 h-[28px] rounded bg-lark-primary hover:bg-lark-hover text-white font-medium">Lưu</button>
                </div>
              </div>
            </div>
          </div>
        }

        <div class="flex-1 min-h-0">
          <app-ai-chat-workspace
            [conversationId]="activeConversationId()"
            [readOnly]="!!viewingOtherUser()"
            [centered]="true"
            (conversationCreated)="onConversationCreated($event)"
          ></app-ai-chat-workspace>
        </div>
      </main>
    </div>
  `
})
export class AiAssistantComponent implements OnInit {
  private readonly aiService = inject(AiAgentService);
  private readonly authService = inject(AuthService);

  /** Điện thoại chỉ đủ chỗ cho một bên: danh sách trò chuyện hoặc nội dung. */
  readonly mobileHistory = signal(false);
  readonly HistoryIcon = History;
  readonly PlusIcon = Plus;
  readonly ChatIcon = MessageSquare;
  readonly TrashIcon = Trash2;
  readonly SparklesIcon = Sparkles;
  readonly UsersIcon = Users;
  readonly SearchIcon = Search;

  readonly historyTab = signal<'mine' | 'all'>('mine');
  readonly conversations = signal<AiConversationItem[]>([]);
  readonly adminConversations = signal<AiAdminConversationItem[]>([]);
  readonly activeConversationId = signal<number | null>(null);
  readonly viewingOtherUser = signal<AiAdminConversationItem | null>(null);
  readonly quota = signal<{ dailyLimit: number; usedToday: number; remainingToday: number } | null>(null);
  readonly showKnowledgePanel = signal(false);
  readonly knowledgeDocs = signal<any[]>([]);
  memKey = '';
  memVal = '';

  roleFilter = '';
  searchQuery = '';

  readonly canViewAllHistory = computed(() => this.authService.hasPermission('employees.manage'));

  readonly groupedConversations = computed(() => {
    const items = this.conversations();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400000;
    const startOfWeek = startOfToday - 6 * 86400000;

    const groups: { label: string; items: AiConversationItem[] }[] = [
      { label: 'Hôm nay', items: [] },
      { label: 'Hôm qua', items: [] },
      { label: '7 ngày qua', items: [] },
      { label: 'Trước đó', items: [] }
    ];

    for (const c of items) {
      const iso = c.updatedAt || '';
      const normalized = /[zZ]$|[+-]\d{2}:\d{2}$/.test(iso) ? iso : `${iso}Z`;
      const ts = new Date(normalized).getTime();
      if (ts >= startOfToday) groups[0].items.push(c);
      else if (ts >= startOfYesterday) groups[1].items.push(c);
      else if (ts >= startOfWeek) groups[2].items.push(c);
      else groups[3].items.push(c);
    }

    return groups.filter((g) => g.items.length > 0);
  });

  ngOnInit(): void {
    this.loadConversations();
    this.aiService.getQuota().subscribe({
      next: (res) => { if (res.success && res.data) this.quota.set(res.data); }
    });
  }

  toggleKnowledgePanel(): void {
    const next = !this.showKnowledgePanel();
    this.showKnowledgePanel.set(next);
    if (next) {
      this.aiService.getKnowledge().subscribe({
        next: (res) => { if (res.success && res.data) this.knowledgeDocs.set(res.data); }
      });
    }
  }

  saveMemory(): void {
    if (!this.memKey.trim() || !this.memVal.trim()) return;
    this.aiService.upsertMemory(this.memKey.trim(), this.memVal.trim()).subscribe({
      next: () => {
        this.memKey = '';
        this.memVal = '';
      }
    });
  }

  loadConversations(): void {
    this.aiService.getConversations().subscribe((r) => {
      if (r.success) {
        this.conversations.set(r.data);
        if (!this.activeConversationId() && r.data.length > 0 && this.historyTab() === 'mine') {
          this.activeConversationId.set(r.data[0].id);
        }
      }
    });
  }

  switchHistoryTab(tab: 'mine' | 'all'): void {
    this.historyTab.set(tab);
    if (tab === 'all') {
      this.loadAdminConversations();
    } else {
      this.viewingOtherUser.set(null);
      this.loadConversations();
    }
  }

  loadAdminConversations(): void {
    this.aiService
      .getAdminConversations({ roleCode: this.roleFilter, q: this.searchQuery })
      .subscribe((r) => {
        if (r.success) {
          this.adminConversations.set(r.data);
        }
      });
  }

  selectMyConversation(id: number): void {
    this.mobileHistory.set(false);
    this.viewingOtherUser.set(null);
    this.activeConversationId.set(id);
  }

  selectAdminConversation(c: AiAdminConversationItem): void {
    const meId = this.authService.currentUser()?.userId;
    this.viewingOtherUser.set(c.userId !== meId ? c : null);
    this.activeConversationId.set(c.id);
    this.mobileHistory.set(false);
  }

  startNewChat(): void {
    this.mobileHistory.set(false);
    this.historyTab.set('mine');
    this.viewingOtherUser.set(null);
    this.activeConversationId.set(null);
  }

  onConversationCreated(newId: number): void {
    this.viewingOtherUser.set(null);
    this.activeConversationId.set(newId);
    this.loadConversations();
  }

  deleteConv(id: number, event: Event): void {
    event.stopPropagation();
    this.aiService.deleteConversation(id).subscribe((r) => {
      if (r.success) {
        this.conversations.update((list) => list.filter((c) => c.id !== id));
        if (this.activeConversationId() === id) {
          this.activeConversationId.set(null);
        }
      }
    });
  }

  formatConvTime(iso?: string | null): string {
    if (!iso) return '';
    const normalized = /[zZ]$|[+-]\d{2}:\d{2}$/.test(iso) ? iso : `${iso}Z`;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
}
