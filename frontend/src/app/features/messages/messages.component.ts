import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Download,
  FileText,
  Info,
  MessageSquare,
  Pin,
  Reply,
  RotateCcw,
  Search,
  Sparkles,
  X,
  LucideAngularModule
} from 'lucide-angular';
import { ChatAttachment, ChatMember, ChatMessage, ChatRoom } from '../../core/models/chat.model';
import { ChatTaskPriority } from '../../core/models/chat-task.model';
import { AuthService } from '../../core/services/auth.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ChatTaskService } from '../../core/services/chat-task.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkAvatarComponent, LarkBadgeComponent, LarkButtonComponent } from '../../shared/lark-ui';
import { ChatRoomListComponent } from './chat-room-list.component';
import { ChatComposerComponent } from './chat-composer.component';
import { ChatRoomInfoComponent } from './chat-room-info.component';
import { ChatPeopleDialogsComponent } from './chat-people-dialogs.component';
import { ChatTaskDrawerComponent } from './chat-task-drawer.component';
import { ParsedActionCard } from './messages.shared';
import { AdminSettingsService } from '../../core/services/admin-settings.service';

@Component({
  selector: 'app-messages',
  standalone: true,
  imports: [
    LarkAvatarComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkBadgeComponent,
    LarkButtonComponent,
    ChatRoomListComponent,
    ChatComposerComponent,
    ChatRoomInfoComponent,
    ChatPeopleDialogsComponent,
    ChatTaskDrawerComponent
  ],
  template: `
    <div class="h-[calc(100dvh-80px-var(--bottom-nav))] sm:h-[calc(100dvh-96px-var(--bottom-nav))] bg-white border border-[#DEE0E3] rounded-[8px] overflow-hidden flex min-h-0">
      <!-- ================================================================= -->
      <app-chat-room-list [host]="this" />
      <!-- ================================================================= -->
      <!-- CENTER COLUMN: CHAT WORKSPACE                                     -->
      <!-- ================================================================= -->
      <main class="flex-1 flex-col min-w-0 min-h-0 bg-white" [ngClass]="mobileChatOpen() ? 'flex' : 'hidden md:flex'">
        @if (!activeRoom()) {
          <div class="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-3">
            <div class="w-14 h-14 rounded-2xl bg-[#EBF2FF] text-lark-primary flex items-center justify-center">
              <lucide-icon [img]="ChatIcon" class="w-7 h-7"></lucide-icon>
            </div>
            <h2 class="text-[16px] font-semibold text-[#1F2329]">Tin nhắn nội bộ</h2>
            <p class="text-[13px] text-lark-subtext max-w-sm">
              Chọn một cuộc trò chuyện bên trái hoặc gõ <code class="px-1.5 py-0.5 rounded bg-lark-canvas text-lark-primary">&#64;{{ botName() }}</code> trong nhóm phòng ban để giao việc cho AI Agent.
            </p>
          </div>
        } @else {
          <!-- Chat Header (56px) -->
          <header class="h-[56px] px-4 border-b border-[#DEE0E3] flex items-center justify-between gap-3 shrink-0">
            <div class="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                (click)="mobileChatOpen.set(false)"
                class="md:hidden w-9 h-9 -ml-2 rounded-[6px] flex items-center justify-center text-lark-subtext hover:bg-lark-rowHover shrink-0"
                aria-label="Quay lại danh sách hội thoại"
              >
                <lucide-icon [img]="BackIcon" class="w-4 h-4"></lucide-icon>
              </button>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h2 class="text-[16px] font-semibold text-[#1F2329] truncate" [title]="activeRoom()!.name">{{ activeRoom()!.name }}</h2>
                </div>
                <div class="text-[12px] text-lark-subtext flex items-center gap-1.5">
                  @if (activeRoom()!.roomType === 'Direct') {
                    <span class="w-2 h-2 rounded-full" [ngClass]="activeRoom()!.isOnline ? 'bg-emerald-500' : 'bg-slate-300'"></span>
                    <span>{{ activeRoom()!.isOnline ? 'Đang hoạt động' : 'Ngoại tuyến' }}</span>
                  } @else {
                    <span class="whitespace-nowrap">{{ activeRoom()!.roomType === 'Department' ? 'Phòng ban · ' : '' }}{{ activeRoom()!.memberCount }} thành viên</span>
                  }
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <div class="hidden sm:flex items-center gap-1 bg-lark-canvas border border-[#DEE0E3] rounded-[6px] px-2 h-[30px]">
                <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted"></lucide-icon>
                <input
                  type="text"
                  [(ngModel)]="msgSearchQuery"
                  (keyup.enter)="searchInRoom()"
                  placeholder="Tìm tin nhắn"
                  class="w-28 2xl:w-40 bg-transparent text-[12px] focus:outline-none"
                />
                @if (msgSearchResults().length > 0) {
                  <button type="button" (click)="msgSearchResults.set([]); msgSearchQuery = ''" class="text-[12px] text-lark-muted hover:text-lark-danger">×</button>
                }
              </div>

              <button
                type="button"
                (click)="summarizeActiveRoom()"
                [disabled]="summarizing()"
                class="h-[30px] px-2.5 rounded-[6px] bg-[#EBF2FF] hover:bg-lark-primary text-lark-primary hover:text-white text-[12px] font-medium inline-flex items-center gap-1 transition-colors"
                title="AI tóm tắt hội thoại"
              >
                <lucide-icon [img]="SparklesIcon" class="w-3.5 h-3.5"></lucide-icon>
                <span class="hidden 2xl:inline whitespace-nowrap">{{ summarizing() ? 'Đang tóm tắt...' : 'Tóm tắt AI' }}</span>
              </button>

              <button
                type="button"
                (click)="showRightPanel.set(!showRightPanel())"
                [class]="showRightPanel() ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover'"
                class="w-8 h-8 rounded-[6px] flex items-center justify-center transition-colors"
                title="Thông tin hội thoại"
              >
                <lucide-icon [img]="InfoIcon" class="w-4 h-4"></lucide-icon>
              </button>
            </div>
          </header>

          @if (roomSummaryText()) {
            <div class="px-4 py-2.5 bg-[#F4F8FF] border-b border-[#D6E4FF] flex items-start justify-between gap-3 text-[13px] shrink-0">
              <div class="whitespace-pre-line text-[#1F2329]">
                <strong class="text-lark-primary">✨ Tóm tắt AI:</strong> {{ roomSummaryText() }}
              </div>
              <button type="button" (click)="roomSummaryText.set(null)" class="text-lark-muted hover:text-lark-text shrink-0">×</button>
            </div>
          }

          @if (msgSearchResults().length > 0) {
            <div class="px-4 py-2 bg-amber-50/70 border-b border-amber-200 max-h-36 overflow-y-auto space-y-1 text-[12px] shrink-0">
              <div class="font-semibold text-amber-800">Kết quả tìm kiếm ({{ msgSearchResults().length }}):</div>
              @for (sr of msgSearchResults(); track sr.id) {
                <div (click)="scrollToMessage(sr.id)" class="px-2 py-1 rounded bg-white border border-amber-100 cursor-pointer hover:border-lark-primary truncate">
                  <strong>{{ sr.senderName }}:</strong> {{ sr.content }}
                </div>
              }
            </div>
          }

          <!-- Pinned Message Banner -->
          @if (activeRoom()!.pinnedMessage; as pinned) {
            <div class="px-4 py-1.5 bg-[#EBF2FF] border-b border-[#D2E3FF] flex items-center justify-between gap-2 text-[12px] shrink-0">
              <button
                type="button"
                (click)="scrollToMessage(pinned.id)"
                class="flex items-center gap-2 min-w-0 text-left flex-1 hover:underline"
              >
                <lucide-icon [img]="PinIcon" class="w-3.5 h-3.5 text-lark-primary shrink-0"></lucide-icon>
                <span class="font-semibold text-lark-primary shrink-0">{{ pinned.senderName }}:</span>
                <span class="text-[#1F2329] truncate">{{ pinned.content || '[Tệp đính kèm]' }}</span>
              </button>
              @if (canPinMessage()) {
                <button
                  type="button"
                  (click)="unpinActiveMessage()"
                  class="p-0.5 rounded hover:bg-white/70 text-lark-subtext hover:text-lark-danger shrink-0"
                  title="Bỏ ghim tin nhắn"
                >
                  <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
                </button>
              }
            </div>
          }

          <!-- Message Timeline -->
          <div
            #timelineEl
            (scroll)="onTimelineScroll()"
            class="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#FAFBFD]"
          >
            @if (loadingMore()) {
              <div class="text-center text-[12px] text-lark-muted py-1">Đang tải tin nhắn cũ...</div>
            }

            @if (!hasChatted()) {
              <div class="h-full flex flex-col items-center justify-center text-center gap-2 text-lark-subtext">
                <lucide-icon [img]="ChatIcon" class="w-7 h-7 text-lark-primary"></lucide-icon>
                <p class="text-[13px]">Chưa có tin nhắn nào. Hãy gửi lời chào đầu tiên.</p>
              </div>
            }

            @for (m of messages(); track m.id) {
              @if (m.messageType === 'System') {
                <div class="flex justify-center my-1">
                  <span class="px-3 py-1 rounded-full bg-slate-100 text-[12px] text-lark-subtext">
                    {{ m.content }}
                  </span>
                </div>
              } @else {
                <div
                  [attr.id]="'chat-msg-' + m.id"
                  class="group flex items-start gap-2.5"
                  [ngClass]="isMine(m) ? 'flex-row-reverse' : ''"
                >
                  <!-- Avatar -->
                  @if (!isMine(m)) {
                    @if (m.isBotMessage) {
                      <div class="w-8 h-8 rounded-full bg-lark-primary text-white flex items-center justify-center shrink-0 mt-0.5">
                        <lucide-icon [img]="SparklesIcon" class="w-4 h-4"></lucide-icon>
                      </div>
                    } @else {
                      <lark-avatar [name]="m.senderName" [url]="m.senderAvatarUrl" [size]="32" class="mt-0.5"></lark-avatar>
                    }
                  }

                  <div class="max-w-[74%] flex flex-col" [ngClass]="isMine(m) ? 'items-end' : 'items-start'">
                    <!-- Sender Name + Bot badge -->
                    @if (!isMine(m)) {
                      <div class="flex items-center gap-1.5 mb-1 px-0.5">
                        <span class="text-[12px] font-medium text-lark-subtext">{{ m.senderName }}</span>
                        @if (m.isBotMessage) {
                          <span class="px-1.5 py-0.2 rounded border border-blue-200 bg-blue-50 text-blue-600 text-[12px] font-semibold">AI Agent</span>
                        }
                      </div>
                    }

                    <div class="flex items-center gap-1.5" [ngClass]="isMine(m) ? 'flex-row-reverse' : ''">
                      <!-- Bubble -->
                      <div
                        class="rounded-[10px] px-3.5 py-2 text-[14px] leading-relaxed"
                        [ngClass]="
                          m.isRecalled
                            ? 'bg-slate-100 text-lark-muted italic border border-slate-200'
                            : isMine(m)
                              ? 'bg-[#EBF2FF] text-[#1F2329]'
                              : 'bg-[#F5F6F7] text-[#1F2329] border border-[#EAECEF]'
                        "
                      >
                        <!-- Reply Quote -->
                        @if (m.replyToMessageId && findReplyMessage(m.replyToMessageId); as quoted) {
                          <div class="mb-1.5 pl-2.5 border-l-2 border-lark-primary/60 text-[12px] text-lark-subtext bg-white/60 rounded-r px-2 py-1">
                            <div class="font-medium">{{ quoted.senderName }}</div>
                            <div class="truncate max-w-[260px]">{{ quoted.content }}</div>
                          </div>
                        }

                        <!-- Text with @mention highlight -->
                        @if (m.content) {
                          <div class="whitespace-pre-wrap break-words" [innerHTML]="formatMessageContent(m.content)"></div>
                        }

                        <!-- Attachments -->
                        @for (att of parseAttachments(m.attachmentsJson); track att.url) {
                          @if (isImageAttachment(att)) {
                            <img
                              [src]="att.url"
                              [alt]="att.fileName"
                              (click)="lightboxImage.set(att.url)"
                              class="mt-2 max-w-[260px] max-h-[200px] rounded-[6px] border border-[#DEE0E3] cursor-pointer hover:opacity-95 object-cover"
                            />
                          } @else {
                            <a
                              [href]="att.url"
                              target="_blank"
                              [download]="att.fileName"
                              class="mt-2 flex items-center gap-2 px-2.5 py-2 rounded-[6px] bg-white border border-[#DEE0E3] hover:border-lark-primary text-[13px]"
                            >
                              <lucide-icon [img]="FileIcon" class="w-4 h-4 text-lark-primary shrink-0"></lucide-icon>
                              <span class="truncate max-w-[180px] font-medium text-[#1F2329]">{{ att.fileName }}</span>
                              <lucide-icon [img]="DownloadIcon" class="w-3.5 h-3.5 text-lark-muted shrink-0"></lucide-icon>
                            </a>
                          }
                        }

                        <!-- Bot Action Card inside Group/Department/Direct -->
                        @if (parseActionCard(m.actionCardJson); as card) {
                          <div
                            class="mt-2.5 rounded-[8px] border bg-white p-3 space-y-2.5 min-w-[260px]"
                            [ngClass]="
                              m.actionStatus === 'Confirmed'
                                ? 'border-emerald-300'
                                : m.actionStatus === 'Cancelled'
                                  ? 'border-slate-200 opacity-65'
                                  : 'border-[#3370FF]/40 shadow-xs'
                            "
                          >
                            <div class="flex items-start justify-between gap-2">
                              <div>
                                <div class="text-[13px] font-semibold text-[#1F2329]">{{ card.title }}</div>
                                <div class="text-[12px] text-lark-subtext mt-0.5">{{ card.description }}</div>
                              </div>
                              @if (m.actionStatus === 'Confirmed') {
                                <lark-badge variant="success">Đã thực hiện ✅</lark-badge>
                              } @else if (m.actionStatus === 'Cancelled') {
                                <lark-badge variant="neutral">Đã hủy</lark-badge>
                              } @else {
                                <lark-badge variant="info">Chờ xác nhận</lark-badge>
                              }
                            </div>

                            @if (m.actionStatus === 'Pending') {
                              @if (m.actionRequestedByUserId === currentUserId()) {
                                <div class="flex items-center justify-end gap-2 pt-1">
                                  <lark-button variant="secondary" (click)="cancelBotAction(m)">Hủy</lark-button>
                                  <lark-button variant="primary" (click)="confirmBotAction(m)">Xác nhận</lark-button>
                                </div>
                              } @else {
                                <div class="text-[12px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                                  Đang chờ <strong>{{ memberNameById(m.actionRequestedByUserId) }}</strong> xác nhận
                                </div>
                              }
                            }
                          </div>
                        }

                        <!-- TaskCard embedded in Chat -->
                        @if (m.messageType === 'TaskCard' && parseTaskCard(m); as tc) {
                          <div class="mt-1.5 p-3 rounded-[8px] bg-white border border-[#DEE0E3] text-[#1F2329] space-y-2 min-w-[260px] max-w-[340px] shadow-2xs">
                            <div class="flex items-start gap-2.5">
                              <button
                                type="button"
                                (click)="toggleTaskCardStatus(m, tc)"
                                [ngClass]="tc.status === 'Done' ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 hover:border-lark-primary'"
                                class="w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 mt-0.5 transition-colors"
                                title="Đánh dấu hoàn thành"
                              >
                                @if (tc.status === 'Done') {
                                  <lucide-icon [img]="CheckIcon" class="w-3 h-3"></lucide-icon>
                                }
                              </button>
                              <div class="min-w-0 flex-1">
                                <div
                                  class="text-[13px] font-semibold leading-snug"
                                  [ngClass]="tc.status === 'Done' ? 'line-through text-lark-muted' : 'text-[#1F2329]'"
                                >
                                  {{ tc.title }}
                                </div>
                                <div class="flex items-center gap-2 mt-1.5 text-[12px] text-lark-subtext flex-wrap">
                                  <span class="inline-flex items-center gap-1">
                                    <span class="w-4 h-4 rounded-full bg-[#EBF2FF] text-lark-primary text-[8.5px] font-bold flex items-center justify-center">
                                      {{ initials(tc.assigneeName) }}
                                    </span>
                                    {{ tc.assigneeName }}
                                  </span>
                                  @if (tc.dueDate) {
                                    <span [ngClass]="isTaskCardOverdue(tc) ? 'text-lark-danger font-semibold' : ''">
                                      · {{ tc.dueDate | date:'dd/MM HH:mm' }}
                                    </span>
                                  }
                                </div>
                              </div>
                            </div>
                            <div class="pt-1.5 border-t border-[#F0F1F5] flex items-center justify-between text-[12px]">
                              <lark-badge [variant]="tc.status === 'Done' ? 'success' : 'info'">
                                {{ tc.status === 'Done' ? 'Hoàn thành' : tc.status === 'InProgress' ? 'Đang làm' : 'Chờ làm' }}
                              </lark-badge>
                              <a
                                [routerLink]="['/tasks']"
                                [queryParams]="{ taskId: tc.taskId }"
                                class="font-medium text-lark-primary hover:underline"
                              >
                                Xem chi tiết →
                              </a>
                            </div>
                          </div>
                        }
                      </div>

                      <!-- Mini Hover Toolbar -->
                      @if (!m.isRecalled) {
                        <div class="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-opacity">
                          <button
                            type="button"
                            (click)="replyingTo.set(m)"
                            class="p-1 rounded hover:bg-slate-200/70 text-lark-muted hover:text-[#1F2329]"
                            title="Trả lời"
                          >
                            <lucide-icon [img]="ReplyIcon" class="w-3.5 h-3.5"></lucide-icon>
                          </button>
                          <button
                            type="button"
                            (click)="openCreateTaskFromMessage(m)"
                            class="p-1 rounded hover:bg-blue-50 text-lark-muted hover:text-lark-primary"
                            title="Tạo việc"
                          >
                            <lucide-icon [img]="CheckSquareIcon" class="w-3.5 h-3.5"></lucide-icon>
                          </button>
                          @if (canPinMessage()) {
                            <button
                              type="button"
                              (click)="pinMessage(m)"
                              class="p-1 rounded hover:bg-blue-50 text-lark-muted hover:text-lark-primary"
                              title="Ghim tin nhắn"
                            >
                              <lucide-icon [img]="PinIcon" class="w-3.5 h-3.5"></lucide-icon>
                            </button>
                          }
                          @if (canRecall(m)) {
                            <button
                              type="button"
                              (click)="recall(m)"
                              class="p-1 rounded hover:bg-red-50 text-lark-muted hover:text-lark-danger"
                              title="Thu hồi (trong 5 phút)"
                            >
                              <lucide-icon [img]="RecallIcon" class="w-3.5 h-3.5"></lucide-icon>
                            </button>
                          }
                          @for (em of ['👍', '❤️', '😂']; track em) {
                            <button
                              type="button"
                              (click)="reactToMessage(m, em)"
                              class="px-1 py-0.5 rounded hover:bg-[#F5F6F7] text-[12px]"
                              title="Thả cảm xúc"
                            >
                              {{ em }}
                            </button>
                          }
                          <button
                            type="button"
                            (click)="openThread(m)"
                            class="px-1.5 py-0.5 rounded hover:bg-[#F5F6F7] text-[12px] text-lark-subtext"
                            title="Xem trả lời"
                          >
                            Trả lời
                          </button>
                        </div>
                      }
                    </div>

                    @if (($any(m).reactions?.length || 0) > 0) {
                      <div class="flex flex-wrap gap-1 mt-1">
                        @for (rx of $any(m).reactions; track rx.emoji) {
                          <button
                            type="button"
                            (click)="reactToMessage(m, rx.emoji)"
                            [ngClass]="rx.reactedByMe ? 'bg-[#EBF2FF] border-lark-primary text-lark-primary' : 'bg-white border-[#DEE0E3] text-lark-subtext'"
                            class="px-1.5 py-0.5 rounded-full border text-[12px] inline-flex items-center gap-1"
                          >
                            <span>{{ rx.emoji }}</span>
                            <span>{{ rx.count }}</span>
                          </button>
                        }
                      </div>
                    }

                    <span class="text-[12px] text-lark-muted mt-0.5 px-0.5">{{ formatTime(m.createdAt) }}</span>
                  </div>
                </div>
              }
            }
          </div>

          <!-- Typing / Bot Processing Status -->
          @if (typingText() || isBotTyping()) {
            <div class="px-4 py-1 text-[12px] text-lark-primary bg-[#FAFBFD] border-t border-[#F0F1F5] shrink-0">
              @if (isBotTyping()) {
                <span>✨ {{ botName() }} đang xử lý...</span>
              } @else {
                <span>{{ typingText() }}</span>
              }
            </div>
          }

          <app-chat-composer [host]="this" />
        }
      </main>

      <app-chat-room-info [host]="this" />
    </div>

    <app-chat-people-dialogs [host]="this" />
    <app-chat-task-drawer [host]="this" />
    <!-- Image Lightbox -->
    @if (lightboxImage()) {
      <div
        class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        (click)="lightboxImage.set(null)"
      >
        <img [src]="lightboxImage()" alt="Preview" class="max-w-full max-h-[90vh] rounded-[8px] shadow-2xl" />
      </div>
    }

  `
})
export class MessagesComponent implements OnInit, OnDestroy {
  readonly chatService = inject(ChatSignalRService);
  private readonly chatTaskService = inject(ChatTaskService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);

  @ViewChild('timelineEl') timelineEl?: ElementRef<HTMLDivElement>;

  // Icons
  readonly SearchIcon = Search;
  readonly ChatIcon = MessageSquare;
  readonly InfoIcon = Info;
  readonly SparklesIcon = Sparkles;
  readonly ReplyIcon = Reply;
  readonly RecallIcon = RotateCcw;
  readonly FileIcon = FileText;
  readonly DownloadIcon = Download;
  readonly XIcon = X;
  readonly CheckIcon = Check;
  readonly PinIcon = Pin;
  readonly CheckSquareIcon = CheckSquare;
  readonly selectedRoomId = signal<number | null>(null);
  readonly messages = signal<ChatMessage[]>([]);
  readonly hasChatted = computed(() => this.messages().some((m) => m.messageType !== 'System'));
  readonly loadingMore = signal(false);
  readonly hasMore = signal(true);
  readonly showRightPanel = signal(true);

  readonly replyingTo = signal<ChatMessage | null>(null);
  readonly pendingAttachments = signal<ChatAttachment[]>([]);
  readonly lightboxImage = signal<string | null>(null);

  // Modals
  readonly contacts = signal<ChatMember[]>([]);
  readonly showNewChatModal = signal(false);
  readonly selectedGroupUserIds = signal<number[]>([]);
  readonly showAddMembersModal = signal(false);
  readonly addMemberUserIds = signal<number[]>([]);
  readonly showCreateTaskDrawer = signal(false);
  readonly taskFromMessage = signal<ChatMessage | null>(null);
  quickTaskForm = {
    title: '',
    description: '',
    assigneeUserId: 0,
    priority: 'Medium' as ChatTaskPriority,
    dueDateLocal: ''
  };
  newGroupName = '';
  contactQuery = '';
  private subs: Subscription[] = [];

  readonly currentUserId = computed(() => this.authService.currentUser()?.userId ?? 0);
  readonly canPinMessage = computed(() => {
    const r = this.activeRoom();
    if (!r) return false;
    return r.roomType === 'Direct' || r.myRole === 'Owner' || r.myRole === 'Admin';
  });

  readonly BackIcon = ArrowLeft;
  /** Trên điện thoại chỉ hiện một cột: danh sách hoặc khung chat. */
  readonly mobileChatOpen = signal(false);
  readonly activeRoom = computed<ChatRoom | null>(() => {
    const id = this.selectedRoomId();
    return id ? this.chatService.rooms().find((r) => r.id === id) ?? null : null;
  });

  /** Tên AI Agent do quản trị viên đặt ở Cài đặt. */
  readonly botName = signal('Trợ lý AI');
  private readonly adminSettings = inject(AdminSettingsService);

  readonly isBotTyping = computed(() => {
    const rid = this.selectedRoomId();
    return rid ? !!this.chatService.botTypingByRoom()[rid] : false;
  });

  readonly typingText = computed(() => {
    const rid = this.selectedRoomId();
    if (!rid) return '';
    const meId = this.currentUserId();
    const ids = (this.chatService.typingUsersByRoom()[rid] ?? []).filter((id) => id !== meId);
    if (ids.length === 0) return '';
    const names = ids.map((id) => this.memberNameById(id));
    return `${names.join(', ')} đang nhập...`;
  });

  ngOnInit(): void {
    this.adminSettings.getPublicSettings().subscribe((res) => {
      if (res.data?.botName) this.botName.set(res.data.botName);
    });
    this.chatService.startConnection();
    this.chatService.loadRooms().subscribe((res) => {
      const qRoomId = Number(this.route.snapshot.queryParamMap.get('roomId'));
      if (qRoomId) {
        this.selectRoom(qRoomId);
        this.mobileChatOpen.set(true);
      } else if (res.success && res.data?.length && !this.selectedRoomId()) {
        this.selectRoom(res.data[0].id);
      }
    });

    this.subs.push(
      this.route.queryParamMap.subscribe((params) => {
        const rid = Number(params.get('roomId'));
        if (rid && rid !== this.selectedRoomId()) {
          this.selectRoom(rid);
        }
      }),
      this.chatService.incomingMessage$.subscribe((msg) => {
        if (msg.roomId === this.selectedRoomId()) {
          this.messages.update((list) => (list.some((x) => x.id === msg.id) ? list : [...list, msg]));
          this.scrollToBottom();
          if (msg.senderUserId !== this.currentUserId()) {
            this.chatService.markAsRead(msg.roomId, msg.id).subscribe();
          }
        }
      }),
      this.chatService.messageRecalled$.subscribe(({ roomId, messageId, message }) => {
        if (roomId === this.selectedRoomId()) {
          this.messages.update((list) => list.map((m) => (m.id === messageId ? message : m)));
        }
      }),
      this.chatService.messageActionUpdated$.subscribe(({ roomId, messageId, actionStatus }) => {
        if (roomId === this.selectedRoomId()) {
          this.messages.update((list) =>
            list.map((m) => (m.id === messageId ? { ...m, actionStatus } : m))
          );
        }
      }),
      this.chatService.roomRemoved$.subscribe((roomId) => {
        if (roomId === this.selectedRoomId()) {
          this.messages.set([]);
          this.selectedRoomId.set(null);
          const next = this.chatService.rooms()[0];
          if (next) this.selectRoom(next.id);
        }
      }),
      this.chatService.taskCardUpdated$.subscribe(({ roomId, taskId, status }) => {
        if (roomId === this.selectedRoomId()) {
          this.messages.update((list) =>
            list.map((m) => {
              if (m.messageType !== 'TaskCard' || !m.actionCardJson) return m;
              try {
                const card = JSON.parse(m.actionCardJson) as Record<string, unknown>;
                if (Number(card['taskId']) === taskId) {
                  card['status'] = status;
                  return { ...m, actionCardJson: JSON.stringify(card) };
                }
              } catch {}
              return m;
            })
          );
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.chatService.activeRoomId.set(null);
    for (const s of this.subs) s.unsubscribe();
  }

  selectRoom(roomId: number): void {
    this.selectedRoomId.set(roomId);
    this.chatService.activeRoomId.set(roomId);
    this.replyingTo.set(null);
    this.pendingAttachments.set([]);
    this.hasMore.set(true);
    this.chatService.joinRoom(roomId);

    this.chatService.getMessages(roomId, null, 30).subscribe((res) => {
      if (res.success && res.data) {
        this.messages.set(res.data);
        this.hasMore.set(res.data.length >= 30);
        this.scrollToBottom();
        const last = res.data[res.data.length - 1];
        if (last) {
          this.chatService.markAsRead(roomId, last.id).subscribe();
        }
      }
    });
  }

  onTimelineScroll(): void {
    const el = this.timelineEl?.nativeElement;
    if (!el || this.loadingMore() || !this.hasMore() || el.scrollTop > 40) return;
    const rid = this.selectedRoomId();
    const firstId = this.messages()[0]?.id;
    if (!rid || !firstId) return;

    const prevHeight = el.scrollHeight;
    this.loadingMore.set(true);
    this.chatService.getMessages(rid, firstId, 30).subscribe({
      next: (res) => {
        this.loadingMore.set(false);
        if (res.success && res.data) {
          this.hasMore.set(res.data.length >= 30);
          if (res.data.length > 0) {
            this.messages.update((list) => [...res.data, ...list]);
            setTimeout(() => {
              el.scrollTop = el.scrollHeight - prevHeight;
            }, 0);
          }
        }
      },
      error: () => this.loadingMore.set(false)
    });
  }

  recall(m: ChatMessage): void {
    this.chatService.recallMessage(m.id).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.messages.update((list) => list.map((x) => (x.id === m.id ? res.data! : x)));
        }
      },
      error: (err) => this.toastService.show('Không thể thu hồi', err?.error?.message || 'Quá thời hạn thu hồi 5 phút.', 'warning')
    });
  }

  confirmBotAction(m: ChatMessage): void {
    this.chatService.confirmMessageAction(m.id).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể thực hiện hành động.', 'danger')
    });
  }

  cancelBotAction(m: ChatMessage): void {
    this.chatService.cancelMessageAction(m.id).subscribe({
      next: (res) => {
        if (res.success) {
          this.toastService.show('Đã huỷ', 'Thẻ hành động đã được huỷ.', 'info');
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể huỷ hành động.', 'danger')
    });
  }

  startDirectChat(targetUserId: number): void {
    this.chatService.getOrCreateDirectRoom(targetUserId).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.showNewChatModal.set(false);
          this.selectRoom(res.data.id);
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể mở hội thoại.', 'danger')
    });
  }

  pinMessage(m: ChatMessage): void {
    const rid = this.selectedRoomId();
    if (!rid) return;
    this.chatService.pinMessage(rid, m.id).subscribe({
      next: (res) => {
        if (res.success) this.toastService.show('Đã ghim', 'Tin nhắn đã được ghim lên đầu cuộc trò chuyện.', 'success');
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể ghim tin nhắn.', 'danger')
    });
  }

  unpinActiveMessage(): void {
    const rid = this.selectedRoomId();
    if (!rid) return;
    this.chatService.unpinMessage(rid).subscribe({
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể bỏ ghim.', 'danger')
    });
  }

  scrollToMessage(messageId: number): void {
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-lark-primary/50', 'rounded-[8px]');
      setTimeout(() => el.classList.remove('ring-2', 'ring-lark-primary/50', 'rounded-[8px]'), 1800);
    } else {
      this.toastService.show('Thông báo', 'Tin nhắn ghim nằm ở trang lịch sử cũ hơn, hãy cuộn lên để tải thêm.', 'info');
    }
  }

  // Chat-to-Task Methods
  openCreateTaskFromMessage(m: ChatMessage): void {
    const room = this.activeRoom();
    const defaultAssignee = room?.roomType === 'Direct'
      ? (room.peerUserId ?? this.currentUserId())
      : (room?.members[0]?.userId ?? this.currentUserId());

    this.taskFromMessage.set(m);
    this.quickTaskForm = {
      title: (m.content || 'Công việc từ tin nhắn').slice(0, 200),
      description: '',
      assigneeUserId: defaultAssignee,
      priority: 'Medium',
      dueDateLocal: ''
    };
    this.showCreateTaskDrawer.set(true);
  }

  parseTaskCard(m: ChatMessage): {
    taskId: number;
    title: string;
    assigneeUserId: number;
    assigneeName: string;
    priority: string;
    dueDate?: string | null;
    status: string;
  } | null {
    if (!m.actionCardJson) return null;
    try {
      return JSON.parse(m.actionCardJson);
    } catch {
      return null;
    }
  }

  isTaskCardOverdue(tc: { dueDate?: string | null; status: string }): boolean {
    if (!tc.dueDate || tc.status === 'Done' || tc.status === 'Cancelled') return false;
    return new Date(tc.dueDate).getTime() < Date.now();
  }

  toggleTaskCardStatus(m: ChatMessage, tc: { taskId: number; status: string }): void {
    const next = tc.status === 'Done' ? 'Todo' : 'Done';
    this.chatTaskService.updateStatus(tc.taskId, next).subscribe({
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật trạng thái công việc.', 'danger')
    });
  }

  // Helpers
  isMine(m: ChatMessage): boolean {
    return !m.isBotMessage && m.senderUserId === this.currentUserId();
  }

  canRecall(m: ChatMessage): boolean {
    if (!this.isMine(m) || m.isRecalled) return false;
    return Date.now() - new Date(m.createdAt).getTime() <= 5 * 60 * 1000;
  }

  findReplyMessage(id: number): ChatMessage | undefined {
    return this.messages().find((m) => m.id === id);
  }

  memberNameById(userId?: number | null): string {
    if (!userId) return 'Thành viên';
    return this.activeRoom()?.members.find((m) => m.userId === userId)?.fullName ?? `User #${userId}`;
  }

  parseAttachments(json?: string | null): ChatAttachment[] {
    if (!json) return [];
    try { return JSON.parse(json) as ChatAttachment[]; }
    catch { return []; }
  }

  isImageAttachment(att: ChatAttachment): boolean {
    return (att.contentType ?? '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(att.fileName);
  }

  parseActionCard(json?: string | null): ParsedActionCard | null {
    if (!json) return null;
    try { return JSON.parse(json) as ParsedActionCard; }
    catch { return null; }
  }

  formatMessageContent(raw: string): SafeHtml {
    const escaped = raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const highlighted = escaped.replace(
      /(@(?:Bot|LarkAI|[^\s@<]+(?:\s[^\s@<]+)?))/g,
      '<span class="text-[#3370FF] font-medium">$1</span>'
    );
    return this.sanitizer.bypassSecurityTrustHtml(highlighted);
  }

  initials(name: string): string {
    const parts = (name || 'U').trim().split(/\s+/);
    return parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : name.slice(0, 2).toUpperCase();
  }

  formatTime(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.timelineEl?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }

  // P2.2: Reactions, Thread, Search, Voice-to-Text, AI Summary
  msgSearchQuery = '';
  readonly msgSearchResults = signal<ChatMessage[]>([]);
  readonly roomSummaryText = signal<string | null>(null);
  readonly summarizing = signal(false);

  reactToMessage(m: ChatMessage, emoji: string): void {
    this.chatService.toggleReaction(m.id, emoji).subscribe({
      next: (res) => {
        if (res.success) {
          this.messages.update((list) => list.map((x) => (x.id === m.id ? ({ ...x, reactions: res.data } as any) : x)));
        }
      }
    });
  }

  openThread(m: ChatMessage): void {
    const rid = this.selectedRoomId();
    if (!rid) return;
    this.chatService.getThread(rid, m.id).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.replyingTo.set(m);
          this.toastService.show('Thread', `${res.data.replies.length} phản hồi cho tin nhắn này.`, 'info');
        }
      }
    });
  }

  searchInRoom(): void {
    const rid = this.selectedRoomId();
    const q = this.msgSearchQuery.trim();
    if (!rid || !q) {
      this.msgSearchResults.set([]);
      return;
    }
    this.chatService.searchMessages(rid, q).subscribe({
      next: (res) => {
        if (res.success && res.data) this.msgSearchResults.set(res.data);
      }
    });
  }

  summarizeActiveRoom(): void {
    const rid = this.selectedRoomId();
    if (!rid || this.summarizing()) return;
    this.summarizing.set(true);
    this.chatService.summarizeRoom(rid).subscribe({
      next: (res) => {
        this.summarizing.set(false);
        if (res.success && res.data) this.roomSummaryText.set(res.data.summary);
      },
      error: () => this.summarizing.set(false)
    });
  }
}

