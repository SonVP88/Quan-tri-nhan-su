import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageSquare, Plus, Search, Sparkles, Trash2, Users, LucideAngularModule } from 'lucide-angular';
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
    <div class="h-[calc(100vh-104px)] bg-white border border-lark-border rounded-[8px] overflow-hidden grid grid-cols-1 md:grid-cols-[290px_1fr]">
      <!-- Left Column: Conversation History -->
      <aside class="border-r border-lark-border bg-lark-canvas/30 flex flex-col min-h-0">
        <div class="p-3.5 border-b border-lark-border space-y-2.5">
          <lark-button variant="primary" class="w-full" (click)="startNewChat()">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Cuộc trò chuyện mới
          </lark-button>

          @if (canViewAllHistory()) {
            <div class="grid grid-cols-2 gap-1 bg-lark-canvas p-0.5 rounded-[6px] border border-lark-border text-[12px]">
              <button
                type="button"
                (click)="switchHistoryTab('mine')"
                [class]="historyTab() === 'mine' ? 'bg-white text-lark-primary font-medium shadow-xs' : 'text-lark-subtext'"
                class="h-[28px] rounded-[5px] transition-colors"
              >
                Của tôi
              </button>
              <button
                type="button"
                (click)="switchHistoryTab('all')"
                [class]="historyTab() === 'all' ? 'bg-white text-lark-primary font-medium shadow-xs' : 'text-lark-subtext'"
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
          <div class="p-2.5 border-b border-lark-border bg-white space-y-2">
            <select
              [(ngModel)]="roleFilter"
              (ngModelChange)="loadAdminConversations()"
              class="w-full h-[30px] px-2 rounded-[5px] border border-lark-border bg-white text-[12px] text-lark-text"
            >
              <option value="">Tất cả vai trò</option>
              <option value="SuperAdmin">Quản trị viên cao nhất</option>
              <option value="HR">Nhân sự</option>
              <option value="CB">Lương &amp; Phúc lợi</option>
              <option value="Manager">Quản lý</option>
              <option value="Employee">Nhân viên</option>
            </select>
            <div class="relative">
              <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted absolute left-2 top-1/2 -translate-y-1/2"></lucide-icon>
              <input
                type="text"
                [(ngModel)]="searchQuery"
                (keyup.enter)="loadAdminConversations()"
                placeholder="Tìm tên, email, tiêu đề..."
                class="w-full h-[30px] pl-7 pr-2 rounded-[5px] border border-lark-border text-[12px]"
              />
            </div>
          </div>
        }

        <div class="flex-1 overflow-y-auto p-2 space-y-1">
          @if (historyTab() === 'mine') {
            @if (conversations().length === 0) {
              <div class="p-4 text-center text-[12px] text-lark-muted">Chưa có lịch sử hội thoại.</div>
            } @else {
              @for (c of conversations(); track c.id) {
                <div
                  (click)="selectMyConversation(c.id)"
                  class="group px-3 py-2 rounded-[6px] cursor-pointer flex items-center justify-between gap-2 text-[13px] transition-colors"
                  [ngClass]="activeConversationId() === c.id ? 'bg-[#EBF2FF] text-lark-primary font-medium' : 'hover:bg-lark-rowHover text-lark-text'"
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <lucide-icon [img]="ChatIcon" class="w-3.5 h-3.5 shrink-0"></lucide-icon>
                    <div class="min-w-0">
                      <div class="truncate">{{ c.title }}</div>
                      <div class="text-[10.5px] text-lark-muted font-normal">{{ c.updatedAt | date:'dd/MM HH:mm' }}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    (click)="deleteConv(c.id, $event)"
                    class="opacity-0 group-hover:opacity-100 p-1 text-lark-muted hover:text-lark-danger shrink-0"
                    title="Xóa"
                  >
                    <lucide-icon [img]="TrashIcon" class="w-3.5 h-3.5"></lucide-icon>
                  </button>
                </div>
              }
            }
          } @else {
            @if (adminConversations().length === 0) {
              <div class="p-4 text-center text-[12px] text-lark-muted">Không tìm thấy lịch sử trò chuyện nào.</div>
            } @else {
              @for (c of adminConversations(); track c.id) {
                <div
                  (click)="selectAdminConversation(c)"
                  class="px-3 py-2 rounded-[6px] cursor-pointer space-y-1 transition-colors border border-transparent"
                  [ngClass]="activeConversationId() === c.id ? 'bg-[#EBF2FF] border-lark-primary/20' : 'hover:bg-lark-rowHover'"
                >
                  <div class="flex items-center justify-between gap-1.5">
                    <span class="text-[12.5px] font-medium text-lark-text truncate">{{ c.title }}</span>
                    <span class="px-1.5 py-0.5 rounded bg-lark-canvas border border-lark-border text-[10px] font-semibold text-lark-primary shrink-0">
                      {{ c.roleCode | statusTranslate: 'ROLE' }}
                    </span>
                  </div>
                  <div class="flex items-center justify-between text-[11px] text-lark-muted">
                    <span class="truncate">{{ c.fullName }}</span>
                    <span class="shrink-0">{{ c.messageCount }} tin · {{ c.updatedAt | date:'dd/MM HH:mm' }}</span>
                  </div>
                </div>
              }
            }
          }
        </div>
      </aside>

      <!-- Right Column: Centered Chat Workspace -->
      <main class="flex flex-col min-h-0 bg-white items-center">
        <div class="w-full max-w-[820px] h-full flex flex-col min-h-0">
          <div class="px-5 py-3 border-b border-lark-border flex items-center justify-between gap-2 shrink-0">
            <div class="flex items-center gap-2">
              <lucide-icon [img]="SparklesIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
              <h1 class="text-[14px] font-semibold text-lark-text">Trợ lý AI nhân sự</h1>
              @if (quota(); as q) {
                <span class="px-2 py-0.5 rounded-full bg-lark-light text-lark-primary text-[11px] font-medium">
                  Còn {{ q.remainingToday }}/{{ q.dailyLimit }} lượt hôm nay
                </span>
              }
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                (click)="toggleKnowledgePanel()"
                class="h-[28px] px-2.5 rounded-[6px] border border-lark-border hover:bg-lark-rowHover text-[12px] text-lark-subtext"
              >
                Kho tri thức &amp; Bộ nhớ
              </button>
              @if (viewingOtherUser()) {
                <span class="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11.5px] text-amber-800 font-medium">
                  Đang xem lịch sử: {{ viewingOtherUser()!.fullName }} ({{ viewingOtherUser()!.roleCode | statusTranslate: 'ROLE' }})
                </span>
              }
            </div>
          </div>
          @if (showKnowledgePanel()) {
            <div class="px-4 py-3 border-b border-lark-border bg-[#F8F9FB] grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px] shrink-0">
              <div class="space-y-1.5">
                <div class="font-semibold text-lark-text">Kho tri thức theo quyền ({{ knowledgeDocs().length }})</div>
                <div class="max-h-24 overflow-y-auto space-y-1">
                  @for (d of knowledgeDocs(); track d.id) {
                    <div class="px-2 py-1 rounded bg-white border border-lark-border truncate">
                      <strong>{{ d.title }}</strong> · <span class="text-lark-muted">{{ d.category | statusTranslate: 'KNOWLEDGE' }}</span>
                    </div>
                  }
                </div>
              </div>
              <div class="space-y-1.5">
                <div class="font-semibold text-lark-text">Bộ nhớ AI cá nhân</div>
                <div class="flex gap-1.5">
                  <input type="text" [(ngModel)]="memKey" placeholder="Khóa (VD: phong_ban)" class="w-28 h-[26px] px-2 border border-lark-border rounded bg-white" />
                  <input type="text" [(ngModel)]="memVal" placeholder="Giá trị ghi nhớ..." class="flex-1 h-[26px] px-2 border border-lark-border rounded bg-white" />
                  <button type="button" (click)="saveMemory()" class="px-2.5 h-[26px] rounded bg-lark-primary text-white">Lưu</button>
                </div>
              </div>
            </div>
          }
          <div class="flex-1 min-h-0">
            <app-ai-chat-workspace
              [conversationId]="activeConversationId()"
              [readOnly]="!!viewingOtherUser()"
              (conversationCreated)="onConversationCreated($event)"
            ></app-ai-chat-workspace>
          </div>
        </div>
      </main>
    </div>
  `
})
export class AiAssistantComponent implements OnInit {
  private readonly aiService = inject(AiAgentService);
  private readonly authService = inject(AuthService);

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
    this.viewingOtherUser.set(null);
    this.activeConversationId.set(id);
  }

  selectAdminConversation(c: AiAdminConversationItem): void {
    const meId = this.authService.currentUser()?.userId;
    this.viewingOtherUser.set(c.userId !== meId ? c : null);
    this.activeConversationId.set(c.id);
  }

  startNewChat(): void {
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
}
