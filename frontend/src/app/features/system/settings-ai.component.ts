import { CommonModule } from '@angular/common';
import { Component, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, LucideAngularModule } from 'lucide-angular';
import { AiAgentService, AiProviderItem, UpsertAiProviderRequest } from '../../core/services/ai-agent.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent } from '../../shared/lark-ui';
import { StatusTranslatePipe } from '../../shared/pipes/status-translate.pipe';
import type { SystemSettingsComponent } from './system-settings.component';

/** Cài đặt: Trợ lý AI. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-ai',
  standalone: true,
  imports: [
    StatusTranslatePipe,
    CommonModule,
    FormsModule,
    LucideAngularModule,
    LarkButtonComponent,
    LarkBadgeComponent,
    LarkDrawerComponent
  ],
  host: { class: 'contents' },
  template: `
          <!-- TAB 7: Cấu hình AI Agent & API Key Pool -->
          @if (host.activeTab() === 'ai') {
            <div class="space-y-6 text-[13px]">
              <!-- 1. Key Pool Table -->
              <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 class="text-[14px] font-semibold text-lark-text">1. Danh sách khóa API theo nhà cung cấp</h3>
                    <p class="text-[12px] text-lark-subtext mt-0.5">
                      Khóa được mã hóa trước khi lưu. Hệ thống tự chuyển sang khóa dự phòng theo thứ tự ưu tiên khi hết lượt hoặc gặp lỗi.
                    </p>
                  </div>
                  <lark-button variant="primary" size="sm" (click)="openAiKeyDrawer(null)">
                    <lucide-icon [img]="PlusIcon" class="w-4 h-4"></lucide-icon>
                    Thêm khóa API
                  </lark-button>
                </div>

                @if (host.aiSettings().providers.length === 0) {
                  <div class="p-6 rounded-[8px] border border-dashed border-lark-border text-center text-lark-muted">
                    Chưa có khóa API nào. Bấm "+ Thêm khóa API" để cấu hình Gemini hoặc dịch vụ tương thích OpenAI.
                  </div>
                } @else {
                  <div class="overflow-x-auto border border-lark-border rounded-[8px]">
                    <table class="w-full text-left border-collapse text-[12.5px]">
                      <thead class="bg-lark-canvas text-[11.5px] font-semibold text-lark-subtext border-b border-lark-border">
                        <tr>
                          <th class="py-2.5 px-3">Tên / Hãng</th>
                          <th class="py-2.5 px-3">Khóa API</th>
                          <th class="py-2.5 px-3">Mô hình (Hỏi đáp / Tác vụ)</th>
                          <th class="py-2.5 px-3 text-center">Ưu tiên</th>
                          <th class="py-2.5 px-3">Trạng thái</th>
                          <th class="py-2.5 px-3 text-center">Bật</th>
                          <th class="py-2.5 px-3 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-lark-border">
                        @for (p of host.aiSettings().providers; track p.id) {
                          <tr class="hover:bg-lark-rowHover/50">
                            <td class="py-2.5 px-3">
                              <div class="font-semibold text-lark-text">{{ p.name }}</div>
                              <lark-badge variant="info">{{ p.providerType }}</lark-badge>
                            </td>
                            <td class="py-2.5 px-3 font-mono text-lark-subtext">{{ p.maskedApiKey }}</td>
                            <td class="py-2.5 px-3">
                              <div class="text-lark-text">{{ p.chatModel }}</div>
                              <div class="text-[11px] text-lark-muted">Tác vụ: {{ p.agentModel }} · {{ p.thinkingLevel | statusTranslate }}</div>
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              <div class="inline-flex items-center gap-1">
                                <button type="button" (click)="changeProviderPriority(p, -1)" class="p-1 rounded hover:bg-lark-canvas text-lark-subtext" title="Tăng ưu tiên">
                                  <lucide-icon [img]="ArrowUpIcon" class="w-3.5 h-3.5"></lucide-icon>
                                </button>
                                <span class="font-semibold w-5 text-center">{{ p.priority }}</span>
                                <button type="button" (click)="changeProviderPriority(p, 1)" class="p-1 rounded hover:bg-lark-canvas text-lark-subtext" title="Giảm ưu tiên">
                                  <lucide-icon [img]="ArrowDownIcon" class="w-3.5 h-3.5"></lucide-icon>
                                </button>
                              </div>
                            </td>
                            <td class="py-2.5 px-3">
                              <lark-badge [variant]="p.lastStatus === 'Healthy' ? 'success' : (p.lastStatus === 'RateLimited' ? 'warning' : (p.lastStatus === 'Invalid' ? 'danger' : 'neutral'))">
                                {{ p.lastStatus === 'Healthy' ? 'Hoạt động' : (p.lastStatus === 'RateLimited' ? 'Hết lượt' : (p.lastStatus === 'Invalid' ? 'Lỗi khóa' : 'Chưa kiểm tra')) }}
                              </lark-badge>
                              @if (p.lastTestedAt) {
                                <div class="text-[10.5px] text-lark-muted mt-0.5">{{ p.lastTestedAt | date:'dd/MM HH:mm' }}</div>
                              }
                            </td>
                            <td class="py-2.5 px-3 text-center">
                              <input type="checkbox" [checked]="p.isActive" (change)="toggleProviderActive(p)" class="rounded border-lark-border text-lark-primary" />
                            </td>
                            <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                [disabled]="testingProviderId() === p.id"
                                (click)="testAiProvider(p)"
                                class="text-[12px] font-medium text-lark-primary hover:underline"
                              >
                                {{ testingProviderId() === p.id ? 'Đang kiểm tra...' : 'Kiểm tra kết nối' }}
                              </button>
                              <button type="button" (click)="openAiKeyDrawer(p)" class="text-[12px] font-medium text-lark-text hover:underline">Sửa</button>
                              <button type="button" (click)="deleteAiProvider(p.id)" class="text-[12px] font-medium text-lark-danger hover:underline">Xóa</button>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </div>

              <!-- 2. Cài đặt chung AI -->
              <div class="p-5 rounded-[8px] border border-lark-border space-y-4 max-w-4xl">
                <h3 class="text-[14px] font-semibold text-lark-text">2. Cài đặt chung Trợ lý AI</h3>
                <div>
                  <label for="bot-name" class="block font-medium mb-1">Tên bot trong Tin nhắn</label>
                  <input
                    id="bot-name"
                    type="text"
                    maxlength="30"
                    [(ngModel)]="host.aiGeneralDraft.botName"
                    (input)="host.markDirty()"
                    placeholder="Trợ lý AI"
                    class="w-full sm:w-80 px-3 border border-lark-border"
                  />
                  <p class="mt-1 text-[12.5px] text-lark-muted">
                    Mọi người gõ <strong>&#64;{{ host.aiGeneralDraft.botName.trim() || 'Trợ lý AI' }}</strong> trong nhóm để giao việc. Cách gọi cũ &#64;Bot vẫn dùng được.
                  </p>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label class="block font-medium mb-1">Chế độ thực thi mặc định</label>
                    <select [(ngModel)]="host.aiGeneralDraft.executionMode" (change)="host.markDirty()" class="w-full px-3 border border-lark-border">
                      <option value="AskBeforeWrite">Hỏi khi cần</option>
                      <option value="ReadOnly">Chỉ tra cứu</option>
                    </select>
                  </div>
                  <div>
                    <label class="block font-medium mb-1">Giới hạn lượt hỏi / người / ngày</label>
                    <input type="number" min="1" [(ngModel)]="host.aiGeneralDraft.dailyLimitPerUser" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
                  </div>
                  <div class="flex items-end pb-2">
                    <label class="inline-flex items-center gap-2 cursor-pointer font-medium">
                      <input type="checkbox" [(ngModel)]="host.aiGeneralDraft.enableAutoFailover" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                      Tự động chuyển khóa dự phòng khi lỗi hoặc hết lượt
                    </label>
                  </div>
                </div>

                <div class="pt-2 border-t border-lark-border space-y-2">
                  <div class="font-medium text-lark-text">Bật / Tắt kỹ năng</div>
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    @for (sk of aiSkillOptions; track sk.code) {
                      <label class="flex items-center gap-2 p-2.5 rounded-[6px] border border-lark-border cursor-pointer hover:bg-lark-canvas/40">
                        <input
                          type="checkbox"
                          [checked]="isAiSkillEnabled(sk.code)"
                          (change)="toggleAiSkill(sk.code)"
                          class="rounded border-lark-border text-lark-primary"
                        />
                        <span class="font-mono text-[12px] text-lark-primary">/{{ sk.code }}</span>
                      </label>
                    }
                  </div>
                </div>
              </div>
            </div>
          }
    <!-- AI Key Drawer -->
    <lark-drawer
      [open]="showAiKeyDrawer()"
      [title]="editingAiProviderId() ? 'Cập nhật / Đổi khóa API AI' : 'Thêm khóa API AI mới'"
      size="520px"
      (closed)="showAiKeyDrawer.set(false)"
    >
      <div class="space-y-4 text-[13px]">
        <div>
          <label class="block font-medium mb-1">Tên gợi nhớ *</label>
          <input [(ngModel)]="aiKeyForm.name" placeholder="VD: Gemini Free Pool #1" class="w-full px-3 border border-lark-border" />
        </div>
        <div>
          <label class="block font-medium mb-1">Nhà cung cấp</label>
          <select [(ngModel)]="aiKeyForm.providerType" class="w-full px-3 border border-lark-border">
            <option value="Gemini">Gemini (Google AI Studio)</option>
            <option value="OpenAICompatible">dịch vụ tương thích OpenAI (BytePlus, Groq, DeepSeek...)</option>
          </select>
        </div>
        @if (aiKeyForm.providerType === 'OpenAICompatible') {
          <div>
            <label class="block font-medium mb-1">Địa chỉ dịch vụ *</label>
            <input [(ngModel)]="aiKeyForm.baseUrl" placeholder="https://api.groq.com/openai/v1" class="w-full px-3 border border-lark-border font-mono" />
          </div>
        }
        <div>
          <div class="flex items-center justify-between mb-1">
            <label class="font-medium">
              Khóa API {{ editingAiProviderId() ? '(Để trống nếu giữ nguyên khóa cũ)' : '*' }}
            </label>
            @if (aiKeyForm.providerType === 'Gemini') {
              <a href="https://aistudio.google.com/apikey" target="_blank" class="text-[11.5px] text-lark-primary hover:underline">
                Lấy khóa tại aistudio.google.com/apikey ↗
              </a>
            }
          </div>
          <div class="relative">
            <input
              [type]="showAiApiKeyText() ? 'text' : 'password'"
              [(ngModel)]="aiKeyForm.apiKey"
              placeholder="AIzaSy... hoặc sk-..."
              class="w-full px-3 pr-9 border border-lark-border font-mono"
            />
            <button
              type="button"
              (click)="showAiApiKeyText.set(!showAiApiKeyText())"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-lark-muted hover:text-lark-text"
            >
              <lucide-icon [img]="showAiApiKeyText() ? EyeOffIcon : EyeIcon" class="w-4 h-4"></lucide-icon>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-medium mb-1">Mô hình hỏi đáp (miễn phí)</label>
            <input [(ngModel)]="aiKeyForm.chatModel" list="chatModelsList" class="w-full px-3 border border-lark-border font-mono" />
            <datalist id="chatModelsList">
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (miễn phí)</option>
              <option value="gemini-3.8-flash">gemini-3.8-flash (miễn phí)</option>
            </datalist>
          </div>
          <div>
            <label class="block font-medium mb-1">Mô hình tác vụ (suy luận)</label>
            <input [(ngModel)]="aiKeyForm.agentModel" list="agentModelsList" class="w-full px-3 border border-lark-border font-mono" />
            <datalist id="agentModelsList">
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (miễn phí)</option>
              <option value="gemini-3.8-flash">gemini-3.8-flash (miễn phí)</option>
              <option value="gemini-4-neon">gemini-4-neon (trả phí)</option>
              <option value="gemini-4-carbon">gemini-4-carbon (trả phí)</option>
            </datalist>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-3">
          <div>
            <label class="block font-medium mb-1">Mô hình dự phòng</label>
            <input [(ngModel)]="aiKeyForm.fallbackModel" class="w-full px-3 border border-lark-border font-mono" />
          </div>
          <div>
            <label class="block font-medium mb-1">Mức suy luận</label>
            <select [(ngModel)]="aiKeyForm.thinkingLevel" class="w-full px-3 border border-lark-border">
              <option value="Minimal">Tối thiểu</option>
              <option value="Low">Thấp</option>
              <option value="Medium">Trung bình</option>
              <option value="High">Cao</option>
            </select>
          </div>
          <div>
            <label class="block font-medium mb-1">Ưu tiên</label>
            <input type="number" min="1" [(ngModel)]="aiKeyForm.priority" class="w-full px-3 border border-lark-border" />
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2 border-t border-lark-border">
          <lark-button variant="secondary" (click)="showAiKeyDrawer.set(false)">Hủy</lark-button>
          <lark-button variant="primary" [loading]="host.saving()" (click)="saveAiProvider()">Lưu cấu hình khóa</lark-button>
        </div>
      </div>
    </lark-drawer>
  `
})
export class SettingsAiComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  private readonly aiAgentService = inject(AiAgentService);
  private readonly toastService = inject(ToastService);
  readonly PlusIcon = Plus;
  readonly ArrowUpIcon = ArrowUp;
  readonly ArrowDownIcon = ArrowDown;
  readonly EyeIcon = Eye;
  readonly EyeOffIcon = EyeOff;

  readonly aiSkillOptions = [
    { code: 'nghi-phep' }, { code: 'hoan-ung' }, { code: 'tra-luong' },
    { code: 'duyet-don' }, { code: 'soat-luong' }, { code: 'nhac-viec' }, { code: 'hoi-quy-che' }
  ];
  readonly showAiKeyDrawer = signal(false);
  readonly showAiApiKeyText = signal(false);
  readonly editingAiProviderId = signal<string | null>(null);
  readonly testingProviderId = signal<string | null>(null);
  aiKeyForm: UpsertAiProviderRequest = {
    name: '', providerType: 'Gemini', baseUrl: '', apiKey: '',
    chatModel: 'gemini-3.5-flash-lite', agentModel: 'gemini-4-hydrogen', fallbackModel: 'gemini-3.8-flash',
    thinkingLevel: 'Low', priority: 1, isActive: true
  };

  isAiSkillEnabled(code: string): boolean {
    return this.host.aiGeneralDraft.enabledSkills.includes(code);
  }

  toggleAiSkill(code: string): void {
    if (this.isAiSkillEnabled(code)) {
      this.host.aiGeneralDraft.enabledSkills = this.host.aiGeneralDraft.enabledSkills.filter((x) => x !== code);
    } else {
      this.host.aiGeneralDraft.enabledSkills = [...this.host.aiGeneralDraft.enabledSkills, code];
    }
    this.host.markDirty();
  }

  openAiKeyDrawer(provider: AiProviderItem | null): void {
    this.showAiApiKeyText.set(false);
    if (provider) {
      this.editingAiProviderId.set(provider.id);
      this.aiKeyForm = {
        name: provider.name,
        providerType: provider.providerType,
        baseUrl: provider.baseUrl || '',
        apiKey: '',
        chatModel: provider.chatModel,
        agentModel: provider.agentModel,
        fallbackModel: provider.fallbackModel,
        thinkingLevel: provider.thinkingLevel,
        priority: provider.priority,
        isActive: provider.isActive
      };
    } else {
      this.editingAiProviderId.set(null);
      this.aiKeyForm = {
        name: '',
        providerType: 'Gemini',
        baseUrl: '',
        apiKey: '',
        chatModel: 'gemini-3.5-flash-lite',
        agentModel: 'gemini-4-hydrogen',
        fallbackModel: 'gemini-3.8-flash',
        thinkingLevel: 'Low',
        priority: (this.host.aiSettings().providers.length || 0) + 1,
        isActive: true
      };
    }
    this.showAiKeyDrawer.set(true);
  }

  saveAiProvider(): void {
    const id = this.editingAiProviderId();
    this.host.saving.set(true);
    const req$ = id
      ? this.aiAgentService.updateProvider(id, this.aiKeyForm)
      : this.aiAgentService.addProvider(this.aiKeyForm);

    req$.subscribe({
      next: (res) => {
        this.host.saving.set(false);
        if (res.success) {
          this.showAiKeyDrawer.set(false);
          this.host.loadAiSettings();
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: () => this.host.saving.set(false)
    });
  }

  deleteAiProvider(id: string): void {
    this.aiAgentService.deleteProvider(id).subscribe((res) => {
      if (res.success) {
        this.host.loadAiSettings();
        this.toastService.show('Đã xóa', res.message, 'info');
      }
    });
  }

  testAiProvider(p: AiProviderItem): void {
    this.testingProviderId.set(p.id);
    this.aiAgentService.testProvider(p.id).subscribe({
      next: (res) => {
        this.testingProviderId.set(null);
        this.host.loadAiSettings();
        if (res.data) {
          this.toastService.show(
            res.data.status === 'Healthy' ? 'Kết nối thành công' : 'Cảnh báo khóa API',
            `${res.data.message} (${res.data.latencyMs}ms)`,
            res.data.status === 'Healthy' ? 'success' : 'warning'
          );
        }
      },
      error: () => this.testingProviderId.set(null)
    });
  }

  toggleProviderActive(p: AiProviderItem): void {
    this.aiAgentService.updateProvider(p.id, {
      name: p.name,
      providerType: p.providerType,
      baseUrl: p.baseUrl,
      apiKey: '',
      chatModel: p.chatModel,
      agentModel: p.agentModel,
      fallbackModel: p.fallbackModel,
      thinkingLevel: p.thinkingLevel,
      priority: p.priority,
      isActive: !p.isActive
    }).subscribe(() => this.host.loadAiSettings());
  }

  changeProviderPriority(p: AiProviderItem, delta: number): void {
    const nextPriority = Math.max(1, p.priority + delta);
    this.aiAgentService.updateProvider(p.id, {
      name: p.name,
      providerType: p.providerType,
      baseUrl: p.baseUrl,
      apiKey: '',
      chatModel: p.chatModel,
      agentModel: p.agentModel,
      fallbackModel: p.fallbackModel,
      thinkingLevel: p.thinkingLevel,
      priority: nextPriority,
      isActive: p.isActive
    }).subscribe(() => this.host.loadAiSettings());
  }
}
