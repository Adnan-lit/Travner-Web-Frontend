import { logger } from '../../../core/logging/logger';
import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { MarketplaceService } from '@services/marketplace.service';
import { AuthService } from '@services/auth.service';
import { Cart } from '@app/models/marketplace.model';

@Component({
  selector: 'app-cart-summary',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    @if (isAuthenticated && cart && cart.items && cart.items.length > 0) {
      <div class="cart-summary-widget">
        <div class="cart-header">
          <h4>Cart ({{ itemCount }})</h4>
          <button class="close-btn" (click)="toggleVisibility()" aria-label="Toggle cart">
            <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        @if (isVisible) {
          <div class="cart-items">
            @for (item of cart.items | slice: 0 : 3; track item) {
              <div class="cart-item">
                <div class="item-info">
                  <div class="item-title">{{ item.titleSnapshot }}</div>
                  <div class="item-details">{{ item.quantity }}x {{ formatPrice(item.unitPrice) }}</div>
                </div>
              </div>
            }
            @if (cart.items.length > 3) {
              <div class="more-items">+{{ cart.items.length - 3 }} more items</div>
            }
            <div class="cart-total">
              <strong>Total: {{ formatPrice(cart.totalAmount) }}</strong>
            </div>
            <div class="cart-actions">
              <a routerLink="/marketplace/cart" class="btn btn-primary">View Cart</a>
              <a routerLink="/marketplace/checkout" class="btn btn-secondary">Checkout</a>
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: [
    `
      .cart-summary-widget {
        position: fixed;
        top: 90px;
        right: 20px;
        background: var(--surface-primary, var(--surface));
        border: 1px solid var(--border-color, var(--line-strong));
        border-radius: 12px;
        box-shadow: var(--shadow-2);
        min-width: 280px;
        max-width: 320px;
        z-index: 999;
        animation: slideInRight 0.3s ease-out;
      }

      @media (max-width: 768px) {
        .cart-summary-widget {
          right: 10px;
          left: 10px;
          min-width: auto;
        }
      }

      .cart-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 16px;
        border-bottom: 1px solid var(--border-color, var(--line-strong));
      }

      .cart-header h4 {
        margin: 0;
        color: var(--text-primary, var(--text));
        font-size: 1.1rem;
        font-weight: 600;
      }

      .close-btn {
        background: none;
        border: none;
        cursor: pointer;
        padding: 4px;
        color: var(--text-secondary, var(--text-3));
        border-radius: 4px;
        transition: background-color 0.2s;
      }

      .close-btn:hover {
        background-color: var(--hover-bg, var(--raised));
      }

      .cart-items {
        padding: 16px;
      }

      .cart-item {
        display: flex;
        align-items: flex-start;
        margin-bottom: 12px;
        padding-bottom: 8px;
      }

      .cart-item:not(:last-child) {
        border-bottom: 1px solid var(--border-light, var(--line));
      }

      .item-info {
        flex: 1;
      }

      .item-title {
        font-size: 0.9rem;
        font-weight: 500;
        color: var(--text-primary, var(--text));
        margin-bottom: 4px;
        line-height: 1.3;
      }

      .item-details {
        font-size: 0.8rem;
        color: var(--text-secondary, var(--text-3));
      }

      .more-items {
        text-align: center;
        color: var(--text-secondary, var(--text-3));
        font-size: 0.85rem;
        margin: 8px 0;
        font-style: italic;
      }

      .cart-total {
        text-align: center;
        margin: 16px 0;
        padding-top: 16px;
        border-top: 1px solid var(--border-color, var(--line-strong));
        color: var(--text-primary, var(--text));
      }

      .cart-actions {
        display: flex;
        gap: 8px;
      }

      .btn {
        flex: 1;
        padding: 8px 12px;
        text-align: center;
        border-radius: 6px;
        text-decoration: none;
        font-size: 0.9rem;
        font-weight: 500;
        transition: var(--transition-all);
      }

      .btn-primary {
        background: var(--primary-500, var(--accent));
        color: white;
        border: 1px solid var(--primary-500, var(--accent));
      }

      .btn-primary:hover {
        background: var(--primary-600, var(--accent));
        border-color: var(--primary-600, var(--accent));
      }

      .btn-secondary {
        background: transparent;
        color: var(--primary-500, var(--accent-ink));
        border: 1px solid var(--primary-500, var(--accent));
      }

      .btn-secondary:hover {
        background: var(--primary-50, var(--raised));
      }

      @keyframes slideInRight {
        from {
          transform: translateX(100%);
          opacity: 0;
        }
        to {
          transform: translateX(0);
          opacity: 1;
        }
      }
    `,
  ],
})
export class CartSummaryComponent implements OnInit, OnDestroy {
  private marketplaceService = inject(MarketplaceService);
  private authService = inject(AuthService);

  cart: Cart | null = null;
  isAuthenticated = false;
  isVisible = true;
  itemCount = 0;
  private subscriptions: Subscription[] = [];

  ngOnInit(): void {
    // Subscribe to authentication status
    this.subscriptions.push(
      this.authService.currentUser$.subscribe((user: any) => {
        this.isAuthenticated = !!user;
        logger.debug('🛒 CartSummary: Authentication status changed:', this.isAuthenticated);
        if (this.isAuthenticated) {
          this.loadCart();
        } else {
          this.cart = null;
          this.itemCount = 0;
        }
      }),
    );

    // Only subscribe to cart item count if authenticated
    if (this.isAuthenticated && this.authService.isAuthenticated()) {
      this.subscriptions.push(
        this.marketplaceService.getCartItemCount().subscribe({
          next: (response: any) => {
            this.itemCount = response?.data || 0;
            logger.debug('🛒 CartSummary: Cart item count updated:', this.itemCount);
          },
          error: (error: any) => {
            logger.warn('🛒 CartSummary: Failed to get cart count:', error);
            if (error.status === 401) {
              logger.debug('🛒 CartSummary: Authentication failed, clearing cart count');
            }
            this.itemCount = 0;
          },
        }),
      );
    }
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach((sub) => sub.unsubscribe());
  }

  loadCart(): void {
    if (!this.isAuthenticated || !this.authService.isAuthenticated()) {
      this.cart = null;
      this.itemCount = 0;
      return;
    }

    this.marketplaceService.getCart().subscribe({
      next: (response: any) => {
        // Handle the ApiResponse structure
        if (response && response.success && response.data) {
          this.cart = response.data;
          // Calculate item count from cart items
          if (this.cart && this.cart.items) {
            this.itemCount = this.cart.items.reduce((total: number, item: any) => total + item.quantity, 0);
          } else {
            this.itemCount = 0;
          }
        } else {
          this.cart = null;
          this.itemCount = 0;
        }
      },
      error: (err: any) => {
        logger.warn('🛒 CartSummary: Failed to load cart for summary:', err);
        if (err.status === 401) {
          logger.debug('🛒 CartSummary: Authentication failed, clearing cart');
        }
        this.cart = null;
        this.itemCount = 0;
      },
    });
  }

  toggleVisibility(): void {
    this.isVisible = !this.isVisible;
  }

  formatPrice(price: number): string {
    return new Intl.NumberFormat('bn-BD', {
      style: 'currency',
      currency: 'BDT',
    }).format(price);
  }
}
