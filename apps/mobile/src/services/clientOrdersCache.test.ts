import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Order } from '../types/agent';
import {
  CLIENT_ORDERS_STALE_MS,
  clearClientOrdersCache,
  clientOrdersKey,
  invalidateClientOrders,
  loadClientOrders,
  readClientOrders,
  upsertClientOrderInCache,
  ACTIVE_CLIENT_ORDERS_FILTER,
} from './clientOrdersCache';
import {
  partitionOrdersByActivity,
  RESOLVED_REFUND_ORDER_STATUSES,
} from '../utils/orderListGrouping';

const order = (id: string, status = 'pending') =>
  ({ id, current_status: status } as Order);
const key = clientOrdersKey('u1', { limit: 5 });

afterEach(() => {
  clearClientOrdersCache();
  vi.useRealTimers();
});

describe('clientOrdersCache', () => {
  it('shares one request between screens asking at the same time', async () => {
    const fetcher = vi.fn(async () => ({ orders: [order('a')], error: null }));
    const [a, b] = await Promise.all([
      loadClientOrders(key, fetcher),
      loadClientOrders(key, fetcher),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a.orders).toBe(b.orders);
  });

  it('serves a fresh copy from memory and refetches once stale or forced', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => ({ orders: [order('a')], error: null }));
    await loadClientOrders(key, fetcher);
    await loadClientOrders(key, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(CLIENT_ORDERS_STALE_MS + 1);
    await loadClientOrders(key, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await loadClientOrders(key, fetcher, { force: true });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('invalidate makes the next load refetch', async () => {
    const fetcher = vi.fn(async () => ({ orders: [order('a')], error: null }));
    await loadClientOrders(key, fetcher);
    invalidateClientOrders();
    await loadClientOrders(key, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps the last good list when a refetch fails', async () => {
    await loadClientOrders(key, async () => ({
      orders: [order('a')],
      error: null,
    }));
    const entry = await loadClientOrders(
      key,
      async () => ({ orders: [], error: 'boom' }),
      { force: true }
    );
    expect(entry.error).toBe('boom');
    expect(entry.orders.map((o) => o.id)).toEqual(['a']);
  });

  it('patches an order in every cached list', async () => {
    await loadClientOrders(key, async () => ({
      orders: [order('a'), order('b')],
      error: null,
    }));
    upsertClientOrderInCache(order('b', 'confirmed'));
    expect(readClientOrders(key)?.orders[1].current_status).toBe('confirmed');
  });

  it('scopes lists per account and drops everything on sign-out', async () => {
    await loadClientOrders(key, async () => ({
      orders: [order('a')],
      error: null,
    }));
    expect(
      readClientOrders(clientOrdersKey('u2', { limit: 5 }))
    ).toBeUndefined();
    clearClientOrdersCache();
    expect(readClientOrders(key)).toBeUndefined();
  });
});

describe('ACTIVE_CLIENT_ORDERS_FILTER', () => {
  it('excludes exactly the statuses the Home strip treats as not active', () => {
    const filter = JSON.parse(ACTIVE_CLIENT_ORDERS_FILTER) as {
      current_status: { _nin: string[] };
    };
    const excluded = new Set(filter.current_status._nin);
    const every = [
      'pending_payment',
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'assigned_to_agent',
      'picked_up',
      'in_transit',
      'out_for_delivery',
      'awaiting_client_confirmation',
      'pending_auto_complete',
      'awaiting_shipment',
      'shipped',
      'in_delivery',
      'disputed',
      'refund_requested',
      'delivered',
      'complete',
      'cancelled',
      'failed',
      'refunded',
      ...RESOLVED_REFUND_ORDER_STATUSES,
    ];
    const serverActive = every.filter((s) => !excluded.has(s));
    const clientActive = partitionOrdersByActivity(
      every.map((s) => ({ current_status: s }))
    ).active.map((o) => o.current_status);
    expect(serverActive.sort()).toEqual([...clientActive].sort());
  });

  it('is cached separately from the newest-5 list', () => {
    expect(
      clientOrdersKey('u1', { filters: ACTIVE_CLIENT_ORDERS_FILTER })
    ).not.toBe(key);
  });
});
