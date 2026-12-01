import { logger } from '../../../core/logging/logger';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { AdminService, AnalyticsDashboard } from '../../../services/admin.service';
import { LoaderComponent } from '../../../shared/loader.component';

interface HourBar {
  hour: number;
  count: number;
  /** Share of the busiest hour, 0 to 100 */
  height: number;
}

@Component({
  selector: 'app-admin-analytics',
  standalone: true,
  imports: [LoaderComponent, DecimalPipe],
  templateUrl: './admin-analytics.component.html',
  styleUrl: './admin-analytics.component.css',
})
export class AdminAnalyticsComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly destroyRef = inject(DestroyRef);

  readonly data = signal<AnalyticsDashboard | null>(null);
  readonly hours = signal<HourBar[]>([]);
  readonly busiestHour = signal<HourBar | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly updatedAt = signal<Date | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.adminService
      .getAnalyticsDashboard()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const dashboard = response.data ?? null;
          this.data.set(dashboard);
          this.setHours(dashboard?.chat?.messagesByHour ?? {});
          this.updatedAt.set(new Date());
          this.loading.set(false);
        },
        error: (err) => {
          logger.error('admin.analytics.load_failed', err?.status);
          this.error.set(true);
          this.loading.set(false);
        },
      });
  }

  formatTaka(amount: number | undefined): string {
    return new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT', maximumFractionDigits: 0 }).format(
      amount ?? 0,
    );
  }

  hourLabel(hour: number): string {
    const suffix = hour < 12 ? 'am' : 'pm';
    const h = hour % 12 === 0 ? 12 : hour % 12;
    return `${h}${suffix}`;
  }

  private setHours(byHour: Record<string, number>): void {
    const counts = Array.from({ length: 24 }, (_, hour) => byHour[String(hour)] ?? 0);
    const max = Math.max(...counts);
    const bars = counts.map((count, hour) => ({
      hour,
      count,
      height: max > 0 ? Math.max(count > 0 ? 4 : 0, Math.round((count / max) * 100)) : 0,
    }));
    this.hours.set(bars);
    this.busiestHour.set(max > 0 ? (bars.find((bar) => bar.count === max) ?? null) : null);
  }
}
