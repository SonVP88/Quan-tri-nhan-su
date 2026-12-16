import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CalendarClock, CheckCircle2, LucideAngularModule, ShieldAlert } from 'lucide-angular';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { LeaveBalanceItem, LeaveTypeItem } from '../../core/models/attendance-leave.model';

@Component({
  selector: 'app-leaves',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule],
  template: `
    <div class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-lark-text">Quỹ phép & Nghỉ phép ({{ currentYear }})</h1>
          <p class="text-xs text-lark-subtext mt-0.5">
            Phép năm tích luỹ 1 ngày/tháng (cộng dồn các tháng chưa dùng trong năm); phép tồn năm trước dùng đến hết 31/03 năm sau.
          </p>
        </div>
      </div>

      <!-- Leave Balance Cards -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        @for (b of balances(); track b.id) {
          <div class="bg-lark-surface border border-lark-border rounded-xl p-5">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <lucide-icon [img]="CalendarClockIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
                <span class="text-sm font-semibold text-lark-text">{{ b.leaveTypeName }}</span>
              </div>
              <span class="px-2 py-0.5 rounded-full text-[11px] font-medium" [ngClass]="b.isPaid ? 'bg-lark-success/10 text-lark-success' : 'bg-lark-canvas text-lark-muted'">
                {{ b.isPaid ? 'Hưởng lương' : 'Không lương' }}
              </span>
            </div>

            <div class="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div class="p-2.5 rounded-lg bg-lark-canvas">
                <div class="text-[11px] text-lark-muted">{{ b.leaveTypeCode === 'ANNUAL' ? 'Phép tích luỹ' : 'Tổng phép' }}</div>
                <div class="font-semibold text-lark-text mt-0.5">{{ b.totalDays }}</div>
              </div>
              <div class="p-2.5 rounded-lg bg-lark-canvas">
                <div class="text-[11px] text-lark-muted">Đã dùng</div>
                <div class="font-semibold text-lark-warning mt-0.5">{{ b.usedDays }}</div>
              </div>
              <div class="p-2.5 rounded-lg bg-lark-light">
                <div class="text-[11px] text-lark-primary">Còn lại</div>
                <div class="font-bold text-lark-primary mt-0.5">{{ b.remainingDays }}</div>
              </div>
            </div>
          </div>
        }
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- Leave Balance Validation Simulator -->
        <div class="lg:col-span-5 bg-lark-surface border border-lark-border rounded-xl p-5 space-y-4">
          <h2 class="text-sm font-semibold text-lark-text">Kiểm tra điều kiện tạo đơn nghỉ phép</h2>
          <p class="text-xs text-lark-subtext">
            Hệ thống tự động chặn đơn vượt quá số phép còn lại (ngoại trừ Nghỉ không lương).
          </p>

          <div class="space-y-3">
            <div>
              <label class="block text-xs font-medium mb-1">Loại phép</label>
              <select [(ngModel)]="selectedLeaveTypeId" class="w-full h-9 px-3 text-xs border border-lark-border rounded-lg">
                @for (lt of leaveTypes(); track lt.id) {
                  <option [ngValue]="lt.id">{{ lt.leaveTypeName }} ({{ lt.leaveTypeCode }})</option>
                }
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium mb-1">Số ngày xin nghỉ</label>
              <input type="number" [(ngModel)]="requestedDays" min="0.5" step="0.5" class="w-full h-9 px-3 text-xs border border-lark-border rounded-lg" />
            </div>
            <button
              type="button"
              (click)="checkBalance()"
              class="w-full h-9 rounded-lg bg-lark-primary hover:bg-lark-hover text-white text-xs font-medium transition-colors"
            >
              Kiểm tra quỹ phép
            </button>
          </div>

          @if (validationMessage()) {
            <div
              class="p-3 rounded-lg text-xs flex items-start gap-2"
              [ngClass]="validationOk() ? 'bg-lark-success/10 text-lark-success' : 'bg-lark-danger/10 text-lark-danger'"
            >
              <lucide-icon [img]="validationOk() ? CheckIcon : AlertIcon" class="w-4 h-4 shrink-0 mt-0.5"></lucide-icon>
              <span>{{ validationMessage() }}</span>
            </div>
          }
        </div>

        <!-- Leave Types Table -->
        <div class="lg:col-span-7 bg-lark-surface border border-lark-border rounded-xl overflow-hidden">
          <div class="px-5 py-3.5 border-b border-lark-border">
            <h2 class="text-sm font-semibold text-lark-text">Danh mục loại phép (Leave Types)</h2>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas/60 text-[11px] uppercase text-lark-muted">
                  <th class="py-2.5 px-4">Mã</th>
                  <th class="py-2.5 px-4">Tên loại phép</th>
                  <th class="py-2.5 px-4 text-right">Mặc định/năm</th>
                  <th class="py-2.5 px-4">Chế độ</th>
                  <th class="py-2.5 px-4">Đính kèm</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (lt of leaveTypes(); track lt.id) {
                  <tr>
                    <td class="py-3 px-4 font-semibold text-lark-primary">{{ lt.leaveTypeCode }}</td>
                    <td class="py-3 px-4 font-medium text-lark-text">{{ lt.leaveTypeName }}</td>
                    <td class="py-3 px-4 text-right">{{ lt.defaultDaysPerYear }} ngày</td>
                    <td class="py-3 px-4">{{ lt.isPaid ? 'Có lương' : 'Không lương' }}</td>
                    <td class="py-3 px-4 text-lark-subtext">{{ lt.requiresAttachment ? 'Bắt buộc' : 'Không' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `
})
export class LeavesComponent implements OnInit {
  private readonly leaveService = inject(AttendanceLeaveService);

  readonly CalendarClockIcon = CalendarClock;
  readonly CheckIcon = CheckCircle2;
  readonly AlertIcon = ShieldAlert;

  readonly currentYear = new Date().getFullYear();
  readonly leaveTypes = signal<LeaveTypeItem[]>([]);
  readonly balances = signal<LeaveBalanceItem[]>([]);
  readonly validationMessage = signal<string | null>(null);
  readonly validationOk = signal(false);

  selectedLeaveTypeId = 1;
  requestedDays = 1;

  ngOnInit(): void {
    this.leaveService.getLeaveTypes().subscribe((res) => {
      if (res.success) {
        this.leaveTypes.set(res.data);
        if (res.data.length > 0) this.selectedLeaveTypeId = res.data[0].id;
      }
    });
    this.leaveService.getLeaveBalances(this.currentYear).subscribe((res) => {
      if (res.success) this.balances.set(res.data);
    });
  }

  checkBalance(): void {
    this.validationMessage.set(null);
    this.leaveService.validateLeaveBalance(this.selectedLeaveTypeId, this.requestedDays, this.currentYear).subscribe({
      next: (res) => {
        this.validationOk.set(res.success);
        this.validationMessage.set(res.message);
      },
      error: (err) => {
        this.validationOk.set(false);
        this.validationMessage.set(err?.error?.message || 'Số ngày xin nghỉ vượt quá quỹ phép còn lại.');
      }
    });
  }
}

