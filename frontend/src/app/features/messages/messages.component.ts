import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import {
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  CheckSquare,
  Crown,
  Download,
  Edit3,
  FileText,
  Info,
  Lock,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Paperclip,
  Pin,
  Plus,
  Reply,
  RotateCcw,
  Search,
  SendHorizontal,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
  LucideAngularModule
} from 'lucide-angular';
import { ChatAttachment, ChatMember, ChatMessage, ChatRoom } from '../../core/models/chat.model';
import { ChatTaskPriority } from '../../core/models/chat-task.model';
import { AuthService } from '../../core/services/auth.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ChatTaskService } from '../../core/services/chat-task.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkModalComponent } from '../../shared/lark-ui';

interface ParsedActionCard {
  type: string;
  title: string;
  description: string;
  payload: Record<string, unknown>;
}

@Component({
  selector: 'app-messages',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkBadgeComponent,
    LarkButtonComponent,
    LarkDrawerComponent,
    LarkModalComponent
  ],
  template: `
    <div class="h-[calc(100vh-96px)] bg-white border border-[#DEE0E3] rounded-[8px] overflow-hidden flex min-h-0">
      <!-- ================================================================= -->
      <!-- LEFT COLUMN: ROOM LIST (300px)                                    -->
      <!-- ================================================================= -->
      <aside class="w-[300px] shrink-0 border-r border-[#DEE0E3] flex flex-col min-h-0 bg-white">
        <!-- Header: Search + New Chat/Group -->
        <div class="p-3 border-b border-[#DEE0E3] space-y-2.5 shrink-0">
          <div class="flex items-center gap-2">
            <div class="relative flex-1">
              <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted absolute left-2.5 top-1/2 -translate-y-1/2"></lucide-icon>
              <input
                type="text"
                [(ngModel)]="roomSearch"
                placeholder="Tìm hội thoại..."
                class="w-full h-[34px] pl-8 pr-2.5 rounded-[6px] bg-lark-canvas border border-transparent focus:bg-white focus:border-lark-primary text-[13px] focus:outline-none"
              />
            </div>
            <button
              type="button"
              (click)="openNewChatModal()"
              class="w-[34px] h-[34px] rounded-[6px] bg-lark-light text-lark-primary hover:bg-lark-primary hover:text-white flex items-center justify-center shrink-0 transition-colors"
              title="Tạo nhóm hoặc nhắn tin mới"
            >
              <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
            </button>
          </div>

          <!-- 3 Filter Tabs -->
          <div class="grid grid-cols-3 gap-1 bg-lark-canvas p-0.5 rounded-[6px] text-[12px]">
            <button
              type="button"
              (click)="roomFilter.set('all')"
              [class]="roomFilter() === 'all' ? 'bg-white text-lark-primary font-medium shadow-xs' : 'text-lark-subtext'"
              class="h-[26px] rounded-[5px] transition-colors"
            >
              Tất cả
            </button>
            <button
              type="button"
              (click)="roomFilter.set('unread')"
              [class]="roomFilter() === 'unread' ? 'bg-white text-lark-primary font-medium shadow-xs' : 'text-lark-subtext'"
              class="h-[26px] rounded-[5px] transition-colors"
            >
              Chưa đọc
            </button>
            <button
              type="button"
              (click)="roomFilter.set('group')"
              [class]="roomFilter() === 'group' ? 'bg-white text-lark-primary font-medium shadow-xs' : 'text-lark-subtext'"
              class="h-[26px] rounded-[5px] transition-colors"
            >
              Nhóm
            </button>
          </div>
        </div>

        <!-- Room Items -->
        <div class="flex-1 overflow-y-auto divide-y divide-[#F0F1F5]">
          @for (r of filteredRooms(); track r.id) {
            <button
              type="button"
              (click)="selectRoom(r.id)"
              [ngClass]="selectedRoomId() === r.id ? 'bg-[#EBF2FF]/70' : 'hover:bg-[#F7F8FA]'"
              class="w-full px-3 py-2.5 flex items-center gap-2.5 text-left transition-colors"
            >
              <!-- Avatar -->
              <div class="relative shrink-0">
                @if (r.roomType === 'Direct') {
                  <div class="w-10 h-10 rounded-full bg-lark-primary/15 text-lark-primary font-semibold text-[13px] flex items-center justify-center">
                    {{ initials(r.name) }}
                  </div>
                  @if (r.isOnline) {
                    <span class="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"></span>
                  }
                } @else {
                  <div
                    [ngClass]="r.roomType === 'Department' ? 'bg-blue-500 text-white' : 'bg-indigo-100 text-indigo-700'"
                    class="w-10 h-10 rounded-[10px] flex items-center justify-center"
                  >
                    <lucide-icon [img]="UsersIcon" class="w-5 h-5"></lucide-icon>
                  </div>
                }
              </div>

              <!-- Info -->
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between gap-1.5">
                  <div class="flex items-center gap-1 min-w-0">
                    <span class="text-[13.5px] font-medium text-[#1F2329] truncate">{{ r.name }}</span>
                    @if (r.roomType === 'Department') {
                      <span class="px-1.5 py-0.2 rounded bg-blue-50 text-blue-600 text-[10px] font-medium shrink-0">Phòng ban</span>
                    }
                  </div>
                  <span class="text-[11px] text-lark-muted shrink-0">{{ relativeTime(r.lastMessageAt) }}</span>
                </div>

                <div class="flex items-center justify-between gap-2 mt-0.5">
                  <span class="text-[12px] text-lark-subtext truncate">
                    {{ r.lastMessagePreview || 'Bắt đầu cuộc trò chuyện...' }}
                  </span>
                  <div class="flex items-center gap-1 shrink-0">
                    @if (r.isMuted) {
                      <lucide-icon [img]="BellOffIcon" class="w-3 h-3 text-lark-muted"></lucide-icon>
                    }
                    @if (r.unreadCount > 0) {
                      <span class="min-w-[18px] h-[18px] px-1 rounded-full bg-lark-danger text-white text-[10.5px] font-semibold flex items-center justify-center">
                        {{ r.unreadCount > 99 ? '99+' : r.unreadCount }}
                      </span>
                    }
                  </div>
                </div>
              </div>
            </button>
          }

          @if (filteredRooms().length === 0) {
            <div class="p-6 text-center text-[12.5px] text-lark-muted">
              Không có hội thoại nào. Bấm <strong>+</strong> để nhắn tin với đồng nghiệp.
            </div>
          }
        </div>
      </aside>

      <!-- ================================================================= -->
      <!-- CENTER COLUMN: CHAT WORKSPACE                                     -->
      <!-- ================================================================= -->
      <main class="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
        @if (!activeRoom()) {
          <div class="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-3">
            <div class="w-14 h-14 rounded-2xl bg-[#EBF2FF] text-lark-primary flex items-center justify-center">
              <lucide-icon [img]="ChatIcon" class="w-7 h-7"></lucide-icon>
            </div>
            <h2 class="text-[16px] font-semibold text-[#1F2329]">Lark Messenger Nội Bộ</h2>
            <p class="text-[13px] text-lark-subtext max-w-sm">
              Chọn một cuộc trò chuyện bên trái hoặc gõ <code class="px-1.5 py-0.5 rounded bg-lark-canvas text-lark-primary">&#64;Bot</code> trong nhóm phòng ban để nhờ AI hỗ trợ.
            </p>
          </div>
        } @else {
          <!-- Chat Header (56px) -->
          <header class="h-[56px] px-4 border-b border-[#DEE0E3] flex items-center justify-between gap-3 shrink-0">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h2 class="text-[15px] font-semibold text-[#1F2329] truncate">{{ activeRoom()!.name }}</h2>
                  @if (activeRoom()!.roomType === 'Department') {
                    <lark-badge variant="info">Phòng ban</lark-badge>
                  }
                </div>
                <div class="text-[11.5px] text-lark-subtext flex items-center gap-1.5">
                  @if (activeRoom()!.roomType === 'Direct') {
                    <span class="w-2 h-2 rounded-full" [ngClass]="activeRoom()!.isOnline ? 'bg-emerald-500' : 'bg-slate-300'"></span>
                    <span>{{ activeRoom()!.isOnline ? 'Đang hoạt động' : 'Ngoại tuyến' }}</span>
                  } @else {
                    <span>{{ activeRoom()!.memberCount }} thành viên</span>
                  }
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <div class="hidden sm:flex items-center gap-1 bg-lark-canvas border border-[#DEE0E3] rounded-[6px] px-2 h-[30px]">
                <lucide-icon [img]="SearchIcon" class="w-3.5 h-3.5 text-lark-muted"></lucide-icon>
                <input
                  type="text"
                  [(ngModel)]="msgSearchQuery"
                  (keyup.enter)="searchInRoom()"
                  placeholder="Tìm tin nhắn..."
                  class="w-32 bg-transparent text-[12px] focus:outline-none"
                />
                @if (msgSearchResults().length > 0) {
                  <button type="button" (click)="msgSearchResults.set([]); msgSearchQuery = ''" class="text-[11px] text-lark-muted hover:text-lark-danger">×</button>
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
                <span class="hidden md:inline">{{ summarizing() ? 'Đang tóm tắt...' : 'Tóm tắt AI' }}</span>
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
            <div class="px-4 py-2.5 bg-[#F4F8FF] border-b border-[#D6E4FF] flex items-start justify-between gap-3 text-[12.5px] shrink-0">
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
              <div class="text-center text-[11.5px] text-lark-muted py-1">Đang tải tin nhắn cũ...</div>
            }

            @for (m of messages(); track m.id) {
              @if (m.messageType === 'System') {
                <div class="flex justify-center my-1">
                  <span class="px-3 py-1 rounded-full bg-slate-100 text-[11.5px] text-lark-subtext">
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
                      <div class="w-8 h-8 rounded-full bg-slate-200 text-slate-700 font-semibold text-[11.5px] flex items-center justify-center shrink-0 mt-0.5">
                        {{ initials(m.senderName) }}
                      </div>
                    }
                  }

                  <div class="max-w-[74%] flex flex-col" [ngClass]="isMine(m) ? 'items-end' : 'items-start'">
                    <!-- Sender Name + Bot badge -->
                    @if (!isMine(m)) {
                      <div class="flex items-center gap-1.5 mb-1 px-0.5">
                        <span class="text-[11.5px] font-medium text-lark-subtext">{{ m.senderName }}</span>
                        @if (m.isBotMessage) {
                          <span class="px-1.5 py-0.2 rounded border border-blue-200 bg-blue-50 text-blue-600 text-[10px] font-semibold">AI Bot</span>
                        }
                      </div>
                    }

                    <div class="flex items-center gap-1.5" [ngClass]="isMine(m) ? 'flex-row-reverse' : ''">
                      <!-- Bubble -->
                      <div
                        class="rounded-[10px] px-3.5 py-2 text-[13.5px] leading-relaxed"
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
                          <div class="mb-1.5 pl-2.5 border-l-2 border-lark-primary/60 text-[11.5px] text-lark-subtext bg-white/60 rounded-r px-2 py-1">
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
                              class="mt-2 flex items-center gap-2 px-2.5 py-2 rounded-[6px] bg-white border border-[#DEE0E3] hover:border-lark-primary text-[12.5px]"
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
                                <div class="text-[11.5px] text-lark-subtext mt-0.5">{{ card.description }}</div>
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
                                <div class="text-[11.5px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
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
                                <div class="flex items-center gap-2 mt-1.5 text-[11.5px] text-lark-subtext flex-wrap">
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
                            <div class="pt-1.5 border-t border-[#F0F1F5] flex items-center justify-between text-[11.5px]">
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
                            class="px-1.5 py-0.5 rounded hover:bg-[#F5F6F7] text-[11px] text-lark-subtext"
                            title="Xem Thread"
                          >
                            Thread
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
                            class="px-1.5 py-0.5 rounded-full border text-[11px] inline-flex items-center gap-1"
                          >
                            <span>{{ rx.emoji }}</span>
                            <span>{{ rx.count }}</span>
                          </button>
                        }
                      </div>
                    }

                    <span class="text-[10.5px] text-lark-muted mt-0.5 px-0.5">{{ formatTime(m.createdAt) }}</span>
                  </div>
                </div>
              }
            }
          </div>

          <!-- Typing / Bot Processing Status -->
          @if (typingText() || isBotTyping()) {
            <div class="px-4 py-1 text-[11.5px] text-lark-primary bg-[#FAFBFD] border-t border-[#F0F1F5] shrink-0">
              @if (isBotTyping()) {
                <span>✨ AI Bot đang xử lý...</span>
              } @else {
                <span>{{ typingText() }}</span>
              }
            </div>
          }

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
                      <div>
                        <div class="font-semibold text-lark-primary">&#64;Bot (Trợ lý AI)</div>
                        <div class="text-[11px] text-lark-muted">Hỏi quy chế, tra cứu nhân sự, tạo đơn...</div>
                      </div>
                    } @else {
                      <div class="w-6 h-6 rounded-full bg-slate-200 text-slate-700 text-[10px] font-semibold flex items-center justify-center shrink-0">
                        {{ initials(item.label) }}
                      </div>
                      <span class="font-medium text-[#1F2329] truncate">{{ item.label }}</span>
                    }
                  </button>
                }
              </div>
            }

            <!-- Reply / Attachment Preview -->
            @if (replyingTo()) {
              <div class="mb-2 px-3 py-1.5 rounded-[6px] bg-lark-canvas border border-[#DEE0E3] flex items-center justify-between gap-2 text-[12px]">
                <div class="min-w-0">
                  <span class="text-lark-muted">Đang trả lời </span>
                  <strong class="text-[#1F2329]">{{ replyingTo()!.senderName }}</strong>:
                  <span class="text-lark-subtext truncate">{{ replyingTo()!.content }}</span>
                </div>
                <button type="button" (click)="replyingTo.set(null)" class="text-lark-muted hover:text-lark-danger">
                  <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
                </button>
              </div>
            }

            @if (pendingAttachments().length > 0) {
              <div class="mb-2 flex flex-wrap gap-2">
                @for (att of pendingAttachments(); track att.url; let idx = $index) {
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
                title="Nhập giọng nói (Voice-to-Text)"
              >
                🎤
              </button>

              <textarea
                #composerEl
                [(ngModel)]="draftText"
                (input)="onComposerInput()"
                (keydown)="onComposerKeyDown($event)"
                rows="1"
                placeholder="Nhập tin nhắn... (gõ @ để nhắc thành viên hoặc @Bot, Enter để gửi)"
                class="flex-1 min-h-[38px] max-h-28 px-3 py-2 rounded-[6px] border border-[#DEE0E3] focus:border-[#3370FF] text-[13.5px] resize-none focus:outline-none"
              ></textarea>

              <button
                type="button"
                (click)="sendMessage()"
                [disabled]="sending() || (!draftText.trim() && pendingAttachments().length === 0)"
                class="h-[38px] px-3.5 rounded-[6px] bg-lark-primary hover:bg-lark-hover disabled:opacity-40 text-white text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <lucide-icon [img]="SendIcon" class="w-4 h-4"></lucide-icon>
                Gửi
              </button>
            </div>
          </div>
          }
        }
      </main>

      <!-- ================================================================= -->
      <!-- RIGHT COLUMN: ROOM INFO & SHARED FILES (280px, collapsible)       -->
      <!-- ================================================================= -->
      @if (activeRoom() && showRightPanel()) {
        <aside class="w-[280px] shrink-0 border-l border-[#DEE0E3] bg-white flex flex-col min-h-0 overflow-y-auto p-4 space-y-4">
          @if (activeRoom()!.roomType === 'Direct') {
            @if (peerMember(); as peer) {
              <div class="text-center space-y-2 pb-4 border-b border-[#DEE0E3]">
                <div class="w-14 h-14 rounded-full bg-lark-primary/15 text-lark-primary font-bold text-[18px] mx-auto flex items-center justify-center">
                  {{ initials(peer.fullName) }}
                </div>
                <div>
                  <div class="text-[14.5px] font-semibold text-[#1F2329]">{{ peer.fullName }}</div>
                  <div class="text-[12px] text-lark-subtext">{{ peer.positionName || 'Nhân viên' }}</div>
                  @if (peer.departmentName) {
                    <div class="text-[11.5px] text-lark-muted">{{ peer.departmentName }}</div>
                  }
                  <div class="text-[11.5px] text-lark-muted mt-1 break-all">{{ peer.email }}</div>
                </div>
                @if (peer.employeeId && canViewEmployee360()) {
                  <a
                    [routerLink]="['/hr/employees', peer.employeeId]"
                    class="inline-block px-3 py-1.5 rounded-[6px] bg-lark-light text-lark-primary hover:bg-lark-primary hover:text-white text-[12px] font-medium transition-colors"
                  >
                    Xem Hồ sơ 360°
                  </a>
                }
              </div>
            }
          } @else {
            <!-- Group / Department Info Header -->
            <div class="pb-3 border-b border-[#DEE0E3] space-y-2">
              <div class="flex items-start gap-2.5">
                @if (activeRoom()!.avatarUrl) {
                  <img [src]="activeRoom()!.avatarUrl" [alt]="activeRoom()!.name" class="w-11 h-11 rounded-[10px] object-cover border border-[#DEE0E3] shrink-0" />
                } @else {
                  <div class="w-11 h-11 rounded-[10px] bg-[#EBF2FF] text-lark-primary flex items-center justify-center shrink-0">
                    <lucide-icon [img]="UsersIcon" class="w-5 h-5"></lucide-icon>
                  </div>
                }
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-1">
                    <div class="text-[14px] font-semibold text-[#1F2329] truncate">{{ activeRoom()!.name }}</div>
                    @if (isRoomAdmin()) {
                      <button
                        type="button"
                        (click)="openEditGroupModal()"
                        class="p-1 rounded hover:bg-lark-rowHover text-lark-subtext hover:text-lark-primary shrink-0"
                        title="Chỉnh sửa thông tin nhóm"
                      >
                        <lucide-icon [img]="EditIcon" class="w-3.5 h-3.5"></lucide-icon>
                      </button>
                    }
                  </div>
                  @if (activeRoom()!.description) {
                    <p class="text-[11.5px] text-lark-subtext line-clamp-2 mt-0.5">{{ activeRoom()!.description }}</p>
                  } @else {
                    <p class="text-[11.5px] text-lark-muted mt-0.5">
                      {{ activeRoom()!.roomType === 'Department' ? 'Nhóm phòng ban tự động' : 'Nhóm chat nội bộ' }}
                    </p>
                  }
                </div>
              </div>
            </div>

            <!-- Group / Department Members -->
            <div class="pb-3 border-b border-[#DEE0E3] space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[13px] font-semibold text-[#1F2329]">Thành viên ({{ activeRoom()!.members.length }})</span>
                @if (canAddMembers()) {
                  <button
                    type="button"
                    (click)="openAddMembersModal()"
                    class="text-[12px] text-lark-primary hover:underline inline-flex items-center gap-1 font-medium"
                  >
                    <lucide-icon [img]="UserPlusIcon" class="w-3.5 h-3.5"></lucide-icon>
                    Thêm
                  </button>
                }
              </div>

              <div class="space-y-1 max-h-60 overflow-y-auto">
                @for (mb of activeRoom()!.members; track mb.userId) {
                  <div class="relative flex items-center gap-2 py-1 px-1 rounded-[6px] hover:bg-lark-rowHover group">
                    <div class="relative shrink-0">
                      <div class="w-7 h-7 rounded-full bg-slate-200 text-slate-700 text-[11px] font-semibold flex items-center justify-center">
                        {{ initials(mb.fullName) }}
                      </div>
                      @if (mb.isOnline) {
                        <span class="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-500 border border-white"></span>
                      }
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1 flex-wrap">
                        <span class="text-[12.5px] font-medium text-[#1F2329] truncate">{{ mb.fullName }}</span>
                        @if (mb.memberRole === 'Owner') {
                          <span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-amber-100 text-amber-700 leading-none">
                            Trưởng nhóm
                          </span>
                        } @else if (mb.memberRole === 'Admin') {
                          <span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-[#EBF2FF] text-lark-primary leading-none">
                            Phó nhóm
                          </span>
                        }
                      </div>
                      <div class="text-[11px] text-lark-muted truncate">{{ mb.positionName || mb.email }}</div>
                    </div>

                    @if (mb.userId !== currentUserId()) {
                      <button
                        type="button"
                        (click)="toggleMemberMenu(mb.userId, $event)"
                        class="p-1 rounded hover:bg-slate-200/70 text-lark-muted hover:text-[#1F2329] shrink-0"
                        title="Thao tác thành viên"
                      >
                        <lucide-icon [img]="MoreIcon" class="w-3.5 h-3.5"></lucide-icon>
                      </button>

                      @if (openMemberMenuUserId() === mb.userId) {
                        <div
                          class="absolute right-1 top-8 z-30 w-48 bg-white border border-[#DEE0E3] rounded-[8px] shadow-lg py-1 text-[12px]"
                          (click)="$event.stopPropagation()"
                        >
                          <button
                            type="button"
                            (click)="startDirectFromMember(mb)"
                            class="w-full px-3 py-1.5 text-left hover:bg-lark-rowHover text-[#1F2329]"
                          >
                            Nhắn tin riêng
                          </button>

                          @if (activeRoom()!.myRole === 'Owner') {
                            @if (mb.memberRole === 'Member') {
                              <button
                                type="button"
                                (click)="setMemberRole(mb, 'Admin')"
                                class="w-full px-3 py-1.5 text-left hover:bg-lark-rowHover text-lark-primary"
                              >
                                Bổ nhiệm Phó nhóm
                              </button>
                            } @else if (mb.memberRole === 'Admin') {
                              <button
                                type="button"
                                (click)="setMemberRole(mb, 'Member')"
                                class="w-full px-3 py-1.5 text-left hover:bg-lark-rowHover text-lark-subtext"
                              >
                                Gỡ quyền Phó nhóm
                              </button>
                            }
                            <button
                              type="button"
                              (click)="confirmTransferOwner(mb)"
                              class="w-full px-3 py-1.5 text-left hover:bg-lark-rowHover text-amber-700"
                            >
                              Chuyển quyền Trưởng nhóm
                            </button>
                          }

                          @if (canKickMember(mb)) {
                            <div class="my-1 border-t border-[#F0F1F5]"></div>
                            <button
                              type="button"
                              (click)="confirmKickMember(mb)"
                              class="w-full px-3 py-1.5 text-left hover:bg-red-50 text-lark-danger"
                            >
                              Mời khỏi nhóm (Kick)
                            </button>
                          }
                        </div>
                      }
                    }
                  </div>
                }
              </div>
            </div>

            <!-- Group Settings (Owner / Admin) -->
            @if (isRoomAdmin()) {
              <div class="pb-3 border-b border-[#DEE0E3] space-y-2.5">
                <div class="text-[12.5px] font-semibold text-[#1F2329] flex items-center gap-1.5">
                  <lucide-icon [img]="ShieldIcon" class="w-3.5 h-3.5 text-lark-primary"></lucide-icon>
                  <span>Cài đặt nhóm</span>
                </div>

                <div class="flex items-center justify-between gap-2">
                  <span class="text-[12px] text-[#1F2329] leading-snug">Chỉ Trưởng/Phó nhóm được nhắn tin</span>
                  <button
                    type="button"
                    (click)="toggleRoomSetting('onlyAdminCanSend')"
                    [ngClass]="activeRoom()!.onlyAdminCanSend ? 'bg-lark-primary' : 'bg-slate-300'"
                    class="w-9 h-5 rounded-full relative transition-colors shrink-0"
                  >
                    <span
                      [ngClass]="activeRoom()!.onlyAdminCanSend ? 'translate-x-4' : 'translate-x-0.5'"
                      class="block w-4 h-4 rounded-full bg-white transition-transform"
                    ></span>
                  </button>
                </div>

                @if (activeRoom()!.roomType === 'Group') {
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[12px] text-[#1F2329] leading-snug">Cho phép thành viên thêm người mới</span>
                    <button
                      type="button"
                      (click)="toggleRoomSetting('allowMemberInvite')"
                      [ngClass]="activeRoom()!.allowMemberInvite ? 'bg-lark-primary' : 'bg-slate-300'"
                      class="w-9 h-5 rounded-full relative transition-colors shrink-0"
                    >
                      <span
                        [ngClass]="activeRoom()!.allowMemberInvite ? 'translate-x-4' : 'translate-x-0.5'"
                        class="block w-4 h-4 rounded-full bg-white transition-transform"
                      ></span>
                    </button>
                  </div>
                }
              </div>
            }
          }

          <!-- Mute Notification Toggle -->
          <div class="flex items-center justify-between py-2 border-b border-[#DEE0E3]">
            <div class="flex items-center gap-2 text-[13px] text-[#1F2329]">
              <lucide-icon [img]="activeRoom()!.isMuted ? BellOffIcon : BellIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
              <span>Tắt thông báo</span>
            </div>
            <button
              type="button"
              (click)="toggleMuteActiveRoom()"
              [ngClass]="activeRoom()!.isMuted ? 'bg-lark-primary' : 'bg-slate-300'"
              class="w-9 h-5 rounded-full relative transition-colors"
            >
              <span
                [ngClass]="activeRoom()!.isMuted ? 'translate-x-4' : 'translate-x-0.5'"
                class="block w-4 h-4 rounded-full bg-white transition-transform"
              ></span>
            </button>
          </div>

          <!-- Shared Photos & Files -->
          <div class="space-y-2">
            <div class="text-[13px] font-semibold text-[#1F2329]">Ảnh &amp; Tệp đã chia sẻ</div>
            @if (sharedAttachments().length === 0) {
              <div class="text-[12px] text-lark-muted">Chưa có ảnh hoặc tệp nào.</div>
            } @else {
              <div class="space-y-1.5">
                @for (att of sharedAttachments(); track att.url) {
                  @if (isImageAttachment(att)) {
                    <img
                      [src]="att.url"
                      [alt]="att.fileName"
                      (click)="lightboxImage.set(att.url)"
                      class="w-full h-24 object-cover rounded-[6px] border border-[#DEE0E3] cursor-pointer"
                    />
                  } @else {
                    <a
                      [href]="att.url"
                      target="_blank"
                      [download]="att.fileName"
                      class="flex items-center gap-2 p-2 rounded-[6px] bg-lark-canvas hover:bg-[#EBF2FF]/60 text-[12px]"
                    >
                      <lucide-icon [img]="FileIcon" class="w-3.5 h-3.5 text-lark-primary shrink-0"></lucide-icon>
                      <span class="truncate flex-1 text-[#1F2329]">{{ att.fileName }}</span>
                    </a>
                  }
                }
              </div>
            }
          </div>

          <!-- Footer Actions (Group only) -->
          @if (activeRoom()!.roomType === 'Group') {
            <div class="pt-3 border-t border-[#DEE0E3] space-y-2 mt-auto">
              <button
                type="button"
                (click)="onLeaveGroupClick()"
                class="w-full h-[34px] rounded-[6px] border border-red-300 text-lark-danger hover:bg-red-50 text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <lucide-icon [img]="LogOutIcon" class="w-3.5 h-3.5"></lucide-icon>
                Rời khỏi nhóm
              </button>
              @if (activeRoom()!.myRole === 'Owner') {
                <button
                  type="button"
                  (click)="confirmDissolveGroup()"
                  class="w-full h-[34px] rounded-[6px] bg-lark-danger hover:bg-red-600 text-white text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <lucide-icon [img]="TrashIcon" class="w-3.5 h-3.5"></lucide-icon>
                  Giải tán nhóm
                </button>
              }
            </div>
          }
        </aside>
      }
    </div>

    <!-- =================================================================== -->
    <!-- MODAL: NEW CHAT 1-1 OR GROUP                                        -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="showNewChatModal()"
      [title]="newChatMode() === 'group' ? 'Tạo nhóm chat mới' : 'Nhắn tin 1-1 mới'"
      maxWidth="460px"
      (closed)="showNewChatModal.set(false)"
    >
      <div class="space-y-3 text-[13px]">
        <div class="grid grid-cols-2 gap-1 bg-lark-canvas p-0.5 rounded-[6px]">
          <button
            type="button"
            (click)="newChatMode.set('direct')"
            [class]="newChatMode() === 'direct' ? 'bg-white text-lark-primary font-medium shadow-xs' : 'text-lark-subtext'"
            class="h-[30px] rounded-[5px]"
          >
            Nhắn tin 1-1
          </button>
          <button
            type="button"
            (click)="newChatMode.set('group')"
            [class]="newChatMode() === 'group' ? 'bg-white text-lark-primary font-medium shadow-xs' : 'text-lark-subtext'"
            class="h-[30px] rounded-[5px]"
          >
            Tạo nhóm chat
          </button>
        </div>

        @if (newChatMode() === 'group') {
          <div>
            <label class="block font-medium mb-1">Tên nhóm <span class="text-lark-danger">*</span></label>
            <input
              type="text"
              [(ngModel)]="newGroupName"
              placeholder="VD: Team Dự án HRM..."
              class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]"
            />
          </div>
        }

        <div>
          <input
            type="text"
            [(ngModel)]="contactQuery"
            placeholder="Tìm nhân viên theo tên, email, phòng ban..."
            class="w-full h-[34px] px-3 rounded-[6px] border border-[#DEE0E3]"
          />
        </div>

        <div class="max-h-64 overflow-y-auto divide-y divide-[#F0F1F5] border border-[#DEE0E3] rounded-[6px]">
          @for (c of filteredContacts(); track c.userId) {
            @if (newChatMode() === 'direct') {
              <button
                type="button"
                (click)="startDirectChat(c.userId)"
                class="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#F7F8FA] text-left"
              >
                <div class="min-w-0">
                  <div class="font-medium text-[#1F2329] truncate">{{ c.fullName }}</div>
                  <div class="text-[11.5px] text-lark-muted truncate">{{ c.departmentName || c.email }}</div>
                </div>
                <span class="text-[11.5px] text-lark-primary font-medium shrink-0">Nhắn tin</span>
              </button>
            } @else {
              <label class="px-3 py-2 flex items-center gap-2.5 hover:bg-[#F7F8FA] cursor-pointer">
                <input
                  type="checkbox"
                  [checked]="selectedGroupUserIds().includes(c.userId)"
                  (change)="toggleGroupMemberSelection(c.userId)"
                  class="rounded border-[#DEE0E3]"
                />
                <div class="min-w-0 flex-1">
                  <div class="font-medium text-[#1F2329] truncate">{{ c.fullName }}</div>
                  <div class="text-[11.5px] text-lark-muted truncate">{{ c.departmentName || c.email }}</div>
                </div>
              </label>
            }
          }
        </div>

        @if (newChatMode() === 'group') {
          <div class="flex justify-end gap-2 pt-2">
            <lark-button variant="secondary" (click)="showNewChatModal.set(false)">Huỷ</lark-button>
            <lark-button variant="primary" [disabled]="!newGroupName.trim() || selectedGroupUserIds().length < 2" (click)="submitCreateGroup()">
              Tạo nhóm ({{ selectedGroupUserIds().length }})
            </lark-button>
          </div>
        }
      </div>
    </lark-modal>

    <!-- =================================================================== -->
    <!-- MODAL: ADD MEMBERS TO CUSTOM GROUP                                  -->
    <!-- ================================================================= -->
    <lark-modal
      [open]="showAddMembersModal()"
      title="Thêm thành viên vào nhóm"
      maxWidth="420px"
      (closed)="showAddMembersModal.set(false)"
    >
      <div class="space-y-3 text-[13px]">
        <div class="max-h-64 overflow-y-auto divide-y divide-[#F0F1F5] border border-[#DEE0E3] rounded-[6px]">
          @for (c of nonRoomContacts(); track c.userId) {
            <label class="px-3 py-2 flex items-center gap-2.5 hover:bg-[#F7F8FA] cursor-pointer">
              <input
                type="checkbox"
                [checked]="addMemberUserIds().includes(c.userId)"
                (change)="toggleAddMemberSelection(c.userId)"
                class="rounded border-[#DEE0E3]"
              />
              <div class="min-w-0 flex-1">
                <div class="font-medium text-[#1F2329] truncate">{{ c.fullName }}</div>
                <div class="text-[11.5px] text-lark-muted truncate">{{ c.departmentName || c.email }}</div>
              </div>
            </label>
          }
          @if (nonRoomContacts().length === 0) {
            <div class="p-4 text-center text-lark-muted">Tất cả nhân viên đã ở trong nhóm.</div>
          }
        </div>
        <div class="flex justify-end gap-2">
          <lark-button variant="secondary" (click)="showAddMembersModal.set(false)">Huỷ</lark-button>
          <lark-button variant="primary" (click)="submitAddMembers()">Thêm vào nhóm</lark-button>
        </div>
      </div>
    </lark-modal>

    <!-- =================================================================== -->
    <!-- DRAWER: CREATE TASK FROM MESSAGE (480px)                            -->
    <!-- =================================================================== -->
    <lark-drawer
      [open]="showCreateTaskDrawer()"
      title="Tạo công việc từ tin nhắn"
      subtitle="Công việc sẽ được gắn thẻ trực tiếp vào cuộc trò chuyện này"
      size="520px"
      (closed)="showCreateTaskDrawer.set(false)"
    >
      <div class="space-y-4 text-[13px]">
        @if (taskFromMessage(); as srcMsg) {
          <div class="p-2.5 rounded-[6px] bg-lark-canvas border border-[#DEE0E3] text-[12px] text-lark-subtext">
            <span class="font-medium text-[#1F2329]">Tin nhắn gốc ({{ srcMsg.senderName }}):</span>
            <div class="mt-0.5 line-clamp-2">{{ srcMsg.content }}</div>
          </div>
        }

        <div>
          <label class="block font-medium mb-1">Tiêu đề công việc <span class="text-lark-danger">*</span></label>
          <input
            type="text"
            [(ngModel)]="quickTaskForm.title"
            class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-medium mb-1">Người thực hiện</label>
            <select [(ngModel)]="quickTaskForm.assigneeUserId" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
              @for (mb of activeRoom()?.members || []; track mb.userId) {
                <option [ngValue]="mb.userId">{{ mb.fullName }}</option>
              }
            </select>
          </div>
          <div>
            <label class="block font-medium mb-1">Mức ưu tiên</label>
            <select [(ngModel)]="quickTaskForm.priority" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
              <option value="Low">Thấp</option>
              <option value="Medium">Trung bình</option>
              <option value="High">Cao</option>
              <option value="Urgent">Khẩn cấp</option>
            </select>
          </div>
        </div>

        <div>
          <label class="block font-medium mb-1">Hạn chót</label>
          <div class="flex flex-wrap gap-1.5 mb-1.5">
            <button type="button" (click)="applyQuickTaskDue('today')" class="px-2 py-0.5 rounded bg-lark-canvas hover:bg-[#EBF2FF] text-[11.5px] text-lark-primary">Hôm nay 17:30</button>
            <button type="button" (click)="applyQuickTaskDue('tomorrow')" class="px-2 py-0.5 rounded bg-lark-canvas hover:bg-[#EBF2FF] text-[11.5px] text-lark-primary">Ngày mai</button>
            <button type="button" (click)="applyQuickTaskDue('weekend')" class="px-2 py-0.5 rounded bg-lark-canvas hover:bg-[#EBF2FF] text-[11.5px] text-lark-primary">Cuối tuần</button>
          </div>
          <input type="datetime-local" [(ngModel)]="quickTaskForm.dueDateLocal" class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]" />
        </div>

        <div>
          <label class="block font-medium mb-1">Mô tả thêm</label>
          <textarea rows="3" [(ngModel)]="quickTaskForm.description" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]"></textarea>
        </div>
      </div>

      <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
        <lark-button variant="secondary" (click)="showCreateTaskDrawer.set(false)">Hủy</lark-button>
        <lark-button variant="primary" (click)="submitQuickTask()">Giao việc</lark-button>
      </div>
    </lark-drawer>

    <!-- Image Lightbox -->
    @if (lightboxImage()) {
      <div
        class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        (click)="lightboxImage.set(null)"
      >
        <img [src]="lightboxImage()" alt="Preview" class="max-w-full max-h-[90vh] rounded-[8px] shadow-2xl" />
      </div>
    }

    <!-- =================================================================== -->
    <!-- MODAL: EDIT GROUP INFO                                              -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="showEditGroupModal()"
      title="Chỉnh sửa thông tin nhóm"
      maxWidth="440px"
      (closed)="showEditGroupModal.set(false)"
    >
      <div class="space-y-3 text-[13px]">
        <div>
          <label class="block font-medium mb-1">Tên nhóm <span class="text-lark-danger">*</span></label>
          <input
            type="text"
            [(ngModel)]="editGroupForm.name"
            class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]"
          />
        </div>
        <div>
          <label class="block font-medium mb-1">Mô tả nhóm</label>
          <textarea
            rows="3"
            [(ngModel)]="editGroupForm.description"
            placeholder="Mục đích hoặc nội quy nhóm..."
            class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]"
          ></textarea>
        </div>
        <div>
          <label class="block font-medium mb-1">URL ảnh đại diện nhóm</label>
          <input
            type="text"
            [(ngModel)]="editGroupForm.avatarUrl"
            placeholder="https://..."
            class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]"
          />
        </div>
      </div>
      <div modal-footer class="flex justify-end gap-2">
        <lark-button variant="secondary" (click)="showEditGroupModal.set(false)">Hủy</lark-button>
        <lark-button variant="primary" (click)="submitEditGroup()">Lưu thay đổi</lark-button>
      </div>
    </lark-modal>

    <!-- =================================================================== -->
    <!-- MODAL: TRANSFER OWNER BEFORE LEAVING                                -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="showTransferLeaveModal()"
      title="Chọn Trưởng nhóm mới trước khi rời nhóm"
      maxWidth="440px"
      (closed)="showTransferLeaveModal.set(false)"
    >
      <div class="space-y-3 text-[13px]">
        <p class="text-lark-subtext">
          Bạn đang là <strong>Trưởng nhóm</strong>. Vui lòng chọn một thành viên nhận quyền Trưởng nhóm trước khi rời khỏi nhóm.
        </p>
        <div class="max-h-60 overflow-y-auto divide-y divide-[#F0F1F5] border border-[#DEE0E3] rounded-[6px]">
          @for (mb of otherActiveRoomMembers(); track mb.userId) {
            <button
              type="button"
              (click)="transferTargetUserId.set(mb.userId)"
              [class]="transferTargetUserId() === mb.userId ? 'bg-[#EBF2FF]' : 'hover:bg-lark-rowHover'"
              class="w-full px-3 py-2 flex items-center justify-between text-left"
            >
              <div>
                <div class="font-medium text-[#1F2329]">{{ mb.fullName }}</div>
                <div class="text-[11.5px] text-lark-muted">{{ mb.positionName || mb.email }}</div>
              </div>
              @if (transferTargetUserId() === mb.userId) {
                <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
              }
            </button>
          }
        </div>
      </div>
      <div modal-footer class="flex justify-end gap-2">
        <lark-button variant="secondary" (click)="showTransferLeaveModal.set(false)">Hủy</lark-button>
        <lark-button variant="danger" [disabled]="!transferTargetUserId()" (click)="submitTransferAndLeave()">
          Chuyển quyền &amp; Rời nhóm
        </lark-button>
      </div>
    </lark-modal>

    <!-- =================================================================== -->
    <!-- MODAL: CONFIRM GROUP ACTION                                         -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="confirmModalState() !== null"
      [title]="confirmModalState()?.title || 'Xác nhận'"
      maxWidth="420px"
      (closed)="confirmModalState.set(null)"
    >
      <p class="text-[13px] text-lark-subtext">{{ confirmModalState()?.message }}</p>
      <div modal-footer class="flex justify-end gap-2">
        <lark-button variant="secondary" (click)="confirmModalState.set(null)">Hủy</lark-button>
        <lark-button [variant]="confirmModalState()?.danger ? 'danger' : 'primary'" (click)="executeConfirmModal()">
          {{ confirmModalState()?.confirmLabel || 'Xác nhận' }}
        </lark-button>
      </div>
    </lark-modal>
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
  @ViewChild('composerEl') composerEl?: ElementRef<HTMLTextAreaElement>;

  // Icons
  readonly SearchIcon = Search;
  readonly PlusIcon = Plus;
  readonly UsersIcon = Users;
  readonly ChatIcon = MessageSquare;
  readonly InfoIcon = Info;
  readonly SparklesIcon = Sparkles;
  readonly PaperclipIcon = Paperclip;
  readonly SendIcon = SendHorizontal;
  readonly ReplyIcon = Reply;
  readonly RecallIcon = RotateCcw;
  readonly FileIcon = FileText;
  readonly DownloadIcon = Download;
  readonly BellIcon = Bell;
  readonly BellOffIcon = BellOff;
  readonly UserPlusIcon = UserPlus;
  readonly XIcon = X;
  readonly CheckIcon = Check;
  readonly CheckCircleIcon = CheckCircle2;
  readonly XCircleIcon = XCircle;
  readonly PinIcon = Pin;
  readonly MoreIcon = MoreHorizontal;
  readonly EditIcon = Edit3;
  readonly ShieldIcon = Shield;
  readonly LogOutIcon = LogOut;
  readonly TrashIcon = Trash2;
  readonly CrownIcon = Crown;
  readonly LockIcon = Lock;
  readonly CheckSquareIcon = CheckSquare;

  // UI State
  readonly roomFilter = signal<'all' | 'unread' | 'group'>('all');
  readonly selectedRoomId = signal<number | null>(null);
  readonly messages = signal<ChatMessage[]>([]);
  readonly loadingMore = signal(false);
  readonly hasMore = signal(true);
  readonly showRightPanel = signal(true);
  readonly sending = signal(false);

  readonly replyingTo = signal<ChatMessage | null>(null);
  readonly pendingAttachments = signal<ChatAttachment[]>([]);
  readonly showMentionPopover = signal(false);
  readonly mentionQuery = signal('');
  readonly mentionedUserIds = signal<number[]>([]);
  readonly lightboxImage = signal<string | null>(null);

  // Modals
  readonly contacts = signal<ChatMember[]>([]);
  readonly showNewChatModal = signal(false);
  readonly newChatMode = signal<'direct' | 'group'>('direct');
  readonly selectedGroupUserIds = signal<number[]>([]);
  readonly showAddMembersModal = signal(false);
  readonly addMemberUserIds = signal<number[]>([]);
  readonly openMemberMenuUserId = signal<number | null>(null);
  readonly showEditGroupModal = signal(false);
  readonly showTransferLeaveModal = signal(false);
  readonly transferTargetUserId = signal<number | null>(null);
  readonly showCreateTaskDrawer = signal(false);
  readonly taskFromMessage = signal<ChatMessage | null>(null);
  quickTaskForm = {
    title: '',
    description: '',
    assigneeUserId: 0,
    priority: 'Medium' as ChatTaskPriority,
    dueDateLocal: ''
  };
  readonly confirmModalState = signal<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    action: () => void;
  } | null>(null);
  editGroupForm = { name: '', description: '', avatarUrl: '' };

  roomSearch = '';
  draftText = '';
  newGroupName = '';
  contactQuery = '';
  private typingTimer?: ReturnType<typeof setTimeout>;
  private subs: Subscription[] = [];

  readonly currentUserId = computed(() => this.authService.currentUser()?.userId ?? 0);
  readonly canViewEmployee360 = computed(() => this.authService.hasRole(['SuperAdmin', 'HR', 'CB', 'Manager']));
  readonly isRoomAdmin = computed(() => {
    const r = this.activeRoom();
    return !!r && (r.myRole === 'Owner' || r.myRole === 'Admin');
  });
  readonly canPinMessage = computed(() => {
    const r = this.activeRoom();
    if (!r) return false;
    return r.roomType === 'Direct' || r.myRole === 'Owner' || r.myRole === 'Admin';
  });
  readonly canAddMembers = computed(() => {
    const r = this.activeRoom();
    if (!r || r.roomType !== 'Group') return false;
    return r.myRole === 'Owner' || r.myRole === 'Admin' || r.allowMemberInvite;
  });
  readonly canSendMessage = computed(() => {
    const r = this.activeRoom();
    if (!r) return false;
    if (r.roomType === 'Direct') return true;
    return !r.onlyAdminCanSend || r.myRole === 'Owner' || r.myRole === 'Admin';
  });
  readonly otherActiveRoomMembers = computed(() => {
    const r = this.activeRoom();
    const meId = this.currentUserId();
    return (r?.members ?? []).filter((m) => m.userId !== meId);
  });

  readonly activeRoom = computed<ChatRoom | null>(() => {
    const id = this.selectedRoomId();
    return id ? this.chatService.rooms().find((r) => r.id === id) ?? null : null;
  });

  readonly peerMember = computed<ChatMember | null>(() => {
    const room = this.activeRoom();
    if (!room || room.roomType !== 'Direct') return null;
    const meId = this.currentUserId();
    return room.members.find((m) => m.userId !== meId) ?? null;
  });

  readonly filteredRooms = computed(() => {
    const q = this.roomSearch.trim().toLowerCase();
    const f = this.roomFilter();
    return this.chatService.rooms().filter((r) => {
      if (f === 'unread' && r.unreadCount <= 0) return false;
      if (f === 'group' && r.roomType === 'Direct') return false;
      if (q && !r.name.toLowerCase().includes(q) && !(r.lastMessagePreview ?? '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  });

  readonly filteredContacts = computed(() => {
    const q = this.contactQuery.trim().toLowerCase();
    return this.contacts().filter((c) =>
      !q || c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (c.departmentName ?? '').toLowerCase().includes(q)
    );
  });

  readonly nonRoomContacts = computed(() => {
    const existing = new Set((this.activeRoom()?.members ?? []).map((m) => m.userId));
    return this.contacts().filter((c) => !existing.has(c.userId));
  });

  readonly sharedAttachments = computed(() => {
    const all: ChatAttachment[] = [];
    for (const m of this.messages()) {
      if (!m.isRecalled && m.attachmentsJson) {
        all.push(...this.parseAttachments(m.attachmentsJson));
      }
    }
    return all.reverse();
  });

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

  readonly mentionCandidates = computed(() => {
    const room = this.activeRoom();
    if (!room) return [];
    const q = this.mentionQuery().toLowerCase();
    const items: { key: string; label: string; userId?: number; isBot?: boolean }[] = [];

    if (room.roomType !== 'Direct' && (!q || 'bot'.includes(q) || 'ai'.includes(q))) {
      items.push({ key: 'bot', label: 'Bot', isBot: true });
    }
    const meId = this.currentUserId();
    for (const mb of room.members) {
      if (mb.userId === meId) continue;
      if (!q || mb.fullName.toLowerCase().includes(q)) {
        items.push({ key: `u_${mb.userId}`, label: mb.fullName, userId: mb.userId });
      }
    }
    return items;
  });

  ngOnInit(): void {
    this.chatService.startConnection();
    this.chatService.loadRooms().subscribe((res) => {
      const qRoomId = Number(this.route.snapshot.queryParamMap.get('roomId'));
      if (qRoomId) {
        this.selectRoom(qRoomId);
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

  onComposerInput(): void {
    const match = this.draftText.match(/@([^\s@]*)$/);
    if (match) {
      this.mentionQuery.set(match[1]);
      this.showMentionPopover.set(this.mentionCandidates().length > 0);
    } else {
      this.showMentionPopover.set(false);
    }

    const rid = this.selectedRoomId();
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
          this.pendingAttachments.update((list) => [...list, res.data]);
        }
      },
      error: (err) => this.toastService.show('Lỗi tải tệp', err?.error?.message || 'Không thể tải tệp lên.', 'danger')
    });
  }

  removePendingAttachment(idx: number): void {
    this.pendingAttachments.update((list) => list.filter((_, i) => i !== idx));
  }

  async sendMessage(): Promise<void> {
    const rid = this.selectedRoomId();
    const content = this.draftText.trim();
    const atts = this.pendingAttachments();
    if (!rid || this.sending() || (!content && atts.length === 0)) return;

    this.sending.set(true);
    const mentionBot = /@(Bot|LarkAI)\b/i.test(content);
    const attachmentsJson = atts.length > 0 ? JSON.stringify(atts) : null;
    const mentions = this.mentionedUserIds().length > 0 ? this.mentionedUserIds() : null;
    const replyId = this.replyingTo()?.id ?? null;

    this.draftText = '';
    this.pendingAttachments.set([]);
    this.replyingTo.set(null);
    this.mentionedUserIds.set([]);
    this.showMentionPopover.set(false);
    this.chatService.sendTyping(rid, false);

    try {
      await this.chatService.sendMessageHub(rid, content, attachmentsJson, mentions, replyId, mentionBot);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể gửi tin nhắn.';
      this.toastService.show('Lỗi gửi tin', msg, 'danger');
    } finally {
      this.sending.set(false);
    }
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

  toggleMuteActiveRoom(): void {
    const rid = this.selectedRoomId();
    if (!rid) return;
    this.chatService.toggleMute(rid).subscribe();
  }

  // Modals
  openNewChatModal(): void {
    this.contactQuery = '';
    this.newGroupName = '';
    this.selectedGroupUserIds.set([]);
    this.chatService.getContacts().subscribe((res) => {
      if (res.success && res.data) this.contacts.set(res.data);
    });
    this.showNewChatModal.set(true);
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

  toggleGroupMemberSelection(uid: number): void {
    this.selectedGroupUserIds.update((list) =>
      list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid]
    );
  }

  submitCreateGroup(): void {
    if (!this.newGroupName.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập tên nhóm.', 'warning');
      return;
    }
    this.chatService.createGroupRoom(this.newGroupName.trim(), this.selectedGroupUserIds()).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.showNewChatModal.set(false);
          this.selectRoom(res.data.id);
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo nhóm.', 'danger')
    });
  }

  openAddMembersModal(): void {
    this.addMemberUserIds.set([]);
    this.chatService.getContacts().subscribe((res) => {
      if (res.success && res.data) this.contacts.set(res.data);
    });
    this.showAddMembersModal.set(true);
  }

  toggleAddMemberSelection(uid: number): void {
    this.addMemberUserIds.update((list) =>
      list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid]
    );
  }

  submitAddMembers(): void {
    const rid = this.selectedRoomId();
    if (!rid || this.addMemberUserIds().length === 0) return;
    this.chatService.addGroupMembers(rid, this.addMemberUserIds()).subscribe({
      next: (res) => {
        if (res.success) {
          this.showAddMembersModal.set(false);
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể thêm thành viên.', 'danger')
    });
  }

  // Group Management Methods
  toggleMemberMenu(userId: number, event: Event): void {
    event.stopPropagation();
    this.openMemberMenuUserId.update((cur) => (cur === userId ? null : userId));
  }

  canKickMember(mb: ChatMember): boolean {
    const r = this.activeRoom();
    if (!r || r.roomType !== 'Group' || mb.userId === this.currentUserId()) return false;
    if (r.myRole === 'Owner') return true;
    if (r.myRole === 'Admin') return mb.memberRole === 'Member';
    return false;
  }

  startDirectFromMember(mb: ChatMember): void {
    this.openMemberMenuUserId.set(null);
    this.startDirectChat(mb.userId);
  }

  openEditGroupModal(): void {
    const r = this.activeRoom();
    if (!r) return;
    this.editGroupForm = {
      name: r.name || '',
      description: r.description || '',
      avatarUrl: r.avatarUrl || ''
    };
    this.showEditGroupModal.set(true);
  }

  submitEditGroup(): void {
    const rid = this.selectedRoomId();
    if (!rid || !this.editGroupForm.name.trim()) {
      this.toastService.show('Thiếu thông tin', 'Tên nhóm không được để trống.', 'warning');
      return;
    }
    this.chatService.updateGroupRoom(rid, {
      name: this.editGroupForm.name.trim(),
      description: this.editGroupForm.description.trim(),
      avatarUrl: this.editGroupForm.avatarUrl.trim()
    }).subscribe({
      next: (res) => {
        if (res.success) {
          this.showEditGroupModal.set(false);
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật nhóm.', 'danger')
    });
  }

  toggleRoomSetting(field: 'onlyAdminCanSend' | 'allowMemberInvite'): void {
    const r = this.activeRoom();
    if (!r) return;
    const payload = field === 'onlyAdminCanSend'
      ? { onlyAdminCanSend: !r.onlyAdminCanSend }
      : { allowMemberInvite: !r.allowMemberInvite };
    this.chatService.updateGroupRoom(r.id, payload).subscribe({
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật cài đặt nhóm.', 'danger')
    });
  }

  setMemberRole(mb: ChatMember, role: 'Admin' | 'Member'): void {
    const rid = this.selectedRoomId();
    this.openMemberMenuUserId.set(null);
    if (!rid) return;
    this.chatService.updateMemberRole(rid, mb.userId, role).subscribe({
      next: (res) => {
        if (res.success) this.toastService.show('Thành công', res.message, 'success');
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật vai trò.', 'danger')
    });
  }

  confirmTransferOwner(mb: ChatMember): void {
    const rid = this.selectedRoomId();
    this.openMemberMenuUserId.set(null);
    if (!rid) return;
    this.confirmModalState.set({
      title: 'Chuyển quyền Trưởng nhóm',
      message: `Bạn có chắc chắn muốn chuyển quyền Trưởng nhóm cho ${mb.fullName}? Bạn sẽ trở thành Thành viên thường.`,
      confirmLabel: 'Chuyển quyền',
      action: () => {
        this.chatService.transferOwner(rid, mb.userId).subscribe({
          next: (res) => {
            if (res.success) this.toastService.show('Thành công', res.message, 'success');
          },
          error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể chuyển quyền.', 'danger')
        });
      }
    });
  }

  confirmKickMember(mb: ChatMember): void {
    const rid = this.selectedRoomId();
    this.openMemberMenuUserId.set(null);
    if (!rid) return;
    this.confirmModalState.set({
      title: 'Mời thành viên khỏi nhóm',
      message: `Bạn có chắc chắn muốn mời ${mb.fullName} ra khỏi nhóm?`,
      confirmLabel: 'Mời khỏi nhóm',
      danger: true,
      action: () => {
        this.chatService.kickMember(rid, mb.userId).subscribe({
          next: (res) => {
            if (res.success) this.toastService.show('Thành công', res.message, 'success');
          },
          error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể mời thành viên khỏi nhóm.', 'danger')
        });
      }
    });
  }

  onLeaveGroupClick(): void {
    const r = this.activeRoom();
    if (!r) return;
    if (r.myRole === 'Owner' && r.members.length > 1) {
      this.transferTargetUserId.set(this.otherActiveRoomMembers()[0]?.userId ?? null);
      this.showTransferLeaveModal.set(true);
      return;
    }
    this.confirmModalState.set({
      title: 'Rời khỏi nhóm',
      message: `Bạn có chắc chắn muốn rời khỏi nhóm "${r.name}"?`,
      confirmLabel: 'Rời nhóm',
      danger: true,
      action: () => {
        this.chatService.leaveRoom(r.id).subscribe({
          next: (res) => {
            if (res.success) {
              this.toastService.show('Đã rời nhóm', res.message, 'info');
              const next = this.chatService.rooms()[0];
              if (next) this.selectRoom(next.id);
            }
          },
          error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể rời nhóm.', 'danger')
        });
      }
    });
  }

  submitTransferAndLeave(): void {
    const rid = this.selectedRoomId();
    const targetId = this.transferTargetUserId();
    if (!rid || !targetId) return;
    this.chatService.transferOwner(rid, targetId).subscribe({
      next: (res) => {
        if (res.success) {
          this.showTransferLeaveModal.set(false);
          this.chatService.leaveRoom(rid).subscribe({
            next: (leaveRes) => {
              if (leaveRes.success) {
                this.toastService.show('Đã rời nhóm', leaveRes.message, 'info');
                const next = this.chatService.rooms()[0];
                if (next) this.selectRoom(next.id);
              }
            }
          });
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể chuyển quyền Trưởng nhóm.', 'danger')
    });
  }

  confirmDissolveGroup(): void {
    const r = this.activeRoom();
    if (!r) return;
    this.confirmModalState.set({
      title: 'Giải tán nhóm chat',
      message: `Nhóm "${r.name}" sẽ bị giải tán vĩnh viễn đối với tất cả thành viên. Hành động này không thể hoàn tác.`,
      confirmLabel: 'Giải tán nhóm',
      danger: true,
      action: () => {
        this.chatService.dissolveRoom(r.id).subscribe({
          next: (res) => {
            if (res.success) {
              this.toastService.show('Đã giải tán', res.message, 'info');
              const next = this.chatService.rooms()[0];
              if (next) this.selectRoom(next.id);
            }
          },
          error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể giải tán nhóm.', 'danger')
        });
      }
    });
  }

  executeConfirmModal(): void {
    const state = this.confirmModalState();
    this.confirmModalState.set(null);
    state?.action();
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

  applyQuickTaskDue(preset: 'today' | 'tomorrow' | 'weekend'): void {
    const d = new Date();
    if (preset === 'tomorrow') d.setDate(d.getDate() + 1);
    else if (preset === 'weekend') {
      const daysUntilSun = (7 - d.getDay()) % 7 || 7;
      d.setDate(d.getDate() + daysUntilSun);
    }
    d.setHours(17, 30, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    this.quickTaskForm.dueDateLocal = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  submitQuickTask(): void {
    const rid = this.selectedRoomId();
    const src = this.taskFromMessage();
    if (!this.quickTaskForm.title.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập tiêu đề công việc.', 'warning');
      return;
    }
    this.chatTaskService
      .createTask({
        title: this.quickTaskForm.title.trim(),
        description: this.quickTaskForm.description.trim() || null,
        assigneeUserId: this.quickTaskForm.assigneeUserId || this.currentUserId(),
        sourceRoomId: rid,
        sourceMessageId: src?.id ?? null,
        priority: this.quickTaskForm.priority,
        dueDate: this.quickTaskForm.dueDateLocal ? new Date(this.quickTaskForm.dueDateLocal).toISOString() : null
      })
      .subscribe({
        next: (res) => {
          if (res.success) {
            this.showCreateTaskDrawer.set(false);
            this.toastService.show('Đã giao việc', res.message, 'success');
          }
        },
        error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo công việc.', 'danger')
      });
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

  relativeTime(iso?: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    if (sameDay) return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Hôm qua';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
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
  readonly isRecordingVoice = signal(false);
  private speechRecognition: any = null;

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

  toggleVoiceToText(): void {
    const w = window as any;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      this.toastService.show('Voice-to-Text', 'Trình duyệt không hỗ trợ Web Speech API.', 'warning');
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

