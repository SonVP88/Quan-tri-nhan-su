import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BellOff, Info, Plus, Search, Users, LucideAngularModule } from 'lucide-angular';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import type { MessagesComponent } from './messages.component';

/** Tin nhắn: danh sách hội thoại. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-chat-room-list',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  host: { class: 'contents' },
  template: `
    <!-- LEFT COLUMN: ROOM LIST (300px)                                    -->
    <!-- ================================================================= -->
    <aside
      class="w-full md:w-[300px] shrink-0 border-r border-[#DEE0E3] flex-col min-h-0 bg-white"
      [ngClass]="host.mobileChatOpen() ? 'hidden md:flex' : 'flex'"
    >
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
            (click)="host.selectRoom(r.id); host.mobileChatOpen.set(true)"
            [ngClass]="host.selectedRoomId() === r.id ? 'bg-[#EBF2FF]/70' : 'hover:bg-[#F7F8FA]'"
            class="w-full px-3 py-2.5 flex items-center gap-2.5 text-left transition-colors"
          >
            <!-- Avatar -->
            <div class="relative shrink-0">
              @if (r.roomType === 'Direct') {
                <div class="w-10 h-10 rounded-full bg-lark-primary/15 text-lark-primary font-semibold text-[13px] flex items-center justify-center">
                  {{ host.initials(r.name) }}
                </div>
                @if (r.isOnline) {
                  <span class="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"></span>
                }
              } @else if (r.avatarUrl) {
                <img [src]="r.avatarUrl" [alt]="r.name" class="w-10 h-10 rounded-[10px] object-cover border border-lark-border" />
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
  `
})
export class ChatRoomListComponent {
  @Input({ required: true }) host!: MessagesComponent;

  readonly chatService = inject(ChatSignalRService);
  readonly SearchIcon = Search;
  readonly PlusIcon = Plus;
  readonly UsersIcon = Users;
  readonly BellOffIcon = BellOff;

  // UI State
  readonly roomFilter = signal<'all' | 'unread' | 'group'>('all');

  roomSearch = '';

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

  // Modals
  openNewChatModal(): void {
    this.host.contactQuery = '';
    this.host.newGroupName = '';
    this.host.selectedGroupUserIds.set([]);
    this.chatService.getContacts().subscribe((res) => {
      if (res.success && res.data) this.host.contacts.set(res.data);
    });
    this.host.showNewChatModal.set(true);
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
}
