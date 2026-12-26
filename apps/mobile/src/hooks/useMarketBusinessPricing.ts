import { useEffect, useState } from 'react';
import {
  defaultMarketBusinessPricing,
  getCachedMarketplaceBusinessPricing,
  getMarketplaceBusinessPricing,
  type MarketplaceBusinessPricing,
} from '../services/marketplacePricingApi';

export interface UseMarketBusinessPricingResult extends MarketplaceBusinessPricing {
  loading: boolean;
}

/**
 * Fetches and caches public market commission rates for a country code via
 * GET /marketplace/business-pricing?countryCode=...
 * Pass enabled=false (or null countryCode when disabled) to avoid unnecessary calls.
 */
export function useMarketBusinessPricing(
  countryCode: string | null | undefined,
  enabled = true
): UseMarketBusinessPricingResult {
  const [pricing, setPricing] = useState<MarketplaceBusinessPricing>(
    () =>
      getCachedMarketplaceBusinessPricing(countryCode) ??
      defaultMarketBusinessPricing(countryCode)
  );
  const [loading, setLoading] = useState<boolean>(
    () => enabled && !getCachedMarketplaceBusinessPricing(countryCode)
  );

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const cached = getCachedMarketplaceBusinessPricing(countryCode);
    if (cached) {
      setPricing(cached);
      setLoading(false);
      return;
    }
    let active = true;
    setPricing(defaultMarketBusinessPricing(countryCode));
    setLoading(true);
    void getMarketplaceBusinessPricing(countryCode).then((resolved) => {
      if (!active) return;
      setPricing(resolved);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [countryCode, enabled]);

  return {
    ...pricing,
    loading,
  };
}
