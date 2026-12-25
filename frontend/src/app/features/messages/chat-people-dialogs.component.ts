import { Component, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent, LarkModalComponent } from '../../shared/lark-ui';
import type { MessagesComponent } from './messages.component';

/** Tin nhắn: tạo hội thoại và thêm thành viên. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-chat-people-dialogs',
  standalone: true,
  imports: [FormsModule, LarkButtonComponent, LarkModalComponent],
  host: { class: 'contents' },
  template: `
    <!-- =================================================================== -->
    <!-- MODAL: NEW CHAT 1-1 OR GROUP                                        -->
    <!-- =================================================================== -->
    <lark-modal
      [open]="host.showNewChatModal()"
      [title]="newChatMode() === 'group' ? 'Tạo nhóm trò chuyện mới' : 'Nhắn tin 1-1 mới'"
      maxWidth="460px"
      (closed)="host.showNewChatModal.set(false)"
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
            Tạo nhóm trò chuyện
          </button>
        </div>

        @if (newChatMode() === 'group') {
          <div>
            <label class="block font-medium mb-1">Tên nhóm <span class="text-lark-danger">*</span></label>
            <input
              type="text"
              [(ngModel)]="host.newGroupName"
              placeholder="VD: nhóm Dự án HRM..."
              class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]"
            />
          </div>
        }

        <div>
          <input
            type="text"
            [(ngModel)]="host.contactQuery"
            placeholder="Tìm nhân viên theo tên, email, phòng ban..."
            class="w-full h-[34px] px-3 rounded-[6px] border border-[#DEE0E3]"
          />
        </div>

        <div class="max-h-64 overflow-y-auto divide-y divide-[#F0F1F5] border border-[#DEE0E3] rounded-[6px]">
          @for (c of filteredContacts(); track c.userId) {
            @if (newChatMode() === 'direct') {
              <button
                type="button"
                (click)="host.startDirectChat(c.userId)"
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
                  [checked]="host.selectedGroupUserIds().includes(c.userId)"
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
            <lark-button variant="secondary" (click)="host.showNewChatModal.set(false)">Huỷ</lark-button>
            <lark-button variant="primary" [disabled]="!host.newGroupName.trim() || host.selectedGroupUserIds().length < 2" (click)="submitCreateGroup()">
              Tạo nhóm ({{ host.selectedGroupUserIds().length }})
            </lark-button>
          </div>
        }
      </div>
    </lark-modal>

    <!-- =================================================================== -->
    <!-- MODAL: ADD MEMBERS TO CUSTOM GROUP                                  -->
    <!-- ================================================================= -->
    <lark-modal
      [open]="host.showAddMembersModal()"
      title="Thêm thành viên vào nhóm"
      maxWidth="420px"
      (closed)="host.showAddMembersModal.set(false)"
    >
      <div class="space-y-3 text-[13px]">
        <div class="max-h-64 overflow-y-auto divide-y divide-[#F0F1F5] border border-[#DEE0E3] rounded-[6px]">
          @for (c of nonRoomContacts(); track c.userId) {
            <label class="px-3 py-2 flex items-center gap-2.5 hover:bg-[#F7F8FA] cursor-pointer">
              <input
                type="checkbox"
                [checked]="host.addMemberUserIds().includes(c.userId)"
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
          <lark-button variant="secondary" (click)="host.showAddMembersModal.set(false)">Huỷ</lark-button>
          <lark-button variant="primary" (click)="submitAddMembers()">Thêm vào nhóm</lark-button>
        </div>
      </div>
    </lark-modal>
  `
})
export class ChatPeopleDialogsComponent {
  @Input({ required: true }) host!: MessagesComponent;

  readonly chatService = inject(ChatSignalRService);
  private readonly toastService = inject(ToastService);

  readonly newChatMode = signal<'direct' | 'group'>('direct');

  readonly filteredContacts = computed(() => {
    const q = this.host.contactQuery.trim().toLowerCase();
    return this.host.contacts().filter((c) =>
      !q || c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (c.departmentName ?? '').toLowerCase().includes(q)
    );
  });

  readonly nonRoomContacts = computed(() => {
    const existing = new Set((this.host.activeRoom()?.members ?? []).map((m) => m.userId));
    return this.host.contacts().filter((c) => !existing.has(c.userId));
  });

  toggleGroupMemberSelection(uid: number): void {
    this.host.selectedGroupUserIds.update((list) =>
      list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid]
    );
  }

  submitCreateGroup(): void {
    if (!this.host.newGroupName.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập tên nhóm.', 'warning');
      return;
    }
    this.chatService.createGroupRoom(this.host.newGroupName.trim(), this.host.selectedGroupUserIds()).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.host.showNewChatModal.set(false);
          this.host.selectRoom(res.data.id);
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo nhóm.', 'danger')
    });
  }

  toggleAddMemberSelection(uid: number): void {
    this.host.addMemberUserIds.update((list) =>
      list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid]
    );
  }

  submitAddMembers(): void {
    const rid = this.host.selectedRoomId();
    if (!rid || this.host.addMemberUserIds().length === 0) return;
    this.chatService.addGroupMembers(rid, this.host.addMemberUserIds()).subscribe({
      next: (res) => {
        if (res.success) {
          this.host.showAddMembersModal.set(false);
          this.toastService.show('Thành công', res.message, 'success');
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể thêm thành viên.', 'danger')
    });
  }
}
