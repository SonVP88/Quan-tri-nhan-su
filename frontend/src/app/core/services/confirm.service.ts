import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

/** Hộp xác nhận dùng chung, thay cho window.confirm. Hộp thoại được vẽ trong MainLayoutComponent. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly current = signal<ConfirmOptions | null>(null);
  private resolver: ((ok: boolean) => void) | null = null;

  ask(options: ConfirmOptions): Promise<boolean> {
    this.resolver?.(false);
    this.current.set(options);
    return new Promise((resolve) => (this.resolver = resolve));
  }

  answer(ok: boolean): void {
    this.current.set(null);
    this.resolver?.(ok);
    this.resolver = null;
  }
}
