// Marketplace models based on Travner API documentation

import { ApiResponse, ApiPaginationInfo } from './api-response.model';

// Product models
export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  stockQuantity: number;
  location: string;
  tags: string[];
  images: string[];
  sellerId: string;
  sellerUsername: string;
  isAvailable: boolean;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProductRequest {
  name: string;
  description: string;
  price: number;
  category: string;
  stockQuantity: number;
  location: string;
  tags: string[];
  images: string[];
}

export interface UpdateProductRequest {
  name?: string;
  description?: string;
  price?: number;
  stockQuantity?: number;
  isAvailable?: boolean;
}

// Cart models
/** Mirrors the backend CartDTO.CartItemDTO; a cart line is identified by its productId */
export interface CartItem {
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  sellerId: string;
  sellerName?: string;
  productImage?: string;
  addedAt?: string;
}

export interface Cart {
  id: string;
  userId: string;
  items: CartItem[];
  totalAmount: number;
  totalItems: number;
  createdAt: string;
  updatedAt: string;
}

export interface AddToCartRequest {
  productId: string;
  quantity: number;
}

export interface UpdateCartItemRequest {
  productId: string;
  quantity: number;
}

// Order models (based on checkout response)
/** Mirrors the backend OrderDTO.OrderItemDTO */
export interface OrderItem {
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  sellerId: string;
  sellerName?: string;
  productImage?: string;
}

export interface CustomerInfo {
  fullName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  email?: string;
  phone: string;
}

export type OrderStatus =
  'PENDING' | 'CONFIRMED' | 'PAID' | 'PROCESSING' | 'FULFILLED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'REFUNDED';

/** Mirrors the backend OrderDTO.ShippingAddressDTO */
export interface ShippingAddress {
  fullName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  phoneNumber: string;
}

/** Mirrors the backend OrderDTO */
export interface Order {
  id: string;
  version?: number; // optimistic lock for status transitions
  orderNumber: string;
  userId: string;
  userEmail?: string;
  items: OrderItem[];
  totalAmount: number;
  totalItems: number;
  status: OrderStatus;
  shippingAddress?: ShippingAddress;
  paymentInfo?: {
    paymentStatus: 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';
    paymentMethod?: PaymentMethodCode | string;
    paidAt?: string;
    /** Wallet orders: the shop number paid to, the buyer's number and the transaction ID */
    accountNumber?: string;
    senderNumber?: string;
    transactionId?: string;
    reviewedAt?: string;
    /** Why an admin could not verify the transfer */
    reviewNote?: string;
  };
  orderedAt: string;
  updatedAt?: string;
  paidAt?: string;
  cancelledAt?: string;
  notes?: string;
}

// Search and pagination
export interface ProductSearchParams {
  page?: number;
  size?: number;
  sortBy?: string;
  direction?: 'asc' | 'desc';
  query?: string;
  category?: string;
  location?: string;
  tags?: string;
  status?: string;
}

// API Response types
export type ProductListResponse = ApiResponse<Product[]> & {
  pagination?: ApiPaginationInfo;
};

export type CartResponse = ApiResponse<Cart>;

// Admin marketplace interfaces

export type PaymentMethodCode = 'CASH_ON_DELIVERY' | 'BKASH' | 'ROCKET' | 'NAGAD';

/** GET /api/public/payment-methods */
export interface PaymentMethodOption {
  method: PaymentMethodCode;
  label: string;
  /** Shop's receiving number; null for cash on delivery */
  accountNumber: string | null;
  /** PERSONAL = "Send Money", MERCHANT = "Payment" */
  accountType: 'PERSONAL' | 'MERCHANT' | null;
}

/** Details the buyer enters after sending money from a mobile wallet */
export interface WalletTransfer {
  senderNumber: string;
  transactionId: string;
}
