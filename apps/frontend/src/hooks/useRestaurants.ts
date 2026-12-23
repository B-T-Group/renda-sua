import type { AxiosInstance } from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiClient } from './useApiClient';
import { catalogGeoQueryParams, useCatalogGeoParams } from './useCatalogGeoParams';
import type { PublicBrowserGeo } from './usePublicBrowserGeo';
import type { RestaurantMenu, RestaurantRow, RestaurantsPage } from '../types/restaurants';

export const RESTAURANTS_PAGE_SIZE = 20;

type ListState = {
  restaurants: RestaurantRow[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
};

const EMPTY: ListState = {
  restaurants: [],
  total: 0,
  loading: true,
  loadingMore: false,
  error: null,
};

/**
 * Paged restaurant list for the Food page. One request per page; a new search,
 * market or origin resets to the first page. Appending never refetches earlier pages.
 */
export function useRestaurants(options: {
  search?: string;
  anonymousOrigin?: PublicBrowserGeo | null;
  enabled?: boolean;
}) {
  const api = useApiClient();
  const geo = useCatalogGeoParams();
  const search = options.search?.trim() || undefined;
  const origin = options.anonymousOrigin;
  const enabled = options.enabled !== false;
  const [state, setState] = useState<ListState>(EMPTY);
  const requestSeq = useRef(0);

  const fetchPage = useCallback(
    async (offset: number) => {
      if (!enabled || !geo.ready) return;
      const seq = ++requestSeq.current;
      setState((prev) =>
        offset === 0
          ? { ...EMPTY, loading: true }
          : { ...prev, loadingMore: true, error: null }
      );
      try {
        const { data } = await api.get<{ success: boolean; data: RestaurantsPage; message?: string }>(
          '/restaurants',
          {
            params: {
              limit: RESTAURANTS_PAGE_SIZE,
              offset,
              ...(search && { q: search }),
              ...catalogGeoQueryParams(geo),
              ...(origin && { origin_lat: origin.lat, origin_lng: origin.lng }),
            },
          }
        );
        if (seq !== requestSeq.current) return;
        if (!data.success) {
          setState((prev) => ({ ...prev, loading: false, loadingMore: false, error: data.message || 'Failed to load restaurants' }));
          return;
        }
        const rows = data.data?.restaurants ?? [];
        setState((prev) => {
          const base = offset === 0 ? [] : prev.restaurants;
          const seen = new Set(base.map((r) => r.business_location_id));
          return {
            restaurants: [...base, ...rows.filter((r) => !seen.has(r.business_location_id))],
            total: data.data?.total ?? rows.length,
            loading: false,
            loadingMore: false,
            error: null,
          };
        });
      } catch (e: unknown) {
        if (seq !== requestSeq.current) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          loadingMore: false,
          error: e instanceof Error ? e.message : 'Failed to load restaurants',
        }));
      }
    },
    // geo fields are listed individually so a new object identity does not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, enabled, geo.ready, geo.country_code, geo.state, search, origin]
  );

  useEffect(() => {
    void fetchPage(0);
  }, [fetchPage]);

  const hasMore = state.restaurants.length < state.total;
  const loadMore = useCallback(() => {
    if (!hasMore || state.loading || state.loadingMore) return;
    void fetchPage(state.restaurants.length);
  }, [fetchPage, hasMore, state.loading, state.loadingMore, state.restaurants.length]);

  return { ...state, hasMore, loadMore, refetch: () => fetchPage(0) };
}

export type RestaurantMenuStatus = 'loading' | 'found' | 'not_restaurant' | 'error';

/** Short-lived cache so the store route check and the restaurant page share one request. */
const MENU_CACHE_TTL_MS = 60_000;
const menuCache = new Map<string, { at: number; promise: Promise<RestaurantMenu | null> }>();

export function clearRestaurantMenuCache() {
  menuCache.clear();
}

export function fetchRestaurantMenu(
  api: Pick<AxiosInstance, 'get'>,
  locationId: string,
  origin?: PublicBrowserGeo | null,
  force = false
): Promise<RestaurantMenu | null> {
  const key = [locationId, origin?.lat ?? '', origin?.lng ?? ''].join('|');
  const hit = menuCache.get(key);
  if (!force && hit && Date.now() - hit.at < MENU_CACHE_TTL_MS) return hit.promise;
  const promise = api
    .get<{ success: boolean; data: RestaurantMenu }>(
      '/restaurants/' + encodeURIComponent(locationId) + '/menu',
      {
        params: origin ? { origin_lat: origin.lat, origin_lng: origin.lng } : {},
      }
    )
    .then((res) => (res.data?.success ? res.data.data ?? null : null))
    .catch((e: unknown) => {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 400) return null;
      menuCache.delete(key);
      throw e;
    });
  menuCache.set(key, { at: Date.now(), promise });
  return promise;
}

export function useRestaurantMenu(
  locationId: string | undefined,
  options: { anonymousOrigin?: PublicBrowserGeo | null; enabled?: boolean } = {}
) {
  const api = useApiClient();
  const enabled = options.enabled !== false && Boolean(locationId?.trim());
  const origin = options.anonymousOrigin;
  const [menu, setMenu] = useState<RestaurantMenu | null>(null);
  const [status, setStatus] = useState<RestaurantMenuStatus>('loading');

  useEffect(() => {
    if (!enabled || !locationId) {
      setStatus('loading');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    fetchRestaurantMenu(api, locationId.trim(), origin)
      .then((data) => {
        if (cancelled) return;
        setMenu(data);
        setStatus(data ? 'found' : 'not_restaurant');
      })
      .catch(() => {
        if (cancelled) return;
        setMenu(null);
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [api, enabled, locationId, origin]);

  const refetch = useCallback(() => {
    if (!locationId) return;
    clearRestaurantMenuCache();
    void fetchRestaurantMenu(api, locationId.trim(), origin, true)
      .then((data) => {
        setMenu(data);
        setStatus(data ? 'found' : 'not_restaurant');
      })
      .catch(() => {
        setMenu(null);
        setStatus('error');
      });
  }, [api, locationId, origin]);

  return { menu, status, refetch };
}
