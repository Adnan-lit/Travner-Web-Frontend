import { AbstractControl, ValidationErrors } from '@angular/forms';
import { Order } from '../models/marketplace.model';

/** 11-digit Bangladeshi mobile number, optionally written with +880, spaces or dashes. */
export const BD_MOBILE = /^(?:\+?880|0)1[3-9]\d{8}$/;
/** Wallet transaction IDs are short alphanumeric codes, e.g. bKash "8N7A6D5Q4W". */
export const TRANSACTION_ID = /^[A-Za-z0-9]{6,20}$/;

/** Form validator for BD_MOBILE that ignores spaces and dashes; empty values are left to `required`. */
export function bdMobile(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '').replace(/[\s-]/g, '');
  return !value || BD_MOBILE.test(value) ? null : { mobile: true };
}

const METHOD_LABELS: Record<string, string> = {
  CASH_ON_DELIVERY: 'Cash on delivery',
  BKASH: 'bKash',
  ROCKET: 'Rocket',
  NAGAD: 'Nagad',
};

export type PaymentTone = 'positive' | 'warning' | 'negative' | 'neutral';

export interface PaymentState {
  method: string;
  /** Short status for a badge */
  label: string;
  /** One sentence telling the reader what happens next */
  detail: string;
  tone: PaymentTone;
  isWallet: boolean;
  /** Buyer may correct the wallet number or transaction ID */
  canResubmit: boolean;
  /** Admin may confirm or reject the wallet transfer */
  awaitingCheck: boolean;
}

export function paymentMethodLabel(method: string | undefined): string {
  return METHOD_LABELS[method ?? ''] ?? method ?? 'Unknown';
}

/** How an order's payment stands, in words for buyers and admins. */
export function paymentState(order: Order): PaymentState {
  const info = order.paymentInfo;
  const method = paymentMethodLabel(info?.paymentMethod);
  const isWallet = !!info?.paymentMethod && info.paymentMethod !== 'CASH_ON_DELIVERY';
  const open = order.status === 'PENDING';
  const base = { method, isWallet, canResubmit: false, awaitingCheck: false };

  if (order.status === 'CANCELLED') {
    return { ...base, label: 'Cancelled', detail: 'This order was cancelled', tone: 'neutral' };
  }
  switch (info?.paymentStatus) {
    case 'COMPLETED':
      return { ...base, label: 'Paid', detail: `${method} payment received`, tone: 'positive' };
    case 'REFUNDED':
      return { ...base, label: 'Refunded', detail: 'The payment was refunded', tone: 'neutral' };
    case 'FAILED':
      return {
        ...base,
        label: 'Not received',
        detail: info.reviewNote || `We could not find this ${method} payment`,
        tone: 'negative',
        canResubmit: isWallet && open,
      };
    default:
      return isWallet
        ? {
            ...base,
            label: 'Checking payment',
            detail: `We are checking your ${method} transfer, usually within a few hours`,
            tone: 'warning',
            canResubmit: open,
            awaitingCheck: open,
          }
        : { ...base, label: 'Pay on delivery', detail: 'Pay the courier in cash when it arrives', tone: 'neutral' };
  }
}
