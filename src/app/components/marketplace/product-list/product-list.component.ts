import { logger } from '../../../core/logging/logger';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Product } from '../../../models/marketplace.model';
import { MarketplaceService } from '../../../services/marketplace.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { PRODUCT_CATEGORIES, categoryIcon, categoryLabel } from '../../../shared/product-categories';
import { formatMoney } from '../../../shared/format';

const PAGE_SIZE = 12;

@Component({
  selector: 'app-product-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page">
      <header class="head rise">
        <div>
          <h1>Marketplace</h1>
          <p class="lead">Travel gear, crafts and tea from sellers across Bangladesh</p>
        </div>
        @if (signedIn) {
          <a routerLink="/marketplace/orders" class="btn btn-ghost btn-sm">
            <i class="fas fa-receipt" aria-hidden="true"></i> Your orders
          </a>
        }
      </header>

      <div class="toolbar rise" style="--i: 1">
        <nav class="chips" aria-label="Categories">
          <button type="button" class="chip" [class.active]="!category && !query" (click)="setCategory(null)">
            All
          </button>
          @for (c of categories; track c.value) {
            <button type="button" class="chip" [class.active]="category === c.value" (click)="setCategory(c.value)">
              {{ c.label }}
            </button>
          }
        </nav>
        <form class="search" role="search" (ngSubmit)="search()">
          <i class="fas fa-magnifying-glass" aria-hidden="true"></i>
          <input
            type="search"
            name="query"
            class="form-input"
            [(ngModel)]="queryInput"
            placeholder="Search the marketplace"
            aria-label="Search products"
          />
        </form>
      </div>

      @if (query) {
        <p class="result-note">
          Results for “{{ query }}”
          <button type="button" class="btn btn-ghost btn-sm" (click)="setCategory(null)">Clear</button>
        </p>
      }

      @if (error) {
        <div class="state">
          <p>{{ error }}</p>
          <button type="button" class="btn btn-secondary" (click)="loadProducts()">Try again</button>
        </div>
      } @else if (loading && products.length === 0) {
        <p class="state" role="status">Loading products…</p>
      } @else if (products.length === 0) {
        <div class="state">
          <i class="fas fa-store empty-icon" aria-hidden="true"></i>
          <p>
            {{
              query
                ? 'Nothing matches “' + query + '”'
                : category
                  ? 'Nothing in ' + label(category) + ' yet'
                  : 'No products listed yet'
            }}
          </p>
        </div>
      } @else {
        <ul class="grid" [class.dim]="loading">
          @for (product of products; track product.id; let i = $index) {
            <li class="product-card rise" [style.--i]="i % 8">
              <a [routerLink]="['/marketplace/products', product.id]" class="card-link">
                @if (product.images.length && product.images[0]) {
                  <img
                    class="photo"
                    [src]="product.images[0]"
                    [alt]="product.name"
                    loading="lazy"
                    (error)="noPhoto($event)"
                  />
                } @else {
                  <span class="photo placeholder" aria-hidden="true"
                    ><i class="fas" [class]="icon(product.category)"></i
                  ></span>
                }
                @if (product.stockQuantity === 0) {
                  <span class="sold-out">Sold out</span>
                }
                <span class="name">{{ product.name }}</span>
                <span class="meta">
                  {{ label(product.category) }}{{ product.location ? ' · ' + product.location : '' }}
                </span>
              </a>
              <div class="buy">
                <span class="price tabular">{{ price(product.price) }}</span>
                @if (product.stockQuantity > 0) {
                  @if (product.stockQuantity < 5) {
                    <span class="low tabular">{{ product.stockQuantity }} left</span>
                  }
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm add-to-cart-button"
                    [disabled]="adding === product.id"
                    (click)="addToCart(product)"
                    [attr.aria-label]="'Add ' + product.name + ' to cart'"
                  >
                    <i
                      class="fas"
                      [class.fa-plus]="adding !== product.id"
                      [class.fa-spinner]="adding === product.id"
                      [class.fa-spin]="adding === product.id"
                      aria-hidden="true"
                    ></i>
                    Add
                  </button>
                }
              </div>
            </li>
          }
        </ul>

        @if (totalPages > 1) {
          <nav class="pager" aria-label="Pages">
            <button type="button" class="btn btn-ghost btn-sm" [disabled]="page === 0" (click)="goToPage(page - 1)">
              <i class="fas fa-arrow-left" aria-hidden="true"></i> Previous
            </button>
            <span class="pager-info tabular">Page {{ page + 1 }} of {{ totalPages }}</span>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              [disabled]="page >= totalPages - 1"
              (click)="goToPage(page + 1)"
            >
              Next <i class="fas fa-arrow-right" aria-hidden="true"></i>
            </button>
          </nav>
        }
      }
    </div>
  `,
  styleUrls: ['./product-list.component.css'],
})
export class ProductListComponent implements OnInit {
  private marketplaceService = inject(MarketplaceService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastService = inject(ToastService);
  private auth = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);

  readonly categories = PRODUCT_CATEGORIES;
  readonly signedIn = this.auth.isAuthenticated();

  products: Product[] = [];
  loading = false;
  error: string | null = null;
  adding: string | null = null;

  page = 0;
  totalPages = 0;
  category: string | null = null;
  query = '';
  queryInput = '';

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.category = params.get('category');
    this.query = params.get('query') ?? '';
    this.queryInput = this.query;
    this.page = Number(params.get('page')) || 0;
    this.loadProducts();
  }

  setCategory(category: string | null): void {
    this.category = category;
    this.query = '';
    this.queryInput = '';
    this.page = 0;
    this.sync();
  }

  search(): void {
    this.query = this.queryInput.trim();
    this.category = null;
    this.page = 0;
    this.sync();
  }

  goToPage(page: number): void {
    this.page = page;
    this.sync();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  loadProducts(): void {
    this.loading = true;
    this.error = null;
    this.cdr.markForCheck();
    this.marketplaceService
      .getProducts({
        page: this.page,
        size: PAGE_SIZE,
        query: this.query || undefined,
        category: this.category || undefined,
      })
      .subscribe({
        next: (response) => {
          this.products = response.data ?? [];
          this.totalPages = response.pagination?.totalPages ?? 0;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          logger.error('marketplace.list_failed', err?.status);
          this.error = 'Products could not be loaded.';
          this.loading = false;
          this.cdr.markForCheck();
        },
      });
  }

  addToCart(product: Product): void {
    if (!this.signedIn) {
      this.router.navigate(['/signin'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    this.adding = product.id;
    this.marketplaceService.addToCart({ productId: product.id, quantity: 1 }).subscribe({
      next: () => {
        this.adding = null;
        this.toastService.success(`${product.name} added to cart`, '');
        this.cdr.markForCheck();
      },
      error: () => {
        this.adding = null;
        this.toastService.error('Could not add to cart', 'Please try again.');
        this.cdr.markForCheck();
      },
    });
  }

  price(amount: number): string {
    return formatMoney(amount);
  }

  label(category: string | null): string {
    return categoryLabel(category);
  }

  icon(category: string): string {
    return categoryIcon(category);
  }

  noPhoto(event: Event): void {
    (event.target as HTMLImageElement).style.visibility = 'hidden';
  }

  /** Keeps filters in the URL so a filtered view can be shared or reloaded. */
  private sync(): void {
    const queryParams: Record<string, string | number | null> = {
      category: this.category,
      query: this.query || null,
      page: this.page || null,
    };
    this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
    this.loadProducts();
  }
}
