import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearMarketplaceBusinessPricingCache,
  getMarketplaceBusinessPricing,
} from './marketplacePricingApi';
import * as publicApiClient from './publicApiClient';

describe('marketplacePricingApi', () => {
  beforeEach(() => {
    clearMarketplaceBusinessPricingCache();
    vi.restoreAllMocks();
  });

  it('caches market commission rates per country code', async () => {
    const spy = vi
      .spyOn(publicApiClient, 'publicApiGet')
      .mockResolvedValueOnce({
        success: true,
        data: {
          countryCode: 'CM',
          itemCommissionPercent: 7,
          restaurantCommissionPercent: 5,
        },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          countryCode: 'CA',
          itemCommissionPercent: 12,
          restaurantCommissionPercent: 5,
        },
      });

    const firstCm = await getMarketplaceBusinessPricing('cm');
    const secondCm = await getMarketplaceBusinessPricing('CM');
    const firstCa = await getMarketplaceBusinessPricing('CA');

    expect(firstCm).toEqual({
      countryCode: 'CM',
      itemCommissionPercent: 7,
      restaurantCommissionPercent: 5,
    });
    expect(secondCm).toEqual(firstCm);
    expect(firstCa.itemCommissionPercent).toBe(12);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('falls back to market defaults when request fails', async () => {
    vi.spyOn(publicApiClient, 'publicApiGet').mockRejectedValueOnce(
      new Error('network')
    );

    const res = await getMarketplaceBusinessPricing('CM');
    expect(res.itemCommissionPercent).toBe(7);
    expect(res.restaurantCommissionPercent).toBe(5);
  });
});
