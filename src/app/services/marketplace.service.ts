import { logger } from '../core/logging/logger';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { getApiBaseUrl } from '../config/runtime.config';
import {
  Product,
  CreateProductRequest,
  UpdateProductRequest,
  Cart,
  AddToCartRequest,
  UpdateCartItemRequest,
  Order,
  CustomerInfo,
  ProductSearchParams,
  PaymentMethodCode,
  PaymentMethodOption,
  WalletTransfer,
} from '../models/marketplace.model';
import { ApiResponse, ApiListResponse } from '../models/api-response.model';

@Injectable({
  providedIn: 'root',
})
export class MarketplaceService {
  private http = inject(HttpClient);

  private readonly API_BASE_URL = getApiBaseUrl();

  // Product Management APIs

  /**
   * Get all products with optional search and pagination
   */
  getProducts(params?: ProductSearchParams): Observable<ApiListResponse<Product>> {
    const base = `${this.API_BASE_URL}/api/market/products`;
    const query = params?.query?.trim();
    const category = params?.category?.trim();
    const paging = { page: String(params?.page ?? 0), size: String(params?.size ?? 12) };

    // The plain list ignores filters, so search and category use their own endpoints
    const request = query
      ? this.http.get<ApiListResponse<Product>>(`${base}/search`, { params: { ...paging, query } })
      : category
        ? this.http.get<ApiListResponse<Product>>(`${base}/category/${encodeURIComponent(category)}`, {
            params: paging,
          })
        : this.http.get<ApiListResponse<Product>>(base, { params: paging });

    return request.pipe(
      catchError((error) => {
        logger.error('marketplace.products.load_failed', error?.status);
        throw error;
      }),
    );
  }

  /**
   * Get product by ID
   */
  getProductById(productId: string): Observable<ApiResponse<Product>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products/${productId}`;
    return this.http.get<ApiResponse<Product>>(endpoint).pipe(
      catchError((error) => {
        logger.error(`Error fetching product ${productId}:`, error);
        throw error;
      }),
    );
  }

  /**
   * Create a new product
   */
  createProduct(productData: CreateProductRequest): Observable<ApiResponse<Product>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products`;
    return this.http.post<ApiResponse<Product>>(endpoint, productData).pipe(
      catchError((error) => {
        logger.error('Error creating product:', error);
        throw error;
      }),
    );
  }

  /**
   * Update an existing product
   */
  updateProduct(productId: string, productData: UpdateProductRequest): Observable<ApiResponse<Product>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products/${productId}`;
    return this.http.put<ApiResponse<Product>>(endpoint, productData).pipe(
      catchError((error) => {
        logger.error(`Error updating product ${productId}:`, error);
        throw error;
      }),
    );
  }

  /**
   * Delete a product
   */
  deleteProduct(productId: string): Observable<ApiResponse<void>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products/${productId}`;
    return this.http.delete<ApiResponse<void>>(endpoint).pipe(
      catchError((error) => {
        logger.error(`Error deleting product ${productId}:`, error);
        throw error;
      }),
    );
  }

  /**
   * Search products by query
   */
  searchProducts(query: string, page: number = 0, size: number = 10): Observable<ApiListResponse<Product>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products/search`;
    const params = new HttpParams().set('query', query).set('page', page.toString()).set('size', size.toString());
    return this.http.get<ApiListResponse<Product>>(endpoint, { params }).pipe(
      catchError((error) => {
        logger.error('marketplace.search.error', error);
        throw error;
      }),
    );
  }

  /**
   * Get products by category
   */
  getProductsByCategory(category: string, page: number = 0, size: number = 10): Observable<ApiListResponse<Product>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products/category/${category}`;
    const params = new HttpParams().set('page', page.toString()).set('size', size.toString());
    return this.http.get<ApiListResponse<Product>>(endpoint, { params }).pipe(
      catchError((error) => {
        logger.error('marketplace.byCategory.error', error);
        throw error;
      }),
    );
  }

  /**
   * Get products by location
   */
  getProductsByLocation(location: string, page: number = 0, size: number = 10): Observable<ApiListResponse<Product>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products/location/${location}`;
    const params = new HttpParams().set('page', page.toString()).set('size', size.toString());
    return this.http.get<ApiListResponse<Product>>(endpoint, { params }).pipe(
      catchError((error) => {
        logger.error('marketplace.byLocation.error', error);
        throw error;
      }),
    );
  }

  /**
   * Get products by tags
   */
  getProductsByTags(tags: string[], page: number = 0, size: number = 10): Observable<ApiListResponse<Product>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products/tags`;
    const params = new HttpParams()
      .set('tags', tags.join(','))
      .set('page', page.toString())
      .set('size', size.toString());
    return this.http.get<ApiListResponse<Product>>(endpoint, { params }).pipe(
      catchError((error) => {
        logger.error('marketplace.byTags.error', error);
        throw error;
      }),
    );
  }

  /**
   * Get seller's products
   */
  getSellerProducts(sellerId: string, page: number = 0, size: number = 10): Observable<ApiListResponse<Product>> {
    const endpoint = `${this.API_BASE_URL}/api/market/products/seller/${sellerId}`;
    const params = new HttpParams().set('page', page.toString()).set('size', size.toString());
    return this.http.get<ApiListResponse<Product>>(endpoint, { params }).pipe(
      catchError((error) => {
        logger.error(`Error fetching products for seller ${sellerId}:`, error);
        throw error;
      }),
    );
  }

  // Cart APIs

  /**
   * Get user's cart
   */
  getCart(): Observable<ApiResponse<Cart>> {
    const endpoint = `${this.API_BASE_URL}/api/cart`;
    logger.debug('🛒 Making cart request to:', endpoint);
    return this.http.get<ApiResponse<Cart>>(endpoint).pipe(
      catchError((error) => {
        logger.error('🛒 Error fetching cart:', error);
        if (error.status === 401) {
          logger.warn('🛒 Cart access denied - user not authenticated');
          logger.warn('🛒 This might indicate an authentication issue with the cart endpoint');
        }
        throw error;
      }),
    );
  }

  /**
   * Add item to cart
   */
  addToCart(cartItem: AddToCartRequest): Observable<ApiResponse<Cart>> {
    const endpoint = `${this.API_BASE_URL}/api/cart/items`;
    return this.http.post<ApiResponse<Cart>>(endpoint, cartItem).pipe(
      catchError((error) => {
        logger.error('Error adding item to cart:', error);
        throw error;
      }),
    );
  }

  /**
   * Update cart item quantity
   */
  updateCartItem(productId: string, updateData: UpdateCartItemRequest): Observable<ApiResponse<Cart>> {
    const endpoint = `${this.API_BASE_URL}/api/cart/items/${productId}`;
    return this.http.put<ApiResponse<Cart>>(endpoint, updateData).pipe(
      catchError((error) => {
        logger.error(`Error updating cart item ${productId}:`, error);
        throw error;
      }),
    );
  }

  /**
   * Remove item from cart
   */
  removeCartItem(productId: string): Observable<ApiResponse<Cart>> {
    const endpoint = `${this.API_BASE_URL}/api/cart/items/${productId}`;
    return this.http.delete<ApiResponse<Cart>>(endpoint).pipe(
      catchError((error) => {
        logger.error(`Error removing cart item ${productId}:`, error);
        throw error;
      }),
    );
  }

  /**
   * Clear cart
   */
  clearCart(): Observable<ApiResponse<Cart>> {
    const endpoint = `${this.API_BASE_URL}/api/cart/clear`;
    return this.http.delete<ApiResponse<Cart>>(endpoint).pipe(
      catchError((error) => {
        logger.error('Error clearing cart:', error);
        throw error;
      }),
    );
  }

  /**
   * Get cart item count
   */
  getCartItemCount(): Observable<ApiResponse<number>> {
    const endpoint = `${this.API_BASE_URL}/api/cart/count`;
    logger.debug('🛒 Making cart count request to:', endpoint);
    return this.http.get<ApiResponse<number>>(endpoint).pipe(
      catchError((error) => {
        logger.error('🛒 Error fetching cart item count:', error);
        if (error.status === 401) {
          logger.warn('🛒 Cart count access denied - user not authenticated');
          logger.warn('🛒 This might indicate an authentication issue with the cart count endpoint');
        }
        throw error;
      }),
    );
  }

  /**
   * Checkout cart - create order from cart
   */
  /** Payment methods offered at checkout; wallets appear only when the shop configured a number. */
  getPaymentMethods(): Observable<PaymentMethodOption[]> {
    return this.http
      .get<ApiResponse<PaymentMethodOption[]>>(`${this.API_BASE_URL}/api/public/payment-methods`)
      .pipe(map((response) => response.data ?? []));
  }

  /** Buyer: correct the wallet number or transaction ID of an unpaid wallet order. */
  resubmitPayment(orderId: string, transfer: WalletTransfer): Observable<ApiResponse<Order>> {
    return this.http.put<ApiResponse<Order>>(`${this.API_BASE_URL}/api/market/orders/${orderId}/payment`, transfer);
  }

  /** Admin (or seller for cash on delivery): payment received. */
  confirmPayment(orderId: string): Observable<ApiResponse<Order>> {
    return this.http.post<ApiResponse<Order>>(`${this.API_BASE_URL}/api/market/orders/${orderId}/confirm-payment`, {});
  }

  /** Admin: the wallet transfer could not be found; the buyer sees the note. */
  rejectPayment(orderId: string, note: string): Observable<ApiResponse<Order>> {
    return this.http.post<ApiResponse<Order>>(`${this.API_BASE_URL}/api/market/orders/${orderId}/reject-payment`, {
      note,
    });
  }

  checkout(
    customerInfo: CustomerInfo,
    paymentMethod: PaymentMethodCode = 'CASH_ON_DELIVERY',
    transfer?: WalletTransfer,
  ): Observable<ApiResponse<Order>> {
    const endpoint = `${this.API_BASE_URL}/api/market/orders`;
    const orderRequest = {
      shippingAddress: {
        fullName: customerInfo.fullName,
        addressLine1: customerInfo.addressLine1,
        addressLine2: customerInfo.addressLine2 || '',
        city: customerInfo.city,
        state: customerInfo.state,
        zipCode: customerInfo.postalCode,
        country: customerInfo.country,
        phoneNumber: customerInfo.phone,
      },
      paymentInfo: {
        paymentMethod,
        ...(transfer ? { senderNumber: transfer.senderNumber, transactionId: transfer.transactionId } : {}),
      },
      notes: '',
    };

    return this.http.post<ApiResponse<Order>>(endpoint, orderRequest).pipe(
      catchError((error) => {
        logger.error('Error during checkout:', error);
        throw error;
      }),
    );
  }

  /**
   * Cancel an order
   */
  cancelOrder(orderId: string): Observable<ApiResponse<Order>> {
    const endpoint = `${this.API_BASE_URL}/api/market/orders/${orderId}/cancel`;
    return this.http.post<ApiResponse<Order>>(endpoint, {}).pipe(
      catchError((error) => {
        logger.error(`Error cancelling order ${orderId}:`, error);
        throw error;
      }),
    );
  }

  /**
   * Get order by ID
   */
  getOrderById(orderId: string): Observable<ApiResponse<Order>> {
    const endpoint = `${this.API_BASE_URL}/api/market/orders/${orderId}`;
    return this.http.get<ApiResponse<Order>>(endpoint).pipe(
      catchError((error) => {
        logger.error(`Error fetching order ${orderId}:`, error);
        throw error;
      }),
    );
  }

  /**
   * Get user's orders
   */
  getUserOrders(): Observable<ApiResponse<Order[]>> {
    const endpoint = `${this.API_BASE_URL}/api/market/orders`;
    return this.http.get<ApiResponse<Order[]>>(endpoint).pipe(
      catchError((error) => {
        logger.error('Error fetching user orders:', error);
        throw error;
      }),
    );
  }

  /**
   * Get admin orders with search parameters
   */
  getAdminOrders(params?: any): Observable<ApiListResponse<Order>> {
    const endpoint = `${this.API_BASE_URL}/api/market/orders/admin`;
    return this.http.get<ApiListResponse<Order>>(endpoint, { params }).pipe(
      catchError((error) => {
        logger.error('Error fetching admin orders:', error);
        throw error;
      }),
    );
  }

  /**
   * Get all orders (admin only) - simple version
   */
  getAllOrders(): Observable<ApiResponse<Order[]>> {
    const endpoint = `${this.API_BASE_URL}/api/market/orders/admin`;
    return this.http.get<ApiResponse<Order[]>>(endpoint).pipe(
      catchError((error) => {
        logger.error('Error fetching all orders:', error);
        throw error;
      }),
    );
  }

  /**
   * Confirm cash-on-delivery payment (seller/admin only).
   * The buyer self-pay endpoint was removed with the payment gateway (D4).
   */

  /**
   * Fulfill order
   */
  fulfillOrder(orderId: string): Observable<ApiResponse<Order>> {
    const endpoint = `${this.API_BASE_URL}/api/market/orders/${orderId}/fulfill`;
    return this.http.post<ApiResponse<Order>>(endpoint, {}).pipe(
      catchError((error) => {
        logger.error('Error fulfilling order:', error);
        throw error;
      }),
    );
  }

  /**
   * Admin cancel order
   */
  adminCancelOrder(orderId: string): Observable<ApiResponse<Order>> {
    const endpoint = `${this.API_BASE_URL}/api/market/orders/${orderId}/admin-cancel`;
    return this.http.post<ApiResponse<Order>>(endpoint, {}).pipe(
      catchError((error) => {
        logger.error('Error admin cancelling order:', error);
        throw error;
      }),
    );
  }
}
