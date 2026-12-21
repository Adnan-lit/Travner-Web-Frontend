import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, of, switchMap, throwError } from 'rxjs';
import { AuthService, isSessionRejected } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { getApiBaseUrl } from '../../config/runtime.config';
import { markToasted } from '../logging/global-error-handler';

const AUTH_ENDPOINTS = ['/api/auth/login', '/api/auth/refresh', '/api/auth/logout'];

/** A public GET whose session was refused is sent again without a token. */
const RETRY_ANONYMOUSLY = Symbol('retry anonymously');

const PUBLIC_GET_FRAGMENTS = [
  '/api/public/',
  '/actuator/health',
  '/api/posts',
  '/api/comments/posts/',
  '/api/itineraries',
  '/api/travel-buddies',
  '/api/local-guides',
  '/api/market/products',
  '/api/media/files/',
  '/api/media/posts/',
  '/api/media/entity/',
];

/**
 * Replaces Basic auth: attaches the in-memory access token to API calls,
 * performs at most one refresh on 401, and never reads/writes credentials in
 * browser storage or logs headers.
 *
 * The token is attached to public GETs too when the user is signed in: several
 * of them answer differently for a signed-in viewer (the following feed under
 * /api/posts, an owner's private itineraries). If such a request fails with a
 * 401 and the session cannot be refreshed, it is retried anonymously instead of
 * showing a sign-in error, because the content itself is public.
 */
export const authTokenInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const toastService = inject(ToastService);
  const apiBaseUrl = getApiBaseUrl();

  if (!isApiRequest(req, apiBaseUrl) || isAuthEndpoint(req)) {
    return next(req);
  }

  const token = authService.getAccessToken();
  const publicGet = isPublicGet(req);
  if (publicGet && !token) {
    return next(req);
  }
  const authenticatedRequest = token ? withBearer(req, token) : req;

  return next(authenticatedRequest).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status !== 401) {
        return throwError(() => error);
      }

      // One refresh + one retry only. Only a refused refresh token ends the session: a refresh
      // that failed because the server is down, and the retried request's own errors, go to the
      // caller without a logout.
      return authService.refresh().pipe(
        catchError((refreshError: unknown) => {
          if (!isSessionRejected(refreshError)) {
            return throwError(() => refreshError);
          }
          if (publicGet) {
            // Session is gone, but the content is public: load it anonymously, on the same page.
            authService.logout({ redirect: false });
            return of(RETRY_ANONYMOUSLY);
          }
          authService.logout();
          toastService.showAuthError();
          markToasted(error);
          return throwError(() => error);
        }),
        switchMap((refreshed) => {
          if (refreshed === RETRY_ANONYMOUSLY) {
            return next(req);
          }
          const freshToken = authService.getAccessToken();
          return next(freshToken ? withBearer(authenticatedRequest, freshToken) : authenticatedRequest);
        }),
      );
    }),
  );
};

function isApiRequest(req: HttpRequest<unknown>, apiBaseUrl: string): boolean {
  if (apiBaseUrl && req.url.startsWith(apiBaseUrl)) {
    return true;
  }
  return /(^|\/)(api|actuator)(\/|$)/.test(req.url);
}

function isAuthEndpoint(req: HttpRequest<unknown>): boolean {
  return AUTH_ENDPOINTS.some((endpoint) => req.url.includes(endpoint));
}

function isPublicGet(req: HttpRequest<unknown>): boolean {
  if (req.method !== 'GET') {
    return false;
  }
  const path = req.url.split('?')[0];
  return PUBLIC_GET_FRAGMENTS.some((fragment) => path.includes(fragment));
}

function withBearer(req: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return req.clone({
    setHeaders: { Authorization: `Bearer ${token}` },
  });
}
