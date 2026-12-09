import {
  assertCanSignalArrival,
  ORDER_ARRIVED_ACTIVE_STATUSES,
} from './order-arrived.util';

const code = (fn: () => void): string | undefined => {
  try {
    fn();
  } catch (e: any) {
    return e?.getResponse?.()?.error;
  }
  return undefined;
};

describe('assertCanSignalArrival', () => {
  it('allows an eat-in order that is confirmed, preparing or ready', () => {
    for (const status of ['confirmed', 'preparing', 'ready_for_pickup']) {
      expect(() =>
        assertCanSignalArrival({ eat_in: true, current_status: status })
      ).not.toThrow();
    }
    expect([...ORDER_ARRIVED_ACTIVE_STATUSES]).toEqual([
      'confirmed',
      'preparing',
      'ready_for_pickup',
    ]);
  });

  it('refuses an order that is not eat-in', () => {
    expect(
      code(() => assertCanSignalArrival({ eat_in: false, current_status: 'confirmed' }))
    ).toBe('ARRIVED_NOT_EAT_IN');
    expect(
      code(() => assertCanSignalArrival({ eat_in: null, current_status: 'confirmed' }))
    ).toBe('ARRIVED_NOT_EAT_IN');
  });

  it('refuses when the kitchen said there is no table', () => {
    expect(
      code(() =>
        assertCanSignalArrival({
          eat_in: true,
          eat_in_unavailable: true,
          current_status: 'confirmed',
        })
      )
    ).toBe('ARRIVED_EAT_IN_UNAVAILABLE');
  });

  it('refuses before confirm and after the order is over', () => {
    for (const status of [
      'pending_payment',
      'pending',
      'complete',
      'delivered',
      'cancelled',
      'failed',
      'refunded',
      'assigned_to_agent',
    ]) {
      expect(
        code(() => assertCanSignalArrival({ eat_in: true, current_status: status }))
      ).toBe('ARRIVED_ORDER_NOT_ACTIVE');
    }
  });
});
