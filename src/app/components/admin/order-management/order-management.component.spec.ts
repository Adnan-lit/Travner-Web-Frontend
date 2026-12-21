import { of } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OrderManagementComponent } from './order-management.component';
import { MarketplaceService } from '../../../services/marketplace.service';
import { AuthService } from '../../../services/auth.service';
import { Order } from '../../../models/marketplace.model';

describe('OrderManagementComponent (P2-05 order lifecycle)', () => {
  let confirmPayment: jasmine.Spy;
  let fulfillOrder: jasmine.Spy;
  let adminCancelOrder: jasmine.Spy;
  let component: OrderManagementComponent;

  beforeEach(async () => {
    confirmPayment = jasmine.createSpy('confirmPayment').and.returnValue(of({ success: true }));
    fulfillOrder = jasmine.createSpy('fulfillOrder').and.returnValue(of({ success: true }));
    adminCancelOrder = jasmine.createSpy('adminCancelOrder').and.returnValue(of({ success: true }));

    const marketplace = { confirmPayment, fulfillOrder, adminCancelOrder } as unknown as MarketplaceService;
    const auth = { currentUser$: of(null) } as unknown as AuthService;

    await TestBed.configureTestingModule({
      imports: [OrderManagementComponent],
      providers: [
        provideRouter([]),
        { provide: MarketplaceService, useValue: marketplace },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();

    component = TestBed.createComponent(OrderManagementComponent).componentInstance;
    spyOn(component, 'loadOrders');
    spyOn(component, 'loadOrderStats');
  });

  function orderWith(status: Order['status']): Order {
    return { id: 'ord1', status } as Order;
  }

  it('offers only transitions supported by the backend state machine', () => {
    expect(component.getStatusOptions('PENDING')).toEqual(['PAID', 'CANCELLED']);
    expect(component.getStatusOptions('CONFIRMED')).toEqual(['PAID', 'CANCELLED']);
    expect(component.getStatusOptions('PAID')).toEqual(['FULFILLED', 'CANCELLED']);
    expect(component.getStatusOptions('FULFILLED')).toEqual([]);
    expect(component.getStatusOptions('CANCELLED')).toEqual([]);
  });

  it('routes PAID updates to cash confirmation and never to self-pay', () => {
    component.selectedOrder = orderWith('PENDING');
    component.newStatus = 'PAID';

    component.confirmStatusUpdate();

    expect(confirmPayment).toHaveBeenCalledWith('ord1');
    expect(fulfillOrder).not.toHaveBeenCalled();
  });

  it('routes FULFILLED and CANCELLED updates to their authorized endpoints', () => {
    component.selectedOrder = orderWith('PAID');
    component.newStatus = 'FULFILLED';
    component.confirmStatusUpdate();

    component.selectedOrder = orderWith('PENDING');
    component.newStatus = 'CANCELLED';
    component.confirmStatusUpdate();

    expect(fulfillOrder).toHaveBeenCalledWith('ord1');
    expect(adminCancelOrder).toHaveBeenCalledWith('ord1');
    expect(confirmPayment).not.toHaveBeenCalled();
  });

  it('reads the backend paymentStatus field when filtering', () => {
    component.orders = [orderWith('PAID'), orderWith('PENDING')];
    component.orders[0].paymentInfo = { paymentStatus: 'COMPLETED' };
    component.orders[1].paymentInfo = { paymentStatus: 'PENDING' };
    component.filters.paymentStatus = 'COMPLETED';

    component.applyFilters();

    expect(component.orders.length).toBe(1);
    expect(component.orders[0].status).toBe('PAID');
  });

  it('keeps orders placed on the chosen days, first and last included', () => {
    const placedAt = '2026-12-14T20:30:00'; // the server's time, which is UTC
    const placed = new Date(`${placedAt}Z`);
    const localDay = [placed.getFullYear(), placed.getMonth() + 1, placed.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-');
    component.orders = [{ ...orderWith('PAID'), orderedAt: placedAt } as Order];
    component.filters.dateFrom = localDay;
    component.filters.dateTo = localDay;

    component.applyFilters();

    expect(component.orders.map((order) => order.id)).toEqual(['ord1']);
  });

  it('drops orders placed the day before or after the chosen days', () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
    component.orders = [
      { ...orderWith('PAID'), id: 'before', orderedAt: at(9, 23) } as Order,
      { ...orderWith('PAID'), id: 'inside', orderedAt: at(10, 1) } as Order,
      { ...orderWith('PAID'), id: 'after', orderedAt: at(12, 0) } as Order,
    ];
    component.filters.dateFrom = '2026-12-10';
    component.filters.dateTo = '2026-12-11';

    component.applyFilters();

    expect(component.orders.map((order) => order.id)).toEqual(['inside']);
  });
});
