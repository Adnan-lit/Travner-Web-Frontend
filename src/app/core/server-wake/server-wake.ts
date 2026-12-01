import { Component, Injectable, computed, inject, signal } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
import { finalize } from 'rxjs/operators';

/** How long an API call may run before we tell the user the server is waking. */
export const SLOW_REQUEST_MS = 4000;

/**
 * Counts API calls that have been running longer than SLOW_REQUEST_MS. The
 * backend sleeps when idle (Render free plan) and its first answer can take
 * a minute or more, which otherwise looks like a broken page.
 */
@Injectable({ providedIn: 'root' })
export class ServerWakeService {
  private readonly slowRequests = signal(0);
  readonly waking = computed(() => this.slowRequests() > 0);

  markSlow(): void {
    this.slowRequests.update((n) => n + 1);
  }

  markDone(): void {
    this.slowRequests.update((n) => Math.max(0, n - 1));
  }
}

export const serverWakeInterceptor: HttpInterceptorFn = (req, next) => {
  if (!/(^|\/)api\//.test(req.url)) {
    return next(req);
  }
  const wake = inject(ServerWakeService);
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    wake.markSlow();
  }, SLOW_REQUEST_MS);
  return next(req).pipe(
    finalize(() => {
      clearTimeout(timer);
      if (slow) wake.markDone();
    }),
  );
};

@Component({
  selector: 'app-server-wake-notice',
  standalone: true,
  template: `
    @if (wake.waking()) {
      <div class="wake" role="status">
        <span class="wake-dot" aria-hidden="true"></span>
        <span>Starting the server. After a quiet spell this can take up to a minute.</span>
      </div>
    }
  `,
  styles: `
    .wake {
      position: fixed;
      left: 50%;
      bottom: var(--sp-5, 24px);
      translate: -50% 0;
      z-index: 1000;
      display: flex;
      align-items: center;
      gap: var(--sp-3, 12px);
      max-width: calc(100vw - 32px);
      padding: 10px 16px;
      border-radius: var(--r-control, 8px);
      background: var(--ink, #1f1b16);
      color: var(--on-ink, #fdfbf7);
      font-size: 0.875rem;
      box-shadow: var(--shadow-2);
    }
    .wake-dot {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent, #c8402b);
      animation: wake-pulse 1.2s var(--ease, ease) infinite alternate;
    }
    @keyframes wake-pulse {
      from {
        opacity: 0.35;
      }
      to {
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .wake-dot {
        animation: none;
      }
    }
  `,
})
export class ServerWakeNoticeComponent {
  protected readonly wake = inject(ServerWakeService);
}
