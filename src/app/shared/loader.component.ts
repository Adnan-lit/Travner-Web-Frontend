import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type LoaderSize = 'page' | 'block' | 'inline';

/**
 * Travner's loader: the logo's route between two pins, with a traveller dot
 * moving along it and the dotted trail filling in behind (a still route when
 * the visitor prefers reduced motion). `page` centers it
 * in a tall area, `block` fits inside cards and panels, `inline` sits in a
 * button or a line of text (label read by screen readers only).
 */
@Component({
  selector: 'app-loader',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'status',
    'aria-live': 'polite',
    '[class]': '"loader loader--" + size()',
  },
  template: `
    <svg class="loader-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path class="loader-track" [attr.d]="route" />
      <path class="loader-trail" [attr.d]="route" pathLength="100" />
      <circle class="loader-pin loader-pin--start" cx="5" cy="18" r="2.2" />
      <circle class="loader-pin loader-pin--end" cx="19" cy="6" r="2.2" />
      @if (animate) {
        <circle class="loader-traveller" r="1.7" cx="0" cy="0">
          <animateMotion
            dur="1.8s"
            repeatCount="indefinite"
            calcMode="spline"
            keyPoints="0;1;1"
            keyTimes="0;0.75;1"
            keySplines="0.22 1 0.36 1;0 0 1 1"
            [attr.path]="route"
          />
        </circle>
      } @else {
        <circle class="loader-traveller" r="1.7" cx="12" cy="12.4" />
      }
    </svg>
    @if (showLabel()) {
      <span class="loader-label">{{ label() }}</span>
    } @else {
      <span class="sr-only">{{ label() }}</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: var(--sp-3, 12px);
      color: var(--text-2);
    }
    :host(.loader--page) {
      flex-direction: column;
      min-height: 40vh;
      padding: var(--sp-8, 48px) var(--sp-4, 16px);
    }
    :host(.loader--block) {
      flex-direction: column;
      padding: var(--sp-6, 32px) var(--sp-4, 16px);
    }
    :host(.loader--inline) {
      display: inline-flex;
      gap: 0;
      vertical-align: middle;
    }

    .loader-mark {
      width: 56px;
      height: 56px;
      overflow: visible;
    }
    :host(.loader--block) .loader-mark {
      width: 40px;
      height: 40px;
    }
    :host(.loader--inline) .loader-mark {
      width: 1.15em;
      height: 1.15em;
    }

    .loader-track,
    .loader-trail {
      fill: none;
      stroke-linecap: round;
      stroke-width: 1.6;
    }
    .loader-track {
      stroke: var(--line-strong, #d8d0c3);
      stroke-dasharray: 0.1 2.6;
    }
    :host(.loader--inline) .loader-track {
      stroke: currentColor;
      opacity: 0.35;
    }
    .loader-trail {
      stroke: var(--accent, #c8402b);
      stroke-dasharray: 100;
      stroke-dashoffset: 100;
      animation: loader-trail 1.8s var(--ease, ease) infinite;
    }
    :host(.loader--inline) .loader-trail {
      stroke: currentColor;
    }
    .loader-pin {
      fill: var(--surface, #fdfbf7);
      stroke: var(--accent, #c8402b);
      stroke-width: 1.4;
    }
    :host(.loader--inline) .loader-pin {
      fill: none;
      stroke: currentColor;
    }
    .loader-pin--end {
      animation: loader-arrive 1.8s var(--ease, ease) infinite;
      transform-box: fill-box;
      transform-origin: center;
    }
    .loader-traveller {
      fill: var(--accent, #c8402b);
      animation: loader-travel 1.8s linear infinite;
    }
    :host(.loader--inline) .loader-traveller {
      fill: currentColor;
    }

    .loader-label {
      font-size: 0.9375rem;
      text-align: center;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }

    /* Position comes from <animateMotion>; this only fades the dot in and out. */
    @keyframes loader-travel {
      0% {
        opacity: 0;
      }
      8%,
      78% {
        opacity: 1;
      }
      100% {
        opacity: 0;
      }
    }
    @keyframes loader-trail {
      0% {
        stroke-dashoffset: 100;
        opacity: 1;
      }
      75% {
        stroke-dashoffset: 0;
        opacity: 1;
      }
      100% {
        stroke-dashoffset: 0;
        opacity: 0;
      }
    }
    @keyframes loader-arrive {
      0%,
      70% {
        scale: 1;
      }
      82% {
        scale: 1.35;
      }
      100% {
        scale: 1;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .loader-trail,
      .loader-traveller,
      .loader-pin--end {
        animation: none;
      }
      .loader-trail {
        stroke-dashoffset: 0;
        opacity: 0.6;
      }
    }
  `,
})
export class LoaderComponent {
  readonly label = input('Loading');
  readonly size = input<LoaderSize>('block');

  protected readonly route = 'M5 18 C9 6 15 20 19 6';
  protected readonly showLabel = computed(() => this.size() !== 'inline');
  /** SMIL ignores prefers-reduced-motion, so the moving dot is left out instead. */
  protected readonly animate =
    typeof matchMedia === 'undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
