import { isAfricanMarketCountry } from '../constants/marketCountries';
import { publicApiGet } from './publicApiClient';

export interface MarketplaceBusinessPricing {
  countryCode: string | null;
  itemCommissionPercent: number;
  restaurantCommissionPercent: number;
}

interface RawBusinessPricingEnvelope {
  success?: boolean;
  data?: {
    countryCode?: string | null;
    itemCommissionPercent?: number;
    restaurantCommissionPercent?: number;
  };
  countryCode?: string | null;
  itemCommissionPercent?: number;
  restaurantCommissionPercent?: number;
}

const cache = new Map<string, MarketplaceBusinessPricing>();
const inflight = new Map<string, Promise<MarketplaceBusinessPricing>>();

export function defaultMarketBusinessPricing(
  countryCode?: string | null
): MarketplaceBusinessPricing {
  const iso = normalizeCountry(countryCode);
  return {
    countryCode: iso,
    itemCommissionPercent: iso && isAfricanMarketCountry(iso) ? 7 : 12,
    restaurantCommissionPercent: 5,
  };
}

function normalizeCountry(countryCode?: string | null): string | null {
  const trimmed = String(countryCode ?? '').trim().toUpperCase();
  return trimmed.length === 2 ? trimmed : null;
}

function cacheKey(iso: string | null): string {
  return iso ?? 'DEFAULT';
}

export function clearMarketplaceBusinessPricingCache(): void {
  cache.clear();
  inflight.clear();
}

export function getCachedMarketplaceBusinessPricing(
  countryCode?: string | null
): MarketplaceBusinessPricing | null {
  return cache.get(cacheKey(normalizeCountry(countryCode))) ?? null;
}

export async function getMarketplaceBusinessPricing(
  countryCode?: string | null
): Promise<MarketplaceBusinessPricing> {
  const iso = normalizeCountry(countryCode);
  const key = cacheKey(iso);
  const existing = cache.get(key);
  if (existing) return existing;

  const pending = inflight.get(key);
  if (pending) return pending;

  const fallback = defaultMarketBusinessPricing(iso);
  const promise = (async () => {
    try {
      const res = await publicApiGet<RawBusinessPricingEnvelope>(
        '/marketplace/business-pricing',
        iso ? { countryCode: iso } : undefined
      );
      const body = res?.data ?? res;
      const itemRate = Number(body?.itemCommissionPercent);
      const restaurantRate = Number(body?.restaurantCommissionPercent);
      const resolved: MarketplaceBusinessPricing = {
        countryCode: body?.countryCode ?? iso,
        itemCommissionPercent:
          Number.isFinite(itemRate) && itemRate >= 0
            ? itemRate
            : fallback.itemCommissionPercent,
        restaurantCommissionPercent:
          Number.isFinite(restaurantRate) && restaurantRate >= 0
            ? restaurantRate
            : fallback.restaurantCommissionPercent,
      };
      cache.set(key, resolved);
      return resolved;
    } catch {
      return fallback;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}
