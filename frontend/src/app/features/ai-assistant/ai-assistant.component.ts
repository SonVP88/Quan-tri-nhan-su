import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { MessageSquare, Plus, Sparkles, Trash2, LucideAngularModule } from 'lucide-angular';
import { AiAgentService, AiConversationItem } from '../../core/services/ai-agent.service';
import { LarkButtonComponent } from '../../shared/lark-ui';
import { AiChatWorkspaceComponent } from './ai-chat-workspace.component';

@Component({
  selector: 'app-ai-assistant',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, LarkButtonComponent, AiChatWorkspaceComponent],
  template: `
    <div class="h-[calc(100vh-104px)] bg-white border border-lark-border rounded-[8px] overflow-hidden grid grid-cols-1 md:grid-cols-[260px_1fr]">
      <!-- Left Column: Conversation History (260px) -->
      <aside class="border-r border-lark-border bg-lark-canvas/30 flex flex-col min-h-0">
        <div class="p-3.5 border-b border-lark-border">
          <lark-button variant="primary" class="w-full" (click)="startNewChat()">
            <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            Đoạn chat mới
          </lark-button>
        </div>

        <div class="flex-1 overflow-y-auto p-2 space-y-1">
          @if (conversations().length === 0) {
            <div class="p-4 text-center text-[12px] text-lark-muted">Chưa có lịch sử hội thoại.</div>
          } @else {
            @for (c of conversations(); track c.id) {
              <div
                (click)="activeConversationId.set(c.id)"
                class="group px-3 py-2 rounded-[6px] cursor-pointer flex items-center justify-between gap-2 text-[13px] transition-colors"
                [ngClass]="activeConversationId() === c.id ? 'bg-[#EBF2FF] text-lark-primary font-medium' : 'hover:bg-lark-rowHover text-lark-text'"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <lucide-icon [img]="ChatIcon" class="w-3.5 h-3.5 shrink-0"></lucide-icon>
                  <span class="truncate">{{ c.title }}</span>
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
        </div>
      </aside>

      <!-- Right Column: Centered Chat Workspace (max 820px) -->
      <main class="flex flex-col min-h-0 bg-white items-center">
        <div class="w-full max-w-[820px] h-full flex flex-col min-h-0">
          <div class="px-5 py-3 border-b border-lark-border flex items-center gap-2 shrink-0">
            <lucide-icon [img]="SparklesIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
            <h1 class="text-[14px] font-semibold text-lark-text">HRM AI Assistant</h1>
          </div>
          <div class="flex-1 min-h-0">
            <app-ai-chat-workspace
              [conversationId]="activeConversationId()"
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

  readonly PlusIcon = Plus;
  readonly ChatIcon = MessageSquare;
  readonly TrashIcon = Trash2;
  readonly SparklesIcon = Sparkles;

  readonly conversations = signal<AiConversationItem[]>([]);
  readonly activeConversationId = signal<number | null>(null);

  ngOnInit(): void {
    this.loadConversations();
  }

  loadConversations(): void {
    this.aiService.getConversations().subscribe((r) => {
      if (r.success) {
        this.conversations.set(r.data);
        if (!this.activeConversationId() && r.data.length > 0) {
          this.activeConversationId.set(r.data[0].id);
        }
      }
    });
  }

  startNewChat(): void {
    this.activeConversationId.set(null);
  }

  onConversationCreated(newId: number): void {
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

