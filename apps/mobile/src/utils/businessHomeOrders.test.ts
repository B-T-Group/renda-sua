import { describe, expect, it } from 'vitest';
import {
  HOME_IN_PROGRESS_LIMIT,
  HOME_NEEDS_YOU_LIMIT,
  HOME_NEEDS_YOU_LIMIT_WIDE,
  clockLabel,
  homeOrderCardFacts,
  homeOrderCtaCopy,
  homeOrderStatusCopy,
  isLiveHomeOrder,
  mergeOrdersById,
  splitHomeOrders,
  waitingDuration,
} from './businessHomeOrders';
import type { BusinessOrder } from '../types/business/orders';

let n = 0;
function order(partial: Partial<BusinessOrder>): BusinessOrder {
  n += 1;
  return {
    id: `o${n}`,
    order_number: String(1000 + n),
    current_status: 'pending',
    fulfillment_method: 'delivery',
    created_at: `2026-12-04T1${n % 10}:00:00Z`,
    currency: 'XAF',
    total_amount: 1000,
    ...partial,
  } as BusinessOrder;
}

describe('isLiveHomeOrder', () => {
  it('drops terminal, cancelled, completed and resolved refund statuses', () => {
    for (const status of [
      'complete',
      'delivered',
      'cancelled',
      'failed',
      'refunded',
      'refund_approved_full',
      'refund_approved_partial',
      'refund_approved_replace',
      'refund_processing',
      'refund_rejected',
      'refund_failed',
    ]) {
      expect(isLiveHomeOrder(order({ current_status: status })), status).toBe(false);
    }
  });

  it('keeps live statuses, refund requests, and delivered orders with cash to reconcile', () => {
    for (const status of ['pending', 'confirmed', 'preparing', 'ready_for_pickup', 'assigned_to_agent', 'out_for_delivery', 'refund_requested']) {
      expect(isLiveHomeOrder(order({ current_status: status })), status).toBe(true);
    }
    expect(
      isLiveHomeOrder(order({ current_status: 'delivered', reconciliation_status: 'pending_manual_reconciliation' }))
    ).toBe(true);
  });
});

describe('splitHomeOrders', () => {
  it('puts orders waiting on the business in Needs you, refunds and cash included', () => {
    const accept = order({ current_status: 'pending' });
    const prepare = order({ current_status: 'preparing' });
    const refund = order({ current_status: 'refund_requested' });
    const cash = order({ current_status: 'delivered', reconciliation_status: 'pending_manual_reconciliation' });
    const onTheWay = order({ current_status: 'out_for_delivery' });
    const agent = order({ current_status: 'assigned_to_agent' });
    const split = splitHomeOrders([onTheWay, accept, agent, prepare, refund, cash]);
    expect(split.needsYou.map((o) => o.id).sort()).toEqual([accept, prepare, refund, cash].map((o) => o.id).sort());
    expect(split.inProgress.map((o) => o.id).sort()).toEqual([onTheWay, agent].map((o) => o.id).sort());
    expect(split.total).toBe(6);
  });

  it('keeps pickup orders that are ready in Needs you, and delivery ones in progress', () => {
    const pickup = order({ current_status: 'ready_for_pickup', fulfillment_method: 'pickup' });
    const delivery = order({ current_status: 'ready_for_pickup', fulfillment_method: 'delivery' });
    const split = splitHomeOrders([pickup, delivery]);
    expect(split.needsYou).toEqual([pickup]);
    expect(split.inProgress).toEqual([delivery]);
  });

  it('sorts each group oldest first', () => {
    const newer = order({ current_status: 'pending', created_at: '2026-12-04T15:00:00Z' });
    const older = order({ current_status: 'preparing', created_at: '2026-12-04T09:00:00Z' });
    const mid = order({ current_status: 'confirmed', created_at: '2026-12-04T12:00:00Z' });
    const p2 = order({ current_status: 'out_for_delivery', created_at: '2026-12-04T14:00:00Z' });
    const p1 = order({ current_status: 'assigned_to_agent', created_at: '2026-12-04T08:00:00Z' });
    const split = splitHomeOrders([newer, p2, mid, older, p1]);
    expect(split.needsYou).toEqual([older, mid, newer]);
    expect(split.inProgress).toEqual([p1, p2]);
  });

  it('caps the cards and the compact In progress list, keeping the true total', () => {
    const needs = Array.from({ length: 12 }, () => order({ current_status: 'pending' }));
    const prog = Array.from({ length: 5 }, () => order({ current_status: 'out_for_delivery' }));
    const split = splitHomeOrders([...needs, ...prog]);
    expect(split.shownNeedsYou).toHaveLength(HOME_NEEDS_YOU_LIMIT);
    expect(split.shownInProgress).toHaveLength(HOME_IN_PROGRESS_LIMIT);
    expect(split.total).toBe(17);
    expect(splitHomeOrders(needs, HOME_NEEDS_YOU_LIMIT_WIDE).shownNeedsYou).toHaveLength(6);
  });

  it('leaves out resolved orders from the count', () => {
    const split = splitHomeOrders([
      order({ current_status: 'pending' }),
      order({ current_status: 'refund_approved_full' }),
      order({ current_status: 'cancelled' }),
      order({ current_status: 'complete' }),
    ]);
    expect(split.total).toBe(1);
  });
});

describe('mergeOrdersById', () => {
  it('keeps the first copy of an id', () => {
    const a = order({ id: 'same', current_status: 'pending' });
    const b = order({ id: 'same', current_status: 'delivered' });
    const c = order({ id: 'other' });
    expect(mergeOrdersById([a], [b, c])).toEqual([a, c]);
  });
});

describe('homeOrderStatusCopy', () => {
  it('gives a read-only line for each live status', () => {
    expect(homeOrderStatusCopy(order({ current_status: 'pending' }), '11:20')).toMatchObject({
      key: 'business.home.orders.status.waitingSince',
      options: { time: '11:20' },
    });
    expect(homeOrderStatusCopy(order({ current_status: 'out_for_delivery' }), '').key).toBe(
      'business.home.orders.status.onTheWay'
    );
    expect(
      homeOrderStatusCopy(order({ current_status: 'ready_for_pickup', fulfillment_method: 'pickup' }), '').key
    ).toBe('business.home.orders.status.readyPickup');
    expect(
      homeOrderStatusCopy(order({ current_status: 'delivered', reconciliation_status: 'pending_manual_reconciliation' }), '').key
    ).toBe('business.home.orders.status.cashToReconcile');
  });
});

describe('homeOrderCtaCopy', () => {
  it('shortens known CTAs and falls back to the card label otherwise', () => {
    expect(homeOrderCtaCopy('business.dashboard.activeOrders.cta.accept', 'Accept Order')).toEqual({
      key: 'business.home.orders.cta.accept',
      defaultValue: 'Accept',
    });
    expect(homeOrderCtaCopy('business.dashboard.activeOrders.cta.confirmPickup', 'Confirm Pickup')).toEqual({
      key: 'orderActions.pickupFollowUp',
      defaultValue: 'Pickup follow-up',
    });
    expect(homeOrderCtaCopy('some.other.key', 'Do it')).toEqual({ key: 'some.other.key', defaultValue: 'Do it' });
  });
});

describe('homeOrderCardFacts', () => {
  const line = (id: string, name: string, qty: number, extra: Record<string, unknown> = {}) => ({
    id,
    item_name: name,
    quantity: qty,
    unit_price: 1000,
    total_price: 1000 * qty,
    ...extra,
  });

  it('reads the photo, name, quantity, extra items, area, note and deadline', () => {
    const facts = homeOrderCardFacts(
      order({
        current_status: 'pending',
        order_items: [
          line('l1', 'Pagne wax', 2, {
            item: {
              item_images: [
                { image_url: 'https://cdn/other.jpg', image_type: 'gallery', display_order: 1 },
                { image_url: 'https://cdn/main.jpg', display_url: 'https://cdn/main-thumb.jpg', image_type: 'main', display_order: 2 },
              ],
            },
          }),
          line('l2', 'Sandals', 1),
          line('l3', 'Hat', 1),
        ],
        delivery_address: { address_line_1: '12 Rue Joss', address_line_2: 'Bonanjo', city: 'Douala' },
        special_instructions: '  Call before you arrive  ',
        promised_fulfill_by: '2026-12-04T15:30:00Z',
      } as Partial<BusinessOrder>)
    );
    expect(facts).toMatchObject({
      imageUrl: 'https://cdn/main-thumb.jpg',
      itemName: 'Pagne wax',
      quantity: 2,
      moreItems: 2,
      fulfillment: 'delivery',
      area: 'Bonanjo, Douala',
      note: 'Call before you arrive',
      dueAt: '2026-12-04T15:30:00Z',
      canDecline: true,
    });
  });

  it('has no area for pickup, no decline once the order is out for delivery, and handles a missing photo', () => {
    const pickup = homeOrderCardFacts(
      order({ fulfillment_method: 'pickup', order_items: [line('l1', 'Cake', 1)], delivery_address: { city: 'Douala' } } as Partial<BusinessOrder>)
    );
    expect(pickup.area).toBeNull();
    expect(pickup.imageUrl).toBeNull();
    expect(pickup.fulfillment).toBe('pickup');
    expect(homeOrderCardFacts(order({ current_status: 'out_for_delivery' })).canDecline).toBe(false);
  });

  it('prefers the variant photo', () => {
    const facts = homeOrderCardFacts(
      order({
        order_items: [line('l1', 'Shirt', 1, { variant_name: 'Blue', variant_snapshot: { image_url: 'https://cdn/blue.jpg' } })],
      } as Partial<BusinessOrder>)
    );
    expect(facts.imageUrl).toBe('https://cdn/blue.jpg');
    expect(facts.itemName).toBe('Shirt · Blue');
  });
});

describe('waitingDuration / clockLabel', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  it('formats minutes, hours and days in both languages', () => {
    expect(waitingDuration('2026-12-04T11:48:00Z', 'en', now)).toBe('12\u00a0min');
    expect(waitingDuration('2026-12-04T09:55:00Z', 'en', now)).toBe('2\u00a0h\u00a05\u00a0min');
    expect(waitingDuration('2026-12-04T10:00:00Z', 'fr', now)).toBe('2\u00a0h');
    expect(waitingDuration('2026-12-01T12:00:00Z', 'fr', now)).toBe('3\u00a0j');
    expect(waitingDuration('2026-12-01T12:00:00Z', 'en', now)).toBe('3\u00a0d');
  });
  it('uses 11:20 and 11 h 20', () => {
    const iso = new Date(2026, 11, 4, 11, 20).toISOString();
    expect(clockLabel(iso, 'en')).toBe('11:20');
    expect(clockLabel(iso, 'fr')).toBe('11\u00a0h\u00a020');
  });
});
