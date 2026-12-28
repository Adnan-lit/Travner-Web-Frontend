import { Component, Injectable, computed, inject, signal } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
import { finalize } from 'rxjs/operators';
import { getApiBaseUrl } from '../../config/runtime.config';

/** How long an API call may run before we tell the user the server is waking. */
export const SLOW_REQUEST_MS = 4000;
/** A warm backend answers the wake-up ping well within this; past it, show the notice. */
export const WAKE_NOTICE_DELAY_MS = 1500;
/** Render usually boots in one to two minutes; stop pinging after this. */
export const WAKE_GIVE_UP_MS = 180_000;
const WAKE_ATTEMPT_TIMEOUT_MS = 25_000;
const WAKE_RETRY_DELAY_MS = 3000;
const READY_NOTICE_MS = 2500;

export type WakePhase = 'idle' | 'starting' | 'ready' | 'unreachable';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The backend runs on Render's free plan, which sleeps when idle and needs a
 * minute or more to boot. On app start we ping the health check right away so
 * the boot begins before the visitor clicks anything, and keep the visitor
 * told what is happening. API calls that run long later in the session (the
 * server fell asleep again) show the same notice.
 */
@Injectable({ providedIn: 'root' })
export class ServerWakeService {
  private readonly slowRequests = signal(0);
  private readonly wakePhase = signal<WakePhase>('idle');
  private readonly startedAt = signal(0);
  private readonly now = signal(0);
  private ticker: ReturnType<typeof setInterval> | null = null;

  readonly phase = computed<WakePhase>(() =>
    this.wakePhase() === 'idle' && this.slowRequests() > 0 ? 'starting' : this.wakePhase(),
  );
  readonly waking = computed(() => this.phase() === 'starting');
  /** Whole seconds since the server was first asked to wake. */
  readonly elapsedSeconds = computed(() =>
    this.startedAt() ? Math.max(0, Math.floor((this.now() - this.startedAt()) / 1000)) : 0,
  );

  /** Ping the health check until the backend answers. Safe to call again. */
  async wake(): Promise<boolean> {
    if (this.wakePhase() === 'starting') return false;
    const started = Date.now();
    this.startedAt.set(started);
    this.now.set(started);
    this.wakePhase.set('idle');
    const notice = setTimeout(() => this.showStarting(), WAKE_NOTICE_DELAY_MS);

    try {
      while (Date.now() - started < WAKE_GIVE_UP_MS) {
        if (await this.ping()) {
          if (this.wakePhase() === 'starting') {
            this.wakePhase.set('ready');
            setTimeout(() => this.wakePhase.set('idle'), READY_NOTICE_MS);
          }
          return true;
        }
        await sleep(WAKE_RETRY_DELAY_MS);
      }
      this.wakePhase.set('unreachable');
      return false;
    } finally {
      clearTimeout(notice);
      this.stopTicker();
    }
  }

  markSlow(): void {
    if (this.slowRequests() === 0 && this.wakePhase() !== 'starting') {
      this.startedAt.set(Date.now());
      this.now.set(Date.now());
    }
    this.slowRequests.update((n) => n + 1);
    this.startTicker();
  }

  markDone(): void {
    this.slowRequests.update((n) => Math.max(0, n - 1));
    if (this.slowRequests() === 0 && this.wakePhase() !== 'starting') this.stopTicker();
  }

  /** One health check. A 503 means Spring is up but not ready yet. */
  protected async ping(): Promise<boolean> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), WAKE_ATTEMPT_TIMEOUT_MS);
    try {
      const response = await fetch(`${getApiBaseUrl()}/actuator/health`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      return response.ok && (response.headers.get('content-type') ?? '').includes('json');
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }

  private showStarting(): void {
    this.wakePhase.set('starting');
    this.startTicker();
  }

  private startTicker(): void {
    if (this.ticker) return;
    this.ticker = setInterval(() => this.now.set(Date.now()), 1000);
  }

  private stopTicker(): void {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }
}

export const serverWakeInterceptor: HttpInterceptorFn = (req, next) => {
  // AI answers often take longer than the threshold on a server that is wide awake.
  if (!/(^|\/)api\/(?!ai\/)/.test(req.url)) {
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
    @switch (wake.phase()) {
      @case ('starting') {
        <div class="wake" role="status" aria-live="polite">
          <div class="wake-head">
            <span class="wake-dot" aria-hidden="true"></span>
            <strong>Waking up the server</strong>
            <span class="wake-time">{{ wake.elapsedSeconds() }}s</span>
          </div>
          <p>
            Travner runs on free hosting, so the server naps when nobody is around. It takes about a minute to start.
            Thanks for waiting.
          </p>
          <div class="wake-bar" aria-hidden="true"><span></span></div>
        </div>
      }
      @case ('ready') {
        <div class="wake" role="status" aria-live="polite">
          <div class="wake-head">
            <span class="wake-dot is-ready" aria-hidden="true"></span>
            <strong>Server is ready</strong>
          </div>
        </div>
      }
      @case ('unreachable') {
        <div class="wake" role="alert">
          <div class="wake-head">
            <span class="wake-dot is-down" aria-hidden="true"></span>
            <strong>The server isn't answering</strong>
          </div>
          <p>It may still be starting. Try again in a minute.</p>
          <button type="button" class="wake-retry" (click)="wake.wake()">Try again</button>
        </div>
      }
    }
  `,
  styles: `
    .wake {
      position: fixed;
      right: var(--sp-5, 20px);
      bottom: var(--sp-5, 20px);
      z-index: 1000;
      width: min(340px, calc(100vw - 32px));
      padding: 12px 14px;
      border-radius: var(--r-card, 12px);
      background: var(--ink, #1f1b16);
      color: var(--on-ink, #efe9de);
      font-size: var(--fs-13, 0.8125rem);
      line-height: 1.45;
      box-shadow: var(--shadow-3);
      animation: wake-in 240ms var(--ease, ease) both;
    }
    .wake-head {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .wake-head strong {
      font-weight: 600;
    }
    .wake-time {
      margin-left: auto;
      font-variant-numeric: tabular-nums;
      opacity: 0.7;
    }
    p {
      margin: 6px 0 0 18px;
      opacity: 0.8;
    }
    .wake-dot {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent, #c8402b);
      animation: wake-pulse 1.2s var(--ease, ease) infinite alternate;
    }
    .wake-dot.is-ready {
      background: var(--positive, #3f8f5a);
      animation: none;
    }
    .wake-dot.is-down {
      background: var(--warning, #c98a1b);
      animation: none;
    }
    .wake-bar {
      position: relative;
      height: 3px;
      margin: 12px 0 0 18px;
      overflow: hidden;
      border-radius: 2px;
      background: rgb(255 255 255 / 0.12);
    }
    .wake-bar span {
      position: absolute;
      inset: 0 auto 0 0;
      width: 35%;
      border-radius: inherit;
      background: var(--accent, #c8402b);
      animation: wake-slide 1.6s var(--ease, ease) infinite;
    }
    .wake-retry {
      margin: 10px 0 0 18px;
      padding: 6px 12px;
      border: 1px solid rgb(255 255 255 / 0.25);
      border-radius: var(--r-control, 8px);
      background: transparent;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .wake-retry:hover {
      background: rgb(255 255 255 / 0.08);
    }
    @keyframes wake-pulse {
      from {
        opacity: 0.35;
      }
      to {
        opacity: 1;
      }
    }
    @keyframes wake-slide {
      from {
        translate: -100% 0;
      }
      to {
        translate: 300% 0;
      }
    }
    @keyframes wake-in {
      from {
        opacity: 0;
        translate: 0 8px;
      }
    }
    /* Phones: a slim bar along the bottom edge, clear of page content above it */
    @media (max-width: 600px) {
      .wake {
        right: 12px;
        bottom: 12px;
        left: 12px;
        width: auto;
      }
      p {
        display: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .wake,
      .wake-dot,
      .wake-bar span {
        animation: none;
      }
    }
  `,
})
export class ServerWakeNoticeComponent {
  protected readonly wake = inject(ServerWakeService);
}
