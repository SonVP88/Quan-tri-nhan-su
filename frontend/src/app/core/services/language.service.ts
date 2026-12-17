import { Injectable, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslateService } from '@ngx-translate/core';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

export type AppLanguage = 'vi' | 'en';
const LANG_STORAGE_KEY = 'lark_hrm_lang';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly translate = inject(TranslateService);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly _currentLang = signal<AppLanguage>(this.resolveInitialLanguage());
  readonly currentLang = this._currentLang.asReadonly();

  private lastSyncedUserId: number | null = null;

  constructor() {
    this.translate.setDefaultLang('vi');
    this.applyLanguage(this._currentLang(), false);

    // Sync with user's preferredLanguage from DB whenever a user logs in / loads profile
    effect(
      () => {
        const user = this.auth.currentUser();
        if (user && user.userId !== this.lastSyncedUserId) {
          this.lastSyncedUserId = user.userId;
          const pref = this.normalize(user.preferredLanguage);
          if (pref && pref !== this._currentLang()) {
            this.applyLanguage(pref, true);
          }
        } else if (!user) {
          this.lastSyncedUserId = null;
        }
      },
      { allowSignalWrites: true }
    );
  }

  setLanguage(lang: AppLanguage, syncBackend = true): void {
    const normalized = this.normalize(lang) ?? 'vi';
    this.applyLanguage(normalized, true);

    if (syncBackend && this.auth.isAuthenticated()) {
      this.http
        .patch(`${environment.apiUrl}/users/me/language`, { language: normalized })
        .subscribe({
          next: () => {
            this.auth.updateStoredLanguage(normalized);
          },
          error: () => {
            // Non-blocking: local language already switched
          }
        });
    }
  }

  instant(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }

  private applyLanguage(lang: AppLanguage, persistStorage: boolean): void {
    this._currentLang.set(lang);
    this.translate.use(lang);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    if (persistStorage && typeof localStorage !== 'undefined') {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    }
  }

  private resolveInitialLanguage(): AppLanguage {
    const userPref = this.normalize(this.auth.currentUser()?.preferredLanguage);
    if (userPref) return userPref;

    if (typeof localStorage !== 'undefined') {
      const stored = this.normalize(localStorage.getItem(LANG_STORAGE_KEY));
      if (stored) return stored;
    }
    return 'vi';
  }

  private normalize(val?: string | null): AppLanguage | null {
    if (!val) return null;
    const low = val.trim().toLowerCase();
    if (low === 'en' || low.startsWith('en-')) return 'en';
    if (low === 'vi' || low.startsWith('vi-')) return 'vi';
    return null;
  }
}

