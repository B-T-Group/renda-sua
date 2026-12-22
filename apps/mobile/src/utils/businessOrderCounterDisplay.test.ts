import { describe, expect, it } from 'vitest';
import type { BusinessOrder } from '../types/business/orders';
import {
  compareCounterOrders,
  counterQueueLines,
  counterServiceLabel,
  ordersCounterSplit,
} from './businessOrderCounterDisplay';

const t = ((key: string, fallback: string, vars?: Record<string, string>) => {
  if (!vars) return fallback;
  return fallback.replace(/\{\{(\w+)\}\}/g, (_, name: string) => vars[name] ?? '');
}) as never;

function order(partial: Partial<BusinessOrder> & { id: string }): BusinessOrder {
  return {
    order_number: partial.id,
    current_status: 'preparing',
    created_at: '2026-12-22T16:00:00Z',
    order_items: [],
    ...partial,
  } as BusinessOrder;
}

describe('businessOrderCounterDisplay', () => {
  it('splits the counter from 700 wide', () => {
    expect(ordersCounterSplit(699)).toBe(false);
    expect(ordersCounterSplit(700)).toBe(true);
  });

  it('labels eat-in with the table and does not call it pickup', () => {
    const label = counterServiceLabel(
      order({ id: '1', eat_in: true, is_cooked_food_pickup: true, table_label: '10', fulfillment_method: 'pickup' }),
      t
    );
    expect(label).toBe('Table 10 · Eat in');
  });

  it('lists every queue line up to three, then the remainder', () => {
    const lines = counterQueueLines(
      order({
        id: '2',
        order_items: [
          { quantity: 2, item_name: 'Chicken' },
          { quantity: 1, item_name: 'Plantain' },
          { quantity: 1, item_name: 'Wine' },
          { quantity: 1, item_name: 'Salad' },
        ] as BusinessOrder['order_items'],
      })
    );
    expect(lines.lines).toEqual(['2× Chicken', '1× Plantain', '1× Wine']);
    expect(lines.moreCount).toBe(1);
  });

  it('puts pending, then arrived, then overdue ahead of the rest', () => {
    const now = Date.parse('2026-12-22T17:00:00Z');
    const pending = order({ id: 'p', current_status: 'pending', created_at: '2026-12-22T16:50:00Z' });
    const arrived = order({
      id: 'a',
      eat_in: true,
      client_arrived_at: '2026-12-22T16:40:00Z',
      created_at: '2026-12-22T16:10:00Z',
    });
    const overdue = order({ id: 'o', promised_ready_at: '2026-12-22T16:30:00Z', created_at: '2026-12-22T16:20:00Z' });
    const later = order({ id: 'l', promised_ready_at: '2026-12-22T18:00:00Z', created_at: '2026-12-22T16:55:00Z' });
    const sorted = [later, overdue, arrived, pending].sort((a, b) => compareCounterOrders(a, b, now));
    expect(sorted.map((row) => row.id)).toEqual(['p', 'a', 'o', 'l']);
  });
});
