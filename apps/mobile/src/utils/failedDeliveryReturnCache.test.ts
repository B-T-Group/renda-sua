import { describe, expect, it } from 'vitest';
import type { FailedDeliveryReturn } from '../types/failedDeliveryReturn';
import {
  RETURN_CACHE_TTL_MS,
  clearFailedDeliveryReturnCache,
  invalidateReturn,
  isReturnCacheFresh,
  publishReturn,
  readReturnCache,
  shareReturnRequest,
  subscribeReturn,
} from './failedDeliveryReturnCache';

const value = (state: FailedDeliveryReturn['state'] = 'pending'): FailedDeliveryReturn => ({
  id: 'r1',
  order_id: 'o1',
  order_number: 'ORD-1',
  fault: 'item_fault',
  state,
  clawback_amount: 44,
  currency: 'XAF',
  handover_destination: null,
  handover_reference: null,
});

describe('failed delivery return cache (mobile)', () => {
  it('treats a stored null as fresh until the ttl, and stale at the exact cutoff', () => {
    publishReturn('o1', null);
    const at = readReturnCache('o1')?.at ?? 0;
    expect(readReturnCache('o1')?.value).toBeNull();
    expect(isReturnCacheFresh('o1', at)).toBe(true);
    expect(isReturnCacheFresh('o1', at + RETURN_CACHE_TTL_MS - 1)).toBe(true);
    expect(isReturnCacheFresh('o1', at + RETURN_CACHE_TTL_MS)).toBe(false);
    expect(isReturnCacheFresh('missing', at)).toBe(false);
    clearFailedDeliveryReturnCache();
  });

  it('shares one in-flight request per order and releases it after a failure', async () => {
    let resolveFirst!: (value: FailedDeliveryReturn | null) => void;
    const first = shareReturnRequest(
      'o1',
      () => new Promise((resolve) => (resolveFirst = resolve))
    );
    const joined = shareReturnRequest('o2', () => Promise.resolve(value('at_hub')));
    const alsoFirst = shareReturnRequest('o1', () => Promise.resolve(value('accepted')));
    expect(alsoFirst).toBe(first);
    resolveFirst(value());
    await expect(first).resolves.toMatchObject({ state: 'pending' });
    await expect(joined).resolves.toMatchObject({ state: 'at_hub' });

    await expect(
      shareReturnRequest('o1', () => Promise.reject(new Error('403')))
    ).rejects.toThrow('403');
    await expect(
      shareReturnRequest('o1', () => Promise.resolve(value('handed_over')))
    ).resolves.toMatchObject({ state: 'handed_over' });
    clearFailedDeliveryReturnCache();
  });

  it('drops an in-flight request on clear so the next caller does not join it', async () => {
    let resolveFirst!: (value: FailedDeliveryReturn | null) => void;
    const first = shareReturnRequest(
      'o1',
      () => new Promise((resolve) => (resolveFirst = resolve))
    );
    clearFailedDeliveryReturnCache();
    let ran = 0;
    const second = shareReturnRequest('o1', () => {
      ran += 1;
      return Promise.resolve(null);
    });
    expect(ran).toBe(1);
    resolveFirst(value());
    await expect(first).resolves.toMatchObject({ state: 'pending' });
    await expect(second).resolves.toBeNull();
  });

  it('notifies current subscribers and forgets them after unsubscribe', () => {
    const seen: Array<FailedDeliveryReturn | null> = [];
    const off = subscribeReturn('o1', (next) => seen.push(next));
    publishReturn('o1', value());
    off();
    publishReturn('o1', null);
    invalidateReturn('o1');
    expect(seen.map((row) => row?.state)).toEqual(['pending']);
    expect(readReturnCache('o1')).toBeUndefined();
    expect(isReturnCacheFresh('o1')).toBe(false);
    clearFailedDeliveryReturnCache();
  });
});
