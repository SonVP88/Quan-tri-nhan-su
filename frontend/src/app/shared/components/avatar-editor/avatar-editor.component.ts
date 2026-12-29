import { HttpClient } from '@angular/common/http';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResponse } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { LarkAvatarComponent } from '../../lark-ui';

const SIDE = 512;

/** Cắt giữa thành ảnh vuông và thu nhỏ, để ảnh chụp từ điện thoại (thường trên 2 MB) vẫn tải lên được. */
async function toSquareJpeg(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const crop = Math.min(image.width, image.height);
  const side = Math.min(SIDE, crop);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, side, side);
  ctx.drawImage(image, (image.width - crop) / 2, (image.height - crop) / 2, crop, crop, 0, 0, side, side);
  image.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.88));
}

/** Ảnh đại diện lớn kèm nút đổi, gỡ ảnh. Dùng ở Hồ sơ cá nhân và hồ sơ nhân viên. */
@Component({
  selector: 'app-avatar-editor',
  standalone: true,
  imports: [LarkAvatarComponent],
  template: `
    <div class="flex flex-col items-center gap-1.5">
      <lark-avatar [name]="name" [url]="url" [size]="64" [class.opacity-50]="busy()"></lark-avatar>
      @if (editable && employeeId) {
        <input #file type="file" accept="image/png,image/jpeg,image/webp" class="hidden" data-testid="avatar-file" (change)="onFile($event)" />
        <div class="flex items-center gap-2 text-[12px] whitespace-nowrap">
          <button type="button" [disabled]="busy()" (click)="file.click()" class="font-medium text-lark-primary hover:underline disabled:opacity-50">
            {{ busy() ? 'Đang lưu...' : url ? 'Đổi ảnh' : 'Thêm ảnh' }}
          </button>
          @if (url && !busy()) {
            <button type="button" (click)="remove()" class="text-lark-subtext hover:text-lark-danger hover:underline">Gỡ</button>
          }
        </div>
      }
    </div>
  `
})
export class AvatarEditorComponent {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  @Input({ required: true }) name = '';
  @Input() employeeId?: number | null;
  @Input() url?: string | null;
  @Input() editable = false;
  @Output() readonly changed = new EventEmitter<string | undefined>();
  readonly busy = signal(false);

  async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.busy.set(true);
    let image: Blob;
    try {
      image = await toSquareJpeg(file);
    } catch {
      this.busy.set(false);
      this.toast.show('Không đọc được ảnh', 'Hãy chọn ảnh PNG, JPG hoặc WEBP khác.', 'danger');
      return;
    }
    const form = new FormData();
    form.append('file', image, 'anh-dai-dien.jpg');
    this.save(this.http.put<ApiResponse<string>>(this.endpoint, form).pipe(map((r) => r.data)), 'Đã đổi ảnh đại diện.');
  }

  remove(): void {
    this.busy.set(true);
    this.save(this.http.delete(this.endpoint).pipe(map(() => undefined)), 'Đã gỡ ảnh đại diện.');
  }

  private get endpoint(): string {
    return `${environment.apiUrl}/employees/${this.employeeId}/avatar`;
  }

  private save(request: Observable<string | undefined>, message: string): void {
    const employeeId = this.employeeId;
    request.subscribe({
      next: (url) => {
        this.busy.set(false);
        if (employeeId === this.auth.currentUser()?.employeeId) this.auth.updateStoredAvatar(url);
        this.changed.emit(url);
        this.toast.show('Thành công', message, 'success');
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.show('Lỗi', err?.error?.message || 'Không lưu được ảnh, hãy thử lại.', 'danger');
      }
    });
  }
}
