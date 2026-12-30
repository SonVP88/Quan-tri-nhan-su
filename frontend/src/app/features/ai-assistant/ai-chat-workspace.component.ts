import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  LucideAngularModule,
  Mic,
  MicOff,
  Plus,
  SendHorizontal,
  Sparkles,
  Square,
  Wrench,
  X
} from 'lucide-angular';
import {
  AiActionCard,
  AiActiveModelInfo,
  AiAgentService,
  AiMessageItem,
  AiSelectableModel,
  AiThinkingStep
} from '../../core/services/ai-agent.service';
import { AdminSettingsService } from '../../core/services/admin-settings.service';
import { AuthService } from '../../core/services/auth.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ToastService } from '../../core/services/toast.service';
import { EmployeeListItem } from '../../core/models/core-hr.model';
import { LarkBadgeComponent, LarkButtonComponent } from '../../shared/lark-ui';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';

interface AiSkillDef {
  code: string;
  label: string;
  description: string;
  templateText: string;
  roles?: string[];
}

const ALL_SKILLS: AiSkillDef[] = [
  { code: 'nghi-phep', label: '/nghi-phep', description: 'Soạn đơn xin nghỉ phép & kiểm tra phép tồn', templateText: '/nghi-phep Tôi muốn xin nghỉ phép ' },
  { code: 'hoan-ung', label: '/hoan-ung', description: 'Đọc hóa đơn & tạo đề nghị hoàn ứng chi phí', templateText: '/hoan-ung Tạo đề nghị hoàn ứng cho hóa đơn này ' },
  { code: 'tra-luong', label: '/tra-luong', description: 'Giải thích chi tiết phiếu lương, BHXH & thuế TNCN', templateText: '/tra-luong Giải thích chi tiết phiếu lương gần nhất của tôi' },
  { code: 'duyet-don', label: '/duyet-don', description: 'Xem & xử lý nhanh các đơn đang chờ bạn duyệt', templateText: '/duyet-don Liệt kê các đơn đang chờ tôi duyệt', roles: ['HR', 'Manager', 'Director'] },
  { code: 'soat-luong', label: '/soat-luong', description: 'Đối soát biến động lương, làm thêm giờ & công bất thường', templateText: '/soat-luong Rà soát bảng lương tháng này giúp tôi', roles: ['CB', 'Accountant', 'Director'] },
  { code: 'nhac-viec', label: '/nhac-viec', description: 'Soạn thông báo nhắc việc gửi nhân viên', templateText: '/nhac-viec Nhắc nhân viên ', roles: ['HR', 'Manager', 'Director'] },
  { code: 'giao-viec', label: '/giao-viec', description: 'Giao công việc mới cho nhân viên kèm hạn chót', templateText: '/giao-viec Giao việc cho @' },
  { code: 'hoi-quy-che', label: '/hoi-quy-che', description: 'Tra cứu quy chế, chính sách & lịch nghỉ lễ', templateText: '/hoi-quy-che Quy định về ' }
];

@Component({
  selector: 'app-ai-chat-workspace',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LucideAngularModule, LarkBadgeComponent, LarkButtonComponent],
  template: `
    <div class="flex flex-col h-full bg-lark-surface">
      <!-- Messages Area (full-bleed scrollbar on far right, centered content inside) -->
      <div #scrollContainer class="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-6 py-5">
        <div class="space-y-6" [ngClass]="centered ? 'max-w-[800px] mx-auto w-full' : ''">
        @if (messages().length === 0 && !streaming()) {
          <div class="py-10 text-center space-y-4">
            <div class="w-12 h-12 rounded-2xl bg-lark-light text-lark-primary mx-auto flex items-center justify-center shadow-xs">
              <lucide-icon [img]="SparklesIcon" class="w-5 h-5"></lucide-icon>
            </div>
            <div>
              <h3 class="text-[16px] font-semibold text-lark-text">Trợ lý AI Nhân sự QTNSHRM</h3>
              <p class="text-[13px] text-lark-subtext mt-1 max-w-md mx-auto">
                Gõ <code class="px-1.5 py-0.5 rounded bg-lark-canvas text-lark-primary font-mono">/</code> để chọn kỹ năng,
                <code class="px-1.5 py-0.5 rounded bg-lark-canvas text-lark-primary font-mono">&#64;</code> để nhắc nhân viên,
                hoặc bấm <code class="px-1.5 py-0.5 rounded bg-lark-canvas text-lark-primary font-mono">+</code> để tải ảnh hóa đơn.
              </p>
            </div>
            <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
              @for (s of visibleSkills().slice(0, 4); track s.code) {
                <button
                  type="button"
                  (click)="applySkill(s)"
                  class="px-3 py-1.5 rounded-full border border-lark-border bg-lark-canvas/60 hover:bg-lark-light hover:border-lark-primary/40 text-[12px] text-lark-text transition-colors"
                >
                  <span class="font-semibold text-lark-primary">{{ s.label }}</span> · {{ s.description }}
                </button>
              }
            </div>
          </div>
        }

        @for (msg of messages(); track msg.id; let isLast = $last) {
          @if (msg.role === 'user') {
            <div class="flex flex-col items-end gap-1">
              <div class="max-w-[80%] rounded-[16px] rounded-tr-[4px] bg-lark-primary text-white px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap shadow-xs">
                {{ msg.content }}
              </div>
              <span class="text-[12px] text-lark-muted px-1">{{ formatMessageTime(msg.createdAt) }}</span>
            </div>
          } @else {
            <div class="flex items-start gap-3">
              <div class="w-7 h-7 rounded-full bg-gradient-to-br from-[#3370FF] to-[#5B8EFF] text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                <lucide-icon [img]="SparklesIcon" class="w-3.5 h-3.5"></lucide-icon>
              </div>
              <div class="flex-1 min-w-0 space-y-2.5">
                <!-- Collapsible Thinking Steps -->
                @if ((msg.thinkingSteps?.length || 0) > 0 || msg.durationMs) {
                  <div class="text-[12px]">
                    <button
                      type="button"
                      (click)="toggleThinking(msg.id)"
                      class="inline-flex items-center gap-1.5 text-lark-muted hover:text-lark-text transition-colors"
                    >
                      <span>Đã xử lý trong {{ formatDuration(msg.durationMs) }}</span>
                      @if (msg.modelUsed) {
                        <span class="px-1.5 py-0.2 rounded bg-lark-canvas border border-lark-border text-[12px] font-mono text-lark-subtext">{{ msg.modelUsed }}</span>
                      }
                      <span class="text-[12px] text-lark-muted">· {{ formatMessageTime(msg.createdAt) }}</span>
                      <lucide-icon [img]="isThinkingOpen(msg.id) ? ChevronDownIcon : ChevronRightIcon" class="w-3.5 h-3.5"></lucide-icon>
                    </button>
                    @if (isThinkingOpen(msg.id) && (msg.thinkingSteps?.length || 0) > 0) {
                      <div class="mt-1.5 pl-3 border-l-2 border-lark-border space-y-1.5 py-1">
                        @for (step of msg.thinkingSteps!; track $index) {
                          <div class="flex items-center gap-1.5 text-lark-subtext">
                            @if (step.type === 'policy') {
                              <span>📖</span>
                            } @else {
                              <lucide-icon [img]="WrenchIcon" class="w-3 h-3 text-lark-primary"></lucide-icon>
                            }
                            <span>{{ step.label }}</span>
                          </div>
                        }
                      </div>
                    }
                  </div>
                }

                <!-- Markdown Content -->
                <div
                  class="text-[14px] text-lark-text leading-[1.65] ai-markdown"
                  [innerHTML]="renderMarkdown(msg.content)"
                ></div>

                <!-- Interactive Action Card -->
                @if (msg.actionCard; as card) {
                  <div
                    class="rounded-[10px] border p-4 bg-lark-surface space-y-3 transition-opacity"
                    [ngClass]="
                      msg.actionStatus === 'Confirmed'
                        ? 'border-emerald-300 bg-emerald-50/20'
                        : msg.actionStatus === 'Cancelled'
                          ? 'border-lark-border opacity-60'
                          : 'border-[#3370FF]/35 shadow-sm'
                    "
                  >
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <div class="text-[14px] font-semibold text-lark-text">{{ card.title }}</div>
                        <div class="text-[12px] text-lark-subtext mt-0.5">{{ card.summary }}</div>
                      </div>
                      @if (msg.actionStatus === 'Confirmed') {
                        <lark-badge variant="success">Đã thực hiện ✅</lark-badge>
                      } @else if (msg.actionStatus === 'Cancelled') {
                        <lark-badge variant="neutral">Đã hủy</lark-badge>
                      } @else {
                        <lark-badge variant="info">Chờ xác nhận</lark-badge>
                      }
                    </div>

                    @if (cardSummaryRows(card).length > 0) {
                      <div class="rounded-[6px] bg-lark-canvas/60 border border-lark-border divide-y divide-lark-border text-[12px]">
                        @for (row of cardSummaryRows(card); track $index) {
                          <div class="px-3 py-1.5 flex items-center justify-between gap-3">
                            <span class="text-lark-subtext">{{ row.label }}</span>
                            <span class="font-medium text-lark-text text-right">{{ row.value }}</span>
                          </div>
                        }
                      </div>
                    }

                    @if (msg.actionStatus === 'Pending') {
                      <div class="flex items-center justify-end gap-2 pt-1">
                        <lark-button variant="secondary" size="sm" [loading]="actingMsgId() === msg.id" (click)="cancelAction(msg)">
                          Hủy
                        </lark-button>
                        <lark-button variant="primary" size="sm" [loading]="actingMsgId() === msg.id" (click)="confirmAction(msg)">
                          Xác nhận thực hiện
                        </lark-button>
                      </div>
                    } @else if (msg.actionStatus === 'Confirmed' && (card.type === 'CreateApproval' || card.type === 'ApproveOrReject')) {
                      <div class="pt-1">
                        <a routerLink="/approvals" class="text-[12px] font-medium text-lark-primary hover:underline">
                          Mở Trung tâm Phê duyệt →
                        </a>
                      </div>
                    } @else if (msg.actionStatus === 'Confirmed' && card.type === 'SendDirectMessage') {
                      <div class="pt-1">
                        <button
                          type="button"
                          (click)="openDirectRoom(msg, card)"
                          class="px-3 py-1.5 rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[12px] font-medium inline-flex items-center gap-1 transition-colors"
                        >
                          Mở hộp thoại →
                        </button>
                      </div>
                    } @else if (msg.actionStatus === 'Confirmed' && card.type === 'CreateTask') {
                      <div class="pt-1">
                        <a routerLink="/tasks" class="text-[12px] font-medium text-lark-primary hover:underline">
                          Mở công việc →
                        </a>
                      </div>
                    }
                  </div>
                }

                <!-- Footer: Copy + Quick Follow-up Chips (chips only on the latest message) -->
                <div class="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    data-testid="ai-copy-btn"
                    (click)="copyText(msg.content, msg.id)"
                    class="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] text-[12px] transition-colors"
                    [ngClass]="copiedMsgId() === msg.id ? 'text-lark-success bg-lark-successBg font-medium' : 'text-lark-muted hover:text-lark-text hover:bg-lark-rowHover'"
                  >
                    <lucide-icon [img]="copiedMsgId() === msg.id ? CheckIcon : CopyIcon" class="w-3 h-3"></lucide-icon>
                    {{ copiedMsgId() === msg.id ? 'Đã sao chép' : 'Sao chép' }}
                  </button>
                  @if (isLast && !streaming()) {
                    @for (q of followUpSuggestions(msg); track $index) {
                      <button
                        type="button"
                        (click)="sendQuickPrompt(q)"
                        class="px-2.5 py-1 rounded-full border border-lark-border bg-lark-canvas/50 hover:bg-lark-light text-[12px] text-lark-subtext hover:text-lark-primary transition-colors"
                      >
                        {{ q }}
                      </button>
                    }
                  }
                </div>
              </div>
            </div>
          }
        }

        <!-- Streaming Assistant Bubble -->
        @if (streaming()) {
          <div class="flex items-start gap-3">
            <div class="w-7 h-7 rounded-full bg-gradient-to-br from-[#3370FF] to-[#5B8EFF] text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
              <lucide-icon [img]="SparklesIcon" class="w-3.5 h-3.5 animate-pulse"></lucide-icon>
            </div>
            <div class="flex-1 min-w-0 space-y-2">
              <div class="inline-flex items-center gap-2 text-[12px] text-lark-primary font-medium">
                <lucide-icon [img]="LoaderIcon" class="w-3.5 h-3.5 animate-spin"></lucide-icon>
                <span>{{ activeThinkingLabel() }}</span>
              </div>
              @if (streamingContent()) {
                <div
                  class="text-[14px] text-lark-text leading-[1.65] ai-markdown"
                  [innerHTML]="renderMarkdown(streamingContent())"
                ></div>
              }
            </div>
          </div>
        }
        </div>
      </div>

      <!-- Smart Input Box -->
      <div class="px-4 sm:px-6 pb-4 pt-2 bg-lark-surface shrink-0" [ngClass]="centered ? '' : 'border-t border-lark-border pt-3'">
        <div class="relative" [ngClass]="centered ? 'max-w-[800px] mx-auto w-full' : ''">
        <!-- @Mention Autocomplete Popover -->
        @if (showMentionPopover()) {
          <div class="absolute bottom-full left-0 right-0 mb-2 bg-lark-surface border border-lark-border rounded-[10px] shadow-lg max-h-56 overflow-y-auto custom-scrollbar z-30">
            <div class="px-3 py-1.5 text-[12px] font-semibold text-lark-muted border-b border-lark-border bg-lark-canvas/40">
              Nhắc đến nhân viên (&#64;)
            </div>
            @if (mentionResults().length === 0) {
              <div class="p-3 text-[13px] text-lark-muted">Không tìm thấy nhân viên phù hợp.</div>
            } @else {
              @for (emp of mentionResults(); track emp.id) {
                <button
                  type="button"
                  (click)="selectMention(emp)"
                  class="w-full text-left px-3 py-2 hover:bg-[#EBF2FF] flex items-center gap-2.5 text-[13px]"
                >
                  <span class="w-6 h-6 rounded-full bg-lark-light text-lark-primary text-[12px] font-semibold flex items-center justify-center shrink-0">
                    {{ emp.fullName.slice(0, 2).toUpperCase() }}
                  </span>
                  <div class="min-w-0">
                    <div class="font-medium text-lark-text truncate">{{ emp.fullName }}</div>
                    <div class="text-[12px] text-lark-muted truncate">{{ emp.employeeCode }} · {{ emp.departmentName }}</div>
                  </div>
                </button>
              }
            }
          </div>
        }

        <!-- /Skill Autocomplete Popover -->
        @if (showSkillPopover()) {
          <div class="absolute bottom-full left-0 right-0 mb-2 bg-lark-surface border border-lark-border rounded-[10px] shadow-lg max-h-60 overflow-y-auto custom-scrollbar z-30">
            <div class="px-3 py-1.5 text-[12px] font-semibold text-lark-muted border-b border-lark-border bg-lark-canvas/40">
              Kỹ năng AI (/)
            </div>
            @for (sk of filteredSkillsPopover(); track sk.code) {
              <button
                type="button"
                (click)="applySkill(sk)"
                class="w-full text-left px-3 py-2 hover:bg-[#EBF2FF] flex items-center justify-between gap-2 text-[13px]"
              >
                <div>
                  <span class="font-semibold text-lark-primary font-mono">{{ sk.label }}</span>
                  <span class="text-lark-subtext ml-2 text-[12px]">{{ sk.description }}</span>
                </div>
              </button>
            }
          </div>
        }

        <!-- Model Switcher Popover -->
        @if (showModelPopover()) {
          <div class="absolute bottom-full right-0 mb-2 w-80 max-w-full bg-lark-surface border border-lark-border rounded-[10px] shadow-lg max-h-72 overflow-y-auto custom-scrollbar z-40">
            <div class="px-3 py-2 text-[12px] font-semibold text-lark-subtext border-b border-lark-border bg-lark-canvas/60 flex items-center justify-between">
              <span>Chọn mô hình AI</span>
              <button type="button" (click)="showModelPopover.set(false)" class="text-lark-muted hover:text-lark-text">
                <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
              </button>
            </div>

            <div class="p-1.5 space-y-0.5">
              <button
                type="button"
                (click)="selectModel(null)"
                class="w-full text-left px-2.5 py-2 rounded-[6px] hover:bg-lark-rowHover flex items-center justify-between gap-2 text-[13px] transition-colors"
                [ngClass]="!selectedModel() ? 'bg-lark-light/70 text-lark-primary font-medium' : 'text-lark-text'"
              >
                <div class="min-w-0">
                  <div class="truncate">Tự động theo tác vụ (Auto)</div>
                  <div class="text-[12px] text-lark-muted truncate">Tự chọn Chat / Agent model mặc định</div>
                </div>
                @if (!selectedModel()) {
                  <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-lark-primary shrink-0"></lucide-icon>
                }
              </button>

              @if (availableModels().length > 0) {
                <div class="my-1 border-t border-lark-border/70"></div>
                @for (m of availableModels(); track m.providerId + ':' + m.modelName) {
                  <button
                    type="button"
                    (click)="selectModel(m)"
                    class="w-full text-left px-2.5 py-2 rounded-[6px] hover:bg-lark-rowHover flex items-center justify-between gap-2 text-[13px] transition-colors"
                    [ngClass]="isModelSelected(m) ? 'bg-lark-light/70 text-lark-primary font-medium' : 'text-lark-text'"
                  >
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5">
                        <span class="truncate font-mono text-[12px]">{{ m.modelName }}</span>
                        <span class="px-1.5 py-0.2 rounded bg-lark-canvas border border-lark-border text-[12px] text-lark-subtext shrink-0">{{ m.tag }}</span>
                      </div>
                      <div class="text-[12px] text-lark-muted truncate">{{ m.providerName }} · {{ m.providerType }}</div>
                    </div>
                    @if (isModelSelected(m)) {
                      <lucide-icon [img]="CheckIcon" class="w-4 h-4 text-lark-primary shrink-0"></lucide-icon>
                    }
                  </button>
                }
              } @else {
                <div class="px-2.5 py-3 text-[12px] text-lark-muted text-center">
                  Chưa có model nào được cấu hình trong Quản trị AI.
                </div>
              }
            </div>
          </div>
        }

        @if (readOnly) {
          <div class="rounded-[12px] border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-center text-[13px] text-amber-800">
            Chế độ chỉ xem lịch sử hội thoại của nhân viên khác (không thể gửi tin nhắn vào hội thoại này).
          </div>
        } @else {
        <div
          class="rounded-[16px] border border-lark-border focus-within:border-lark-primary shadow-sm focus-within:shadow-md transition-all bg-lark-canvas/35 focus-within:bg-lark-surface overflow-hidden"
        >
          <!-- Tier 1: Image preview + Mention chips + Textarea -->
          @if (imagePreview() || mentionedEmployees().length > 0) {
            <div class="px-3 pt-2.5 flex flex-wrap items-center gap-2">
              @if (imagePreview()) {
                <div class="relative inline-block">
                  <img [src]="imagePreview()" alt="Attachment" class="h-14 w-14 object-cover rounded-[6px] border border-lark-border" />
                  <button
                    type="button"
                    (click)="imagePreview.set(null)"
                    class="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-lark-danger text-white flex items-center justify-center text-[12px]"
                  >
                    <lucide-icon [img]="XIcon" class="w-3 h-3"></lucide-icon>
                  </button>
                </div>
              }
              @for (m of mentionedEmployees(); track m.id) {
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EBF2FF] text-lark-primary text-[12px] font-medium">
                  &#64;{{ m.fullName }}
                  <button type="button" (click)="removeMention(m.id)" class="hover:text-lark-danger">
                    <lucide-icon [img]="XIcon" class="w-3 h-3"></lucide-icon>
                  </button>
                </span>
              }
            </div>
          }

          <textarea
            #promptBox
            [(ngModel)]="inputText"
            (input)="onInputChanged()"
            (keydown)="onKeyDown($event)"
            rows="2"
            placeholder="Hỏi AI về phép, lương, quy chế hoặc gõ / để dùng kỹ năng..."
            class="lark-search-input w-full px-4 pt-3 pb-1.5 text-[14px] text-lark-text placeholder:text-lark-muted bg-transparent resize-none focus:outline-none border-0 max-h-36"
          ></textarea>

          <!-- Tier 2: Action Bar -->
          <div class="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <label
                class="w-7 h-7 rounded-[6px] border border-lark-border hover:bg-lark-rowHover flex items-center justify-center text-lark-subtext cursor-pointer"
                title="Đính kèm ảnh hóa đơn / CCCD"
              >
                <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
                <input type="file" accept="image/*" class="hidden" (change)="onImageSelected($event)" />
              </label>

              <select
                [(ngModel)]="executionMode"
                class="h-[28px] px-2 rounded-[6px] border border-lark-border bg-lark-canvas/60 text-[12px] font-medium text-lark-text"
              >
                <option value="Agent">Hỏi khi cần</option>
                <option value="Chat">Chỉ tra cứu</option>
              </select>
            </div>

            <div class="flex items-center gap-1.5 min-w-0 ml-auto">
              <button
                type="button"
                (click)="toggleModelPopover()"
                class="hidden sm:inline-flex items-center gap-1 px-2.5 h-[28px] rounded-[6px] bg-lark-canvas hover:bg-lark-rowHover border border-lark-border/80 hover:border-lark-primary/50 text-[12px] font-medium text-lark-subtext hover:text-lark-text transition-colors min-w-0 max-w-[230px]"
                title="Bấm để chuyển mô hình AI"
              >
                <span class="truncate">{{ activeModelBadge() }}</span>
                <lucide-icon [img]="ChevronDownIcon" class="w-3.5 h-3.5 shrink-0 text-lark-muted"></lucide-icon>
              </button>

              <button
                type="button"
                (click)="toggleVoiceInput()"
                class="w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors"
                [ngClass]="listening() ? 'bg-lark-dangerBg text-lark-danger animate-pulse' : 'text-lark-subtext hover:bg-lark-rowHover'"
                title="Nhập giọng nói (tiếng Việt)"
              >
                <lucide-icon [img]="listening() ? MicOffIcon : MicIcon" class="w-4 h-4"></lucide-icon>
              </button>

              @if (streaming()) {
                <button
                  type="button"
                  data-testid="ai-stop-btn"
                  (click)="stopStreaming()"
                  class="h-[28px] px-3 rounded-[6px] bg-lark-dangerBg hover:bg-lark-danger text-lark-danger hover:text-white border border-lark-danger/30 text-[12px] font-medium inline-flex items-center gap-1 transition-colors"
                  title="Dừng phản hồi AI"
                >
                  <lucide-icon [img]="StopIcon" class="w-3 h-3 fill-current"></lucide-icon>
                  Dừng
                </button>
              } @else {
                <button
                  type="button"
                  data-testid="ai-send-btn"
                  [disabled]="!inputText.trim() && !imagePreview()"
                  (click)="sendMessage()"
                  class="h-[28px] px-3 rounded-[6px] bg-lark-primary hover:bg-lark-hover disabled:opacity-40 text-white text-[12px] font-medium inline-flex items-center gap-1 transition-colors"
                >
                  <lucide-icon [img]="SendIcon" class="w-3.5 h-3.5"></lucide-icon>
                  Gửi
                </button>
              }
            </div>
          </div>
        </div>
        }
        </div>
      </div>
    </div>
  `
})
export class AiChatWorkspaceComponent implements OnInit, OnChanges {
  private readonly aiService = inject(AiAgentService);
  private readonly authService = inject(AuthService);
  private readonly coreHrService = inject(CoreHrService);
  private readonly chatSignalRService = inject(ChatSignalRService);
  private readonly adminSettingsService = inject(AdminSettingsService);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly roleLabels = new StatusTranslatePipe();
  private readonly confirmedRoomIds = signal<Record<number, number>>({});

  @Input() conversationId: number | null = null;
  @Input() readOnly = false;
  @Input() centered = false;
  @Output() conversationCreated = new EventEmitter<number>();

  @ViewChild('scrollContainer') scrollContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('promptBox') promptBox?: ElementRef<HTMLTextAreaElement>;

  readonly SparklesIcon = Sparkles;
  readonly PlusIcon = Plus;
  readonly SendIcon = SendHorizontal;
  readonly MicIcon = Mic;
  readonly MicOffIcon = MicOff;
  readonly CopyIcon = Copy;
  readonly ChevronDownIcon = ChevronDown;
  readonly ChevronRightIcon = ChevronRight;
  readonly WrenchIcon = Wrench;
  readonly LoaderIcon = Loader2;
  readonly XIcon = X;
  readonly CheckIcon = Check;
  readonly StopIcon = Square;

  readonly messages = signal<AiMessageItem[]>([]);
  readonly streaming = signal(false);
  readonly streamingContent = signal('');
  readonly activeThinkingLabel = signal('Đang suy nghĩ...');
  readonly actingMsgId = signal<number | null>(null);
  readonly copiedMsgId = signal<number | null>(null);
  readonly expandedThinking = signal<Set<number>>(new Set());

  readonly imagePreview = signal<string | null>(null);
  readonly mentionedEmployees = signal<EmployeeListItem[]>([]);
  readonly mentionResults = signal<EmployeeListItem[]>([]);
  readonly showMentionPopover = signal(false);
  readonly showSkillPopover = signal(false);
  readonly skillQuery = signal('');
  readonly enabledSkills = signal<string[] | null>(null);
  readonly activeModelInfo = signal<AiActiveModelInfo | null>(null);
  readonly showModelPopover = signal(false);
  readonly selectedModel = signal<AiSelectableModel | null>(null);
  readonly availableModels = computed(() => this.activeModelInfo()?.availableModels ?? []);
  readonly listening = signal(false);

  inputText = '';
  executionMode: 'Agent' | 'Chat' = 'Agent';
  selectedSkillCode: string | null = null;
  private speechRec: unknown = null;
  private abortController: AbortController | null = null;
  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;

  readonly visibleSkills = computed(() => {
    const enabled = this.enabledSkills();
    return ALL_SKILLS.filter((s) => {
      if (s.roles && !this.authService.hasRole(s.roles)) return false;
      if (enabled && enabled.length > 0 && !enabled.includes(s.code)) return false;
      return true;
    });
  });

  readonly filteredSkillsPopover = computed(() => {
    const q = this.skillQuery().toLowerCase();
    return this.visibleSkills().filter((s) =>
      !q || s.code.includes(q) || s.description.toLowerCase().includes(q)
    );
  });

  activeModelBadge(): string {
    const picked = this.selectedModel();
    if (picked) {
      return `${picked.providerName} · ${picked.modelName}`;
    }
    const info = this.activeModelInfo();
    const isAgent = !!this.imagePreview() || this.executionMode === 'Agent' || this.selectedSkillCode === 'soat-luong' || this.selectedSkillCode === 'hoan-ung';
    if (!info) return isAgent ? 'Chế độ tác vụ' : 'Chế độ hỏi đáp';
    if (!info.configured) return this.authService.hasPermission('system.roles_manage') ? 'Chưa cấu hình khóa API' : 'Trợ lý chưa được bật';
    const model = (isAgent ? info.agentModel : info.chatModel) || info.chatModel || info.agentModel;
    return `${info.providerName} · ${model}`;
  }

  toggleModelPopover(): void {
    this.showMentionPopover.set(false);
    this.showSkillPopover.set(false);
    this.showModelPopover.update((v) => !v);
  }

  selectModel(model: AiSelectableModel | null): void {
    this.selectedModel.set(model);
    this.showModelPopover.set(false);
    try {
      if (model) {
        localStorage.setItem('qtnshrm_ai_selected_model', JSON.stringify({ providerId: model.providerId, modelName: model.modelName }));
      } else {
        localStorage.removeItem('qtnshrm_ai_selected_model');
      }
    } catch { /* ignore storage errors */ }
  }

  isModelSelected(model: AiSelectableModel): boolean {
    const cur = this.selectedModel();
    return !!cur && cur.providerId === model.providerId && cur.modelName === model.modelName;
  }

  ngOnInit(): void {
    this.aiService.getActiveModelInfo().subscribe({
      next: (r) => {
        if (r.success && r.data) {
          this.activeModelInfo.set(r.data);
          try {
            const savedRaw = localStorage.getItem('qtnshrm_ai_selected_model');
            if (savedRaw && r.data.availableModels?.length) {
              const saved = JSON.parse(savedRaw) as { providerId?: string; modelName?: string };
              const matched = r.data.availableModels.find(
                (m) => m.providerId === saved.providerId && m.modelName === saved.modelName
              );
              if (matched) this.selectedModel.set(matched);
            }
          } catch { /* ignore */ }
        }
      },
      error: () => { /* ignore */ }
    });
    this.adminSettingsService.getPublicSettings().subscribe((r) => {
      if (r.success && r.data?.enabledAiSkills) {
        this.enabledSkills.set(r.data.enabledAiSkills);
      }
    });
    if (this.conversationId) {
      this.loadMessages(this.conversationId);
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['conversationId'] && !changes['conversationId'].firstChange) {
      if (this.conversationId) {
        this.loadMessages(this.conversationId);
      } else {
        this.messages.set([]);
      }
    }
  }

  private loadMessages(convId: number): void {
    this.aiService.getMessages(convId).subscribe((res) => {
      if (res.success) {
        const parsed = res.data.map((m) => ({
          ...m,
          thinkingSteps: m.thinkingStepsJson ? this.safeParse<AiThinkingStep[]>(m.thinkingStepsJson, []) : [],
          actionCard: m.actionCardJson ? this.safeParse<AiActionCard | null>(m.actionCardJson, null) : null
        }));
        this.messages.set(parsed);
        this.scrollToBottom();
      }
    });
  }

  onInputChanged(): void {
    const el = this.promptBox?.nativeElement;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
    }

    const matchMention = /(?:^|\s)@([^\s@/]*)$/.exec(this.inputText);
    if (matchMention) {
      this.showSkillPopover.set(false);
      this.showMentionPopover.set(true);
      this.coreHrService.getEmployees({ page: 1, pageSize: 8, search: matchMention[1] }).subscribe((r) => {
        if (r.success && r.data) this.mentionResults.set(r.data.items);
      });
      return;
    }
    this.showMentionPopover.set(false);

    const matchSkill = /(?:^|\s)\/([a-zA-Z0-9-]*)$/.exec(this.inputText);
    if (matchSkill) {
      this.skillQuery.set(matchSkill[1]);
      this.showSkillPopover.set(true);
      return;
    }
    this.showSkillPopover.set(false);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  selectMention(emp: EmployeeListItem): void {
    this.inputText = this.inputText.replace(/@([^\s@/]*)$/, `@${emp.fullName} `);
    if (!this.mentionedEmployees().some((x) => x.id === emp.id)) {
      this.mentionedEmployees.update((list) => [...list, emp]);
    }
    this.showMentionPopover.set(false);
    this.promptBox?.nativeElement?.focus();
  }

  removeMention(id: number): void {
    this.mentionedEmployees.update((list) => list.filter((x) => x.id !== id));
  }

  applySkill(sk: AiSkillDef): void {
    this.selectedSkillCode = sk.code;
    if (this.inputText.match(/\/([a-zA-Z0-9-]*)$/)) {
      this.inputText = this.inputText.replace(/\/([a-zA-Z0-9-]*)$/, sk.templateText);
    } else {
      this.inputText = sk.templateText;
    }
    this.showSkillPopover.set(false);
    this.promptBox?.nativeElement?.focus();
  }

  onImageSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      this.toastService.show('Ảnh quá lớn', 'Vui lòng chọn ảnh dưới 5MB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => this.imagePreview.set(reader.result as string);
    reader.readAsDataURL(file);
  }

  toggleVoiceInput(): void {
    const w = window as unknown as {
      SpeechRecognition?: new () => { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void; stop: () => void };
      webkitSpeechRecognition?: new () => { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void; stop: () => void };
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      this.toastService.show('Không hỗ trợ', 'Trình duyệt không hỗ trợ nhận diện giọng nói.', 'warning');
      return;
    }

    if (this.listening() && this.speechRec) {
      (this.speechRec as { stop: () => void }).stop();
      this.listening.set(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript;
      if (text) this.inputText = `${this.inputText} ${text}`.trim();
    };
    rec.onend = () => this.listening.set(false);
    this.speechRec = rec;
    this.listening.set(true);
    rec.start();
  }

  sendQuickPrompt(prompt: string): void {
    this.inputText = prompt;
    this.sendMessage();
  }

  async sendMessage(): Promise<void> {
    const text = this.inputText.trim();
    const img = this.imagePreview();
    if ((!text && !img) || this.streaming()) return;

    const userMsg: AiMessageItem = {
      id: Date.now(),
      conversationId: this.conversationId || 0,
      role: 'user',
      content: text || '[Đã gửi ảnh chứng từ]',
      createdAt: new Date().toISOString()
    };
    this.messages.update((list) => [...list, userMsg]);
    this.scrollToBottom();

    const mentionIds = this.mentionedEmployees().map((m) => m.id);
    const skill = this.selectedSkillCode;
    this.inputText = '';
    this.imagePreview.set(null);
    this.mentionedEmployees.set([]);
    this.selectedSkillCode = null;
    this.showMentionPopover.set(false);
    this.showSkillPopover.set(false);
    this.showModelPopover.set(false);

    this.streaming.set(true);
    this.streamingContent.set('');
    this.activeThinkingLabel.set('Đang phân tích yêu cầu...');

    const steps: AiThinkingStep[] = [];
    let pendingCard: AiActionCard | null = null;
    let finished = false;
    const pickedModel = this.selectedModel();
    this.abortController = new AbortController();

    try {
      await this.aiService.streamChat(
        {
          conversationId: this.conversationId,
          message: text || 'Phân tích ảnh đính kèm giúp tôi',
          mentionedEmployeeIds: mentionIds,
          skillCode: skill,
          mode: this.executionMode,
          imageBase64: img,
          providerId: pickedModel?.providerId ?? null,
          modelName: pickedModel?.modelName ?? null
        },
        {
          onStatus: (d) => {
            if (!this.conversationId && d.conversationId) {
              this.conversationId = d.conversationId;
              this.conversationCreated.emit(d.conversationId);
            }
          },
          onThinkingStep: (s) => {
            steps.push(s);
            this.activeThinkingLabel.set(s.label);
          },
          onChunk: (chunk) => {
            this.streamingContent.update((prev) => prev + chunk);
            this.scrollToBottom();
          },
          onActionCard: (card) => {
            pendingCard = card;
          },
          onDone: (d) => {
            finished = true;
            this.streaming.set(false);
            const aiMsg: AiMessageItem = {
              id: d.messageId,
              conversationId: d.conversationId,
              role: 'assistant',
              content: this.streamingContent(),
              thinkingSteps: steps,
              actionCard: pendingCard,
              actionStatus: pendingCard ? 'Pending' : null,
              durationMs: d.durationMs,
              modelUsed: d.modelUsed,
              createdAt: new Date().toISOString()
            };
            this.messages.update((list) => [...list, aiMsg]);
            this.streamingContent.set('');
            this.scrollToBottom();
          },
          onError: (errMsg) => {
            finished = true;
            this.streaming.set(false);
            this.streamingContent.set('');
            this.toastService.show('Lỗi Trợ lý AI', errMsg, 'danger');
          }
        },
        this.abortController.signal
      );
    } catch (err: unknown) {
      const isAbort = (err instanceof DOMException && err.name === 'AbortError')
        || (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError');
      if (!finished && !isAbort) {
        const msg = err instanceof Error ? err.message : 'Không nhận được phản hồi từ AI.';
        this.toastService.show('Lỗi Trợ lý AI', msg, 'danger');
      }
    } finally {
      this.abortController = null;
      if (this.streaming()) {
        this.streaming.set(false);
        this.streamingContent.set('');
      }
    }
  }

  stopStreaming(): void {
    if (!this.streaming()) return;
    const partial = this.streamingContent().trim();
    this.abortController?.abort();
    this.abortController = null;
    this.streaming.set(false);
    this.streamingContent.set('');
    if (partial) {
      this.messages.update((list) => [
        ...list,
        {
          id: Date.now(),
          conversationId: this.conversationId || 0,
          role: 'assistant',
          content: `${partial}\n\n_(Đã dừng theo yêu cầu)_`,
          createdAt: new Date().toISOString()
        }
      ]);
      this.scrollToBottom();
    }
  }

  confirmAction(msg: AiMessageItem): void {
    this.actingMsgId.set(msg.id);
    this.aiService.confirmAction(msg.id).subscribe({
      next: (res) => {
        this.actingMsgId.set(null);
        if (res.success) {
          const roomId = (res.data?.result as { roomId?: number } | null)?.roomId;
          if (roomId) {
            this.confirmedRoomIds.update((map) => ({ ...map, [msg.id]: roomId }));
          }
          this.messages.update((list) =>
            list.map((m) => (m.id === msg.id ? { ...m, actionStatus: 'Confirmed' } : m))
          );
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: () => this.actingMsgId.set(null)
    });
  }

  cancelAction(msg: AiMessageItem): void {
    this.actingMsgId.set(msg.id);
    this.aiService.cancelAction(msg.id).subscribe({
      next: (res) => {
        this.actingMsgId.set(null);
        if (res.success) {
          this.messages.update((list) =>
            list.map((m) => (m.id === msg.id ? { ...m, actionStatus: 'Cancelled' } : m))
          );
        }
      },
      error: () => this.actingMsgId.set(null)
    });
  }

  toggleThinking(id: number): void {
    this.expandedThinking.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  isThinkingOpen(id: number): boolean {
    return this.expandedThinking().has(id);
  }

  formatDuration(ms?: number | null): string {
    if (!ms) return '1 giây';
    return `${Math.max(0.1, ms / 1000).toFixed(1)} giây`;
  }

  formatMessageTime(iso?: string | null): string {
    if (!iso) return '';
    const normalized = /[zZ]$|[+-]\d{2}:\d{2}$/.test(iso) ? iso : `${iso}Z`;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit'
    });
  }

  copyText(text: string, msgId?: number): void {
    navigator.clipboard?.writeText(text);
    if (msgId != null) {
      this.copiedMsgId.set(msgId);
      if (this.copyResetTimer) clearTimeout(this.copyResetTimer);
      this.copyResetTimer = setTimeout(() => this.copiedMsgId.set(null), 2000);
    }
    this.toastService.show('Đã sao chép', 'Nội dung đã được sao chép.', 'info');
  }

  followUpSuggestions(msg: AiMessageItem): string[] {
    if (msg.actionCard?.type === 'CreateApproval') return ['Xem danh sách đơn của tôi', 'Kiểm tra lại quỹ phép năm'];
    return ['Xem quỹ phép & bảng công tháng này', 'Tra cứu quy chế nghỉ phép'];
  }

  cardSummaryRows(card: AiActionCard): { label: string; value: string }[] {
    const rows: { label: string; value: string }[] = [];
    const p = card.payload || {};
    if (card.type === 'CreateApproval') {
      const req = (p['request'] as Record<string, unknown>) || {};
      if (req['requestType']) rows.push({ label: 'Loại đơn', value: String(req['requestType']) });
      if (req['startDate']) rows.push({ label: 'Thời gian', value: `${req['startDate']}${req['endDate'] ? ' → ' + req['endDate'] : ''}` });
      if (req['totalAmount']) rows.push({ label: 'Tổng tiền', value: `${Number(req['totalAmount']).toLocaleString('vi-VN')} ₫` });
      const steps = (p['approvalSteps'] as { stepOrder: number; approverName: string; stepRole: string }[]) || [];
      if (steps.length > 0) rows.push({ label: 'Luồng duyệt dự kiến', value: steps.map((s) => `${s.approverName} (${this.roleLabels.transform(s.stepRole, 'ROLE')})`).join(' → ') });
    } else if (card.type === 'ApproveOrReject') {
      if (p['requestCode']) rows.push({ label: 'Mã đơn', value: String(p['requestCode']) });
      if (p['action']) rows.push({ label: 'Hành động', value: p['action'] === 'Reject' ? 'Từ chối' : 'Phê duyệt' });
      if (p['comment']) rows.push({ label: 'Ghi chú', value: String(p['comment']) });
    } else if (card.type === 'SendNotification') {
      const recips = (p['recipients'] as { fullName: string; department: string }[]) || [];
      if (recips.length > 0) rows.push({ label: 'Người nhận', value: recips.map((r) => `${r.fullName} (${r.department})`).join(', ') });
      if (p['message']) rows.push({ label: 'Nội dung', value: String(p['message']) });
    } else if (card.type === 'SendDirectMessage') {
      const name = p['fullName'] ? String(p['fullName']) : 'Đồng nghiệp';
      const dept = p['department'] ? ` · ${p['department']}` : '';
      const email = p['email'] ? ` (${p['email']})` : '';
      rows.push({ label: 'Người nhận', value: `${name}${dept}${email}` });
      if (p['message']) rows.push({ label: 'Nội dung tin nhắn', value: String(p['message']) });
      rows.push({ label: 'Lưu ý', value: 'Gửi dưới danh nghĩa tài khoản của bạn' });
    } else if (card.type === 'CreateTask') {
      if (p['title']) rows.push({ label: 'Tiêu đề', value: String(p['title']) });
      if (p['assigneeName']) rows.push({ label: 'Người thực hiện', value: `${p['assigneeName']}${p['department'] ? ' · ' + p['department'] : ''}` });
      if (p['dueDate']) rows.push({ label: 'Hạn chót', value: new Date(String(p['dueDate'])).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) });
      if (p['priority']) rows.push({ label: 'Mức ưu tiên', value: String(p['priority']) });
    }
    return rows;
  }

  openDirectRoom(msg: AiMessageItem, card: AiActionCard): void {
    const knownRoomId = this.confirmedRoomIds()[msg.id];
    if (knownRoomId) {
      this.router.navigate(['/messages'], { queryParams: { roomId: knownRoomId } });
      return;
    }
    const targetUserId = Number(card.payload?.['targetUserId']);
    if (targetUserId > 0) {
      this.chatSignalRService.getOrCreateDirectRoom(targetUserId).subscribe({
        next: (res) => {
          if (res.success && res.data) {
            this.router.navigate(['/messages'], { queryParams: { roomId: res.data.id } });
          } else {
            this.router.navigate(['/messages']);
          }
        },
        error: () => this.router.navigate(['/messages'])
      });
      return;
    }
    this.router.navigate(['/messages']);
  }

  renderMarkdown(raw: string): SafeHtml {
    if (!raw) return '';
    const escaped = raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const html = escaped
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-lark-canvas text-lark-primary font-mono text-[12px]">$1</code>')
      .replace(/^- (.+)$/gm, '<li class="ml-4 list-disc">$1</li>')
      .replace(/\n/g, '<br />');
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  private safeParse<T>(json: string, fallback: T): T {
    try { return JSON.parse(json) as T; }
    catch { return fallback; }
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.scrollContainer?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }
}
