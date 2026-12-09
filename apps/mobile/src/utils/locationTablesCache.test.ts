import { describe, expect, it, vi } from 'vitest';
import type { LocationTable } from '../types/locationTables';
import { createLocationTablesCache } from './locationTablesCache';

const row = (id: string): LocationTable => ({ id, business_location_id: 'L1', name: id, zone: null, seats: null, sort_order: 0 });

describe('createLocationTablesCache', () => {
  it('loads nothing until asked, then shares one request per location', async () => {
    const fetcher = vi.fn(async () => [row('a')]);
    const cache = createLocationTablesCache(fetcher);
    expect(cache.get('L1')).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    const [x, y] = await Promise.all([cache.load('L1'), cache.load('L1')]);
    expect(x).toEqual([row('a')]);
    expect(y).toBe(x);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('reuses a fresh list and refreshes a stale one', async () => {
    let now = 0;
    const fetcher = vi.fn(async () => [row('a')]);
    const cache = createLocationTablesCache(fetcher, () => now);
    await cache.load('L1', 30_000);
    now = 10_000;
    await cache.load('L1', 30_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = 40_000;
    await cache.load('L1', 30_000);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps locations apart and notifies subscribers on change', async () => {
    const fetcher = vi.fn(async (id: string) => [row(`${id}-t`)]);
    const cache = createLocationTablesCache(fetcher);
    const seen = vi.fn();
    cache.subscribe('L1', seen);
    await cache.load('L2');
    expect(seen).not.toHaveBeenCalled();
    await cache.load('L1');
    cache.update('L1', (list) => [...list, row('new')]);
    expect(seen).toHaveBeenCalledTimes(2);
    expect(cache.get('L1')?.map((t) => t.id)).toEqual(['L1-t', 'new']);
    expect(cache.get('L2')?.map((t) => t.id)).toEqual(['L2-t']);
  });
});
