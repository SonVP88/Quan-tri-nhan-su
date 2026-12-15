import { Injectable, signal } from '@angular/core';

export interface ToastItem {
  id: number;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'danger';
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  readonly toasts = signal<ToastItem[]>([]);

  show(title: string, message: string, type: ToastItem['type'] = 'info', durationMs = 5000): void {
    const id = this.nextId++;
    this.toasts.update((list) => [...list, { id, title, message, type }]);
    setTimeout(() => this.dismiss(id), durationMs);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}

