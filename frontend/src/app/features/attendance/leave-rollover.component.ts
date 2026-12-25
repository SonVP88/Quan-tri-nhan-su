import { DecimalPipe } from '@angular/common';
import { Component, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { LeaveRolloverPreview } from '../../core/models/attendance-leave.model';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent, LarkDrawerComponent } from '../../shared/lark-ui';

/** Mở quỹ phép năm mới và chuyển phép tồn, có xem trước từng người. */
@Component({
  selector: 'app-leave-rollover',
  standalone: true,
  imports: [DecimalPipe, LarkButtonComponent, LarkDrawerComponent],
  template: `
    <div
      class="m-4 p-3.5 rounded-[8px] border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      [class]="missing() ? 'border-lark-warning/40 bg-lark-warningBg' : 'border-lark-border bg-lark-canvas'"
      data-testid="rollover-bar"
    >
      <div class="text-[13px]">
        <div class="font-semibold text-lark-text">Quỹ phép năm {{ toYear }}</div>
        <div class="text-lark-subtext mt-0.5">
          @if (missing()) {
            {{ missing() }} người chưa có quỹ phép {{ toYear }}. Nếu chưa mở, đơn nghỉ phép có lương trong năm {{ toYear }} sẽ bị từ chối.
          } @else if (preview()) {
            Đã mở cho tất cả. Chạy lại để cập nhật số ngày chuyển nếu năm {{ toYear - 1 }} có phát sinh thêm đơn nghỉ.
          } @else {
            {{ error() || 'Đang kiểm tra...' }}
          }
        </div>
      </div>
      <lark-button [variant]="missing() ? 'primary' : 'secondary'" [disabled]="!preview()" (click)="preview() && open.set(true)" data-testid="rollover-open">
        Chuyển phép sang {{ toYear }}
      </lark-button>
    </div>

    <lark-drawer [open]="open()" [title]="'Chuyển phép sang năm ' + toYear" subtitle="Xem trước, chưa thay đổi dữ liệu" size="720px" (closed)="open.set(false)">
      @if (preview(); as p) {
        <div class="space-y-4 text-[13px]">
          <ul class="list-disc pl-5 space-y-1 text-lark-subtext">
            <li>
              @switch (p.carryMode) {
                @case ('None') { Không chuyển phép dư sang năm sau. }
                @case ('Limited') { Chuyển tối đa <strong class="text-lark-text">{{ p.maxCarryOverDays | number:'1.0-1' }} ngày</strong> mỗi người{{ expiryText() }}. }
                @default { <strong class="text-lark-text">Chuyển hết</strong> phép chưa dùng, gộp tối đa 3 năm{{ expiryText() }}. }
              }
            </li>
            <li>Mở quỹ {{ p.toYear }} cho mọi loại phép. Định mức phép năm có cộng thâm niên.</li>
            <li>Các mức này sửa ở Cài đặt &amp; Phân quyền → Chấm công, Lễ &amp; Wi-Fi.</li>
          </ul>
          <div class="overflow-x-auto border border-lark-border rounded-[8px]">
            <table class="w-full text-left">
              <thead>
                <tr class="bg-lark-canvas text-[12px] text-lark-subtext border-b border-lark-border">
                  <th class="py-2.5 px-3">Nhân viên</th>
                  <th class="py-2.5 px-3 text-right">Chưa dùng {{ p.fromYear }}</th>
                  <th class="py-2.5 px-3 text-right">Chuyển sang</th>
                  <th class="py-2.5 px-3 text-right">Không chuyển</th>
                  <th class="py-2.5 px-3 text-right">Định mức {{ p.toYear }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-lark-border">
                @for (r of p.rows; track r.employeeId) {
                  <tr>
                    <td class="py-2 px-3">
                      <div class="font-medium text-lark-text">{{ r.employeeName }}</div>
                      <div class="text-[12px] text-lark-muted">{{ r.employeeCode }} · {{ r.departmentName }}</div>
                    </td>
                    <td class="py-2 px-3 text-right">{{ r.unusedDays | number:'1.0-1' }}</td>
                    <td class="py-2 px-3 text-right font-semibold text-lark-primary">{{ r.carryDays | number:'1.0-1' }}</td>
                    <td class="py-2 px-3 text-right" [class.text-lark-danger]="r.lostDays > 0">{{ r.lostDays | number:'1.0-1' }}</td>
                    <td class="py-2 px-3 text-right">{{ r.newQuotaDays | number:'1.0-1' }}</td>
                  </tr>
                }
              </tbody>
              <tfoot>
                <tr class="border-t border-lark-border bg-lark-canvas font-semibold">
                  <td class="py-2.5 px-3">Tổng {{ p.rows.length }} người</td>
                  <td class="py-2.5 px-3 text-right">{{ total('unusedDays') | number:'1.0-1' }}</td>
                  <td class="py-2.5 px-3 text-right">{{ total('carryDays') | number:'1.0-1' }}</td>
                  <td class="py-2.5 px-3 text-right">{{ total('lostDays') | number:'1.0-1' }}</td>
                  <td class="py-2.5 px-3"></td>
                </tr>
              </tfoot>
            </table>
          </div>
          @if (error()) { <div class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger">{{ error() }}</div> }
        </div>
      }
      <div drawer-footer class="px-6 py-4 border-t border-lark-border flex justify-end gap-2">
        <lark-button variant="secondary" (click)="open.set(false)">Hủy</lark-button>
        <lark-button [loading]="saving()" (click)="run()" data-testid="rollover-run">Mở quỹ phép {{ toYear }}</lark-button>
      </div>
    </lark-drawer>
  `
})
export class LeaveRolloverComponent implements OnInit {
  private readonly service = inject(AttendanceLeaveService);
  private readonly toast = inject(ToastService);
  @Output() done = new EventEmitter<void>();

  /** Hai tháng cuối năm chuẩn bị cho năm sau, thời gian còn lại xét năm hiện tại. */
  readonly toYear = new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0);
  readonly preview = signal<LeaveRolloverPreview | null>(null);
  readonly open = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly missing = computed(() => this.preview()?.rows.filter((r) => !r.alreadyOpened).length ?? 0);

  readonly expiryText = computed(() => {
    const date = this.preview()?.expireDate;
    return date ? `, dùng đến hết ${date.split('-').reverse().join('/')}` : ', không có hạn dùng';
  });

  ngOnInit(): void { this.load(); }

  total(key: 'unusedDays' | 'carryDays' | 'lostDays'): number {
    return this.preview()?.rows.reduce((s, r) => s + r[key], 0) ?? 0;
  }

  run(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.service.runLeaveRollover(this.toYear - 1, this.toYear).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.open.set(false);
        this.toast.show('Thành công', res.message, 'success');
        this.load();
        this.done.emit();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message || 'Không thể chuyển phép.');
      }
    });
  }

  private load(): void {
    this.service.previewLeaveRollover(this.toYear - 1, this.toYear).subscribe({
      next: (res) => this.preview.set(res.data),
      error: (err) => this.error.set(err?.error?.message || 'Không kiểm tra được quỹ phép năm mới.')
    });
  }
}
