import { Component, ElementRef, HostListener, Input, ViewChild, forwardRef, inject, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Subscription, timer } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { CoreHrService } from '../../../core/services/core-hr.service';
import { normalizeText } from '../../utils/download';

export interface PickerOption {
  id: number;
  label: string;
  sub?: string;
}

/**
 * Ô gõ để tìm nhân viên. Mặc định hỏi máy chủ nên không giới hạn số nhân viên;
 * truyền `options` thì tìm trong danh sách có sẵn.
 */
@Component({
  selector: 'app-employee-picker',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => EmployeePickerComponent), multi: true }],
  template: `
    <input
      #box
      type="text"
      role="combobox"
      autocomplete="off"
      [attr.aria-expanded]="open()"
      [value]="text()"
      [placeholder]="placeholder"
      [disabled]="disabled()"
      (focus)="show()"
      (click)="show()"
      (input)="onInput(box.value)"
      (keydown)="onKey($event)"
      (blur)="close()"
      class="w-full h-[36px] px-3 text-[13px] rounded-[6px] border border-lark-border bg-white"
    />
    @if (open()) {
      <div
        role="listbox"
        class="fixed z-[70] max-h-64 overflow-y-auto bg-lark-surface border border-lark-border rounded-[8px] shadow-lg py-1"
        [style.left.px]="pos().left"
        [style.top.px]="pos().top"
        [style.width.px]="pos().width"
        (mousedown)="$event.preventDefault()"
      >
        @for (o of results(); track o.id; let i = $index) {
          <button
            type="button"
            role="option"
            [attr.aria-selected]="o.id === value"
            (click)="pick(o)"
            class="w-full text-left px-3 py-2 text-[13px] hover:bg-lark-rowHover"
            [class.bg-lark-light]="i === active()"
          >
            <span class="font-medium text-lark-text">{{ o.label }}</span>
            @if (o.sub) { <span class="block text-[12px] text-lark-muted">{{ o.sub }}</span> }
          </button>
        } @empty {
          <div class="px-3 py-2 text-[12.5px] text-lark-muted">{{ busy() ? 'Đang tìm...' : 'Không tìm thấy nhân viên phù hợp.' }}</div>
        }
        @if (more() > 0) {
          <div class="px-3 py-1.5 text-[12px] text-lark-muted border-t border-lark-border">Còn {{ more() }} người khác, gõ thêm để thu hẹp.</div>
        }
      </div>
    }
  `
})
export class EmployeePickerComponent implements ControlValueAccessor {
  private readonly hr = inject(CoreHrService);
  @ViewChild('box', { static: true }) private box!: ElementRef<HTMLInputElement>;

  @Input() placeholder = 'Gõ tên hoặc mã nhân viên...';
  @Input() status = '';
  @Input() excludeIds: ReadonlySet<number> | null = null;
  /** Chữ hiển thị sẵn khi biểu mẫu đã có giá trị. */
  @Input() set initialLabel(v: string) { if (v) this.label = v; this.text.set(this.label); }
  @Input() set options(list: PickerOption[] | null) {
    this.staticOptions = list;
    const found = list?.find((o) => o.id === this.value);
    if (found) this.text.set((this.label = found.label));
    if (this.open()) this.search(this.query);
  }

  readonly open = signal(false);
  readonly busy = signal(false);
  readonly text = signal('');
  readonly results = signal<PickerOption[]>([]);
  readonly more = signal(0);
  readonly active = signal(-1);
  readonly disabled = signal(false);
  readonly pos = signal({ left: 0, top: 0, width: 240 });

  value: number | null = null;
  private label = '';
  private query = '';
  private staticOptions: PickerOption[] | null = null;
  private request?: Subscription;
  private onChange: (v: number | null) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(v: number | null): void {
    this.value = v || null;
    const found = this.staticOptions?.find((o) => o.id === this.value);
    if (found) this.label = found.label;
    else if (!this.value) this.label = '';
    this.text.set(this.label);
  }
  registerOnChange(fn: (v: number | null) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.disabled.set(d); }

  show(): void {
    if (this.open()) return;
    const r = this.box.nativeElement.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    this.pos.set({ left: r.left, width: Math.max(r.width, 220), top: below > 200 ? r.bottom + 4 : Math.max(8, r.top - 260) });
    this.box.nativeElement.select();
    this.open.set(true);
    this.search('');
  }

  @HostListener('window:resize')
  close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.request?.unsubscribe();
    // Xóa trắng ô là bỏ chọn; gõ dở mà không chọn thì trả lại tên cũ.
    if (!this.box.nativeElement.value.trim() && this.value) {
      this.value = null;
      this.label = '';
      this.onChange(null);
    }
    this.text.set(this.label);
    this.box.nativeElement.value = this.label;
    this.onTouched();
  }

  onInput(v: string): void {
    this.text.set(v);
    if (!this.open()) this.show();
    this.search(v);
  }

  onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.open()) {
      e.stopPropagation();
      e.preventDefault();
      this.close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.open()) return this.show();
      const n = this.results().length;
      if (n) this.active.update((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (e.key === 'Enter' && this.open()) {
      e.preventDefault();
      const o = this.results()[Math.max(0, this.active())];
      if (o) this.pick(o);
    }
  }

  pick(o: PickerOption): void {
    this.value = o.id;
    this.label = o.label;
    this.text.set(o.label);
    this.box.nativeElement.value = o.label;
    this.open.set(false);
    this.onChange(o.id);
  }

  private search(q: string): void {
    this.query = q;
    this.active.set(-1);
    this.request?.unsubscribe();
    if (this.staticOptions) {
      const words = normalizeText(q).split(/\s+/);
      const hit = this.staticOptions.filter((o) => {
        const s = normalizeText(`${o.label} ${o.sub ?? ''}`);
        return words.every((w) => s.includes(w));
      });
      this.results.set(hit.slice(0, 30));
      this.more.set(Math.max(0, hit.length - 30));
      return;
    }
    this.busy.set(true);
    this.request = timer(q ? 250 : 0)
      .pipe(switchMap(() => this.hr.getEmployees({ page: 1, pageSize: 30, search: q, status: this.status })))
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          const items = res.data?.items ?? [];
          this.results.set(
            items
              .filter((e) => !this.excludeIds?.has(e.id))
              .map((e) => ({ id: e.id, label: `${e.employeeCode} - ${e.fullName}`, sub: `${e.positionName} · ${e.departmentName}` }))
          );
          this.more.set(Math.max(0, (res.data?.totalCount ?? 0) - items.length));
        },
        error: () => {
          this.busy.set(false);
          this.results.set([]);
          this.more.set(0);
        }
      });
  }
}
