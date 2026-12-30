import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { AttendanceDayDetail, AttendancePunchItem } from '../../core/models/attendance-leave.model';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';
import { LarkSkeletonComponent } from '../../shared/lark-ui';

interface PunchSide {
  label: string;
  time?: string | null;
  photoUrl?: string | null;
  source?: string | null;
}

/** Bằng chứng chấm công của một ngày: giờ thật, ảnh, nơi chấm và lịch sử sửa công. */
@Component({
  selector: 'app-attendance-day-detail',
  standalone: true,
  imports: [CommonModule, LarkSkeletonComponent],
  host: { class: 'block' },
  template: `
    @if (loading()) {
      <lark-skeleton [rows]="3"></lark-skeleton>
    } @else if (error()) {
      <div class="p-3 rounded-[8px] bg-lark-dangerBg text-lark-danger text-[13px] flex items-center justify-between gap-3">
        <span>{{ error() }}</span>
        <button type="button" class="font-medium underline shrink-0" (click)="load()">Thử lại</button>
      </div>
    } @else if (detail()) {
      @let d = detail()!;
      <div class="space-y-3 text-[13px]">
        <div class="text-[12px] text-lark-subtext">
          {{ d.shiftName }}@if (!d.shiftName.includes(d.shiftStart.slice(0, 5))) {: {{ d.shiftStart.slice(0, 5) }} - {{ d.shiftEnd.slice(0, 5) }}}, cho phép muộn {{ d.graceMinutes }} phút
        </div>

        @if (d.hasPendingCorrection) {
          <div class="p-2.5 rounded-[8px] bg-lark-warningBg text-lark-warning text-[13px] font-medium">
            Có đơn sửa công đang chờ duyệt. Giờ công của ngày này chưa thay đổi.
          </div>
        }

        @for (permit of d.permits ?? []; track permit.requestCode) {
          <div class="p-2.5 rounded-[8px] font-medium" [ngClass]="permit.isApproved ? 'bg-lark-light/50 text-lark-primary' : 'bg-lark-warningBg text-lark-warning'">
            {{ permit.isApproved ? 'Được duyệt' : 'Đang xin' }} {{ permit.subType === 'EarlyLeave' ? 'về sớm' : 'đi muộn' }} {{ permit.minutes }} phút · Đơn {{ permit.requestCode }}
          </div>
        }

        @if (!d.log) {
          <div class="p-4 rounded-[8px] border border-dashed border-lark-border text-center text-lark-subtext">Ngày này chưa có lượt chấm công nào.</div>
        } @else {
          @for (punch of punches(); track $index) {
            @if (punches().length > 1) {
              <div class="text-[12px] font-semibold text-lark-text">Lượt {{ $index + 1 }}</div>
            }
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              @for (side of sidesOf(punch); track side.label) {
                <div class="rounded-[8px] border border-lark-border overflow-hidden">
                  <div class="px-3 py-2 flex items-center justify-between bg-lark-canvas/60">
                    <span class="text-[12px] text-lark-subtext">{{ side.label }}</span>
                    <strong class="text-[16px] tabular-nums text-lark-text">{{ side.time ? (side.time | date:'HH:mm:ss') : 'Chưa chấm' }}</strong>
                  </div>
                  @if (side.photoUrl && !brokenPhotos().has(side.photoUrl)) {
                    <button type="button" class="block w-full" title="Bấm để xem ảnh lớn" (click)="zoomed.set(zoomed() === side.photoUrl ? null : side.photoUrl)">
                      <img [src]="side.photoUrl" [alt]="'Ảnh ' + side.label.toLowerCase()" class="w-full h-40 object-cover" (error)="markBroken(side.photoUrl)" />
                    </button>
                  } @else {
                    <div class="h-24 flex items-center justify-center px-3 text-center text-[12px] text-lark-muted bg-lark-canvas/30">
                      {{ side.photoUrl ? 'Tệp ảnh không còn trên máy chủ' : side.time ? 'Lượt này không chụp ảnh' : 'Không có ảnh' }}
                    </div>
                  }
                  <div class="px-3 py-2 text-[12px] text-lark-subtext border-t border-lark-border">
                    @if (side.time) {
                      {{ sourceLabel(side.source) }}
                      @if (mapUrl(side.source); as url) {
                        · <a [href]="url" target="_blank" rel="noopener noreferrer" class="text-lark-primary hover:underline">Xem trên bản đồ</a>
                      }
                    } @else { — }
                  </div>
                </div>
              }
            </div>
            @if (punch.faceMatchScore || punch.officeName || punch.checkInIp) {
              <div class="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-lark-subtext">
                @if (punch.faceMatchScore) { <span>Độ khớp khuôn mặt: <strong class="text-lark-text">{{ punch.faceMatchScore | number:'1.0-1' }}%</strong></span> }
                @if (punch.officeName) { <span>Văn phòng: <strong class="text-lark-text">{{ punch.officeName }}</strong></span> }
                @if (punch.checkInIp) { <span>Địa chỉ mạng: <strong class="text-lark-text">{{ punch.checkInIp }}</strong></span> }
              </div>
            }
          }

          @if (zoomed(); as url) {
            <button type="button" class="block w-full rounded-[8px] overflow-hidden border border-lark-border bg-black" title="Bấm để thu nhỏ" (click)="zoomed.set(null)">
              <img [src]="url" alt="Ảnh chấm công phóng to" class="w-full max-h-[60vh] object-contain" />
            </button>
          }

          @if (d.correction; as fix) {
            <div class="p-3 rounded-[8px] border border-lark-primary/30 bg-lark-light/30 space-y-1">
              <div class="font-medium text-lark-primary">Cập nhật do sửa chấm công</div>
              <div class="tabular-nums">
                @if (fix.originalCheckIn || fix.originalCheckOut) {
                  {{ (fix.originalCheckIn | date:'HH:mm') || '—' }} - {{ (fix.originalCheckOut | date:'HH:mm') || '—' }}
                } @else { Không chấm công }
                → <strong>{{ (d.log.checkInTime | date:'HH:mm') || '—' }} - {{ (d.log.checkOutTime | date:'HH:mm') || '—' }}</strong>
              </div>
              <div class="text-[12px] text-lark-subtext">
                Đi muộn {{ fix.originalLateMinutes }} phút → {{ d.log.lateMinutes }} phút · Đơn {{ fix.requestCode }}
              </div>
            </div>
          }

          <div class="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-lark-subtext">
            @if (d.log.earlyLeaveMins > 0) { <span>Về sớm: <strong class="text-lark-warning">{{ d.log.earlyLeaveMins }} phút</strong></span> }
            @if (d.log.overtimeHours > 0) { <span>Làm thêm: <strong class="text-lark-text">{{ d.log.overtimeHours | number:'1.0-2' }} giờ</strong></span> }
            @if (d.log.notes && !d.correction) { <span>Ghi chú: <strong class="text-lark-text">{{ d.log.notes }}</strong></span> }
          </div>
        }
      </div>
    }
  `
})
export class AttendanceDayDetailComponent {
  private readonly attendanceService = inject(AttendanceLeaveService);

  readonly employeeId = input.required<number>();
  readonly workDate = input.required<string>();

  readonly loading = signal(true);
  readonly error = signal('');
  readonly detail = signal<AttendanceDayDetail | null>(null);
  readonly zoomed = signal<string | null>(null);
  readonly brokenPhotos = signal<ReadonlySet<string>>(new Set());

  /** Nhiều lượt trong ngày thì hiện từng lượt; còn lại lấy từ bản ghi công, ưu tiên giờ chấm thật nếu đã sửa theo đơn. */
  readonly punches = computed<AttendancePunchItem[]>(() => {
    const d = this.detail();
    if (!d?.log) return [];
    if (d.punches.length > 0) return d.punches;
    const { log, correction } = d;
    return [{
      checkInTime: correction ? correction.originalCheckIn : log.checkInTime,
      checkOutTime: correction ? correction.originalCheckOut : log.checkOutTime,
      checkInSource: correction ? correction.originalCheckInSource : log.checkInSource,
      checkOutSource: correction ? correction.originalCheckOutSource : log.checkOutSource,
      checkInPhotoUrl: log.checkInPhotoUrl,
      checkOutPhotoUrl: log.checkOutPhotoUrl,
      faceMatchScore: log.faceMatchScore,
      checkInIp: log.checkInIp,
      officeName: log.officeLocationName
    }];
  });

  constructor() {
    effect(() => {
      this.employeeId();
      this.workDate();
      this.load();
    }, { allowSignalWrites: true });
  }

  load(): void {
    const employeeId = this.employeeId();
    const workDate = this.workDate();
    const isCurrent = () => employeeId === this.employeeId() && workDate === this.workDate();
    this.loading.set(true);
    this.error.set('');
    this.zoomed.set(null);
    this.attendanceService.getAttendanceDayDetail(employeeId, workDate).subscribe({
      next: (res) => {
        if (!isCurrent()) return;
        this.detail.set(res.data ?? null);
        this.loading.set(false);
      },
      error: (err) => {
        if (!isCurrent()) return;
        this.error.set(err?.error?.message || 'Không tải được chi tiết chấm công.');
        this.loading.set(false);
      }
    });
  }

  sidesOf(punch: AttendancePunchItem): PunchSide[] {
    return [
      { label: 'Chấm công vào', time: punch.checkInTime, photoUrl: punch.checkInPhotoUrl, source: punch.checkInSource },
      { label: 'Chấm công ra', time: punch.checkOutTime, photoUrl: punch.checkOutPhotoUrl, source: punch.checkOutSource }
    ];
  }

  markBroken(url: string): void {
    this.brokenPhotos.update((set) => new Set(set).add(url));
  }

  sourceLabel(source?: string | null): string {
    if (!source) return 'Không ghi nhận nơi chấm';
    if (source.startsWith('WiFi:')) return `Mạng Wi-Fi văn phòng (${source.slice(5)})`;
    const position = this.position(source);
    if (position) return `Định vị (${position.join('; ')})`;
    if (source.startsWith('IP(')) return `Mạng ngoài văn phòng (${source.slice(3, -1)})`;
    switch (source) {
      case 'WFH': return 'Làm việc từ xa';
      case 'MobileGPS': return 'Điện thoại, có định vị';
      case 'OfficeIP': return 'Mạng văn phòng';
      case 'HRManual': return 'Nhân sự nhập tay';
      case 'FaceCheck': return 'Quản lý xác minh khuôn mặt';
      case 'ManualExplanation': return 'Theo đơn giải trình được duyệt';
      default: return source;
    }
  }

  mapUrl(source?: string | null): string | null {
    const position = this.position(source);
    return position ? `https://www.google.com/maps?q=${position.join(',')}` : null;
  }

  /** Vĩ độ, kinh độ; bản ghi cũ có thể dùng dấu phẩy thập phân nên nhận cả hai cách viết. */
  private position(source?: string | null): [string, string] | null {
    const match = /^GPS\((-?\d+)[.,](\d+),\s*(-?\d+)[.,](\d+)\)$/.exec(source ?? '');
    return match ? [`${match[1]}.${match[2]}`, `${match[3]}.${match[4]}`] : null;
  }
}
