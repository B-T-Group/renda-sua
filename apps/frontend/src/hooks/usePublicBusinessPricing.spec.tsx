import { renderHook, waitFor } from '@testing-library/react';
import {
  resetPublicBusinessPricingCache,
  usePublicBusinessPricing,
  type PublicBusinessPricing,
} from './usePublicBusinessPricing';

const mockGet = jest.fn();
jest.mock('./useApiClient', () => ({
  useApiClient: () => ({ get: (...args: unknown[]) => mockGet(...args) }),
}));

const canada: PublicBusinessPricing = {
  countryCode: 'CA',
  itemCommissionPercent: 12,
  restaurantCommissionPercent: 5,
  plans: [{ id: 'STANDARD', commissionPercent: 12 }],
  launchPromo: null,
};

const cameroon: PublicBusinessPricing = {
  countryCode: 'CM',
  itemCommissionPercent: 7,
  restaurantCommissionPercent: 5,
  plans: [{ id: 'STANDARD', commissionPercent: 7 }],
  launchPromo: null,
};

function ok(data: PublicBusinessPricing) {
  return { data: { success: true, data } };
}

describe('usePublicBusinessPricing', () => {
  beforeEach(() => {
    mockGet.mockReset();
    resetPublicBusinessPricingCache();
  });

  it('does not fetch while the caller is still resolving the market', async () => {
    const { result } = renderHook(() => usePublicBusinessPricing('CA', { enabled: false }));
    expect(result.current.loading).toBe(true);
    expect(result.current.pricing).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('loads the requested country and reuses the cache on a remount', async () => {
    mockGet.mockResolvedValue(ok(canada));
    const first = renderHook(() => usePublicBusinessPricing(' ca '));
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    expect(first.result.current.pricing).toEqual(canada);
    expect(mockGet).toHaveBeenCalledWith('/marketplace/business-pricing', {
      params: { countryCode: 'CA' },
    });

    mockGet.mockClear();
    const second = renderHook(() => usePublicBusinessPricing('CA'));
    expect(second.result.current.pricing).toEqual(canada);
    expect(second.result.current.loading).toBe(false);
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('shares one in-flight request across consumers of the same country', async () => {
    let resolve!: (v: ReturnType<typeof ok>) => void;
    mockGet.mockReturnValue(
      new Promise((res) => {
        resolve = res;
      })
    );
    const a = renderHook(() => usePublicBusinessPricing('CM'));
    const b = renderHook(() => usePublicBusinessPricing('CM'));
    expect(mockGet).toHaveBeenCalledTimes(1);
    resolve(ok(cameroon));
    await waitFor(() => expect(a.result.current.pricing).toEqual(cameroon));
    await waitFor(() => expect(b.result.current.pricing).toEqual(cameroon));
  });

  it('does not reuse Canada rates for Cameroon', async () => {
    mockGet.mockImplementation((_url: string, config?: { params?: { countryCode?: string } }) =>
      Promise.resolve(ok(config?.params?.countryCode === 'CA' ? canada : cameroon))
    );
    const ca = renderHook(() => usePublicBusinessPricing('CA'));
    await waitFor(() => expect(ca.result.current.pricing?.itemCommissionPercent).toBe(12));
    const cm = renderHook(() => usePublicBusinessPricing('CM'));
    await waitFor(() => expect(cm.result.current.pricing?.itemCommissionPercent).toBe(7));
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failed load', async () => {
    mockGet.mockImplementation(() => Promise.reject(new Error('pricing down')));
    const first = renderHook(() => usePublicBusinessPricing('CA'));
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    expect(first.result.current.pricing).toBeNull();
    expect(first.result.current.error).toBe('pricing down');

    mockGet.mockReset();
    mockGet.mockResolvedValue(ok(canada));
    const second = renderHook(() => usePublicBusinessPricing('CA'));
    await waitFor(() => expect(second.result.current.pricing).toEqual(canada));
    expect(mockGet).toHaveBeenCalled();
  });
});
