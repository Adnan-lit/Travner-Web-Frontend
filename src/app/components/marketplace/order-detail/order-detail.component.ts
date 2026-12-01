import { logger } from '../../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Order } from '../../../models/marketplace.model';
import { ApiResponse } from '../../../models/api-response.model';
import { MarketplaceService } from '../../../services/marketplace.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { PaymentState, TRANSACTION_ID, bdMobile, paymentState } from '../../../shared/order-payment';
import { LoaderComponent } from '../../../shared/loader.component';

const STATUS_TEXT: Record<string, string> = {
  PENDING: 'Placed',
  CONFIRMED: 'Confirmed',
  PAID: 'Paid',
  PROCESSING: 'Preparing',
  FULFILLED: 'Ready to ship',
  SHIPPED: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};

@Component({
  selector: 'app-order-detail',
  standalone: true,
  imports: [LoaderComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './order-detail.component.html',
  styleUrls: ['./order-detail.component.css'],
})
export class OrderDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private marketplaceService = inject(MarketplaceService);
  private toastService = inject(ToastService);
  private authService = inject(AuthService);

  order: Order | null = null;
  payment: PaymentState | null = null;
  loading = true;
  error: string | null = null;
  editingPayment = false;
  savingPayment = false;
  paymentError: string | null = null;

  readonly paymentForm = new FormGroup({
    senderNumber: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, bdMobile],
    }),
    transactionId: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(TRANSACTION_ID)],
    }),
  });

  ngOnInit(): void {
    if (!this.authService.isAuthenticated()) {
      this.router.navigate(['/signin'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    const orderId = this.route.snapshot.paramMap.get('id');
    if (orderId) {
      this.loadOrder(orderId);
    } else {
      this.error = 'Order not found';
      this.loading = false;
    }
  }

  get canCancel(): boolean {
    return (
      (this.order?.status === 'PENDING' || this.order?.status === 'CONFIRMED') &&
      this.order.paymentInfo?.paymentStatus !== 'COMPLETED'
    );
  }

  loadOrder(id: string): void {
    this.loading = true;
    this.error = null;
    this.marketplaceService.getOrderById(id).subscribe({
      next: (response: ApiResponse<Order>) => {
        this.setOrder(response.data ?? null);
        this.loading = false;
      },
      error: (err: unknown) => {
        logger.error('Error loading order:', err);
        this.error = 'This order could not be loaded.';
        this.loading = false;
      },
    });
  }

  retry(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.loadOrder(id);
    }
  }

  editPayment(): void {
    this.paymentForm.reset({
      senderNumber: this.order?.paymentInfo?.senderNumber ?? '',
      transactionId: this.order?.paymentInfo?.transactionId ?? '',
    });
    this.paymentError = null;
    this.editingPayment = true;
  }

  savePayment(): void {
    if (!this.order || this.paymentForm.invalid) {
      this.paymentForm.markAllAsTouched();
      return;
    }
    const value = this.paymentForm.getRawValue();
    this.savingPayment = true;
    this.paymentError = null;
    this.marketplaceService
      .resubmitPayment(this.order.id, {
        senderNumber: value.senderNumber.replace(/[\s-]/g, ''),
        transactionId: value.transactionId.trim(),
      })
      .subscribe({
        next: (response) => {
          this.setOrder(response.data ?? this.order);
          this.savingPayment = false;
          this.editingPayment = false;
          this.toastService.success('Payment details sent for checking', '');
        },
        error: (err: HttpErrorResponse) => {
          this.savingPayment = false;
          this.paymentError =
            (err?.status === 400 && err.error?.message) || 'The details could not be saved. Please try again.';
        },
      });
  }

  cancelOrder(): void {
    if (!this.order || !this.canCancel) {
      return;
    }
    if (!confirm('Cancel this order?')) {
      return;
    }
    this.marketplaceService.cancelOrder(this.order.id).subscribe({
      next: (response: ApiResponse<Order>) => {
        this.setOrder(response.data ?? null);
        this.toastService.success('Order cancelled', '');
      },
      error: (err: unknown) => {
        logger.error('Error cancelling order:', err);
        this.toastService.error('The order could not be cancelled', '');
      },
    });
  }

  statusText(status: string): string {
    return STATUS_TEXT[status] ?? status;
  }

  formatPrice(price: number | undefined): string {
    return new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT', maximumFractionDigits: 0 }).format(
      price ?? 0,
    );
  }

  formatDate(value: string | undefined): string {
    if (!value) {
      return '';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleString(undefined, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });
  }

  shows(name: 'senderNumber' | 'transactionId'): boolean {
    const control = this.paymentForm.controls[name];
    return control.invalid && (control.dirty || control.touched);
  }

  private setOrder(order: Order | null): void {
    this.order = order;
    this.payment = order ? paymentState(order) : null;
  }
}
