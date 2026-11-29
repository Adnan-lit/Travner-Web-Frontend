import { logger } from '../../../core/logging/logger';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, OnDestroy, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NgClass, NgOptimizedImage } from '@angular/common';
import { Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { Product, ProductSearchParams } from '../../../models/marketplace.model';
import { MarketplaceService } from '../../../services/marketplace.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { CartSummaryComponent } from '../cart-summary/cart-summary.component';

@Component({
  selector: 'app-product-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, NgClass, NgOptimizedImage, CartSummaryComponent],
  template: `
    <div class="product-list-container">
      <!-- Cart Summary Widget -->
      <app-cart-summary></app-cart-summary>

      <!-- Search and Filters Section -->
      <div class="search-filters-section">
        <div class="search-container">
          <form [formGroup]="searchForm" (ngSubmit)="onSearch()">
            <div class="search-input-group">
              <input type="text" formControlName="query" placeholder="Search products..." class="search-input" />
              <button type="submit" class="search-button" aria-label="Search products">
                <i class="fas fa-search"></i>
              </button>
            </div>

            <div class="filters-container">
              <div class="category-filter">
                <label for="category-select">Category:</label>
                <select
                  id="category-select"
                  formControlName="category"
                  (change)="onCategorySelect()"
                  class="category-select"
                >
                  <option value="">All Categories</option>
                  @for (category of categories; track trackByCategory($index, category)) {
                    <option [value]="category">
                      {{ category.charAt(0).toUpperCase() + category.slice(1) }}
                    </option>
                  }
                </select>
              </div>

              @if (currentQuery || currentCategory) {
                <button (click)="clearFilters()" class="clear-filters-button">
                  <i class="fas fa-times"></i> Clear Filters
                </button>
              }
            </div>
          </form>
        </div>
      </div>

      <!-- Loading State -->
      @if (loading) {
        <div class="loading-container">
          <div class="spinner"></div>
          <p>Loading products...</p>
        </div>
      }

      <!-- Error State -->
      @if (error && !loading) {
        <div class="error-container">
          <i class="fas fa-exclamation-triangle"></i>
          <p>{{ error }}</p>
          <button (click)="loadProducts()" class="retry-button">Try Again</button>
        </div>
      }

      <!-- Products Grid -->
      @if (!loading && !error) {
        <div class="products-grid">
          @if (products && products.length > 0) {
            <div class="grid">
              @for (product of products; track trackByProductId($index, product)) {
                <div class="product-card" [ngClass]="getStockClass(product.stockQuantity)">
                  <div class="product-image-container">
                    <img
                      [ngSrc]="getProductImage(product)"
                      [alt]="product.name"
                      class="product-image"
                      fill
                      disableOptimizedSrcset
                      (error)="handleImageError($event)"
                    />
                    @if (product.stockQuantity === 0) {
                      <div class="out-of-stock-overlay">
                        <span>Out of Stock</span>
                      </div>
                    }
                  </div>
                  <div class="product-info">
                    <h3 class="product-title">{{ product.name }}</h3>
                    <p class="product-description">
                      {{
                        product.description && product.description.length > 100
                          ? product.description.substring(0, 100) + '...'
                          : product.description || ''
                      }}
                    </p>
                    <div class="product-meta">
                      <span class="product-category">{{ product.category }}</span>
                      <span class="product-stock" [class]="getStockClass(product.stockQuantity)">
                        {{ getStockStatus(product.stockQuantity) }}
                      </span>
                    </div>
                    <div class="product-footer">
                      <span class="product-price">{{ formatPrice(product.price) }}</span>
                      <div class="product-actions">
                        @if (product.stockQuantity > 0) {
                          <button (click)="viewProductDetails(product.id)" class="view-details-button">
                            View Details
                          </button>
                        }
                        @if (product.stockQuantity > 0) {
                          <button (click)="addToCart(product)" class="add-to-cart-button" [disabled]="isAddingToCart">
                            <i class="fas fa-shopping-cart"></i>
                            @if (!isAddingToCart) {
                              <span>Add to Cart</span>
                            }
                            @if (isAddingToCart) {
                              <span>Adding...</span>
                            }
                          </button>
                        }
                      </div>
                    </div>
                  </div>
                </div>
              }
            </div>
          }
          <!-- No Products State -->
          @if (!products || products.length === 0) {
            <div class="no-products">
              <i class="fas fa-box-open"></i>
              <h3>No products found</h3>
              @if (currentQuery || currentCategory) {
                <p>Try adjusting your search or filters.</p>
              }
              @if (!currentQuery && !currentCategory) {
                <p>Check back later for new products.</p>
              }
            </div>
          }
        </div>
      }

      <!-- Pagination -->
      @if (!loading && !error) {
        <div class="pagination">
          @if (totalPages > 1) {
            <div>
              <div class="pagination-container">
                @if (currentPage > 0) {
                  <button (click)="onPageChange(currentPage - 1)" class="pagination-button" [disabled]="loading">
                    <i class="fas fa-chevron-left"></i> Previous
                  </button>
                }
                <div class="pagination-info">
                  Page {{ currentPage + 1 }} of {{ totalPages }}
                  @if (totalElements > 0) {
                    <span>({{ totalElements }} products)</span>
                  }
                </div>
                @if (currentPage < totalPages - 1) {
                  <button (click)="onPageChange(currentPage + 1)" class="pagination-button" [disabled]="loading">
                    Next <i class="fas fa-chevron-right"></i>
                  </button>
                }
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
  styleUrls: ['./product-list.component.css'],
})
export class ProductListComponent implements OnInit, OnDestroy {
  private marketplaceService = inject(MarketplaceService);
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastService = inject(ToastService);
  private auth = inject(AuthService);

  products: Product[] = [];
  loading = false;
  error: string | null = null;
  searchForm: FormGroup;
  private readonly cdr = inject(ChangeDetectorRef);
  private searchSubscription: Subscription | null = null;

  // Pagination
  currentPage = 0;
  pageSize = 12;
  totalPages = 0;
  totalElements = 0;

  // Filters
  currentCategory: string | null = null;
  currentQuery: string | null = null;

  // Available categories for filter
  categories: string[] = ['electronics', 'gadgets', 'home', 'fashion', 'books', 'sports', 'toys', 'other'];

  constructor() {
    this.searchForm = this.fb.group({
      query: [''],
      category: [''],
    });
  }

  ngOnInit(): void {
    logger.debug('🛒 ProductListComponent: Initializing...');

    // Load products on init
    this.loadProducts();

    // Set up search subscription
    this.searchSubscription = this.searchForm.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe(() => {
        this.currentPage = 0;
        this.loadProducts();
      });

    // Handle URL parameters
    this.route.queryParams.subscribe((params) => {
      if (params['query']) {
        this.currentQuery = params['query'];
        this.searchForm.patchValue({ query: params['query'] });
      }
      if (params['category']) {
        this.currentCategory = params['category'];
        this.searchForm.patchValue({ category: params['category'] });
      }
      if (params['page']) {
        this.currentPage = parseInt(params['page']) || 0;
      }
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    if (this.searchSubscription) {
      this.searchSubscription.unsubscribe();
    }
  }

  loadProducts(): void {
    logger.debug('🛒 ProductListComponent: Loading products...');
    this.loading = true;
    this.error = null;

    const params: ProductSearchParams = {
      page: this.currentPage,
      size: this.pageSize,
      query: this.currentQuery || undefined,
      category: this.currentCategory || undefined,
    };

    logger.debug('🛒 ProductListComponent: Params:', params);

    this.marketplaceService.getProducts(params).subscribe({
      next: (response: any) => {
        logger.debug('✅ ProductListComponent: Products response:', response);

        if (response && response.success && response.data) {
          this.products = response.data;

          if (response.pagination) {
            this.totalPages = response.pagination.totalPages;
            this.totalElements = response.pagination.totalElements;
          } else {
            this.totalPages = 0;
            this.totalElements = 0;
          }
        } else {
          this.products = [];
          this.totalPages = 0;
          this.totalElements = 0;
        }

        this.loading = false;
        this.cdr.markForCheck();
        logger.debug('✅ ProductListComponent: Products loaded:', this.products.length);
      },
      error: (err) => {
        logger.error('❌ ProductListComponent: Error loading products:', err);
        this.error = 'Failed to load products. Please try again later.';
        this.loading = false;
        this.products = [];
        this.cdr.markForCheck();
        this.toastService.error('Failed to load products', '');
      },
    });
  }

  onPageChange(page: number): void {
    this.currentPage = page;
    this.updateUrl();
    this.loadProducts();
  }

  onCategorySelect(): void {
    this.currentCategory = this.searchForm.get('category')?.value || null;
    this.currentPage = 0;
    this.updateUrl();
    this.loadProducts();
  }

  onSearch(): void {
    this.currentQuery = this.searchForm.get('query')?.value?.trim() || null;
    this.currentPage = 0;
    this.updateUrl();
    this.loadProducts();
  }

  clearFilters(): void {
    this.currentQuery = null;
    this.currentCategory = null;
    this.currentPage = 0;
    this.searchForm.patchValue({ query: '', category: '' });
    this.updateUrl();
    this.loadProducts();
  }

  updateUrl(): void {
    const queryParams: any = {};
    if (this.currentQuery) queryParams.query = this.currentQuery;
    if (this.currentCategory) queryParams.category = this.currentCategory;
    if (this.currentPage > 0) queryParams.page = this.currentPage;

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: queryParams,
      queryParamsHandling: 'merge',
    });
  }

  trackByProductId(_index: number, product: Product): string {
    return product.id;
  }

  trackByCategory(_index: number, category: string): string {
    return category;
  }

  handleImageError(event: any): void {
    event.target.onerror = null;
    event.target.src =
      'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjZjBmMGYwIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNCIgZmlsbD0iIzk5OSIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZHk9Ii4zZW0iPkltYWdlIG5vdCBhdmFpbGFibGU8L3RleHQ+PC9zdmc+';
  }

  getProductImage(product: Product): string {
    // Use placehold.co for placeholder images with product-specific dimensions and text
    const placeholder = `https://placehold.co/300x300/cccccc/969696?text=${encodeURIComponent(product.name || 'Product')}`;
    if (product.images && product.images.length > 0) {
      const imageUrl = product.images[0];
      // NgOptimizedImage requires a non-empty ngSrc.
      if (!imageUrl) {
        return placeholder;
      }
      // Check if it's a full URL
      if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
        return imageUrl;
      }
      // Otherwise, assume it's a local image
      return imageUrl;
    }
    return placeholder;
  }

  formatPrice(price: number): string {
    return new Intl.NumberFormat('bn-BD', {
      style: 'currency',
      currency: 'BDT',
    }).format(price);
  }

  getStockStatus(stock: number): string {
    if (stock === 0) return 'Out of Stock';
    if (stock < 10) return `Only ${stock} left`;
    return 'In Stock';
  }

  getStockClass(stock: number): string {
    if (stock === 0) return 'out-of-stock';
    if (stock < 10) return 'low-stock';
    return 'in-stock';
  }

  // Cart functionality
  isAddingToCart = false;

  viewProductDetails(productId: string): void {
    this.router.navigate(['/marketplace/products', productId]);
  }

  async addToCart(product: any): Promise<void> {
    if (this.isAddingToCart || product.stockQuantity === 0) return;

    // Check if user is authenticated
    if (!this.auth.isAuthenticated()) {
      if (this.toastService) {
        this.toastService.error('Please sign in to add items to cart', '');
      } else {
        logger.error('Please sign in to add items to cart');
      }
      this.router.navigate(['/signin'], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }

    this.isAddingToCart = true;

    try {
      const response = await this.marketplaceService
        .addToCart({
          productId: product.id,
          quantity: 1,
        })
        .toPromise();

      if (response && response.success) {
        this.toastService.success('Item added to cart successfully', '');
      } else {
        this.toastService.error('Failed to add item to cart', '');
      }
    } catch (error) {
      logger.error('Error adding to cart:', error);
      this.toastService.error('Failed to add item to cart', '');
    } finally {
      this.isAddingToCart = false;
      this.cdr.markForCheck();
    }
  }
}
