import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BusinessOrder } from '../types/business/orders';
import { OrdersServerSearch } from './OrdersServerSearch';

const order = (id: string) => ({ id }) as unknown as BusinessOrder;

describe('OrdersServerSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('typing a word costs one request after 400 ms, not one per keystroke', async () => {
    const search = vi.fn(async () => [order('x')]);
    const s = new OrdersServerSearch({ search });
    for (const t of ['b', 'bu', 'bur', 'burg', 'burge', 'burger']) {
      s.setTerm(t);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(search).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('burger', expect.any(AbortSignal));
    expect(s.results.map((o) => o.id)).toEqual(['x']);
    expect(s.searching).toBe(false);
  });

  it('never asks the server for fewer than 3 characters and clears old results', async () => {
    const search = vi.fn(async () => [order('x')]);
    const s = new OrdersServerSearch({ search });
    s.setTerm('ab');
    await vi.advanceTimersByTimeAsync(1000);
    expect(search).not.toHaveBeenCalled();

    s.setTerm('abc');
    await vi.advanceTimersByTimeAsync(500);
    expect(s.results).toHaveLength(1);
    s.setTerm('ab');
    expect(s.results).toHaveLength(0);
    expect(s.searching).toBe(false);
  });

  it('cancels the request in flight when the term changes and ignores its late answer', async () => {
    const signals: AbortSignal[] = [];
    const resolvers: Array<(v: BusinessOrder[]) => void> = [];
    const search = vi.fn(
      (_term: string, signal: AbortSignal) =>
        new Promise<BusinessOrder[]>((resolve) => {
          signals.push(signal);
          resolvers.push(resolve);
        })
    );
    const s = new OrdersServerSearch({ search });
    s.setTerm('abc');
    await vi.advanceTimersByTimeAsync(400);
    expect(search).toHaveBeenCalledTimes(1);

    s.setTerm('abcd');
    expect(signals[0].aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(search).toHaveBeenCalledTimes(2);

    resolvers[0]([order('stale')]);
    resolvers[1]([order('fresh')]);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.results.map((o) => o.id)).toEqual(['fresh']);
  });

  it('the same term again does nothing, and dispose cancels a pending search', async () => {
    const search = vi.fn(async () => []);
    const s = new OrdersServerSearch({ search });
    s.setTerm('abc');
    s.setTerm('abc ');
    s.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(search).not.toHaveBeenCalled();
  });

  it('shows an error and no stale results when the search fails', async () => {
    const search = vi.fn(async () => {
      throw new Error('offline');
    });
    const s = new OrdersServerSearch({ search });
    s.setTerm('abc');
    await vi.advanceTimersByTimeAsync(500);
    expect(s.error).toBe('offline');
    expect(s.results).toEqual([]);
  });
});
