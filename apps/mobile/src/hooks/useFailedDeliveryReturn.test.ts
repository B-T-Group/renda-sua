import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FailedDeliveryReturn } from '../types/failedDeliveryReturn';

const get = vi.fn();
vi.mock('../services/agentApi', () => ({
  agentApi: { failedDeliveryReturns: { get: (...args: unknown[]) => get(...args) } },
}));

import { fetchFailedDeliveryReturn, setFailedDeliveryReturn } from './useFailedDeliveryReturn';
import {
  clearFailedDeliveryReturnCache,
  readReturnCache,
  subscribeReturn,
} from '../utils/failedDeliveryReturnCache';

const value = (state: FailedDeliveryReturn['state'] = 'pending'): FailedDeliveryReturn => ({
  id: 'r1',
  order_id: 'o1',
  order_number: 'ORD-1',
  fault: 'agent_fault',
  state,
  clawback_amount: 0,
  currency: 'XAF',
  handover_destination: null,
  handover_reference: null,
});

describe('failed delivery return cache', () => {
  beforeEach(() => {
    clearFailedDeliveryReturnCache();
    get.mockReset();
  });

  it('shares one request between callers asking at the same time', async () => {
    get.mockResolvedValue({ success: true, return: value() });
    const [a, b] = await Promise.all([fetchFailedDeliveryReturn('o1'), fetchFailedDeliveryReturn('o1')]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it('answers from the cache while it is fresh, and again from the backend when forced', async () => {
    get.mockResolvedValue({ success: true, return: value() });
    await fetchFailedDeliveryReturn('o1');
    await fetchFailedDeliveryReturn('o1');
    expect(get).toHaveBeenCalledTimes(1);
    get.mockResolvedValue({ success: true, return: value('at_hub') });
    const next = await fetchFailedDeliveryReturn('o1', { force: true });
    expect(get).toHaveBeenCalledTimes(2);
    expect(next?.state).toBe('at_hub');
  });

  it('caches an order without a return (null) so it is not asked twice', async () => {
    get.mockResolvedValue({ success: true, return: null });
    expect(await fetchFailedDeliveryReturn('o2')).toBeNull();
    await fetchFailedDeliveryReturn('o2');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('tells subscribed screens when an answer replaces the return', () => {
    const seen: Array<FailedDeliveryReturn | null> = [];
    const off = subscribeReturn('o1', (v) => seen.push(v));
    setFailedDeliveryReturn('o1', value('accepted'));
    off();
    setFailedDeliveryReturn('o1', value('closed'));
    expect(seen.map((v) => v?.state)).toEqual(['accepted']);
    expect(readReturnCache('o1')?.value?.state).toBe('closed');
  });

  it('does not keep a failed request in flight', async () => {
    get.mockRejectedValueOnce(new Error('403'));
    await expect(fetchFailedDeliveryReturn('o3')).rejects.toThrow('403');
    get.mockResolvedValue({ success: true, return: value() });
    expect((await fetchFailedDeliveryReturn('o3'))?.state).toBe('pending');
  });
});
