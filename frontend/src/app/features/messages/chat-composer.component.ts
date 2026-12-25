import { CommonModule } from '@angular/common';
import { Component, ElementRef, ViewChild, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FileText, Lock, Paperclip, Reply, SendHorizontal, Sparkles, X, LucideAngularModule } from 'lucide-angular';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ToastService } from '../../core/services/toast.service';
import type { MessagesComponent } from './messages.component';
import { normalizeText } from '../../shared/utils/download';

/** Tin nhắn: ô soạn tin. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-chat-composer',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  host: { class: 'contents' },
  template: `
    <!-- Composer Area -->
    @if (!canSendMessage()) {
      <div class="px-4 py-3 border-t border-[#DEE0E3] bg-lark-canvas/70 flex items-center justify-center gap-2 text-[12.5px] text-lark-muted shrink-0">
        <lucide-icon [img]="LockIcon" class="w-4 h-4"></lucide-icon>
        <span>Chỉ Trưởng nhóm và Phó nhóm được phép gửi tin nhắn</span>
      </div>
    } @else {
    <div class="p-3 border-t border-[#DEE0E3] bg-white relative shrink-0">
      <!-- @Mention Popover -->
      @if (showMentionPopover()) {
        <div class="absolute bottom-full left-3 mb-1.5 w-72 bg-white border border-[#DEE0E3] rounded-[8px] shadow-lg overflow-hidden z-30 max-h-60 overflow-y-auto">
          @for (item of mentionCandidates(); track item.key) {
            <button
              type="button"
              (click)="pickMention(item)"
              class="w-full px-3 py-2 text-left hover:bg-[#EBF2FF] flex items-center gap-2 text-[12.5px]"
            >
              @if (item.isBot) {
                <div class="w-6 h-6 rounded-full bg-lark-primary text-white flex items-center justify-center shrink-0">
                  <lucide-icon [img]="SparklesIcon" class="w-3.5 h-3.5"></lucide-icon>
                </div>
                <span class="font-semibold text-lark-primary truncate">{{ item.label }}</span>
                <span class="ml-auto shrink-0 px-1.5 rounded border border-lark-primary/30 text-lark-primary text-[11px] font-semibold">AI Agent</span>
              } @else {
                <div class="w-6 h-6 rounded-full bg-slate-200 text-slate-700 text-[10px] font-semibold flex items-center justify-center shrink-0">
                  {{ host.initials(item.label) }}
                </div>
                <span class="font-medium text-[#1F2329] truncate">{{ item.label }}</span>
              }
            </button>
          }
        </div>
      }

      <!-- Reply / Attachment Preview -->
      @if (host.replyingTo()) {
        <div class="mb-2 px-3 py-1.5 rounded-[6px] bg-lark-canvas border border-[#DEE0E3] flex items-center justify-between gap-2 text-[12px]">
          <div class="min-w-0">
            <span class="text-lark-muted">Đang trả lời </span>
            <strong class="text-[#1F2329]">{{ host.replyingTo()!.senderName }}</strong>:
            <span class="text-lark-subtext truncate">{{ host.replyingTo()!.content }}</span>
          </div>
          <button type="button" (click)="host.replyingTo.set(null)" class="text-lark-muted hover:text-lark-danger">
            <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
          </button>
        </div>
      }

      @if (host.pendingAttachments().length > 0) {
        <div class="mb-2 flex flex-wrap gap-2">
          @for (att of host.pendingAttachments(); track att.url; let idx = $index) {
            <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#EBF2FF] text-lark-primary text-[12px]">
              <lucide-icon [img]="FileIcon" class="w-3.5 h-3.5"></lucide-icon>
              <span class="max-w-[160px] truncate">{{ att.fileName }}</span>
              <button type="button" (click)="removePendingAttachment(idx)" class="hover:text-lark-danger">×</button>
            </div>
          }
        </div>
      }

      <div class="flex items-end gap-2">
        <label
          class="w-9 h-9 rounded-[6px] border border-[#DEE0E3] hover:bg-[#F7F8FA] flex items-center justify-center text-lark-subtext cursor-pointer shrink-0"
          title="Đính kèm ảnh hoặc tệp (tối đa 15MB)"
        >
          <lucide-icon [img]="PaperclipIcon" class="w-4 h-4"></lucide-icon>
          <input type="file" class="hidden" (change)="onFileSelected($event)" />
        </label>

        <button
          type="button"
          (click)="toggleVoiceToText()"
          [ngClass]="isRecordingVoice() ? 'bg-red-50 border-red-400 text-red-600' : 'border-[#DEE0E3] text-lark-subtext hover:bg-[#F7F8FA]'"
          class="w-9 h-9 rounded-[6px] border flex items-center justify-center shrink-0 transition-colors"
          title="Nhập giọng nói"
        >
          🎤
        </button>

        <textarea
          #composerEl
          [(ngModel)]="draftText"
          (input)="onComposerInput()"
          (keydown)="onComposerKeyDown($event)"
          rows="1"
          placeholder="Nhập tin nhắn... (gõ @ để nhắc thành viên hoặc giao việc cho AI Agent)"
          class="flex-1 min-h-[38px] max-h-28 px-3 py-2 rounded-[6px] border border-[#DEE0E3] focus:border-[#3370FF] text-[13.5px] resize-none focus:outline-none"
        ></textarea>

        <button
          type="button"
          (click)="sendMessage()"
          [disabled]="sending() || (!draftText.trim() && host.pendingAttachments().length === 0)"
          class="h-[38px] px-3.5 rounded-[6px] bg-lark-primary hover:bg-lark-hover disabled:opacity-40 text-white text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <lucide-icon [img]="SendIcon" class="w-4 h-4"></lucide-icon>
          Gửi
        </button>
      </div>
    </div>
    }
  `
})
export class ChatComposerComponent {
  @Input({ required: true }) host!: MessagesComponent;

  readonly chatService = inject(ChatSignalRService);
  private readonly toastService = inject(ToastService);
  readonly SparklesIcon = Sparkles;
  readonly PaperclipIcon = Paperclip;
  readonly SendIcon = SendHorizontal;
  readonly FileIcon = FileText;
  readonly XIcon = X;
  readonly LockIcon = Lock;

  @ViewChild('composerEl') composerEl?: ElementRef<HTMLTextAreaElement>;
  readonly sending = signal(false);
  readonly showMentionPopover = signal(false);
  readonly mentionQuery = signal('');
  readonly mentionedUserIds = signal<number[]>([]);
  draftText = '';
  private typingTimer?: ReturnType<typeof setTimeout>;
  readonly canSendMessage = computed(() => {
    const r = this.host.activeRoom();
    if (!r) return false;
    if (r.roomType === 'Direct') return true;
    return !r.onlyAdminCanSend || r.myRole === 'Owner' || r.myRole === 'Admin';
  });

  readonly mentionCandidates = computed(() => {
    const room = this.host.activeRoom();
    if (!room) return [];
    const q = normalizeText(this.mentionQuery());
    const botName = this.host.botName();
    const items: { key: string; label: string; userId?: number; isBot?: boolean }[] = [];

    if (room.roomType !== 'Direct' && (!q || normalizeText(`${botName} bot ai agent`).includes(q))) {
      items.push({ key: 'bot', label: botName, isBot: true });
    }
    const meId = this.host.currentUserId();
    for (const mb of room.members) {
      if (mb.userId === meId) continue;
      if (!q || normalizeText(mb.fullName).includes(q)) {
        items.push({ key: `u_${mb.userId}`, label: mb.fullName, userId: mb.userId });
      }
    }
    return items;
  });

  onComposerInput(): void {
    const match = this.draftText.match(/@([^\s@]*)$/);
    if (match) {
      this.mentionQuery.set(match[1]);
      this.showMentionPopover.set(this.mentionCandidates().length > 0);
    } else {
      this.showMentionPopover.set(false);
    }

    const rid = this.host.selectedRoomId();
    if (!rid) return;
    this.chatService.sendTyping(rid, true);
    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.typingTimer = setTimeout(() => {
      this.chatService.sendTyping(rid, false);
    }, 1500);
  }

  onComposerKeyDown(ev: KeyboardEvent): void {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (this.showMentionPopover()) {
        const first = this.mentionCandidates()[0];
        if (first) {
          this.pickMention(first);
          return;
        }
      }
      this.sendMessage();
    } else if (ev.key === 'Escape') {
      this.showMentionPopover.set(false);
    }
  }

  pickMention(item: { label: string; userId?: number; isBot?: boolean }): void {
    this.draftText = this.draftText.replace(/@([^\s@]*)$/, `@${item.label} `);
    if (item.userId && !this.mentionedUserIds().includes(item.userId)) {
      this.mentionedUserIds.update((list) => [...list, item.userId!]);
    }
    this.showMentionPopover.set(false);
    this.composerEl?.nativeElement?.focus();
  }

  onFileSelected(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      this.toastService.show('Tệp quá lớn', 'Kích thước tệp tối đa là 15MB.', 'warning');
      return;
    }

    this.chatService.uploadAttachment(file).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.host.pendingAttachments.update((list) => [...list, res.data]);
        }
      },
      error: (err) => this.toastService.show('Lỗi tải tệp', err?.error?.message || 'Không thể tải tệp lên.', 'danger')
    });
  }

  removePendingAttachment(idx: number): void {
    this.host.pendingAttachments.update((list) => list.filter((_, i) => i !== idx));
  }

  async sendMessage(): Promise<void> {
    const rid = this.host.selectedRoomId();
    const content = this.draftText.trim();
    const atts = this.host.pendingAttachments();
    if (!rid || this.sending() || (!content && atts.length === 0)) return;

    this.sending.set(true);
    const attachmentsJson = atts.length > 0 ? JSON.stringify(atts) : null;
    const mentions = this.mentionedUserIds().length > 0 ? this.mentionedUserIds() : null;
    const replyId = this.host.replyingTo()?.id ?? null;

    this.draftText = '';
    this.host.pendingAttachments.set([]);
    this.host.replyingTo.set(null);
    this.mentionedUserIds.set([]);
    this.showMentionPopover.set(false);
    this.chatService.sendTyping(rid, false);

    try {
      await this.chatService.sendMessageHub(rid, content, attachmentsJson, mentions, replyId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể gửi tin nhắn.';
      this.toastService.show('Lỗi gửi tin', msg, 'danger');
    } finally {
      this.sending.set(false);
    }
  }
  readonly isRecordingVoice = signal(false);
  private speechRecognition: any = null;

  toggleVoiceToText(): void {
    const w = window as any;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      this.toastService.show('Voice-to-Text', 'Trình duyệt không hỗ trợ nhập giọng nói.', 'warning');
      return;
    }
    if (this.isRecordingVoice() && this.speechRecognition) {
      this.speechRecognition.stop();
      this.isRecordingVoice.set(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = document.documentElement.lang === 'en' ? 'en-US' : 'vi-VN';
    rec.interimResults = false;
    rec.onresult = (ev: any) => {
      const text = ev?.results?.[0]?.[0]?.transcript || '';
      if (text) this.draftText = this.draftText ? `${this.draftText} ${text}` : text;
    };
    rec.onend = () => this.isRecordingVoice.set(false);
    rec.onerror = () => this.isRecordingVoice.set(false);
    this.speechRecognition = rec;
    this.isRecordingVoice.set(true);
    rec.start();
  }
}
