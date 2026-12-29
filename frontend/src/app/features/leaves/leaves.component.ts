import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckCircle2, LucideAngularModule, ShieldAlert } from 'lucide-angular';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { LeaveBalanceItem, LeaveTypeItem } from '../../core/models/attendance-leave.model';
import { RouterLink } from '@angular/router';
import { LeaveCalendarComponent } from './leave-calendar.component';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';
import { LarkPageHeaderComponent, LarkSkeletonComponent } from '../../shared/lark-ui';

@Component({
  selector: 'app-leaves',
  standalone: true,
  imports: [LarkSkeletonComponent, LarkPageHeaderComponent, VnDatePipe, LeaveCalendarComponent, RouterLink, CommonModule, FormsModule, LucideAngularModule],
  template: `
    <div class="space-y-5">
      <lark-page-header [heading]="'Nghỉ phép năm ' + currentYear" description="Phép năm được cộng 1 ngày mỗi tháng; phép chuyển từ năm trước dùng đến hết hạn ghi bên dưới">
      <a
        routerLink="/approvals"
        [queryParams]="{ create: 'Leave' }"
        class="h-[36px] px-3.5 rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[14px] font-medium inline-flex items-center justify-center shrink-0"
      >Tạo đơn nghỉ phép</a>
      </lark-page-header>

      <!-- Số phép: phép năm nổi bật, các loại còn lại thu gọn -->
      @if (loadingBalances()) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px]"><lark-skeleton [rows]="3"></lark-skeleton></div>
      } @else {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section class="lg:col-span-5 bg-lark-surface border border-lark-border rounded-[8px] p-5" data-testid="annual-balance">
            <h2 class="text-[14px] font-semibold text-lark-text">Phép năm còn lại</h2>
            @if (annual(); as a) {
              <div class="mt-2 flex items-baseline gap-2">
                <span class="text-[28px] font-bold text-lark-primary leading-none tabular-nums">{{ a.remainingDays }}</span>
                <span class="text-[14px] text-lark-subtext">/ {{ a.totalDays + a.carriedOverDays }} ngày</span>
              </div>
              <div class="mt-4 h-2 rounded-full bg-lark-canvas overflow-hidden" aria-hidden="true">
                <div class="h-full rounded-full bg-lark-primary" [style.width.%]="annualPercent()"></div>
              </div>
              <dl class="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
                <div><dt class="text-[12px] text-lark-muted">Phép tích lũy</dt><dd class="font-medium text-lark-text">{{ a.totalDays }} ngày</dd></div>
                @if (a.carriedOverDays > 0) {
                  <div><dt class="text-[12px] text-lark-muted">Chuyển từ năm trước</dt><dd class="font-medium text-lark-text">{{ a.carriedOverDays }} ngày</dd></div>
                }
                <div><dt class="text-[12px] text-lark-muted">Đã dùng</dt><dd class="font-medium text-lark-text">{{ a.usedDays }} ngày</dd></div>
                <div><dt class="text-[12px] text-lark-muted">Đang chờ duyệt</dt><dd class="font-medium text-lark-text">{{ a.pendingDays }} ngày</dd></div>
              </dl>
              @if (a.carriedOverDays > 0 && a.carriedOverExpireDate) {
                <p class="mt-3 text-[13px] text-lark-warning">{{ a.carriedOverDays }} ngày chuyển từ năm trước dùng đến hết {{ a.carriedOverExpireDate | vnDate }}.</p>
              }
            } @else {
              <p class="mt-2 text-[13px] text-lark-subtext">Bạn chưa có phép năm {{ currentYear }}. Phép năm được cấp khi bạn thành nhân viên chính thức.</p>
            }
          </section>

          <section class="lg:col-span-7 bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden" data-testid="other-balances">
            <h2 class="px-5 py-3 text-[14px] font-semibold text-lark-text border-b border-lark-border">Các loại nghỉ khác</h2>
            <ul class="divide-y divide-lark-border/70">
              @for (b of others(); track b.id) {
                <li class="px-5 py-2.5 flex items-center justify-between gap-4 text-[13px]">
                  <span class="min-w-0">
                    <span class="font-medium text-lark-text">{{ b.leaveTypeName }}</span>
                    @if (!b.isPaid && !b.leaveTypeName.toLowerCase().includes('không lương')) {
                      <span class="ml-2 text-[12px] text-lark-muted">Công ty không trả lương</span>
                    }
                  </span>
                  <span class="shrink-0 text-right text-lark-subtext tabular-nums">
                    @if (b.totalDays + b.carriedOverDays > 0) {
                      Còn <strong class="text-lark-text">{{ b.remainingDays }}</strong> / {{ b.totalDays + b.carriedOverDays }} ngày
                    } @else if (b.usedDays + b.pendingDays > 0) {
                      Đã dùng <strong class="text-lark-text">{{ b.usedDays }}</strong> ngày@if (b.pendingDays > 0) {, chờ duyệt {{ b.pendingDays }}}
                    } @else {
                      <span class="text-lark-muted">{{ b.leaveTypeCode === 'UNPAID' ? 'Chưa dùng' : 'Chưa có ngày nào' }}</span>
                    }
                  </span>
                </li>
              } @empty {
                <li class="px-5 py-4 text-[13px] text-lark-muted">Chưa có loại nghỉ nào khác.</li>
              }
            </ul>
          </section>
        </div>
      }

      <app-leave-calendar />

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- Leave Balance Validation Simulator -->
        <div class="lg:col-span-5 bg-lark-surface border border-lark-border rounded-[8px] p-5 space-y-4">
          <h2 class="text-[14px] font-semibold text-lark-text">Kiểm tra điều kiện tạo đơn nghỉ phép</h2>
          <p class="text-[13px] text-lark-subtext">
            Hệ thống tự động chặn đơn vượt quá số phép còn lại (ngoại trừ Nghỉ không lương).
          </p>

          <div class="space-y-3">
            <div>
              <label class="block text-[13px] font-medium mb-1">Loại phép</label>
              <select [(ngModel)]="selectedLeaveTypeId" class="w-full h-9 px-3 text-[13px] border border-lark-border rounded-[6px]">
                @for (lt of leaveTypes(); track lt.id) {
                  <option [ngValue]="lt.id">{{ lt.leaveTypeName }}</option>
                }
              </select>
            </div>
            <div>
              <label class="block text-[13px] font-medium mb-1">Số ngày xin nghỉ</label>
              <input type="number" [(ngModel)]="requestedDays" min="0.5" step="0.5" class="w-full h-9 px-3 text-[13px] border border-lark-border rounded-[6px]" />
            </div>
            <button
              type="button"
              (click)="checkBalance()"
              class="w-full h-9 rounded-[6px] bg-lark-primary hover:bg-lark-hover text-white text-[13px] font-medium transition-colors"
            >
              Kiểm tra quỹ phép
            </button>
          </div>

          @if (validationMessage()) {
            <div
              class="p-3 rounded-[6px] text-[13px] flex items-start gap-2"
              [ngClass]="validationOk() ? 'bg-lark-success/10 text-lark-success' : 'bg-lark-danger/10 text-lark-danger'"
            >
              <lucide-icon [img]="validationOk() ? CheckIcon : AlertIcon" class="w-4 h-4 shrink-0 mt-0.5"></lucide-icon>
              <span>{{ validationMessage() }}</span>
            </div>
          }
        </div>

        <!-- Leave Types Table -->
        <div class="lg:col-span-7 bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden">
          <div class="px-5 py-3.5 border-b border-lark-border">
            <h2 class="text-[14px] font-semibold text-lark-text">Danh mục loại phép</h2>
          </div>
          <div class="overflow-x-auto">
            <table class="card-table w-full text-left text-[13px]">
              <thead>
                <tr class="border-b border-lark-border bg-lark-canvas/60 text-[12px] text-lark-muted">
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
                    <td data-label="Mã" class="max-md:!hidden py-3 px-4 font-semibold text-lark-primary">{{ lt.leaveTypeCode }}</td>
                    <td class="card-title py-3 px-4 font-medium text-lark-text">{{ lt.leaveTypeName }}</td>
                    <td data-label="Mặc định/năm" class="py-3 px-4 text-right">{{ lt.defaultDaysPerYear }} ngày</td>
                    <td data-label="Chế độ" class="py-3 px-4">{{ lt.isPaid ? 'Có lương' : 'Không lương' }}</td>
                    <td data-label="Đính kèm" class="py-3 px-4 text-lark-subtext">{{ lt.requiresAttachment ? 'Bắt buộc' : 'Không' }}</td>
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

  readonly CheckIcon = CheckCircle2;
  readonly AlertIcon = ShieldAlert;

  readonly currentYear = new Date().getFullYear();
  readonly leaveTypes = signal<LeaveTypeItem[]>([]);
  readonly balances = signal<LeaveBalanceItem[]>([]);
  readonly loadingBalances = signal(true);
  readonly annual = computed(() => this.balances().find((b) => b.leaveTypeCode === 'ANNUAL'));
  readonly others = computed(() => this.balances().filter((b) => b.leaveTypeCode !== 'ANNUAL'));
  readonly annualPercent = computed(() => {
    const a = this.annual();
    const total = a ? a.totalDays + a.carriedOverDays : 0;
    return a && total > 0 ? Math.min(100, Math.max(0, (a.remainingDays / total) * 100)) : 0;
  });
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
    this.leaveService.getLeaveBalances(this.currentYear).subscribe({
      next: (res) => {
        if (res.success) this.balances.set(res.data);
        this.loadingBalances.set(false);
      },
      error: () => this.loadingBalances.set(false)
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

