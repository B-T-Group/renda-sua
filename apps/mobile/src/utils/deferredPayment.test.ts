import { describe, expect, it } from 'vitest';
import {
  deferredPaymentDeadline,
  deferredPaymentPhone,
  deferredRetryError,
  isAwaitingDeferredPayment,
  type DeferredPaymentOrder,
} from './deferredPayment';

const assigned: DeferredPaymentOrder = {
  id: 'o1',
  current_status: 'assigned_to_agent',
  payment_status: 'pending',
  pay_after_agent_assigned: true,
  assigned_agent_id: 'a1',
  payment_requested_at: '2027-01-01T17:00:00Z',
};

describe('deferred payment eligibility', () => {
  it('is available after an agent accepts and payment is requested', () => {
    expect(isAwaitingDeferredPayment(assigned)).toBe(true);
    expect(
      isAwaitingDeferredPayment({ ...assigned, payment_status: 'failed' })
    ).toBe(true);
  });

  it.each([
    { current_status: 'pending' },
    { current_status: 'confirmed' },
    { current_status: 'ready_for_pickup' },
    { current_status: 'cancelled' },
    { current_status: 'picked_up' },
    { assigned_agent_id: null },
    { payment_requested_at: null },
    { payment_status: 'paid' },
    { payment_status: 'authorized' },
    { payment_status: 'refunded' },
    { payment_source: 'credit_card' },
    { pay_after_agent_assigned: false },
  ])('is unavailable for %o', (patch) => {
    expect(isAwaitingDeferredPayment({ ...assigned, ...patch })).toBe(false);
  });

  it('is available for restaurant orders only after merchant confirmation', () => {
    const restaurant: DeferredPaymentOrder = {
      id: 'o2',
      current_status: 'pending',
      payment_status: 'pending',
      pay_after_merchant_confirm: true,
      order_status_history: [
        { status: 'confirmed', created_at: '2027-01-01T17:00:00Z' },
      ],
    };
    expect(isAwaitingDeferredPayment(restaurant)).toBe(false);
    expect(
      isAwaitingDeferredPayment({ ...restaurant, current_status: 'confirmed' })
    ).toBe(true);
    expect(
      isAwaitingDeferredPayment({
        ...restaurant,
        current_status: 'confirmed',
        payment_status: 'paid',
      })
    ).toBe(false);
    expect(deferredPaymentDeadline(restaurant, null)?.toISOString()).toBe(
      '2027-01-01T20:00:00.000Z'
    );
  });

  it('prefers the number saved on the order over the profile number', () => {
    const client = { user: { phone_number: '+237670000000' } };
    expect(
      deferredPaymentPhone({
        ...assigned,
        client,
        client_payment_phone: '+237650000099',
      })
    ).toBe('+237650000099');
    expect(
      deferredPaymentPhone({ ...assigned, client, client_payment_phone: null })
    ).toBe('');
    expect(deferredPaymentPhone({ ...assigned, client })).toBe('+237670000000');
  });

  it('maps retry failures to the matching client recovery action', () => {
    expect(deferredRetryError({ code: 'PAYMENT_WINDOW_EXPIRED' })).toEqual({
      key: 'expired',
      refresh: true,
    });
    expect(deferredRetryError({ error: 'RETRY_RATE_LIMITED' })).toEqual({
      key: 'rateLimited',
      refresh: false,
    });
    expect(deferredRetryError({ code: 'INVALID_MOMO_PHONE' })).toEqual({
      key: 'invalidPhone',
      refresh: false,
    });
  });
});
