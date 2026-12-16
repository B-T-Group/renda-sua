import { describe, expect, it } from 'vitest';
import { arrivedErrorCopy, arrivedTimeLabel, canSignalArrival, hasArrived } from './orderArrived';

const base = { eat_in: true, current_status: 'preparing' };

describe('canSignalArrival', () => {
  it.each(['confirmed', 'preparing', 'ready_for_pickup'])('is offered while %s', (status) => {
    expect(canSignalArrival({ ...base, current_status: status })).toBe(true);
  });

  it.each(['pending', 'pending_payment', 'complete', 'cancelled', 'failed', 'refunded', 'out_for_delivery'])(
    'is not offered while %s',
    (status) => {
      expect(canSignalArrival({ ...base, current_status: status })).toBe(false);
    }
  );

  it('needs an eat-in order the kitchen has a table for', () => {
    expect(canSignalArrival({ ...base, eat_in: false })).toBe(false);
    expect(canSignalArrival({ current_status: 'preparing' })).toBe(false);
    expect(canSignalArrival({ ...base, eat_in_unavailable: true })).toBe(false);
    expect(canSignalArrival(null)).toBe(false);
  });

  it('is not offered again once the customer has checked in', () => {
    expect(canSignalArrival({ ...base, client_arrived_at: '2026-12-09T17:52:00Z' })).toBe(false);
  });
});

describe('hasArrived', () => {
  it('shows the checked-in state only on an open eat-in order', () => {
    const at = '2026-12-09T17:52:00Z';
    expect(hasArrived({ ...base, client_arrived_at: at })).toBe(true);
    expect(hasArrived({ ...base })).toBe(false);
    expect(hasArrived({ ...base, client_arrived_at: null })).toBe(false);
    expect(hasArrived({ ...base, current_status: 'complete', client_arrived_at: at })).toBe(false);
    expect(hasArrived({ ...base, current_status: 'cancelled', client_arrived_at: at })).toBe(false);
    expect(hasArrived({ ...base, eat_in: false, client_arrived_at: at })).toBe(false);
    expect(hasArrived({ ...base, eat_in_unavailable: true, client_arrived_at: at })).toBe(false);
  });
});

describe('arrivedTimeLabel', () => {
  it('formats the local clock time in EN and FR, and ignores bad input', () => {
    const iso = new Date(2026, 11, 9, 12, 52).toISOString();
    expect(arrivedTimeLabel(iso, 'en-US')).toBe('12:52\u00A0PM');
    expect(arrivedTimeLabel(iso, 'fr-FR')).toBe('12\u00A0h\u00A052');
    expect(arrivedTimeLabel(null, 'en-US')).toBeNull();
    expect(arrivedTimeLabel('nope', 'en-US')).toBeNull();
  });
});

describe('arrivedErrorCopy', () => {
  it('has friendly copy for each backend code', () => {
    expect(arrivedErrorCopy('ARRIVED_ORDER_NOT_ACTIVE').key).toBe('orders.arrived.errors.closed');
    expect(arrivedErrorCopy('ARRIVED_EAT_IN_UNAVAILABLE').key).toBe('orders.arrived.errors.noTable');
    expect(arrivedErrorCopy('ARRIVED_NOT_EAT_IN').key).toBe('orders.arrived.errors.notEatIn');
  });

  it('falls back to a generic retry message for anything else', () => {
    expect(arrivedErrorCopy(undefined).key).toBe('orders.arrived.errors.generic');
    expect(arrivedErrorCopy('SOMETHING_NEW').key).toBe('orders.arrived.errors.generic');
  });
});
