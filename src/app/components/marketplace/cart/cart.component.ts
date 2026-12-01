import { logger } from '../../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Cart, CartItem } from '@app/models/marketplace.model';
import { MarketplaceService } from '@services/marketplace.service';
import { ToastService } from '@services/toast.service';
import { AuthService } from '@services/auth.service';
import { formatMoney } from '@app/shared/format';
import { LoaderComponent } from '../../../shared/loader.component';

const MAX_QUANTITY = 10;

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [LoaderComponent, RouterLink],
  templateUrl: './cart.component.html',
  styleUrls: ['./cart.component.css'],
})
export class CartComponent implements OnInit {
  private marketplaceService = inject(MarketplaceService);
  private toastService = inject(ToastService);
  private authService = inject(AuthService);
  private router = inject(Router);

  readonly maxQuantity = MAX_QUANTITY;

  cart: Cart | null = null;
  loading = true;
  error: string | null = null;
  /** Product IDs with a request in flight */
  busy = new Set<string>();

  ngOnInit(): void {
    this.loadCart();
  }

  loadCart(): void {
    if (!this.authService.isAuthenticated()) {
      this.router.navigate(['/signin'], { queryParams: { returnUrl: '/marketplace/cart' } });
      return;
    }
    this.loading = true;
    this.error = null;
    this.marketplaceService.getCart().subscribe({
      next: (response) => {
        this.cart = response.data ?? null;
        this.loading = false;
      },
      error: (err) => {
        logger.error('cart.load_failed', err?.status);
        this.error = 'Your cart could not be loaded.';
        this.loading = false;
      },
    });
  }

  setQuantity(item: CartItem, quantity: number): void {
    if (quantity < 1) {
      this.remove(item);
      return;
    }
    if (quantity > MAX_QUANTITY || this.busy.has(item.productId)) {
      return;
    }
    this.busy.add(item.productId);
    this.marketplaceService.updateCartItem(item.productId, { productId: item.productId, quantity }).subscribe({
      next: (response) => {
        this.cart = response.data ?? this.cart;
        this.busy.delete(item.productId);
      },
      error: (err) => {
        logger.error('cart.update_failed', err?.status);
        this.busy.delete(item.productId);
        this.toastService.error('Quantity not changed', 'There may not be enough in stock.');
      },
    });
  }

  remove(item: CartItem): void {
    this.busy.add(item.productId);
    this.marketplaceService.removeCartItem(item.productId).subscribe({
      next: (response) => {
        this.cart = response.data ?? this.cart;
        this.busy.delete(item.productId);
      },
      error: (err) => {
        logger.error('cart.remove_failed', err?.status);
        this.busy.delete(item.productId);
        this.toastService.error('Item not removed', 'Please try again.');
      },
    });
  }

  clearCart(): void {
    if (!this.cart?.items.length || !confirm('Remove everything from your cart?')) {
      return;
    }
    this.marketplaceService.clearCart().subscribe({
      next: (response) => (this.cart = response.data ?? { ...this.cart!, items: [], totalAmount: 0, totalItems: 0 }),
      error: () => this.toastService.error('Cart not cleared', 'Please try again.'),
    });
  }

  price(amount: number): string {
    return formatMoney(amount);
  }
}
