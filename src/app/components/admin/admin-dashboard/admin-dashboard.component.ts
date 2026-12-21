import { logger } from '../../../core/logging/logger';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { MarketplaceService } from '../../../services/marketplace.service';
import { Order } from '../../../models/marketplace.model';
import { AvatarComponent } from '../../../shared/avatar.component';
import { formatMoney, parseServerDate } from '../../../shared/format';
import { paymentMethodLabel, paymentState } from '../../../shared/order-payment';

interface DashboardStats {
  users: { total: number; active: number; newThisWeek: number };
  content: { posts: number; comments: number; itineraries: number; travelBuddies: number };
  engagement: { votes: number; chatMessages: number };
  marketplace: { products: number; orders: number; revenue: number };
}

interface NewUser {
  id: string;
  userName: string;
  firstName?: string;
  lastName?: string;
  profileImageUrl?: string;
  createdAt?: string;
}

interface SystemHealth {
  database: { connected: boolean; status: string };
  memory: { usagePercent: number };
  system: { uptime: number };
}

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [RouterLink, DecimalPipe, AvatarComponent],
  templateUrl: './admin-dashboard.component.html',
  styleUrls: ['./admin-dashboard.component.css'],
})
export class AdminDashboardComponent implements OnInit {
  private http = inject(HttpClient);
  private marketplace = inject(MarketplaceService);
  private readonly destroyRef = inject(DestroyRef);

  loading = false;
  stats: DashboardStats | null = null;
  health: SystemHealth | null = null;
  newestUsers: NewUser[] = [];
  /** Wallet transfers waiting for an admin to check them in the wallet app */
  pendingPayments: Order[] = [];
  openOrders = 0;

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading = true;
    this.http
      .get<{ data: DashboardStats }>('/api/admin/dashboard')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.stats = response.data;
          this.loading = false;
        },
        error: (error) => {
          logger.error('admin.dashboard.load_failed', error?.status);
          this.loading = false;
        },
      });

    this.http
      .get<{ data: { content: NewUser[] } }>('/api/admin/users', { params: { page: 0, size: 5 } })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => (this.newestUsers = response.data?.content ?? []),
        error: () => (this.newestUsers = []),
      });

    this.http
      .get<{ data: SystemHealth }>('/api/admin/health')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => (this.health = response.data),
        error: () => (this.health = null),
      });

    this.marketplace
      .getAllOrders()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const orders = response.data ?? [];
          this.pendingPayments = orders.filter((order) => paymentState(order).awaitingCheck);
          this.openOrders = orders.filter((o) => o.status === 'PAID' || o.status === 'CONFIRMED').length;
        },
        error: () => (this.pendingPayments = []),
      });
  }

  money(amount: number | undefined): string {
    return formatMoney(amount ?? 0);
  }

  method(order: Order): string {
    return paymentMethodLabel(order.paymentInfo?.paymentMethod);
  }

  name(user: NewUser): string {
    const full = [user.firstName, user.lastName].filter((p) => !!p?.trim()).join(' ');
    return full || user.userName;
  }

  joined(value: string | undefined): string {
    const date = parseServerDate(value);
    if (!date) {
      return '';
    }
    const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
  }

  /** The health endpoint reports JVM uptime in milliseconds. */
  uptime(ms: number | undefined): string {
    if (!ms) {
      return '—';
    }
    const minutes = Math.floor(ms / 60_000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    return `${minutes}m`;
  }
}
