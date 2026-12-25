import { AuthService } from '../../core/services/auth.service';

/** Nhớ bộ lọc của một màn trong phiên trình duyệt, tách theo tài khoản. */
export class ViewState<T extends object> {
  constructor(private readonly auth: AuthService, private readonly screen: string) {}

  private get key(): string {
    return `loc:${this.auth.currentUser()?.userId ?? 0}:${this.screen}`;
  }

  load(): Partial<T> {
    try {
      return JSON.parse(sessionStorage.getItem(this.key) ?? '{}') as Partial<T>;
    } catch {
      return {};
    }
  }

  save(value: T): void {
    sessionStorage.setItem(this.key, JSON.stringify(value));
  }
}
