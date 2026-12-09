import { friendlyStatus, moneySummary } from './helpers';
import type { OrderLike } from './types';

function order(overrides: Partial<OrderLike> = {}): OrderLike {
  return {
    id: 'o1',
    order_number: 'RS-1',
    current_status: 'confirmed',
    currency: 'XAF',
    total_amount: 10000,
    subtotal: 8500,
    tax_amount: 0,
    ...overrides,
  };
}

describe('moneySummary deposit remainder', () => {
  it('prefers server amount_due when present', () => {
    const summary = moneySummary(
      order({
        deposit_amount: 1500,
        deposit_status: 'paid',
        amount_due: 8000,
      })
    );
    expect(summary.amountDue).toBe(8000);
    expect(summary.depositAmount).toBe(1500);
  });

  it('computes remainder from total minus paid deposit', () => {
    const summary = moneySummary(
      order({ deposit_amount: 1500, deposit_status: 'paid' })
    );
    expect(summary.amountDue).toBe(8500);
  });

  it('does not invent amountDue before the deposit is paid', () => {
    const summary = moneySummary(
      order({ deposit_amount: 1500, deposit_status: 'pending' })
    );
    expect(summary.amountDue).toBeNull();
    expect(summary.depositAmount).toBe(1500);
  });
});

describe('friendlyStatus eat-in', () => {
  const ctx = { t: (_k: string, d?: unknown) => String(d) } as never;

  it('says "Ready to serve" for a ready eat-in order, not "Ready for pickup"', () => {
    const o = order({
      current_status: 'ready_for_pickup',
      fulfillment_method: 'pickup',
      eat_in: true,
    });
    expect(friendlyStatus(o, 'business', ctx)).toBe('Ready to serve');
    expect(friendlyStatus(o, 'client', ctx)).toBe('Ready to serve');
  });

  it('keeps the normal label when eat-in was unavailable', () => {
    const o = order({
      current_status: 'ready_for_pickup',
      fulfillment_method: 'pickup',
      eat_in: true,
      eat_in_unavailable: true,
    });
    expect(friendlyStatus(o, 'business', ctx)).not.toBe('Ready to serve');
  });
});
