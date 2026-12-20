import { Injectable, InjectionToken, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, Observable, defer, firstValueFrom, from, of, throwError } from 'rxjs';
import { catchError, filter, finalize, map, shareReplay, switchMap, take, tap } from 'rxjs/operators';
import { Router } from '@angular/router';
import { getApiBaseUrl } from '../config/runtime.config';
import { ApiResponse } from '../models/api-response.model';
import { User, SignupRequest, UpdateProfileRequest } from '../models/common.model';

/** Public identity returned by the backend's /api/auth endpoints. */
export interface AuthUser {
  id?: string;
  username: string;
  email?: string;
  roles?: string[];
  emailVerified?: boolean | null;
  firstName?: string | null;
  lastName?: string | null;
  profileImageUrl?: string | null;
}

interface AuthResponseData {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user: AuthUser;
}

/**
 * Tabs share the refresh cookie and every refresh rotates it, so a tab that refreshed with a
 * cookie another tab had just rotated would be refused. This Web Lock makes tabs take turns.
 */
export const REFRESH_LOCK_NAME = 'travner-refresh';

/** The browser's lock manager, or null where Web Locks are missing (each tab then refreshes on its own). */
export const REFRESH_LOCK = new InjectionToken<LockManager | null>('REFRESH_LOCK', {
  providedIn: 'root',
  factory: () => (typeof navigator !== 'undefined' && navigator.locks) || null,
});

/** True when the server refused the refresh token itself, not when it failed or could not be reached. */
export function isSessionRejected(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);
}

/**
 * Authentication state. The access token lives only in memory; the rotating
 * refresh token is an HttpOnly cookie set by the backend and is never readable
 * by JavaScript. No credentials or tokens are written to localStorage.
 */
@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private refreshLock = inject(REFRESH_LOCK);

  private readonly API_BASE_URL = getApiBaseUrl();

  private accessTokenSubject = new BehaviorSubject<string | null>(null);
  public accessToken$ = this.accessTokenSubject.asObservable();

  private currentUserSubject = new BehaviorSubject<User | null>(null);
  public currentUser$ = this.currentUserSubject.asObservable();

  private isAuthenticatedSubject = new BehaviorSubject<boolean>(false);
  public isAuthenticated$ = this.isAuthenticatedSubject.asObservable();

  private userRoles: string[] = [];

  /** True while the startup refresh is in flight (the backend may be cold). */
  private restoringSession = new BehaviorSubject<boolean>(false);

  /**
   * The current user once the startup session restore has settled. Guards read
   * this so the app can render before a slow refresh answers without bouncing
   * a signed-in visitor to the sign-in page.
   */
  readonly settledUser$: Observable<User | null> = this.restoringSession.pipe(
    filter((restoring) => !restoring),
    take(1),
    switchMap(() => this.currentUser$),
  );

  /** Single-flight refresh so parallel 401s trigger only one rotation. */
  private refreshInFlight$: Observable<AuthResponseData> | null = null;

  // ------------------------------------------------------------------
  // Session lifecycle
  // ------------------------------------------------------------------

  /** Called once at startup; the refresh cookie restores the session. */
  initializeSession(): Observable<boolean> {
    this.restoringSession.next(true);
    return this.refresh().pipe(
      map(() => true),
      catchError(() => {
        this.clearAuthData();
        return of(false);
      }),
      finalize(() => this.restoringSession.next(false)),
    );
  }

  /** Exchange username/password for an access token and refresh cookie. */
  login(username: string, password: string): Observable<AuthResponseData> {
    const endpoint = `${this.API_BASE_URL}/api/auth/login`;
    return this.http
      .post<ApiResponse<AuthResponseData>>(
        endpoint,
        { username: username.trim().toLowerCase(), password },
        { withCredentials: true },
      )
      .pipe(
        map((response) => this.unwrap(response, 'Invalid username or password')),
        tap((data) => this.applySession(data)),
      );
  }

  /** Rotate the refresh cookie and replace the in-memory access token. */
  refresh(): Observable<AuthResponseData> {
    if (this.refreshInFlight$) {
      return this.refreshInFlight$;
    }

    const endpoint = `${this.API_BASE_URL}/api/auth/refresh`;
    const post$ = this.http.post<ApiResponse<AuthResponseData>>(endpoint, {}, { withCredentials: true });
    const lock = this.refreshLock;
    // The DOM typings give request() a Promise<Promise<T>> result for an async callback; browsers resolve it to T
    const rotation$: Observable<ApiResponse<AuthResponseData>> = lock
      ? defer(() =>
          from(
            lock.request(REFRESH_LOCK_NAME, () => firstValueFrom(post$)) as unknown as Promise<
              ApiResponse<AuthResponseData>
            >,
          ),
        )
      : post$;

    this.refreshInFlight$ = rotation$.pipe(
      map((response) => this.unwrap(response, 'Session expired')),
      tap((data) => this.applySession(data)),
      catchError((error) => {
        // Only a refused refresh token ends the session; a server that is down or failing does not
        if (isSessionRejected(error)) {
          this.clearAuthData();
        }
        return throwError(() => error);
      }),
      finalize(() => {
        this.refreshInFlight$ = null;
      }),
      shareReplay(1),
    );

    return this.refreshInFlight$;
  }

  /** Revoke the refresh token on the server and clear local state; `redirect: false` stays on the page. */
  logout(options: { redirect?: boolean } = {}): void {
    const endpoint = `${this.API_BASE_URL}/api/auth/logout`;
    this.http
      .post(endpoint, {}, { withCredentials: true })
      .pipe(catchError(() => of(null)))
      .subscribe(() => undefined);
    this.clearAuthData();
    if (options.redirect ?? true) {
      this.router.navigate(['/signin']);
    }
  }

  /** Fetch the authenticated user (used to enrich the profile after login). */
  /** Consumes the single-use token from a verification email. */
  verifyEmail(token: string): Observable<void> {
    return this.http.post<ApiResponse<null>>(`${this.API_BASE_URL}/api/auth/verify-email`, { token }).pipe(
      map((response) => {
        this.unwrap(response, 'Verification failed');
      }),
      tap(() => this.markEmailVerified()),
    );
  }

  resendVerification(): Observable<void> {
    return this.http
      .post<ApiResponse<null>>(`${this.API_BASE_URL}/api/auth/resend-verification`, {})
      .pipe(map((response) => void this.unwrap(response, 'Could not send email')));
  }

  /** Always succeeds for a well-formed address; the backend never reveals whether it exists. */
  forgotPassword(email: string): Observable<void> {
    return this.http
      .post<ApiResponse<null>>(`${this.API_BASE_URL}/api/auth/forgot-password`, {
        email: email.trim().toLowerCase(),
      })
      .pipe(map((response) => void this.unwrap(response, 'Could not send email')));
  }

  /** Sets a new password; the backend revokes every session, so the user signs in again. */
  resetPassword(token: string, newPassword: string): Observable<void> {
    return this.http
      .post<ApiResponse<null>>(`${this.API_BASE_URL}/api/auth/reset-password`, { token, newPassword })
      .pipe(
        map((response) => void this.unwrap(response, 'Password reset failed')),
        tap(() => this.clearAuthData()),
      );
  }

  me(): Observable<AuthUser> {
    return this.http
      .get<ApiResponse<AuthUser>>(`${this.API_BASE_URL}/api/auth/me`)
      .pipe(map((response) => this.unwrap(response, 'Unable to load user')));
  }

  // ------------------------------------------------------------------
  // Identity / state accessors used across the app
  // ------------------------------------------------------------------

  getAccessToken(): string | null {
    return this.accessTokenSubject.value;
  }

  /** Backwards-compatible alias; no longer reads localStorage. */
  getToken(): string | null {
    return this.getAccessToken();
  }

  getCurrentUser(): User | null {
    return this.currentUserSubject.value;
  }

  isAuthenticated(): boolean {
    return this.isAuthenticatedSubject.value;
  }

  /** Kept for callers that check before navigating; backed by auth state. */
  verifyAuthentication(): boolean {
    return this.isAuthenticated();
  }

  hasRole(role: string): boolean {
    return this.userRoles.includes(role);
  }

  isAdmin(): boolean {
    return this.hasRole('ADMIN');
  }

  getRedirectUrl(): string {
    if (!this.isAuthenticated()) {
      return '/signin';
    }
    return this.isAdmin() ? '/admin' : '/dashboard';
  }

  // ------------------------------------------------------------------
  // Existing account/profile APIs (all use the auth interceptor)
  // ------------------------------------------------------------------

  signup(signupData: SignupRequest): Observable<ApiResponse<User>> {
    const endpoint = `${this.API_BASE_URL}/api/public/register`;
    const normalizedSignupData = {
      ...signupData,
      userName: signupData.userName.trim().toLowerCase(),
      email: signupData.email.trim().toLowerCase(),
    };
    return this.http.post<ApiResponse<User>>(endpoint, normalizedSignupData);
  }

  healthCheck(): Observable<ApiResponse<{ status: string; timestamp: string }>> {
    return this.http.get<ApiResponse<{ status: string; timestamp: string }>>(`${this.API_BASE_URL}/actuator/health`);
  }

  deleteUser(): Observable<void> {
    return this.http.delete<void>(`${this.API_BASE_URL}/api/user/account`).pipe(tap(() => this.logout()));
  }

  checkUsername(username: string): Observable<ApiResponse<{ available: boolean }>> {
    return this.http.get<ApiResponse<{ available: boolean }>>(
      `${this.API_BASE_URL}/api/public/check-username/${encodeURIComponent(username.trim().toLowerCase())}`,
    );
  }

  updateProfile(profileData: UpdateProfileRequest): Observable<ApiResponse<User>> {
    return this.http
      .put<ApiResponse<User>>(`${this.API_BASE_URL}/api/users/profile`, profileData)
      .pipe(tap((response) => this.updateCurrentUser(response.data)));
  }

  changePassword(currentPassword: string, newPassword: string): Observable<ApiResponse<{ message: string }>> {
    return this.http.put<ApiResponse<{ message: string }>>(`${this.API_BASE_URL}/api/users/password`, {
      currentPassword,
      newPassword,
    });
  }

  testCartAuthentication(): Observable<any> {
    return this.http.get(`${this.API_BASE_URL}/api/cart/count`);
  }

  getUsers(): Observable<ApiResponse<User[]>> {
    return this.http.get<ApiResponse<User[]>>(`${this.API_BASE_URL}/api/admin/users`);
  }

  getUserById(userId: string): Observable<ApiResponse<User>> {
    return this.http.get<ApiResponse<User>>(`${this.API_BASE_URL}/api/admin/users/${userId}`);
  }

  /** Updates fields of the signed-in user in place, e.g. a new photo, so the navbar follows. */
  patchCurrentUser(changes: Partial<User>): void {
    const user = this.currentUserSubject.value;
    if (user) {
      this.setCurrentUser({ ...user, ...changes });
    }
  }

  // ------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------

  private markEmailVerified(): void {
    const user = this.currentUserSubject.value;
    if (user) {
      this.setCurrentUser({ ...user, emailVerified: true });
    }
  }

  private applySession(data: AuthResponseData): void {
    this.accessTokenSubject.next(data.accessToken);
    this.userRoles = data.user.roles ?? [];
    this.setCurrentUser(this.toUser(data.user));
  }

  private toUser(authUser: AuthUser): User {
    return {
      id: authUser.id ?? '',
      userName: authUser.username,
      email: authUser.email,
      roles: authUser.roles ?? [],
      emailVerified: authUser.emailVerified ?? undefined,
      firstName: authUser.firstName ?? undefined,
      lastName: authUser.lastName ?? undefined,
      profileImageUrl: authUser.profileImageUrl ?? undefined,
    } as User;
  }

  private updateCurrentUser(user?: User | null): void {
    if (!user) {
      return;
    }
    this.setCurrentUser(user);
  }

  private setCurrentUser(user: User | null): void {
    this.currentUserSubject.next(user);
    this.isAuthenticatedSubject.next(!!user);
    this.userRoles = user?.roles ?? [];
  }

  private clearAuthData(): void {
    this.accessTokenSubject.next(null);
    this.userRoles = [];
    this.setCurrentUser(null);
  }

  private unwrap<T>(response: ApiResponse<T> | null | undefined, fallbackMessage: string): T {
    if (!response || response.success === false) {
      // Never surface a raw backend message: it may contain PII or internals.
      throw new Error(fallbackMessage);
    }
    return response.data as T;
  }
}
