import { Component, inject, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatTaskService } from '../../core/services/chat-task.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent, LarkDrawerComponent } from '../../shared/lark-ui';
import type { MessagesComponent } from './messages.component';

/** Tin nhắn: giao việc từ tin nhắn. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-chat-task-drawer',
  standalone: true,
  imports: [FormsModule, LarkButtonComponent, LarkDrawerComponent],
  host: { class: 'contents' },
  template: `
    <!-- =================================================================== -->
    <!-- DRAWER: CREATE TASK FROM MESSAGE (480px)                            -->
    <!-- =================================================================== -->
    <lark-drawer
      [open]="host.showCreateTaskDrawer()"
      title="Tạo công việc từ tin nhắn"
      subtitle="Công việc sẽ được gắn thẻ trực tiếp vào cuộc trò chuyện này"
      size="520px"
      (closed)="host.showCreateTaskDrawer.set(false)"
    >
      <div class="space-y-4 text-[13px]">
        @if (host.taskFromMessage(); as srcMsg) {
          <div class="p-2.5 rounded-[6px] bg-lark-canvas border border-[#DEE0E3] text-[12px] text-lark-subtext">
            <span class="font-medium text-[#1F2329]">Tin nhắn gốc ({{ srcMsg.senderName }}):</span>
            <div class="mt-0.5 line-clamp-2">{{ srcMsg.content }}</div>
          </div>
        }

        <div>
          <label class="block font-medium mb-1">Tiêu đề công việc <span class="text-lark-danger">*</span></label>
          <input
            type="text"
            [(ngModel)]="host.quickTaskForm.title"
            class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block font-medium mb-1">Người thực hiện</label>
            <select [(ngModel)]="host.quickTaskForm.assigneeUserId" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
              @for (mb of host.activeRoom()?.members || []; track mb.userId) {
                <option [ngValue]="mb.userId">{{ mb.fullName }}</option>
              }
            </select>
          </div>
          <div>
            <label class="block font-medium mb-1">Mức ưu tiên</label>
            <select [(ngModel)]="host.quickTaskForm.priority" class="w-full h-[36px] px-2.5 rounded-[6px] border border-[#DEE0E3] bg-white">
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
          <input type="datetime-local" [(ngModel)]="host.quickTaskForm.dueDateLocal" class="w-full h-[36px] px-3 rounded-[6px] border border-[#DEE0E3]" />
        </div>

        <div>
          <label class="block font-medium mb-1">Mô tả thêm</label>
          <textarea rows="3" [(ngModel)]="host.quickTaskForm.description" class="w-full px-3 py-2 rounded-[6px] border border-[#DEE0E3]"></textarea>
        </div>
      </div>

      <div drawer-footer class="px-6 py-4 border-t border-lark-border bg-lark-canvas/50 flex justify-end gap-2">
        <lark-button variant="secondary" (click)="host.showCreateTaskDrawer.set(false)">Hủy</lark-button>
        <lark-button variant="primary" (click)="submitQuickTask()">Giao việc</lark-button>
      </div>
    </lark-drawer>
  `
})
export class ChatTaskDrawerComponent {
  @Input({ required: true }) host!: MessagesComponent;

  private readonly chatTaskService = inject(ChatTaskService);
  private readonly toastService = inject(ToastService);

  applyQuickTaskDue(preset: 'today' | 'tomorrow' | 'weekend'): void {
    const d = new Date();
    if (preset === 'tomorrow') d.setDate(d.getDate() + 1);
    else if (preset === 'weekend') {
      const daysUntilSun = (7 - d.getDay()) % 7 || 7;
      d.setDate(d.getDate() + daysUntilSun);
    }
    d.setHours(17, 30, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    this.host.quickTaskForm.dueDateLocal = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  submitQuickTask(): void {
    const rid = this.host.selectedRoomId();
    const src = this.host.taskFromMessage();
    if (!this.host.quickTaskForm.title.trim()) {
      this.toastService.show('Thiếu thông tin', 'Vui lòng nhập tiêu đề công việc.', 'warning');
      return;
    }
    this.chatTaskService
      .createTask({
        title: this.host.quickTaskForm.title.trim(),
        description: this.host.quickTaskForm.description.trim() || null,
        assigneeUserId: this.host.quickTaskForm.assigneeUserId || this.host.currentUserId(),
        sourceRoomId: rid,
        sourceMessageId: src?.id ?? null,
        priority: this.host.quickTaskForm.priority,
        dueDate: this.host.quickTaskForm.dueDateLocal ? new Date(this.host.quickTaskForm.dueDateLocal).toISOString() : null
      })
      .subscribe({
        next: (res) => {
          if (res.success) {
            this.host.showCreateTaskDrawer.set(false);
            this.toastService.show('Đã giao việc', res.message, 'success');
          }
        },
        error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tạo công việc.', 'danger')
      });
  }
}
