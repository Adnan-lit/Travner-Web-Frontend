import { Component, computed, input } from '@angular/core';

/**
 * Profile photo, or initials on a warm tint when there is none. Rendered
 * locally so no name is sent to a third-party avatar service.
 */
@Component({
  selector: 'app-avatar',
  template: `
    @if (imageUrl()) {
      <img [src]="imageUrl()" [alt]="name() || 'Profile photo'" [width]="size()" [height]="size()" />
    } @else {
      <span class="initials" aria-hidden="true">{{ initials() }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      width: var(--avatar-size);
      height: var(--avatar-size);
      border-radius: 50%;
      overflow: hidden;
      background: var(--tint);
      color: var(--text);
      font-weight: 600;
      font-size: calc(var(--avatar-size) * 0.38);
      line-height: 1;
      align-items: center;
      justify-content: center;
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
  host: {
    '[style.--avatar-size.px]': 'size()',
    '[style.--tint]': 'tint()',
  },
})
export class AvatarComponent {
  readonly name = input<string | null | undefined>('');
  readonly imageUrl = input<string | null | undefined>(null);
  readonly size = input(32);

  readonly initials = computed(() => {
    const parts = (this.name() ?? '')
      .trim()
      .split(/[\s._-]+/)
      .filter(Boolean);
    const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? '?').slice(0, 2);
    return letters.toUpperCase();
  });

  /** A stable, quiet tint per name from the warm ramp. */
  readonly tint = computed(() => {
    const tints = ['#efe2d6', '#e6e9dc', '#e9e1ec', '#dfe7ea', '#f1e6cf', '#ece0dc'];
    const key = this.name() ?? '';
    let hash = 0;
    for (const ch of key) {
      hash = (hash * 31 + ch.charCodeAt(0)) | 0;
    }
    return tints[Math.abs(hash) % tints.length];
  });
}
