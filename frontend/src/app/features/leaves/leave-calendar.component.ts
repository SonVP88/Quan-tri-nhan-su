import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ChevronLeft, ChevronRight, LucideAngularModule } from 'lucide-angular';
import { LeaveCalendarItem } from '../../core/models/attendance-leave.model';
import { AttendanceLeaveService } from '../../core/services/attendance-leave.service';

interface CalendarDay {
  iso: string;
  day: number;
  weekend: boolean;
  today: boolean;
  holiday?: string;
  people: LeaveCalendarItem[];
}

/** Lịch tháng: ai nghỉ ngày nào trong nhóm. */
@Component({
  selector: 'app-leave-calendar',
  host: { class: 'block' },
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    <section class="bg-lark-surface border border-lark-border rounded-[8px] overflow-hidden" data-testid="leave-calendar">
      <div class="px-5 py-3.5 border-b border-lark-border flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-[15px] font-semibold text-lark-text">Lịch nghỉ của nhóm</h2>
          <p class="text-[12.5px] text-lark-subtext">Ngày cuối tuần và ngày lễ không tính vào số ngày nghỉ.</p>
        </div>
        <div class="inline-flex items-center h-[36px] rounded-[6px] border border-lark-border overflow-hidden">
          <button type="button" (click)="shift(-1)" aria-label="Tháng trước" class="w-9 h-full flex items-center justify-center hover:bg-lark-rowHover">
            <lucide-icon [img]="PrevIcon" class="w-4 h-4"></lucide-icon>
          </button>
          <span class="px-3 text-[13px] font-semibold tabular-nums">Tháng {{ month() }}/{{ year() }}</span>
          <button type="button" (click)="shift(1)" aria-label="Tháng sau" class="w-9 h-full flex items-center justify-center hover:bg-lark-rowHover">
            <lucide-icon [img]="NextIcon" class="w-4 h-4"></lucide-icon>
          </button>
        </div>
      </div>

      @if (error()) {
        <div class="p-5 text-[13px] text-lark-danger">
          {{ error() }} <button type="button" (click)="load()" class="underline font-medium">Tải lại</button>
        </div>
      } @else {
        <!-- Máy tính: lưới tháng -->
        <div class="hidden md:block" [class.opacity-50]="loading()">
          <div class="grid grid-cols-7 bg-lark-canvas border-b border-lark-border text-[12px] font-semibold text-lark-subtext text-center">
            @for (w of weekdays; track w) { <div class="py-2">{{ w }}</div> }
          </div>
          <div class="grid grid-cols-7">
            @for (b of blanks(); track b) { <div class="border-b border-r border-lark-border bg-lark-canvas/50"></div> }
            @for (d of days(); track d.iso) {
              <div class="min-h-[92px] p-1.5 border-b border-r border-lark-border" [class.bg-lark-canvas]="d.weekend || d.holiday">
                <div class="flex items-center justify-between gap-1 text-[12px]">
                  <span [class]="d.today ? 'px-1.5 rounded-full bg-lark-primary text-white font-semibold' : 'text-lark-subtext'">{{ d.day }}</span>
                  @if (d.holiday) { <span class="text-lark-danger truncate" [title]="d.holiday">{{ d.holiday }}</span> }
                </div>
                @for (p of d.people.slice(0, 3); track $index) {
                  <div class="mt-1 px-1.5 py-0.5 rounded-[4px] text-[12px] truncate" [class]="chip(p)" [title]="describe(p)">{{ p.employeeName }}</div>
                }
                @if (d.people.length > 3) {
                  <div class="mt-1 text-[12px] text-lark-subtext" [title]="names(d)">và {{ d.people.length - 3 }} người khác</div>
                }
              </div>
            }
          </div>
        </div>

        <!-- Điện thoại: danh sách ngày có người nghỉ -->
        <div class="md:hidden divide-y divide-lark-border">
          @for (d of busyDays(); track d.iso) {
            <div class="px-4 py-3 flex gap-3">
              <div class="w-10 shrink-0 text-center"><div class="text-[17px] font-semibold">{{ d.day }}</div><div class="text-[12px] text-lark-muted">Th{{ month() }}</div></div>
              <div class="min-w-0 flex-1 space-y-1">
                @if (d.holiday) { <div class="text-[13px] text-lark-danger">{{ d.holiday }}</div> }
                @for (p of d.people; track $index) { <div class="px-2 py-1 rounded-[4px] text-[13px]" [class]="chip(p)">{{ describe(p) }}</div> }
              </div>
            </div>
          }
        </div>

        @if (!loading() && items().length === 0) {
          <div class="px-5 py-3 text-[13px] text-lark-subtext" data-testid="calendar-empty">Không có ai nghỉ trong tháng này.</div>
        }
        <div class="px-5 py-3 flex flex-wrap gap-4 text-[12.5px] text-lark-subtext">
          <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-[3px] bg-lark-successBg border border-lark-success/40"></span>Đã duyệt</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-[3px] bg-lark-warningBg border border-lark-warning/40"></span>Chờ duyệt</span>
        </div>
      }
    </section>
  `
})
export class LeaveCalendarComponent implements OnInit {
  private readonly service = inject(AttendanceLeaveService);
  readonly PrevIcon = ChevronLeft;
  readonly NextIcon = ChevronRight;
  readonly weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

  readonly month = signal(new Date().getMonth() + 1);
  readonly year = signal(new Date().getFullYear());
  readonly items = signal<LeaveCalendarItem[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private readonly holidays = signal<ReadonlyMap<string, string>>(new Map());
  private holidayYear = 0;

  readonly blanks = computed(() => {
    const first = new Date(this.year(), this.month() - 1, 1).getDay();
    return Array.from({ length: (first + 6) % 7 }, (_, i) => i);
  });
  readonly days = computed<CalendarDay[]>(() => {
    const total = new Date(this.year(), this.month(), 0).getDate();
    const today = new Date().toLocaleDateString('sv-SE');
    return Array.from({ length: total }, (_, i) => {
      const iso = `${this.year()}-${String(this.month()).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
      const weekday = new Date(this.year(), this.month() - 1, i + 1).getDay();
      const weekend = weekday === 0 || weekday === 6;
      const holiday = this.holidays().get(iso);
      return {
        iso, day: i + 1, weekend, holiday, today: iso === today,
        people: weekend || holiday ? [] : this.items().filter((p) => p.startDate <= iso && iso <= p.endDate)
      };
    });
  });
  readonly busyDays = computed(() => this.days().filter((d) => d.people.length || d.holiday));

  ngOnInit(): void { this.load(); }

  shift(delta: number): void {
    const d = new Date(this.year(), this.month() - 1 + delta, 1);
    this.month.set(d.getMonth() + 1);
    this.year.set(d.getFullYear());
    this.load();
  }

  load(): void {
    const month = this.month();
    const year = this.year();
    this.loading.set(true);
    this.error.set('');
    this.service.getLeaveCalendar(month, year).subscribe({
      next: (res) => {
        if (month !== this.month() || year !== this.year()) return;
        this.items.set(res.data ?? []);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Không tải được lịch nghỉ.');
      }
    });
    if (this.holidayYear !== year) {
      this.holidayYear = year;
      this.service.getHolidays(year).subscribe((res) => this.holidays.set(new Map((res.data ?? []).map((h) => [h.date.slice(0, 10), h.name]))));
    }
  }

  chip(p: LeaveCalendarItem): string {
    return p.isPending ? 'bg-lark-warningBg text-lark-text' : 'bg-lark-successBg text-lark-text';
  }

  describe(p: LeaveCalendarItem): string {
    const part = p.session === 'Morning' ? 'buổi sáng' : p.session === 'Afternoon' ? 'buổi chiều' : p.session === 'Hourly' ? 'theo giờ' : '';
    return [p.employeeName, p.leaveTypeName, part, p.isPending ? 'chờ duyệt' : ''].filter(Boolean).join(' · ');
  }

  names(d: CalendarDay): string {
    return d.people.map((p) => this.describe(p)).join('\n');
  }
}
