import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  Bell,
  BellOff,
  Check,
  Edit3,
  FileText,
  Info,
  LogOut,
  MoreHorizontal,
  Shield,
  Trash2,
  UserPlus,
  Users,
  LucideAngularModule
} from 'lucide-angular';
import { ChatAttachment, ChatMember } from '../../core/models/chat.model';
import { AuthService } from '../../core/services/auth.service';
import { ChatSignalRService } from '../../core/services/chat-signalr.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent, LarkModalComponent } from '../../shared/lark-ui';
import { ImageUploadComponent } from '../../shared/components/image-upload/image-upload.component';
import type { MessagesComponent } from './messages.component';

/** Tin nhắn: thông tin nhóm, thành viên và tệp đã chia sẻ. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-chat-room-info',
  standalone: true,
  imports: [
    ImageUploadComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    LarkButtonComponent,
    LarkModalComponent
  ],
  host: { class: 'contents' },
  template: `
      <!-- ================================================================= -->
      <!-- RIGHT COLUMN: ROOM INFO & SHARED FILES (280px, collapsible)       -->
      <!-- ================================================================= -->
      @if (host.activeRoom() && host.showRightPanel()) {
        <aside class="hidden lg:flex w-[280px] shrink-0 border-l border-[#DEE0E3] bg-white flex-col min-h-0 overflow-y-auto p-4 space-y-4">
          @if (host.activeRoom()!.roomType === 'Direct') {
            @if (peerMember(); as peer) {
              <div class="text-center space-y-2 pb-4 border-b border-[#DEE0E3]">
                <div class="w-14 h-14 rounded-full bg-lark-primary/15 text-lark-primary font-bold text-[18px] mx-auto flex items-center justify-center">
                  {{ host.initials(peer.fullName) }}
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
                @if (host.activeRoom()!.avatarUrl) {
                  <img [src]="host.activeRoom()!.avatarUrl" [alt]="host.activeRoom()!.name" class="w-11 h-11 rounded-[10px] object-cover border border-[#DEE0E3] shrink-0" />
                } @else {
                  <div class="w-11 h-11 rounded-[10px] bg-[#EBF2FF] text-lark-primary flex items-center justify-center shrink-0">
                    <lucide-icon [img]="UsersIcon" class="w-5 h-5"></lucide-icon>
                  </div>
                }
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-1">
                    <div class="text-[14px] font-semibold text-[#1F2329] truncate">{{ host.activeRoom()!.name }}</div>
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
                  @if (host.activeRoom()!.description) {
                    <p class="text-[11.5px] text-lark-subtext line-clamp-2 mt-0.5">{{ host.activeRoom()!.description }}</p>
                  } @else {
                    <p class="text-[11.5px] text-lark-muted mt-0.5">
                      {{ host.activeRoom()!.roomType === 'Department' ? 'Nhóm phòng ban tự động' : 'Nhóm trò chuyện nội bộ' }}
                    </p>
                  }
                </div>
              </div>
            </div>

            <!-- Group / Department Members -->
            <div class="pb-3 border-b border-[#DEE0E3] space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[13px] font-semibold text-[#1F2329]">Thành viên ({{ host.activeRoom()!.members.length }})</span>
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
                @for (mb of host.activeRoom()!.members; track mb.userId) {
                  <div class="relative flex items-center gap-2 py-1 px-1 rounded-[6px] hover:bg-lark-rowHover group">
                    <div class="relative shrink-0">
                      <div class="w-7 h-7 rounded-full bg-slate-200 text-slate-700 text-[11px] font-semibold flex items-center justify-center">
                        {{ host.initials(mb.fullName) }}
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

                    @if (mb.userId !== host.currentUserId()) {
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

                          @if (host.activeRoom()!.myRole === 'Owner') {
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
                              Mời khỏi nhóm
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
                    [ngClass]="host.activeRoom()!.onlyAdminCanSend ? 'bg-lark-primary' : 'bg-slate-300'"
                    class="w-9 h-5 rounded-full relative transition-colors shrink-0"
                  >
                    <span
                      [ngClass]="host.activeRoom()!.onlyAdminCanSend ? 'translate-x-4' : 'translate-x-0.5'"
                      class="block w-4 h-4 rounded-full bg-white transition-transform"
                    ></span>
                  </button>
                </div>

                @if (host.activeRoom()!.roomType === 'Group') {
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[12px] text-[#1F2329] leading-snug">Cho phép thành viên thêm người mới</span>
                    <button
                      type="button"
                      (click)="toggleRoomSetting('allowMemberInvite')"
                      [ngClass]="host.activeRoom()!.allowMemberInvite ? 'bg-lark-primary' : 'bg-slate-300'"
                      class="w-9 h-5 rounded-full relative transition-colors shrink-0"
                    >
                      <span
                        [ngClass]="host.activeRoom()!.allowMemberInvite ? 'translate-x-4' : 'translate-x-0.5'"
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
              <lucide-icon [img]="host.activeRoom()!.isMuted ? BellOffIcon : BellIcon" class="w-4 h-4 text-lark-subtext"></lucide-icon>
              <span>Tắt thông báo</span>
            </div>
            <button
              type="button"
              (click)="toggleMuteActiveRoom()"
              [ngClass]="host.activeRoom()!.isMuted ? 'bg-lark-primary' : 'bg-slate-300'"
              class="w-9 h-5 rounded-full relative transition-colors"
            >
              <span
                [ngClass]="host.activeRoom()!.isMuted ? 'translate-x-4' : 'translate-x-0.5'"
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
                  @if (host.isImageAttachment(att)) {
                    <img
                      [src]="att.url"
                      [alt]="att.fileName"
                      (click)="host.lightboxImage.set(att.url)"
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
          @if (host.activeRoom()!.roomType === 'Group') {
            <div class="pt-3 border-t border-[#DEE0E3] space-y-2 mt-auto">
              <button
                type="button"
                (click)="onLeaveGroupClick()"
                class="w-full h-[34px] rounded-[6px] border border-red-300 text-lark-danger hover:bg-red-50 text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <lucide-icon [img]="LogOutIcon" class="w-3.5 h-3.5"></lucide-icon>
                Rời khỏi nhóm
              </button>
              @if (host.activeRoom()!.myRole === 'Owner') {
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
          <div class="font-medium mb-1">Ảnh đại diện nhóm</div>
          <app-image-upload #groupImage label="Ảnh đại diện nhóm" [(ngModel)]="editGroupForm.avatarUrl" />
        </div>
      </div>
      <div modal-footer class="flex justify-end gap-2">
        <lark-button variant="secondary" (click)="showEditGroupModal.set(false)">Hủy</lark-button>
        <lark-button variant="primary" [disabled]="groupImage.busy()" (click)="submitEditGroup()">Lưu thay đổi</lark-button>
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
export class ChatRoomInfoComponent {
  @Input({ required: true }) host!: MessagesComponent;

  readonly chatService = inject(ChatSignalRService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  readonly UsersIcon = Users;
  readonly FileIcon = FileText;
  readonly BellIcon = Bell;
  readonly BellOffIcon = BellOff;
  readonly UserPlusIcon = UserPlus;
  readonly CheckIcon = Check;
  readonly MoreIcon = MoreHorizontal;
  readonly EditIcon = Edit3;
  readonly ShieldIcon = Shield;
  readonly LogOutIcon = LogOut;
  readonly TrashIcon = Trash2;

  readonly openMemberMenuUserId = signal<number | null>(null);
  readonly showEditGroupModal = signal(false);
  readonly showTransferLeaveModal = signal(false);
  readonly transferTargetUserId = signal<number | null>(null);
  readonly confirmModalState = signal<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    action: () => void;
  } | null>(null);
  editGroupForm = { name: '', description: '', avatarUrl: '' };
  readonly canViewEmployee360 = computed(() => this.authService.hasPermission('employees.view'));
  readonly isRoomAdmin = computed(() => {
    const r = this.host.activeRoom();
    return !!r && (r.myRole === 'Owner' || r.myRole === 'Admin');
  });
  readonly canAddMembers = computed(() => {
    const r = this.host.activeRoom();
    if (!r || r.roomType !== 'Group') return false;
    return r.myRole === 'Owner' || r.myRole === 'Admin' || r.allowMemberInvite;
  });
  readonly otherActiveRoomMembers = computed(() => {
    const r = this.host.activeRoom();
    const meId = this.host.currentUserId();
    return (r?.members ?? []).filter((m) => m.userId !== meId);
  });

  readonly peerMember = computed<ChatMember | null>(() => {
    const room = this.host.activeRoom();
    if (!room || room.roomType !== 'Direct') return null;
    const meId = this.host.currentUserId();
    return room.members.find((m) => m.userId !== meId) ?? null;
  });

  readonly sharedAttachments = computed(() => {
    const all: ChatAttachment[] = [];
    for (const m of this.host.messages()) {
      if (!m.isRecalled && m.attachmentsJson) {
        all.push(...this.host.parseAttachments(m.attachmentsJson));
      }
    }
    return all.reverse();
  });

  toggleMuteActiveRoom(): void {
    const rid = this.host.selectedRoomId();
    if (!rid) return;
    this.chatService.toggleMute(rid).subscribe();
  }

  openAddMembersModal(): void {
    this.host.addMemberUserIds.set([]);
    this.chatService.getContacts().subscribe((res) => {
      if (res.success && res.data) this.host.contacts.set(res.data);
    });
    this.host.showAddMembersModal.set(true);
  }

  // Group Management Methods
  toggleMemberMenu(userId: number, event: Event): void {
    event.stopPropagation();
    this.openMemberMenuUserId.update((cur) => (cur === userId ? null : userId));
  }

  canKickMember(mb: ChatMember): boolean {
    const r = this.host.activeRoom();
    if (!r || r.roomType !== 'Group' || mb.userId === this.host.currentUserId()) return false;
    if (r.myRole === 'Owner') return true;
    if (r.myRole === 'Admin') return mb.memberRole === 'Member';
    return false;
  }

  startDirectFromMember(mb: ChatMember): void {
    this.openMemberMenuUserId.set(null);
    this.host.startDirectChat(mb.userId);
  }

  openEditGroupModal(): void {
    const r = this.host.activeRoom();
    if (!r) return;
    this.editGroupForm = {
      name: r.name || '',
      description: r.description || '',
      avatarUrl: r.avatarUrl || ''
    };
    this.showEditGroupModal.set(true);
  }

  submitEditGroup(): void {
    const rid = this.host.selectedRoomId();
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
    const r = this.host.activeRoom();
    if (!r) return;
    const payload = field === 'onlyAdminCanSend'
      ? { onlyAdminCanSend: !r.onlyAdminCanSend }
      : { allowMemberInvite: !r.allowMemberInvite };
    this.chatService.updateGroupRoom(r.id, payload).subscribe({
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể cập nhật cài đặt nhóm.', 'danger')
    });
  }

  setMemberRole(mb: ChatMember, role: 'Admin' | 'Member'): void {
    const rid = this.host.selectedRoomId();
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
    const rid = this.host.selectedRoomId();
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
    const rid = this.host.selectedRoomId();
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
    const r = this.host.activeRoom();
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
              if (next) this.host.selectRoom(next.id);
            }
          },
          error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể rời nhóm.', 'danger')
        });
      }
    });
  }

  submitTransferAndLeave(): void {
    const rid = this.host.selectedRoomId();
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
                if (next) this.host.selectRoom(next.id);
              }
            }
          });
        }
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể chuyển quyền Trưởng nhóm.', 'danger')
    });
  }

  confirmDissolveGroup(): void {
    const r = this.host.activeRoom();
    if (!r) return;
    this.confirmModalState.set({
      title: 'Giải tán nhóm trò chuyện',
      message: `Nhóm "${r.name}" sẽ bị giải tán vĩnh viễn đối với tất cả thành viên. Hành động này không thể hoàn tác.`,
      confirmLabel: 'Giải tán nhóm',
      danger: true,
      action: () => {
        this.chatService.dissolveRoom(r.id).subscribe({
          next: (res) => {
            if (res.success) {
              this.toastService.show('Đã giải tán', res.message, 'info');
              const next = this.chatService.rooms()[0];
              if (next) this.host.selectRoom(next.id);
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
}
