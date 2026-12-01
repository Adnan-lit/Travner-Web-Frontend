import {
  ApplicationConfig,
  ErrorHandler,
  Injector,
  inject,
  provideAppInitializer,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideRouter, withPreloading, withViewTransitions } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { routes } from './app.routes';
import { authTokenInterceptor } from './core/http/auth-token.interceptor';
import { apiEnvelopeInterceptor } from './core/http/api-envelope.interceptor';
import { AuthService } from './services/auth.service';
import { SelectivePreloadingStrategy } from './core/routing/selective-preloading.strategy';
import { loadRuntimeConfig } from './config/runtime.config';
import { GlobalErrorHandler } from './core/logging/global-error-handler';
import { ServerWakeService, serverWakeInterceptor } from './core/server-wake/server-wake';

/**
 * How long first paint waits for the session restore. A sleeping Render
 * instance can take minutes to answer; past this the app renders and guards
 * wait for the restore instead (see AuthService.settledUser$).
 */
export const SESSION_RESTORE_WAIT_MS = 2500;

/**
 * Load deployment config first, then restore the session from the HttpOnly
 * refresh cookie. The injector is captured synchronously so AuthService cannot
 * construct before the runtime API prefix is available. Resolves with whether
 * the session was restored, or null if the restore is still running.
 */
export function initializeApp(waitMs: number = SESSION_RESTORE_WAIT_MS): Promise<boolean | null> {
  const injector = inject(Injector);
  return loadRuntimeConfig().then(() => {
    // Start booting a sleeping backend now; the notice explains the wait.
    void injector.get(ServerWakeService).wake();
    const restored = firstValueFrom(injector.get(AuthService).initializeSession());
    const stillRunning = new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs));
    return Promise.race([restored, stillRunning]);
  });
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({
      eventCoalescing: true,
      runCoalescing: true,
    }),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideRouter(
      routes,
      withPreloading(SelectivePreloadingStrategy),
      withViewTransitions({ skipInitialTransition: true }),
    ),
    provideAppInitializer(() => initializeApp()),
    provideHttpClient(
      withFetch(),
      withInterceptors([
        serverWakeInterceptor, // Tell users when a sleeping backend is starting
        apiEnvelopeInterceptor, // Normalize API responses/errors
        authTokenInterceptor, // Bearer token + single refresh on 401
      ]),
    ),
  ],
};
