import { FormControl } from '@angular/forms';
import { Order } from '../models/marketplace.model';
import { bdMobile, paymentState } from './order-payment';

function order(partial: Partial<Order>): Order {
  return {
    id: 'o1',
    orderNumber: 'ORD-1',
    userId: 'buyer',
    items: [],
    totalAmount: 1200,
    totalItems: 1,
    status: 'PENDING',
    orderedAt: '2026-12-01T10:00:00',
    ...partial,
  };
}

describe('paymentState', () => {
  it('treats an unpaid cash order as pay on delivery', () => {
    const state = paymentState(order({ paymentInfo: { paymentMethod: 'CASH_ON_DELIVERY', paymentStatus: 'PENDING' } }));

    expect(state.label).toBe('Pay on delivery');
    expect(state.isWallet).toBeFalse();
    expect(state.awaitingCheck).toBeFalse();
  });

  it('marks a pending bKash transfer as awaiting an admin check that the buyer can still correct', () => {
    const state = paymentState(order({ paymentInfo: { paymentMethod: 'BKASH', paymentStatus: 'PENDING' } }));

    expect(state.method).toBe('bKash');
    expect(state.label).toBe('Checking payment');
    expect(state.awaitingCheck).toBeTrue();
    expect(state.canResubmit).toBeTrue();
  });

  it("shows the admin's note when a transfer was not found", () => {
    const state = paymentState(
      order({ paymentInfo: { paymentMethod: 'NAGAD', paymentStatus: 'FAILED', reviewNote: 'Amount was short' } }),
    );

    expect(state.tone).toBe('negative');
    expect(state.detail).toBe('Amount was short');
    expect(state.canResubmit).toBeTrue();
    expect(state.awaitingCheck).toBeFalse();
  });

  it('stops offering changes once the order is paid or cancelled', () => {
    const paid = paymentState(
      order({ status: 'PAID', paymentInfo: { paymentMethod: 'ROCKET', paymentStatus: 'COMPLETED' } }),
    );
    const cancelled = paymentState(
      order({ status: 'CANCELLED', paymentInfo: { paymentMethod: 'BKASH', paymentStatus: 'PENDING' } }),
    );

    expect(paid.label).toBe('Paid');
    expect(paid.canResubmit).toBeFalse();
    expect(cancelled.label).toBe('Cancelled');
    expect(cancelled.awaitingCheck).toBeFalse();
  });
});

describe('bdMobile', () => {
  it('accepts local and +880 numbers with spaces or dashes and rejects others', () => {
    expect(bdMobile(new FormControl('01712-345678'))).toBeNull();
    expect(bdMobile(new FormControl('+880 1712 345678'))).toBeNull();
    expect(bdMobile(new FormControl('01212345678'))).toEqual({ mobile: true });
    expect(bdMobile(new FormControl(''))).toBeNull();
  });
});
