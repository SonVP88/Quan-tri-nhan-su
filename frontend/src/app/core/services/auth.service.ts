import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminResetPasswordResponse,
  ApiResponse,
  AuthResponse,
  ChangePasswordRequest,
  LoginRequest,
  UserProfile
} from '../models/auth.model';

const TOKEN_KEY = 'lark_hrm_access_token';
const REFRESH_TOKEN_KEY = 'lark_hrm_refresh_token';
const USER_KEY = 'lark_hrm_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiUrl = `${environment.apiUrl}/auth`;

  private readonly _currentUser = signal<UserProfile | null>(this.loadStoredUser());

  readonly currentUser = this._currentUser.asReadonly();
  readonly isAuthenticated = computed(() => !!this._currentUser() && !!this.getAccessToken());
  readonly userRole = computed(() => this._currentUser()?.role ?? '');
  readonly permissions = computed(() => this._currentUser()?.permissions ?? []);

  login(payload: LoginRequest): Observable<ApiResponse<AuthResponse>> {
    return this.http.post<ApiResponse<AuthResponse>>(`${this.apiUrl}/login`, payload).pipe(
      tap((res) => {
        if (res.success && res.data) {
          this.persistSession(res.data);
        }
      })
    );
  }

  refreshToken(): Observable<ApiResponse<AuthResponse>> {
    const refreshToken = this.getRefreshToken() ?? '';
    return this.http.post<ApiResponse<AuthResponse>>(`${this.apiUrl}/refresh`, { refreshToken }).pipe(
      tap((res) => {
        if (res.success && res.data) {
          this.persistSession(res.data);
        }
      })
    );
  }

  fetchMe(): Observable<ApiResponse<UserProfile>> {
    return this.http.get<ApiResponse<UserProfile>>(`${this.apiUrl}/me`).pipe(
      tap((res) => {
        if (res.success && res.data) {
          this._currentUser.set(res.data);
          localStorage.setItem(USER_KEY, JSON.stringify(res.data));
        }
      })
    );
  }

  changePassword(payload: ChangePasswordRequest): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.apiUrl}/change-password`, payload).pipe(
      tap((res) => {
        if (res.success && this._currentUser()) {
          const updated = { ...this._currentUser()!, mustChangePassword: false };
          this._currentUser.set(updated);
          localStorage.setItem(USER_KEY, JSON.stringify(updated));
        }
      })
    );
  }

  adminResetPassword(userId: number): Observable<ApiResponse<AdminResetPasswordResponse>> {
    return this.http.post<ApiResponse<AdminResetPasswordResponse>>(`${this.apiUrl}/admin-reset-password/${userId}`, {});
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this._currentUser.set(null);
    this.router.navigate(['/login']);
  }

  getAccessToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  updateStoredLanguage(lang: 'vi' | 'en'): void {
    const user = this._currentUser();
    if (!user) return;
    const updated = { ...user, preferredLanguage: lang };
    this._currentUser.set(updated);
    localStorage.setItem(USER_KEY, JSON.stringify(updated));
  }

  updateStoredAvatar(avatarUrl: string | undefined): void {
    const user = this._currentUser();
    if (!user) return;
    const updated = { ...user, avatarUrl };
    this._currentUser.set(updated);
    localStorage.setItem(USER_KEY, JSON.stringify(updated));
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  hasRole(roles: string[]): boolean {
    const currentRole = this.userRole();
    if (!currentRole) return false;
    if (currentRole === 'SuperAdmin') return true;
    const mine = this._currentUser()?.roles ?? [currentRole];
    return mine.some((r) => roles.includes(r));
  }

  /** Được xem lương của người khác; khớp với quy tắc phía máy chủ. */
  canSeeSalaries(): boolean {
    if (this.userRole() === 'SuperAdmin') return true;
    return !this.permissions().includes('employees.hide_salary')
      && ['employees.manage', 'contracts.view', 'payroll.manage', 'payroll.pay', 'payroll.approve'].some((p) => this.hasPermission(p));
  }

  hasPermission(permission: string): boolean {
    if (this.userRole() === 'SuperAdmin') return true;
    return this.permissions().includes(permission);
  }

  private persistSession(auth: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, auth.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, auth.refreshToken);
    localStorage.setItem(USER_KEY, JSON.stringify(auth.user));
    this._currentUser.set(auth.user);
  }

  private loadStoredUser(): UserProfile | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    } catch {
      return null;
    }
  }
}

