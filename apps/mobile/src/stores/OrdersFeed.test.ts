import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeAutoObservable } from 'mobx';
import type { BusinessOrder, OrdersSummary } from '../types/business/orders';
import { OrdersFeed } from './OrdersFeed';

const order = (id: string) => ({ id, current_status: 'pending' }) as unknown as BusinessOrder;
const summary: OrdersSummary = { active: 2, completed: 10, cancelled: 3, failed: 1 };

class Signals {
  ordersRefreshEpoch = 0;
  liveRevision = 0;
  constructor() {
    makeAutoObservable(this);
  }
  bumpEpoch() {
    this.ordersRefreshEpoch += 1;
  }
  bumpLive() {
    this.liveRevision += 1;
  }
}

function setup(extra: { withSummary?: boolean } = {}) {
  const fetchOrders = vi.fn(async () => [order('a'), order('b')]);
  const fetchSummary = vi.fn(async () => summary);
  const feed = new OrdersFeed({
    fetchOrders,
    fetchSummary: extra.withSummary === false ? undefined : fetchSummary,
  });
  const signals = new Signals();
  feed.attach(signals);
  return { feed, fetchOrders, fetchSummary, signals };
}

describe('OrdersFeed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads once for several screens that retain it and ask for fresh data at the same time', async () => {
    const { feed, fetchOrders } = setup();
    feed.retain();
    feed.retain();
    feed.retain();
    await Promise.all([feed.ensureFresh(), feed.ensureFresh(), feed.ensureFresh()]);

    expect(fetchOrders).toHaveBeenCalledTimes(1);
    expect(feed.orders.map((o) => o.id)).toEqual(['a', 'b']);
    expect(feed.loaded).toBe(true);
  });

  it('reuses fresh data on focus and refetches once it is stale', async () => {
    const { feed, fetchOrders } = setup();
    feed.retain();
    await feed.ensureFresh();
    await feed.ensureFresh();
    expect(fetchOrders).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 11_000);
    await feed.ensureFresh();
    expect(fetchOrders).toHaveBeenCalledTimes(2);
  });

  it('turns a burst of push + subscription + action events into one request', async () => {
    const { feed, fetchOrders, signals } = setup();
    feed.retain();
    await feed.ensureFresh();
    fetchOrders.mockClear();

    signals.bumpEpoch(); // foreground push
    await vi.advanceTimersByTimeAsync(300);
    signals.bumpLive(); // Hasura subscription a moment later
    await vi.advanceTimersByTimeAsync(300);
    feed.signal(); // row action finished
    await vi.advanceTimersByTimeAsync(5000);

    expect(fetchOrders).toHaveBeenCalledTimes(1);
  });

  it('never waits longer than the max wait while events keep arriving', async () => {
    const { feed, fetchOrders } = setup();
    feed.retain();
    await feed.ensureFresh();
    fetchOrders.mockClear();

    for (let i = 0; i < 8; i += 1) {
      feed.signal();
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(fetchOrders.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(fetchOrders.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('does not run two requests at once; an event during a fetch costs one more run', async () => {
    let release: (() => void) | null = null;
    const fetchOrders = vi.fn(
      () =>
        new Promise<BusinessOrder[]>((resolve) => {
          release = () => resolve([order('a')]);
        })
    );
    const feed = new OrdersFeed({ fetchOrders });
    feed.retain();
    const first = feed.refresh();
    const second = feed.refresh();
    const third = feed.refresh();
    expect(fetchOrders).toHaveBeenCalledTimes(1);

    release!();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchOrders).toHaveBeenCalledTimes(2);
    release!();
    await Promise.all([first, second, third]);
    expect(fetchOrders).toHaveBeenCalledTimes(2);
  });

  it('ignores events while nobody reads the feed, then refreshes on the next retain', async () => {
    const { feed, fetchOrders, signals } = setup();
    signals.bumpLive();
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchOrders).not.toHaveBeenCalled();

    feed.retain();
    await feed.ensureFresh();
    expect(fetchOrders).toHaveBeenCalledTimes(1);
  });

  it('fetches the summary only while a screen asked for it, in the same cycle as the orders', async () => {
    const { feed, fetchOrders, fetchSummary, signals } = setup();
    feed.retain(); // badge: orders only
    await feed.ensureFresh();
    expect(fetchSummary).not.toHaveBeenCalled();

    const release = feed.retain({ summary: true }); // Orders screen
    await feed.ensureFresh();
    expect(fetchSummary).toHaveBeenCalledTimes(1);
    expect(feed.summary).toEqual(summary);

    signals.bumpLive();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchOrders).toHaveBeenCalledTimes(3);
    expect(fetchSummary).toHaveBeenCalledTimes(2);

    release();
    signals.bumpLive();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchSummary).toHaveBeenCalledTimes(2);

    // The summary missed an event while the Orders screen was away: refetch on return.
    feed.retain({ summary: true });
    await feed.ensureFresh();
    expect(fetchSummary).toHaveBeenCalledTimes(3);
  });

  it('keeps the last good list when a refresh fails, and reports a failed first load', async () => {
    const fetchOrders = vi
      .fn<() => Promise<BusinessOrder[]>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([order('a')])
      .mockRejectedValueOnce(new Error('offline again'));
    const feed = new OrdersFeed({ fetchOrders });
    feed.retain();

    await feed.ensureFresh();
    expect(feed.error).toBe('offline');
    expect(feed.loaded).toBe(false);

    await feed.refresh();
    expect(feed.orders).toHaveLength(1);
    expect(feed.error).toBeNull();

    await feed.refresh();
    expect(feed.orders).toHaveLength(1);
    expect(feed.error).toBeNull();
  });
});
