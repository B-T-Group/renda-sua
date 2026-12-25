import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Order } from '../types/agent';

const mockGetById = vi.fn();

vi.mock('../services/agentApi', () => ({
  agentApi: {
    orders: {
      getById: (...args: unknown[]) => mockGetById(...args),
    },
  },
}));

vi.mock('../stores/RootStore', () => ({
  useStore: () => ({ ordersSignal: { notifyStatusChanged: vi.fn() } }),
}));

import { withDropoffTimes } from './useOpenOrders';

function makeOrder(partial: Partial<Order> = {}): Order {
  return {
    id: 'ord-1',
    order_number: '1001',
    client_id: 'c1',
    business_id: 'b1',
    business_location_id: 'l1',
    delivery_address_id: 'a1',
    tax_amount: 0,
    currency: 'XAF',
    current_status: 'ready_for_pickup',
    requires_fast_delivery: false,
    created_at: '2026-12-25T10:00:00.000Z',
    updated_at: '2026-12-25T10:00:00.000Z',
    client: { id: 'c1', user: { id: 'u1', first_name: 'A', last_name: 'B' } },
    business: { id: 'b1', name: 'Shop', user: { id: 'u2', first_name: 'S', last_name: 'H' } },
    business_location: {
      id: 'l1',
      name: 'Shop',
      location_type: 'store',
      address: {} as Order['business_location']['address'],
    },
    delivery_address: {} as Order['delivery_address'],
    order_items: [],
    ...partial,
  };
}

describe('withDropoffTimes', () => {
  beforeEach(() => {
    mockGetById.mockReset();
  });

  it('skips GET /orders/:id when /orders/open already includes delivery_time_windows or asap timing', async () => {
    const orders: Order[] = [
      makeOrder({
        id: 'ord-asap',
        fulfillment_timing: 'asap',
        delivery_time_windows: [],
      }),
      makeOrder({
        id: 'ord-scheduled',
        fulfillment_timing: 'scheduled',
        delivery_time_windows: [
          {
            id: 'w1',
            preferred_date: '2026-12-26',
            time_slot_start: '10:00',
            time_slot_end: '12:00',
            slot: { slot_name: 'Morning' },
          },
        ],
      }),
      makeOrder({
        id: 'ord-empty-windows',
        fulfillment_timing: undefined,
        delivery_time_windows: [],
      }),
    ];

    const result = await withDropoffTimes(orders);
    expect(mockGetById).not.toHaveBeenCalled();
    expect(result).toEqual(orders);
  });

  it('falls back to GET /orders/:id only for legacy rows lacking delivery_time_windows and timing', async () => {
    mockGetById.mockResolvedValue({
      fulfillment_timing: 'asap',
      delivery_time_windows: [],
    });

    const legacyOrder = makeOrder({ id: 'ord-legacy' });
    const result = await withDropoffTimes([legacyOrder]);
    expect(mockGetById).toHaveBeenCalledTimes(1);
    expect(mockGetById).toHaveBeenCalledWith('ord-legacy');
    expect(result[0].fulfillment_timing).toBe('asap');
  });
});
