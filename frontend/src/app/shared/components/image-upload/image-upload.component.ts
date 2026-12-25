import { HttpClient } from '@angular/common/http';
import { Component, Input, forwardRef, inject, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { environment } from '../../../../environments/environment';
import { ApiResponse } from '../../../core/models/auth.model';

const MAX_BYTES = 2 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Chọn ảnh từ máy, tải lên máy chủ và giữ lại đường dẫn ảnh làm giá trị. */
@Component({
  selector: 'app-image-upload',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ImageUploadComponent), multi: true }],
  template: `
    <div class="flex items-center gap-3">
      <div class="w-16 h-16 shrink-0 rounded-[10px] border border-lark-border bg-lark-canvas overflow-hidden flex items-center justify-center text-[12px] text-lark-muted text-center">
        @if (value()) {
          <img [src]="value()" [alt]="label" class="w-full h-full" [class.object-cover]="!contain" [class.object-contain]="contain" />
        } @else {
          Chưa có ảnh
        }
      </div>
      <div class="min-w-0 space-y-1.5">
        <div class="flex flex-wrap items-center gap-2">
          <input #file type="file" accept=".png,.jpg,.jpeg,.webp" class="hidden" [disabled]="disabled()" (change)="onFile($event)" />
          <button
            type="button"
            [disabled]="busy() || disabled()"
            (click)="file.click()"
            class="h-[34px] px-3 rounded-[6px] border border-lark-border bg-lark-surface hover:bg-lark-rowHover text-[13px] font-medium text-lark-text disabled:opacity-50"
          >{{ busy() ? 'Đang tải lên...' : value() ? 'Đổi ảnh' : 'Chọn ảnh từ máy' }}</button>
          @if (value() && !busy() && !disabled()) {
            <button type="button" (click)="set('')" class="h-[34px] px-2 text-[13px] text-lark-danger hover:underline">Xóa ảnh</button>
          }
        </div>
        @if (error()) {
          <p role="alert" class="text-[12.5px] text-lark-danger">{{ error() }}</p>
        } @else {
          <p class="text-[12.5px] text-lark-muted">PNG, JPG hoặc WEBP, tối đa 2 MB.</p>
        }
      </div>
    </div>
  `
})
export class ImageUploadComponent implements ControlValueAccessor {
  private readonly http = inject(HttpClient);

  @Input() label = 'Ảnh';
  /** Hiện trọn ảnh (logo) thay vì cắt vừa khung. */
  @Input() contain = false;

  readonly value = signal('');
  readonly busy = signal(false);
  readonly disabled = signal(false);
  readonly error = signal('');
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: string | null): void {
    this.value.set(value ?? '');
    this.error.set('');
  }
  registerOnChange(fn: (value: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(value: boolean): void { this.disabled.set(value); }

  set(value: string): void {
    this.value.set(value);
    this.error.set('');
    this.onChange(value);
    this.onTouched();
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) return this.error.set('Chỉ chấp nhận ảnh PNG, JPG hoặc WEBP.');
    if (file.size > MAX_BYTES) return this.error.set('Ảnh lớn hơn 2 MB, hãy chọn ảnh nhỏ hơn.');

    const form = new FormData();
    form.append('file', file);
    this.busy.set(true);
    this.error.set('');
    this.http.post<ApiResponse<string>>(`${environment.apiUrl}/uploads/image`, form).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.set(res.data);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message || 'Không tải được ảnh, hãy thử lại.');
      }
    });
  }
}
