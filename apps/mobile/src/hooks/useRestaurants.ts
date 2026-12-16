import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchRestaurants,
  peekRestaurantsPage,
  RESTAURANTS_PAGE_SIZE,
  type RestaurantsQuery,
} from '../services/restaurantsApi';
import type { RestaurantRow } from '../types/restaurants';

export interface UseRestaurantsOptions {
  q?: string;
  countryCode?: string;
  state?: string;
  origin?: { lat: number; lng: number } | null;
  enabled?: boolean;
}

/** Food tab: restaurants in the market, 20 at a time (GET /restaurants). */
export function useRestaurants({ q, countryCode, state, origin, enabled = true }: UseRestaurantsOptions) {
  const base: RestaurantsQuery = {
    q: q?.trim() || undefined,
    countryCode,
    state,
    origin: origin ?? null,
    limit: RESTAURANTS_PAGE_SIZE,
  };
  const key = JSON.stringify(base);
  const seed = enabled ? peekRestaurantsPage(base) : null;
  const [restaurants, setRestaurants] = useState<RestaurantRow[]>(seed?.restaurants ?? []);
  const [total, setTotal] = useState(seed?.total ?? 0);
  const [loading, setLoading] = useState(enabled && !seed);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const load = useCallback(
    async (force: boolean) => {
      if (!enabled) return;
      const gen = ++generation.current;
      const query = JSON.parse(key) as RestaurantsQuery;
      const cachedPage = force ? null : peekRestaurantsPage(query);
      if (cachedPage) {
        setRestaurants(cachedPage.restaurants);
        setTotal(cachedPage.total);
        setLoading(false);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const page = await fetchRestaurants(query, { force });
        if (gen !== generation.current) return;
        setRestaurants(page.restaurants ?? []);
        setTotal(page.total ?? 0);
      } catch (e: unknown) {
        if (gen !== generation.current) return;
        setError(e instanceof Error ? e.message : 'Failed to load restaurants');
      } finally {
        if (gen === generation.current) setLoading(false);
      }
    },
    [enabled, key]
  );

  useEffect(() => {
    if (!enabled) {
      generation.current += 1;
      setLoading(false);
      return;
    }
    void load(false);
  }, [enabled, load]);

  const hasMore = restaurants.length < total;

  const loadMore = useCallback(async () => {
    if (!enabled || loading || loadingMore || !hasMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      const query = JSON.parse(key) as RestaurantsQuery;
      const page = await fetchRestaurants({ ...query, offset: restaurants.length });
      if (gen !== generation.current) return;
      setRestaurants((prev) => {
        const seen = new Set(prev.map((r) => r.business_location_id));
        return [...prev, ...(page.restaurants ?? []).filter((r) => !seen.has(r.business_location_id))];
      });
      setTotal(page.total ?? 0);
    } catch {
      /* keep what is shown; the next scroll retries */
    } finally {
      if (gen === generation.current) setLoadingMore(false);
    }
  }, [enabled, hasMore, key, loading, loadingMore, restaurants.length]);

  const refetch = useCallback(() => load(true), [load]);

  return { restaurants, total, loading, loadingMore, error, hasMore, loadMore, refetch };
}
