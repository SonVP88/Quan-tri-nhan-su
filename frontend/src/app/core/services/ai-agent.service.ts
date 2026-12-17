import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { AuthService } from './auth.service';

export interface AiActiveModelInfo {
  configured: boolean;
  providerName: string;
  providerType: string;
  chatModel: string;
  agentModel: string;
  thinkingLevel: string;
}

export interface AiConversationItem {
  id: number;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiAdminConversationItem extends AiConversationItem {
  userId: number;
  userEmail: string;
  fullName: string;
  employeeCode?: string | null;
  roleCode: string;
  roleName: string;
  messageCount: number;
}

export interface AiThinkingStep {
  type: 'tool' | 'policy' | string;
  label: string;
}

export interface AiActionCard {
  type: 'CreateApproval' | 'ApproveOrReject' | 'SendNotification' | string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
}

export interface AiMessageItem {
  id: number;
  conversationId: number;
  role: 'user' | 'assistant';
  content: string;
  attachmentsJson?: string | null;
  thinkingStepsJson?: string | null;
  actionCardJson?: string | null;
  actionStatus?: 'Pending' | 'Confirmed' | 'Cancelled' | string | null;
  durationMs?: number | null;
  createdAt: string;
  // Client-only UI helper fields
  thinkingSteps?: AiThinkingStep[];
  actionCard?: AiActionCard | null;
  modelUsed?: string;
}

export interface AiProviderItem {
  id: string;
  name: string;
  providerType: 'Gemini' | 'OpenAICompatible' | string;
  baseUrl?: string | null;
  maskedApiKey: string;
  chatModel: string;
  agentModel: string;
  fallbackModel: string;
  thinkingLevel: 'Minimal' | 'Low' | 'Medium' | 'High' | string;
  priority: number;
  isActive: boolean;
  lastTestedAt?: string | null;
  lastStatus: 'Untested' | 'Healthy' | 'RateLimited' | 'Invalid' | string;
}

export interface AiGeneralSettings {
  executionMode: 'AskBeforeWrite' | 'ReadOnly' | string;
  enableAutoFailover: boolean;
  enabledSkills: string[];
  dailyLimitPerUser: number;
  providers: AiProviderItem[];
}

export interface UpsertAiProviderRequest {
  name: string;
  providerType: 'Gemini' | 'OpenAICompatible' | string;
  baseUrl?: string | null;
  apiKey?: string | null;
  chatModel: string;
  agentModel: string;
  fallbackModel: string;
  thinkingLevel: string;
  priority: number;
  isActive: boolean;
}

export interface TestAiProviderResult {
  providerId: string;
  status: string;
  latencyMs: number;
  message: string;
  testedAt: string;
}

export interface AiStreamHandlers {
  onStatus?: (data: { state: string; conversationId: number }) => void;
  onThinkingStep?: (step: AiThinkingStep) => void;
  onChunk?: (text: string) => void;
  onActionCard?: (card: AiActionCard) => void;
  onDone?: (data: { messageId: number; durationMs: number; conversationId: number; modelUsed: string }) => void;
  onError?: (message: string) => void;
}

@Injectable({ providedIn: 'root' })
export class AiAgentService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly baseUrl = `${environment.apiUrl}/ai`;
  private readonly adminUrl = `${environment.apiUrl}/admin/ai-keys`;

  getActiveModelInfo(): Observable<ApiResponse<AiActiveModelInfo>> {
    return this.http.get<ApiResponse<AiActiveModelInfo>>(`${this.baseUrl}/active-model`);
  }

  getConversations(): Observable<ApiResponse<AiConversationItem[]>> {
    return this.http.get<ApiResponse<AiConversationItem[]>>(`${this.baseUrl}/conversations`);
  }

  getAdminConversations(filter: { roleCode?: string; userId?: number; q?: string } = {}): Observable<ApiResponse<AiAdminConversationItem[]>> {
    let url = `${this.baseUrl}/admin/conversations`;
    const params = new URLSearchParams();
    if (filter.roleCode) params.set('roleCode', filter.roleCode);
    if (filter.userId) params.set('userId', String(filter.userId));
    if (filter.q?.trim()) params.set('q', filter.q.trim());
    const qs = params.toString();
    if (qs) url += `?${qs}`;
    return this.http.get<ApiResponse<AiAdminConversationItem[]>>(url);
  }

  getMessages(conversationId: number): Observable<ApiResponse<AiMessageItem[]>> {
    return this.http.get<ApiResponse<AiMessageItem[]>>(`${this.baseUrl}/conversations/${conversationId}/messages`);
  }

  deleteConversation(conversationId: number): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/conversations/${conversationId}`);
  }

  confirmAction(messageId: number): Observable<ApiResponse<{ messageId: number; actionStatus: string; result: unknown }>> {
    return this.http.post<ApiResponse<{ messageId: number; actionStatus: string; result: unknown }>>(
      `${this.baseUrl}/actions/${messageId}/confirm`,
      {}
    );
  }

  cancelAction(messageId: number): Observable<ApiResponse<{ messageId: number; actionStatus: string }>> {
    return this.http.post<ApiResponse<{ messageId: number; actionStatus: string }>>(
      `${this.baseUrl}/actions/${messageId}/cancel`,
      {}
    );
  }

  async streamChat(
    payload: {
      conversationId?: number | null;
      message: string;
      mentionedEmployeeIds?: number[];
      skillCode?: string | null;
      mode?: 'Chat' | 'Agent';
      imageBase64?: string | null;
    },
    handlers: AiStreamHandlers,
    signal?: AbortSignal
  ): Promise<void> {
    const token = this.authService.getAccessToken();
    const rawLang = (typeof document !== 'undefined' && document.documentElement.lang)
      || (typeof localStorage !== 'undefined' && localStorage.getItem('lark_hrm_lang'))
      || 'vi';
    const lang = rawLang.startsWith('en') ? 'en' : 'vi';

    const res = await fetch(`${this.baseUrl}/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept-Language': lang,
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ ...payload, language: lang }),
      signal
    });

    if (!res.ok || !res.body) {
      let msg = `Lỗi kết nối AI (${res.status})`;
      try {
        const errJson = await res.json();
        if (errJson?.message) msg = errJson.message;
      } catch { /* ignore */ }
      handlers.onError?.(msg);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    const processBlocks = (blocks: string[]) => {
      for (const block of blocks) {
        if (!block.trim()) continue;
        let eventName = 'message';
        let dataStr = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
        }
        if (!dataStr) continue;
        try {
          const parsed = JSON.parse(dataStr);
          if (eventName === 'status') handlers.onStatus?.(parsed);
          else if (eventName === 'thinking_step') handlers.onThinkingStep?.(parsed);
          else if (eventName === 'chunk') handlers.onChunk?.(parsed.text ?? '');
          else if (eventName === 'action_card') handlers.onActionCard?.(parsed);
          else if (eventName === 'done') handlers.onDone?.(parsed);
          else if (eventName === 'error') handlers.onError?.(parsed.message || 'Lỗi xử lý AI');
        } catch { /* ignore malformed chunk */ }
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';
        processBlocks(blocks);
      }
      if (buffer.trim()) {
        processBlocks(buffer.split('\n\n'));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Mất kết nối luồng phản hồi AI.';
      handlers.onError?.(msg);
    }
  }

  // SuperAdmin AI Keys Pool
  getAdminAiSettings(): Observable<ApiResponse<AiGeneralSettings>> {
    return this.http.get<ApiResponse<AiGeneralSettings>>(this.adminUrl);
  }

  addProvider(payload: UpsertAiProviderRequest): Observable<ApiResponse<AiProviderItem>> {
    return this.http.post<ApiResponse<AiProviderItem>>(this.adminUrl, payload);
  }

  updateProvider(id: string, payload: UpsertAiProviderRequest): Observable<ApiResponse<AiProviderItem>> {
    return this.http.put<ApiResponse<AiProviderItem>>(`${this.adminUrl}/${id}`, payload);
  }

  deleteProvider(id: string): Observable<ApiResponse<unknown>> {
    return this.http.delete<ApiResponse<unknown>>(`${this.adminUrl}/${id}`);
  }

  testProvider(id: string): Observable<ApiResponse<TestAiProviderResult>> {
    return this.http.post<ApiResponse<TestAiProviderResult>>(`${this.adminUrl}/${id}/test`, {});
  }

  updateGeneralSettings(payload: {
    executionMode: string;
    enableAutoFailover: boolean;
    enabledSkills: string[];
    dailyLimitPerUser: number;
  }): Observable<ApiResponse<AiGeneralSettings>> {
    return this.http.put<ApiResponse<AiGeneralSettings>>(`${this.adminUrl}/settings`, payload);
  }

  getQuota(): Observable<ApiResponse<{ dailyLimit: number; usedToday: number; remainingToday: number; totalCreditsUsed: number }>> {
    return this.http.get<ApiResponse<{ dailyLimit: number; usedToday: number; remainingToday: number; totalCreditsUsed: number }>>(`${this.baseUrl}/quota`);
  }

  getKnowledge(): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${this.baseUrl}/knowledge`);
  }

  searchKnowledge(query: string): Observable<ApiResponse<any[]>> {
    return this.http.post<ApiResponse<any[]>>(`${this.baseUrl}/knowledge/search`, { query });
  }

  getMemories(): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${this.baseUrl}/memory`);
  }

  upsertMemory(memoryKey: string, memoryValue: string): Observable<ApiResponse<any>> {
    return this.http.put<ApiResponse<any>>(`${this.baseUrl}/memory`, { memoryKey, memoryValue });
  }

  getMcpContext(): Observable<ApiResponse<any>> {
    return this.http.get<ApiResponse<any>>(`${this.baseUrl}/mcp/context`);
  }

  evaluateWorkflowNode(payload: { requestId?: number; requestType: string; title: string; reason?: string; amount?: number }): Observable<ApiResponse<any>> {
    return this.http.post<ApiResponse<any>>(`${this.baseUrl}/workflow-node/evaluate`, payload);
  }

  getAiAuditLogs(): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${this.baseUrl}/audit`);
  }
}

