import {
  dismissableNeedsYouItems,
  isNeedsYouBlocking,
  isNeedsYouDismissable,
  isNeedsYouInList,
  partitionNeedsYou,
} from './needsYou';

describe('needsYou policy', () => {
  it('marks blocking setup and payment kinds', () => {
    for (const kind of [
      'setup_payouts',
      'id_verification',
      'rental_payment_due',
      'rentals_payment_due',
      'orders_pending_payment',
      'cash_reconciliation',
      'order_alerts',
    ]) {
      expect(isNeedsYouBlocking(kind)).toBe(true);
      expect(isNeedsYouInList(kind)).toBe(true);
      expect(isNeedsYouDismissable(kind)).toBe(false);
    }
  });

  it('removes status-only kinds from the list', () => {
    for (const kind of [
      'active_delivery',
      'active_orders',
      'open_deliveries',
      'orders_awaiting_confirmation',
      'orders_pending',
    ]) {
      expect(isNeedsYouInList(kind)).toBe(false);
      expect(isNeedsYouDismissable(kind)).toBe(false);
    }
  });

  it('keeps dismissable obligations in the list', () => {
    expect(isNeedsYouDismissable('item_rejected')).toBe(true);
    expect(isNeedsYouDismissable('payment_plan_pending')).toBe(true);
    expect(isNeedsYouDismissable('rental_pin_ready')).toBe(true);
  });
});

describe('partitionNeedsYou', () => {
  it('drops status-only rows and sorts blocking before dismissable', () => {
    const items = [
      { kind: 'active_delivery', priority: 'high' as const, count: 2 },
      { kind: 'item_rejected', priority: 'normal' as const, count: 1 },
      { kind: 'setup_payouts', priority: 'critical' as const, count: 1 },
      { kind: 'orders_pending', priority: 'high' as const, count: 3 },
      { kind: 'failed_deliveries', priority: 'critical' as const, count: 1 },
    ];
    expect(partitionNeedsYou(items).map((i) => i.kind)).toEqual([
      'setup_payouts',
      'failed_deliveries',
      'item_rejected',
    ]);
  });

  it('keeps one row per kind', () => {
    const items = [
      { kind: 'item_rejected', priority: 'high' as const, count: 1 },
      { kind: 'item_rejected', priority: 'critical' as const, count: 2 },
    ];
    expect(partitionNeedsYou(items)).toHaveLength(1);
    expect(partitionNeedsYou(items)[0].count).toBe(1);
  });
});

describe('dismissableNeedsYouItems', () => {
  it('never returns blocking kinds', () => {
    const items = [
      { kind: 'setup_payouts', count: 1 },
      { kind: 'id_verification', count: 1 },
      { kind: 'rental_payment_due', count: 2 },
      { kind: 'item_rejected', count: 1 },
      { kind: 'active_orders', count: 3 },
    ];
    expect(dismissableNeedsYouItems(items).map((i) => i.kind)).toEqual([
      'item_rejected',
    ]);
  });
});
