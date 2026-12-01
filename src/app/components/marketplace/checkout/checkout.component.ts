import { logger } from '../../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Cart,
  CartResponse,
  CustomerInfo,
  PaymentMethodCode,
  PaymentMethodOption,
} from '../../../models/marketplace.model';
import { MarketplaceService } from '../../../services/marketplace.service';
import { ToastService } from '../../../services/toast.service';
import { AuthService } from '../../../services/auth.service';
import { TRANSACTION_ID, bdMobile as mobile } from '../../../shared/order-payment';
import { LoaderComponent } from '../../../shared/loader.component';

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [LoaderComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './checkout.component.html',
  styleUrls: ['./checkout.component.css'],
})
export class CheckoutComponent implements OnInit {
  private marketplaceService = inject(MarketplaceService);
  private toastService = inject(ToastService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private fb = inject(FormBuilder);

  cart: Cart | null = null;
  methods: PaymentMethodOption[] = [];
  loading = true;
  submitting = false;
  error: string | null = null;
  submitError: string | null = null;
  copied = false;

  readonly checkoutForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required, mobile]],
    addressLine1: ['', [Validators.required, Validators.minLength(5)]],
    addressLine2: [''],
    city: ['', [Validators.required, Validators.minLength(2)]],
    state: ['', [Validators.required, Validators.minLength(2)]],
    postalCode: ['', [Validators.required, Validators.pattern(/^\d{4}$/)]],
    paymentMethod: ['CASH_ON_DELIVERY' as PaymentMethodCode, Validators.required],
    senderNumber: [''],
    transactionId: [''],
  });

  ngOnInit(): void {
    this.checkoutForm.controls.paymentMethod.valueChanges.subscribe(() => this.updateWalletValidators());
    this.loadCart();
    this.marketplaceService.getPaymentMethods().subscribe({
      next: (methods) => {
        this.methods = methods;
        if (methods.length && !methods.some((m) => m.method === this.checkoutForm.controls.paymentMethod.value)) {
          this.checkoutForm.controls.paymentMethod.setValue(methods[0].method);
        }
        this.updateWalletValidators();
      },
      error: () => {
        // Cash on delivery is always the safe fallback
        this.methods = [
          { method: 'CASH_ON_DELIVERY', label: 'Cash on delivery', accountNumber: null, accountType: null },
        ];
      },
    });
  }

  get selected(): PaymentMethodOption | undefined {
    return this.methods.find((m) => m.method === this.checkoutForm.controls.paymentMethod.value);
  }

  get isWallet(): boolean {
    return !!this.selected?.accountNumber;
  }

  /** The wallet menu item to use: personal accounts take "Send Money", merchant accounts "Payment". */
  get walletAction(): string {
    return this.selected?.accountType === 'MERCHANT' ? 'Payment' : 'Send Money';
  }

  shows(name: keyof typeof this.checkoutForm.controls): boolean {
    const control = this.checkoutForm.controls[name];
    return control.invalid && (control.dirty || control.touched);
  }

  loadCart(): void {
    if (!this.authService.isAuthenticated()) {
      this.router.navigate(['/signin'], { queryParams: { returnUrl: '/marketplace/checkout' } });
      return;
    }

    this.loading = true;
    this.error = null;

    this.marketplaceService.getCart().subscribe({
      next: (response: CartResponse) => {
        this.cart = response.data || null;
        this.loading = false;
        if (this.cart && !this.cart.items.length) {
          this.toastService.info('Your cart is empty', '');
          this.router.navigate(['/marketplace/cart']);
        }
      },
      error: (err: unknown) => {
        logger.error('Error loading cart:', err);
        this.error = 'Your cart could not be loaded.';
        this.loading = false;
      },
    });
  }

  async copyNumber(): Promise<void> {
    const number = this.selected?.accountNumber;
    if (!number) {
      return;
    }
    try {
      await navigator.clipboard.writeText(number);
      this.copied = true;
      setTimeout(() => (this.copied = false), 2000);
    } catch {
      // Clipboard can be blocked; the number is visible to copy by hand
    }
  }

  onSubmit(): void {
    if (!this.cart || !this.cart.items.length) {
      this.router.navigate(['/marketplace/cart']);
      return;
    }
    if (this.checkoutForm.invalid) {
      this.checkoutForm.markAllAsTouched();
      return;
    }

    this.submitting = true;
    this.submitError = null;

    const form = this.checkoutForm.getRawValue();
    const customerInfo: CustomerInfo = {
      fullName: form.fullName.trim(),
      phone: form.phone.replace(/[\s-]/g, ''),
      addressLine1: form.addressLine1.trim(),
      addressLine2: form.addressLine2.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      postalCode: form.postalCode.trim(),
      country: 'Bangladesh',
    };
    const transfer = this.isWallet
      ? { senderNumber: form.senderNumber.replace(/[\s-]/g, ''), transactionId: form.transactionId.trim() }
      : undefined;

    this.marketplaceService.checkout(customerInfo, form.paymentMethod, transfer).subscribe({
      next: (response) => {
        this.submitting = false;
        this.toastService.success(this.isWallet ? 'Order placed, payment awaiting check' : 'Order placed', '');
        const orderId = response?.data?.id;
        this.router.navigate(orderId ? ['/marketplace/orders', orderId] : ['/marketplace/orders']);
      },
      error: (err: HttpErrorResponse) => {
        logger.error('Error during checkout:', err?.status);
        this.submitting = false;
        // 400s carry a message meant for the buyer (bad number, reused transaction ID, ...)
        const message = err?.status === 400 ? err.error?.message : null;
        this.submitError = message || 'The order could not be placed. Please try again.';
      },
    });
  }

  formatPrice(price: number): string {
    return new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT', maximumFractionDigits: 0 }).format(
      price,
    );
  }

  private updateWalletValidators(): void {
    const { senderNumber, transactionId } = this.checkoutForm.controls;
    if (this.isWallet) {
      senderNumber.setValidators([Validators.required, mobile]);
      transactionId.setValidators([Validators.required, Validators.pattern(TRANSACTION_ID)]);
    } else {
      senderNumber.clearValidators();
      transactionId.clearValidators();
    }
    senderNumber.updateValueAndValidity({ emitEvent: false });
    transactionId.updateValueAndValidity({ emitEvent: false });
  }
}
