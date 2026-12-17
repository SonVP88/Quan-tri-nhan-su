import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, Subject, tap } from 'rxjs';
import * as signalR from '@microsoft/signalr';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/auth.model';
import { ChatAttachment, ChatMember, ChatMessage, ChatRoom, UpdateGroupRoomPayload } from '../models/chat.model';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';

@Injectable({ providedIn: 'root' })
export class ChatSignalRService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly baseUrl = `${environment.apiUrl}/chat`;

  private hubConnection?: signalR.HubConnection;

  // Reactive state
  readonly rooms = signal<ChatRoom[]>([]);
  readonly activeRoomId = signal<number | null>(null);
  readonly onlineUserIds = signal<Set<number>>(new Set());
  readonly typingUsersByRoom = signal<Record<number, number[]>>({});
  readonly botTypingByRoom = signal<Record<number, boolean>>({});

  readonly totalUnreadCount = computed(() =>
    this.rooms().reduce((sum, r) => sum + (r.unreadCount || 0), 0)
  );

  // Realtime event streams for active chat timeline
  readonly incomingMessage$ = new Subject<ChatMessage>();
  readonly messageRecalled$ = new Subject<{ roomId: number; messageId: number; message: ChatMessage }>();
  readonly messageActionUpdated$ = new Subject<{ roomId: number; messageId: number; actionStatus: 'Confirmed' | 'Cancelled'; result: unknown }>();
  readonly messagesRead$ = new Subject<{ roomId: number; userId: number; lastReadMessageId: number }>();
  readonly roomRemoved$ = new Subject<number>();
  readonly taskCardUpdated$ = new Subject<{ roomId: number; taskId: number; status: string }>();

  startConnection(): void {
    const token = this.authService.getAccessToken();
    if (!token || this.hubConnection?.state === signalR.HubConnectionState.Connected) return;

    this.loadRooms().subscribe();

    const hubUrl = environment.apiUrl.replace(/\/api$/, '') + '/hubs/chat';
    this.hubConnection = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, { accessTokenFactory: () => this.authService.getAccessToken() ?? '' })
      .withAutomaticReconnect()
      .build();

    this.hubConnection.on('UserPresenceChanged', (userId: number, isOnline: boolean) => {
      this.onlineUserIds.update((set) => {
        const next = new Set(set);
        if (isOnline) next.add(userId);
        else next.delete(userId);
        return next;
      });
      this.rooms.update((list) =>
        list.map((r) => ({
          ...r,
          isOnline: r.roomType === 'Direct'
            ? (r.peerUserId === userId ? isOnline : r.isOnline)
            : r.members.some((m) => (m.userId === userId ? isOnline : m.isOnline) && m.userId !== this.authService.currentUser()?.userId),
          members: r.members.map((m) => (m.userId === userId ? { ...m, isOnline } : m))
        }))
      );
    });

    this.hubConnection.on('ReceiveMessage', (msg: ChatMessage) => {
      this.incomingMessage$.next(msg);

      const meId = this.authService.currentUser()?.userId;
      const isActive = this.activeRoomId() === msg.roomId;
      const existing = this.rooms().find((r) => r.id === msg.roomId);

      if (!existing) {
        this.loadRooms().subscribe();
      } else {
        this.rooms.update((list) => {
          const updated = list.map((r) => {
            if (r.id !== msg.roomId) return r;
            const preview = msg.messageType === 'Image'
              ? '[Hình ảnh]'
              : msg.messageType === 'File' && !msg.content
                ? '[Tệp đính kèm]'
                : msg.content;
            return {
              ...r,
              lastMessagePreview: preview,
              lastMessageAt: msg.createdAt,
              unreadCount: isActive || msg.senderUserId === meId ? r.unreadCount : r.unreadCount + 1
            };
          });
          // Move updated room to top
          const target = updated.find((r) => r.id === msg.roomId);
          return target ? [target, ...updated.filter((r) => r.id !== msg.roomId)] : updated;
        });
      }

      if (!isActive && msg.senderUserId !== meId && msg.messageType !== 'System' && !existing?.isMuted) {
        const roomLabel = existing ? existing.name : 'Tin nhắn mới';
        this.toastService.show(
          `${msg.senderName} (${roomLabel})`,
          msg.content || '[Tệp đính kèm]',
          'info',
          4500
        );
      }
    });

    this.hubConnection.on('UnreadCountUpdated', (roomId: number, unreadCount: number) => {
      this.rooms.update((list) =>
        list.map((r) => (r.id === roomId ? { ...r, unreadCount } : r))
      );
    });

    this.hubConnection.on('UserTyping', (roomId: number, userId: number, isTyping: boolean) => {
      this.typingUsersByRoom.update((map) => {
        const cur = map[roomId] ?? [];
        const next = isTyping
          ? (cur.includes(userId) ? cur : [...cur, userId])
          : cur.filter((id) => id !== userId);
        return { ...map, [roomId]: next };
      });
    });

    this.hubConnection.on('BotTyping', (roomId: number, isTyping: boolean) => {
      this.botTypingByRoom.update((map) => ({ ...map, [roomId]: isTyping }));
    });

    this.hubConnection.on('MessagesRead', (roomId: number, userId: number, lastReadMessageId: number) => {
      this.messagesRead$.next({ roomId, userId, lastReadMessageId });
    });

    this.hubConnection.on('MessageRecalled', (roomId: number, messageId: number, message: ChatMessage) => {
      this.messageRecalled$.next({ roomId, messageId, message });
    });

    this.hubConnection.on('MessageActionUpdated', (roomId: number, messageId: number, actionStatus: 'Confirmed' | 'Cancelled', result: unknown) => {
      this.messageActionUpdated$.next({ roomId, messageId, actionStatus, result });
    });

    this.hubConnection.on('RoomUpdated', (room: ChatRoom) => {
      this.syncRoomFromHub(room);
    });

    this.hubConnection.on('MemberAdded', (room: ChatRoom) => {
      this.syncRoomFromHub(room);
      this.joinRoom(room.id);
    });

    this.hubConnection.on('MemberRoleUpdated', (payload: { roomId: number; userId: number; memberRole: string; room: ChatRoom }) => {
      if (payload?.room) {
        this.syncRoomFromHub(payload.room);
      }
    });

    this.hubConnection.on('PinnedMessageUpdated', (payload: { roomId: number; pinnedMessageId: number | null; pinnedMessage: ChatMessage | null }) => {
      this.rooms.update((list) =>
        list.map((r) =>
          r.id === payload.roomId
            ? { ...r, pinnedMessageId: payload.pinnedMessageId, pinnedMessage: payload.pinnedMessage }
            : r
        )
      );
    });

    this.hubConnection.on('RemovedFromRoom', (roomId: number, roomName: string) => {
      this.handleRoomRemoved(roomId, `Bạn không còn là thành viên của nhóm "${roomName}".`);
    });

    this.hubConnection.on('RoomDissolved', (roomId: number, roomName: string) => {
      this.handleRoomRemoved(roomId, `Nhóm "${roomName}" đã bị giải tán.`);
    });

    this.hubConnection.on('TaskCardUpdated', (roomId: number, taskId: number, status: string) => {
      this.taskCardUpdated$.next({ roomId, taskId, status });
    });

    this.hubConnection.start().catch(() => {
      // Ignore if backend is temporarily offline; automaticReconnect will handle drops
    });
  }

  stopConnection(): void {
    this.hubConnection?.stop().catch(() => {});
    this.hubConnection = undefined;
    this.rooms.set([]);
    this.activeRoomId.set(null);
  }

  // Hub invocations
  async joinRoom(roomId: number): Promise<void> {
    if (this.hubConnection?.state === signalR.HubConnectionState.Connected) {
      await this.hubConnection.invoke('JoinRoom', roomId).catch(() => {});
    }
  }

  async sendMessageHub(
    roomId: number,
    content: string,
    attachmentsJson: string | null = null,
    mentionedUserIds: number[] | null = null,
    replyToMessageId: number | null = null,
    mentionBot = false
  ): Promise<void> {
    if (this.hubConnection?.state !== signalR.HubConnectionState.Connected) {
      throw new Error('Kết nối Chat Real-time đang gián đoạn, vui lòng thử lại.');
    }
    await this.hubConnection.invoke(
      'SendMessage',
      roomId,
      content,
      attachmentsJson,
      mentionedUserIds,
      replyToMessageId,
      mentionBot
    );
  }

  async sendTyping(roomId: number, isTyping: boolean): Promise<void> {
    if (this.hubConnection?.state === signalR.HubConnectionState.Connected) {
      await this.hubConnection.invoke('Typing', roomId, isTyping).catch(() => {});
    }
  }

  // REST APIs
  getContacts(): Observable<ApiResponse<ChatMember[]>> {
    return this.http.get<ApiResponse<ChatMember[]>>(`${this.baseUrl}/contacts`);
  }

  loadRooms(): Observable<ApiResponse<ChatRoom[]>> {
    return this.http.get<ApiResponse<ChatRoom[]>>(`${this.baseUrl}/rooms`).pipe(
      tap((res) => {
        if (res.success && res.data) {
          this.rooms.set(res.data);
          const online = new Set<number>();
          for (const r of res.data) {
            for (const m of r.members) {
              if (m.isOnline) online.add(m.userId);
            }
          }
          this.onlineUserIds.set(online);
        }
      })
    );
  }

  getOrCreateDirectRoom(targetUserId: number): Observable<ApiResponse<ChatRoom>> {
    return this.http.post<ApiResponse<ChatRoom>>(`${this.baseUrl}/rooms/direct/${targetUserId}`, {}).pipe(
      tap((res) => {
        if (res.success && res.data) this.upsertRoom(res.data);
      })
    );
  }

  getOrCreateDirectRoomByEmployee(employeeId: number): Observable<ApiResponse<ChatRoom>> {
    return this.http.post<ApiResponse<ChatRoom>>(`${this.baseUrl}/rooms/direct/by-employee/${employeeId}`, {}).pipe(
      tap((res) => {
        if (res.success && res.data) this.upsertRoom(res.data);
      })
    );
  }

  createGroupRoom(name: string, memberUserIds: number[]): Observable<ApiResponse<ChatRoom>> {
    return this.http.post<ApiResponse<ChatRoom>>(`${this.baseUrl}/rooms/group`, { name, memberUserIds }).pipe(
      tap((res) => {
        if (res.success && res.data) this.upsertRoom(res.data);
      })
    );
  }

  addGroupMembers(roomId: number, memberUserIds: number[]): Observable<ApiResponse<ChatRoom>> {
    return this.http.post<ApiResponse<ChatRoom>>(`${this.baseUrl}/rooms/${roomId}/members`, { memberUserIds }).pipe(
      tap((res) => {
        if (res.success && res.data) this.upsertRoom(res.data);
      })
    );
  }

  toggleMute(roomId: number): Observable<ApiResponse<{ isMuted: boolean }>> {
    return this.http.post<ApiResponse<{ isMuted: boolean }>>(`${this.baseUrl}/rooms/${roomId}/mute`, {}).pipe(
      tap((res) => {
        if (res.success && res.data) {
          this.rooms.update((list) => list.map((r) => (r.id === roomId ? { ...r, isMuted: res.data!.isMuted } : r)));
        }
      })
    );
  }

  getMessages(roomId: number, beforeId?: number | null, pageSize = 30): Observable<ApiResponse<ChatMessage[]>> {
    let params = new HttpParams().set('pageSize', String(pageSize));
    if (beforeId) params = params.set('beforeId', String(beforeId));
    return this.http.get<ApiResponse<ChatMessage[]>>(`${this.baseUrl}/rooms/${roomId}/messages`, { params });
  }

  markAsRead(roomId: number, lastMessageId?: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.post<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/rooms/${roomId}/read`, { lastMessageId }).pipe(
      tap((res) => {
        if (res.success) {
          this.rooms.update((list) => list.map((r) => (r.id === roomId ? { ...r, unreadCount: 0 } : r)));
        }
      })
    );
  }

  uploadAttachment(file: File): Observable<ApiResponse<ChatAttachment>> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ApiResponse<ChatAttachment>>(`${this.baseUrl}/upload`, formData);
  }

  recallMessage(messageId: number): Observable<ApiResponse<ChatMessage>> {
    return this.http.delete<ApiResponse<ChatMessage>>(`${this.baseUrl}/messages/${messageId}/recall`);
  }

  confirmMessageAction(messageId: number): Observable<ApiResponse<{ messageId: number; actionStatus: string; result: unknown }>> {
    return this.http.post<ApiResponse<{ messageId: number; actionStatus: string; result: unknown }>>(
      `${this.baseUrl}/messages/${messageId}/confirm-action`,
      {}
    );
  }

  cancelMessageAction(messageId: number): Observable<ApiResponse<{ messageId: number; actionStatus: string }>> {
    return this.http.post<ApiResponse<{ messageId: number; actionStatus: string }>>(
      `${this.baseUrl}/messages/${messageId}/cancel-action`,
      {}
    );
  }

  updateGroupRoom(roomId: number, payload: UpdateGroupRoomPayload): Observable<ApiResponse<ChatRoom>> {
    return this.http.put<ApiResponse<ChatRoom>>(`${this.baseUrl}/rooms/${roomId}`, payload).pipe(
      tap((res) => {
        if (res.success && res.data) this.syncRoomFromHub(res.data);
      })
    );
  }

  kickMember(roomId: number, targetUserId: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/rooms/${roomId}/members/${targetUserId}`);
  }

  updateMemberRole(roomId: number, targetUserId: number, memberRole: 'Admin' | 'Member'): Observable<ApiResponse<ChatRoom>> {
    return this.http.put<ApiResponse<ChatRoom>>(`${this.baseUrl}/rooms/${roomId}/members/${targetUserId}/role`, { memberRole }).pipe(
      tap((res) => {
        if (res.success && res.data) this.syncRoomFromHub(res.data);
      })
    );
  }

  transferOwner(roomId: number, targetUserId: number): Observable<ApiResponse<ChatRoom>> {
    return this.http.post<ApiResponse<ChatRoom>>(`${this.baseUrl}/rooms/${roomId}/transfer-owner/${targetUserId}`, {}).pipe(
      tap((res) => {
        if (res.success && res.data) this.syncRoomFromHub(res.data);
      })
    );
  }

  leaveRoom(roomId: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.post<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/rooms/${roomId}/leave`, {}).pipe(
      tap((res) => {
        if (res.success) {
          this.rooms.update((list) => list.filter((r) => r.id !== roomId));
          if (this.activeRoomId() === roomId) this.activeRoomId.set(null);
          this.roomRemoved$.next(roomId);
        }
      })
    );
  }

  dissolveRoom(roomId: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/rooms/${roomId}`).pipe(
      tap((res) => {
        if (res.success) {
          this.rooms.update((list) => list.filter((r) => r.id !== roomId));
          if (this.activeRoomId() === roomId) this.activeRoomId.set(null);
          this.roomRemoved$.next(roomId);
        }
      })
    );
  }

  pinMessage(roomId: number, messageId: number): Observable<ApiResponse<ChatMessage>> {
    return this.http.post<ApiResponse<ChatMessage>>(`${this.baseUrl}/rooms/${roomId}/pin/${messageId}`, {}).pipe(
      tap((res) => {
        if (res.success && res.data) {
          this.rooms.update((list) =>
            list.map((r) => (r.id === roomId ? { ...r, pinnedMessageId: messageId, pinnedMessage: res.data! } : r))
          );
        }
      })
    );
  }

  unpinMessage(roomId: number): Observable<ApiResponse<{ ok: boolean }>> {
    return this.http.delete<ApiResponse<{ ok: boolean }>>(`${this.baseUrl}/rooms/${roomId}/pin`).pipe(
      tap((res) => {
        if (res.success) {
          this.rooms.update((list) =>
            list.map((r) => (r.id === roomId ? { ...r, pinnedMessageId: null, pinnedMessage: null } : r))
          );
        }
      })
    );
  }

  private syncRoomFromHub(room: ChatRoom): void {
    const meId = this.authService.currentUser()?.userId;
    const myMember = room.members.find((m) => m.userId === meId);
    const existing = this.rooms().find((r) => r.id === room.id);
    const merged: ChatRoom = {
      ...room,
      myRole: myMember?.memberRole ?? room.myRole,
      isMuted: existing?.isMuted ?? room.isMuted,
      unreadCount: existing?.unreadCount ?? room.unreadCount
    };
    this.rooms.update((list) => {
      if (!existing) return [merged, ...list];
      return list.map((r) => (r.id === merged.id ? merged : r));
    });
  }

  private handleRoomRemoved(roomId: number, toastMsg: string): void {
    const existed = this.rooms().some((r) => r.id === roomId);
    this.rooms.update((list) => list.filter((r) => r.id !== roomId));
    if (this.activeRoomId() === roomId) {
      this.activeRoomId.set(null);
    }
    this.roomRemoved$.next(roomId);
    if (existed) {
      this.toastService.show('Thông báo nhóm chat', toastMsg, 'info', 5000);
    }
  }

  private upsertRoom(room: ChatRoom): void {
    this.rooms.update((list) => {
      const others = list.filter((r) => r.id !== room.id);
      return [room, ...others];
    });
  }

  toggleReaction(messageId: number, emoji: string): Observable<ApiResponse<any[]>> {
    return this.http.post<ApiResponse<any[]>>(`${this.baseUrl}/messages/${messageId}/reactions`, { emoji });
  }

  getThread(roomId: number, messageId: number): Observable<ApiResponse<{ parent: ChatMessage; replies: ChatMessage[] }>> {
    return this.http.get<ApiResponse<{ parent: ChatMessage; replies: ChatMessage[] }>>(
      `${this.baseUrl}/rooms/${roomId}/messages/${messageId}/thread`
    );
  }

  searchMessages(roomId: number, q: string): Observable<ApiResponse<ChatMessage[]>> {
    const params = new HttpParams().set('q', q);
    return this.http.get<ApiResponse<ChatMessage[]>>(`${this.baseUrl}/rooms/${roomId}/search`, { params });
  }

  summarizeRoom(roomId: number): Observable<ApiResponse<{ roomId: number; messageCount: number; summary: string; generatedAt: string }>> {
    return this.http.post<ApiResponse<{ roomId: number; messageCount: number; summary: string; generatedAt: string }>>(
      `${this.baseUrl}/rooms/${roomId}/ai-summary`,
      {}
    );
  }
}

