import { logger } from '../../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { Product } from '../../../models/marketplace.model';
import { MarketplaceService } from '../../../services/marketplace.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { formatMoney } from '../../../shared/format';
import { categoryIcon, categoryLabel } from '../../../shared/product-categories';
import { LoaderComponent } from '../../../shared/loader.component';

const MAX_QUANTITY = 10;

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [LoaderComponent, RouterLink],
  templateUrl: './product-detail.component.html',
  styleUrls: ['./product-detail.component.css'],
})
export class ProductDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private marketplaceService = inject(MarketplaceService);
  private toastService = inject(ToastService);
  private authService = inject(AuthService);

  product: Product | null = null;
  loading = true;
  notFound = false;
  error: string | null = null;
  selectedImage = 0;
  quantity = 1;
  adding = false;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.notFound = true;
      this.loading = false;
      return;
    }
    this.loading = true;
    this.error = null;
    this.marketplaceService.getProductById(id).subscribe({
      next: (response) => {
        this.product = response.data ?? null;
        this.notFound = !this.product;
        this.loading = false;
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        if (err?.status === 404) {
          this.notFound = true;
        } else {
          logger.error('product.load_failed', err?.status);
          this.error = 'This product could not be loaded.';
        }
      },
    });
  }

  get maxQuantity(): number {
    return Math.min(MAX_QUANTITY, this.product?.stockQuantity ?? 0);
  }

  get images(): string[] {
    return (this.product?.images ?? []).filter((src) => !!src);
  }

  get category(): string {
    return categoryLabel(this.product?.category);
  }

  get icon(): string {
    return categoryIcon(this.product?.category);
  }

  get total(): string {
    return formatMoney((this.product?.price ?? 0) * this.quantity);
  }

  price(amount: number | undefined): string {
    return formatMoney(amount);
  }

  step(delta: number): void {
    this.quantity = Math.min(this.maxQuantity, Math.max(1, this.quantity + delta));
  }

  addToCart(): void {
    this.add().subscribe((ok) => {
      if (ok) {
        this.toastService.success(`${this.product!.name} added to cart`, '');
        this.quantity = 1;
      }
    });
  }

  buyNow(): void {
    this.add().subscribe((ok) => {
      if (ok) {
        this.router.navigate(['/marketplace/checkout']);
      }
    });
  }

  /** Emits true once the item is in the cart, false if it could not be added. */
  private add(): Observable<boolean> {
    return new Observable<boolean>((subscriber) => {
      if (!this.product || this.product.stockQuantity === 0) {
        subscriber.next(false);
        subscriber.complete();
        return;
      }
      if (!this.authService.isAuthenticated()) {
        this.router.navigate(['/signin'], { queryParams: { returnUrl: this.router.url } });
        subscriber.next(false);
        subscriber.complete();
        return;
      }
      this.adding = true;
      this.marketplaceService
        .addToCart({ productId: this.product.id, quantity: this.quantity })
        .pipe(map(() => true))
        .subscribe({
          next: (ok) => {
            this.adding = false;
            subscriber.next(ok);
            subscriber.complete();
          },
          error: (err) => {
            logger.error('product.add_to_cart_failed', err?.status);
            this.adding = false;
            this.toastService.error('Could not add to cart', 'There may not be enough in stock.');
            subscriber.next(false);
            subscriber.complete();
          },
        });
    });
  }
}
