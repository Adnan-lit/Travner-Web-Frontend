import { Directive, forwardRef, Input, numberAttribute, OnChanges } from '@angular/core';
import { ListRange } from '@angular/cdk/collections';
import { CdkVirtualScrollViewport, VIRTUAL_SCROLL_STRATEGY, VirtualScrollStrategy } from '@angular/cdk/scrolling';
import { Subject } from 'rxjs';

/**
 * CDK's stable scrolling package only ships a fixed-size strategy; autosize lives in
 * @angular/cdk-experimental, which is deliberately not a dependency of this app. This small
 * strategy measures the items CDK has rendered and uses their average size for unseen rows.
 */
export class ChatAutosizeVirtualScrollStrategy implements VirtualScrollStrategy {
  readonly scrolledIndexChange = new Subject<number>();

  private viewport: CdkVirtualScrollViewport | null = null;
  private readonly measuredSizes = new Map<number, number>();
  private readonly defaultItemSize = 120;
  private pendingScrollIndex: number | null = null;
  private lastAppliedScrollOffset: number | null = null;

  constructor(
    private minBufferPx: number,
    private maxBufferPx: number,
  ) {}

  attach(viewport: CdkVirtualScrollViewport): void {
    this.viewport = viewport;
    this.measuredSizes.clear();
    this.updateRange(0);
  }

  detach(): void {
    this.viewport = null;
    this.pendingScrollIndex = null;
    this.lastAppliedScrollOffset = null;
  }

  onContentScrolled(): void {
    if (this.viewport) {
      this.updateRange(this.viewport.measureScrollOffset());
    }
  }

  onDataLengthChanged(): void {
    if (!this.viewport) {
      return;
    }
    const length = this.viewport.getDataLength();
    for (const index of this.measuredSizes.keys()) {
      if (index >= length) {
        this.measuredSizes.delete(index);
      }
    }
    this.updateRange(this.viewport.measureScrollOffset());
    this.applyPendingScroll('auto');
  }

  onContentRendered(): void {
    if (!this.viewport) {
      return;
    }
    const range = this.viewport.getRenderedRange();
    for (let index = range.start; index < range.end; index++) {
      const size = this.viewport.measureRangeSize({ start: index, end: index + 1 });
      if (size > 0) {
        this.measuredSizes.set(index, size);
      }
    }
    this.updateTotalSize();
    if (this.applyPendingScroll('auto')) {
      // The target and the rows before it have now been measured; further
      // renders should no longer override the user's scroll position.
      this.pendingScrollIndex = null;
      this.lastAppliedScrollOffset = null;
    }
  }

  onRenderedOffsetChanged(): void {
    // This strategy owns the rendered offset, so there is nothing to recalculate here.
  }

  scrollToIndex(index: number, behavior: ScrollBehavior): void {
    if (!this.viewport) {
      return;
    }
    const maxIndex = Math.max(0, this.viewport.getDataLength() - 1);
    this.pendingScrollIndex = Math.min(Math.max(0, index), maxIndex);
    this.lastAppliedScrollOffset = null;
    this.applyPendingScroll(behavior);
  }

  /** Re-applies an in-flight scroll after variable-height rows have been measured. */
  private applyPendingScroll(behavior: ScrollBehavior): boolean {
    if (!this.viewport || this.pendingScrollIndex === null) {
      return true;
    }
    const offset = this.offsetForIndex(this.pendingScrollIndex);
    const stable =
      this.lastAppliedScrollOffset !== null &&
      Math.abs(offset - this.lastAppliedScrollOffset) < 1 &&
      this.measuredSizes.has(this.pendingScrollIndex);
    this.lastAppliedScrollOffset = offset;
    this.viewport.scrollToOffset(offset, behavior);
    return stable;
  }

  updateBufferSize(minBufferPx: number, maxBufferPx: number): void {
    this.minBufferPx = minBufferPx;
    this.maxBufferPx = maxBufferPx;
    if (this.viewport) {
      this.updateRange(this.viewport.measureScrollOffset());
    }
  }

  private sizeFor(index: number): number {
    return this.measuredSizes.get(index) ?? this.defaultItemSize;
  }

  private averageSize(): number {
    if (this.measuredSizes.size === 0) {
      return this.defaultItemSize;
    }
    let total = 0;
    this.measuredSizes.forEach((size) => (total += size));
    return total / this.measuredSizes.size;
  }

  private offsetForIndex(index: number): number {
    let offset = 0;
    for (let i = 0; i < index; i++) {
      offset += this.sizeFor(i);
    }
    return offset;
  }

  private indexForOffset(offset: number): number {
    const length = this.viewport?.getDataLength() ?? 0;
    let consumed = 0;
    for (let index = 0; index < length; index++) {
      consumed += this.sizeFor(index);
      if (consumed > offset) {
        return index;
      }
    }
    return Math.max(0, length - 1);
  }

  private updateTotalSize(): void {
    if (!this.viewport) {
      return;
    }
    let total = 0;
    for (let index = 0; index < this.viewport.getDataLength(); index++) {
      total += this.sizeFor(index);
    }
    this.viewport.setTotalContentSize(total);
  }

  private updateRange(offset: number): void {
    if (!this.viewport) {
      return;
    }
    const viewport = this.viewport;
    const length = viewport.getDataLength();
    this.updateTotalSize();
    if (length === 0) {
      viewport.setRenderedRange({ start: 0, end: 0 });
      return;
    }

    const itemSize = this.averageSize();
    const firstVisible = this.indexForOffset(offset);
    const visibleCount = Math.ceil((viewport.getViewportSize() || itemSize) / itemSize) + 1;
    const bufferPx = Math.max(this.minBufferPx, this.maxBufferPx);
    const bufferCount = Math.ceil(bufferPx / itemSize);
    const range: ListRange = {
      start: Math.max(0, firstVisible - bufferCount),
      end: Math.min(length, firstVisible + visibleCount + bufferCount),
    };
    viewport.setRenderedRange(range);
    viewport.setRenderedContentOffset(this.offsetForIndex(range.start));
    this.scrolledIndexChange.next(firstVisible);
  }
}

/** Activates the local autosize strategy via the familiar `autosize` viewport attribute. */
@Directive({
  selector: 'cdk-virtual-scroll-viewport[autosize]',
  standalone: true,
  providers: [
    {
      provide: VIRTUAL_SCROLL_STRATEGY,
      useFactory: (directive: ChatAutosizeViewportDirective) => directive.strategy,
      deps: [forwardRef(() => ChatAutosizeViewportDirective)],
    },
  ],
})
export class ChatAutosizeViewportDirective implements OnChanges {
  @Input({ transform: numberAttribute }) minBufferPx = 300;
  @Input({ transform: numberAttribute }) maxBufferPx = 900;

  readonly strategy = new ChatAutosizeVirtualScrollStrategy(this.minBufferPx, this.maxBufferPx);

  ngOnChanges(): void {
    this.strategy.updateBufferSize(this.minBufferPx, this.maxBufferPx);
  }
}
