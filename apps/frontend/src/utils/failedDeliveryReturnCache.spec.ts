import type { FailedDeliveryReturn } from './failedDeliveryReturn';
import { fetchFailedDeliveryReturn, setFailedDeliveryReturn } from '../hooks/useFailedDeliveryReturn';
import {
  clearFailedDeliveryReturnCache,
  readReturnCache,
  subscribeReturn,
} from './failedDeliveryReturnCache';

jest.mock('../hooks/useApiClient', () => ({ useApiClient: () => ({}) }));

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

describe('failed delivery return cache (web)', () => {
  const get = jest.fn();
  const api = { get };

  beforeEach(() => {
    clearFailedDeliveryReturnCache();
    get.mockReset();
  });

  it('shares one request between callers asking at the same time', async () => {
    get.mockResolvedValue({ data: { success: true, return: value() } });
    const [a, b] = await Promise.all([
      fetchFailedDeliveryReturn(api, 'o1'),
      fetchFailedDeliveryReturn(api, 'o1'),
    ]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('/failed-delivery-returns/order/o1');
    expect(a).toEqual(b);
  });

  it('answers from the cache while fresh, and from the backend when forced', async () => {
    get.mockResolvedValue({ data: { success: true, return: value() } });
    await fetchFailedDeliveryReturn(api, 'o1');
    await fetchFailedDeliveryReturn(api, 'o1');
    expect(get).toHaveBeenCalledTimes(1);
    get.mockResolvedValue({ data: { success: true, return: value('at_hub') } });
    const next = await fetchFailedDeliveryReturn(api, 'o1', { force: true });
    expect(get).toHaveBeenCalledTimes(2);
    expect(next?.state).toBe('at_hub');
  });

  it('caches an order without a return so it is not asked twice', async () => {
    get.mockResolvedValue({ data: { success: true, return: null } });
    expect(await fetchFailedDeliveryReturn(api, 'o2')).toBeNull();
    await fetchFailedDeliveryReturn(api, 'o2');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('tells subscribed components when an answer replaces the return', () => {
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
    await expect(fetchFailedDeliveryReturn(api, 'o3')).rejects.toThrow('403');
    get.mockResolvedValue({ data: { success: true, return: value() } });
    expect((await fetchFailedDeliveryReturn(api, 'o3'))?.state).toBe('pending');
  });
});
