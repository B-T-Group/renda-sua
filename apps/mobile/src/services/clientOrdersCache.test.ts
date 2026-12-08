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
} from './clientOrdersCache';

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
