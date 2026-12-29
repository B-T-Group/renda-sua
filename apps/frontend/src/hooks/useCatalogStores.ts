import type { MerchantPresence } from '../utils/merchantPresence';
import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';
import {
  catalogGeoQueryParams,
  useCatalogGeoParams,
} from './useCatalogGeoParams';
import type { PublicBrowserGeo } from './usePublicBrowserGeo';

export interface CatalogStore {
  business_location_id: string;
  business_id: string;
  name: string;
  city?: string | null;
  logo_url: string | null;
  item_count: number;
  is_verified: boolean;
  can_accept_orders: boolean;
  orders_paused?: boolean;
  /** Detail responses only. */
  presence?: MerchantPresence | null;
  may_delay_confirmation?: boolean;
  is_storefront_visible: boolean;
  distance_meters?: number | null;
  /** Business website (store detail only); null when not set. */
  website_url?: string | null;
}

export function useCatalogStores(options: {
  limit?: number;
  search?: string;
  include_unavailable?: boolean;
  anonymousOrigin?: PublicBrowserGeo | null;
  enabled?: boolean;
  foodOnly?: boolean;
}) {
  const catalogGeo = useCatalogGeoParams();
  const api = useApiClient();
  const [stores, setStores] = useState<CatalogStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const limit = options.limit ?? 12;
  const search = options.search?.trim() || undefined;
  const includeUnavailable = options.include_unavailable ?? false;
  const anonymousOrigin = options.anonymousOrigin;
  const requested = options.enabled !== false;
  const foodOnly = options.foodOnly === true;

  const fetchStores = useCallback(async () => {
    if (!requested) {
      setStores([]);
      setLoading(false);
      return;
    }
    if (!catalogGeo.ready) {
      setLoading(true);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<{
        success: boolean;
        data: { stores: CatalogStore[] };
        message?: string;
      }>('/inventory-items/stores', {
        params: {
          limit,
          ...(search && { search }),
          ...catalogGeoQueryParams(catalogGeo),
          include_unavailable: includeUnavailable,
          ...(foodOnly && { food_only: true }),
          ...(anonymousOrigin && {
            origin_lat: anonymousOrigin.lat,
            origin_lng: anonymousOrigin.lng,
          }),
        },
      });
      if (!data.success) {
        setStores([]);
        setError(data.message || 'Failed to load stores');
        return;
      }
      setStores(data.data?.stores ?? []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load stores');
      setStores([]);
    } finally {
      setLoading(false);
    }
  }, [
    api,
    requested,
    catalogGeo.country_code,
    catalogGeo.state,
    catalogGeo.ready,
    limit,
    search,
    includeUnavailable,
    foodOnly,
    anonymousOrigin,
  ]);

  useEffect(() => {
    void fetchStores();
  }, [fetchStores]);

  return { stores, loading, error, refetch: fetchStores };
}

export function useCatalogStore(
  locationOrBusinessId: string | undefined,
  options: {
    include_unavailable?: boolean;
    owner_preview?: boolean;
    food_only?: boolean;
    anonymousOrigin?: PublicBrowserGeo | null;
    enabled?: boolean;
  } = {}
) {
  const api = useApiClient();
  const [store, setStore] = useState<CatalogStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const includeUnavailable = options.include_unavailable ?? false;
  const ownerPreview = options.owner_preview === true;
  const foodOnly = options.food_only === true;
  const anonymousOrigin = options.anonymousOrigin;
  const enabled =
    options.enabled !== false && Boolean(locationOrBusinessId?.trim());

  const fetchStore = useCallback(async () => {
    if (!enabled || !locationOrBusinessId?.trim()) {
      setStore(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<{
        success: boolean;
        data: { store: CatalogStore };
        message?: string;
      }>(
        `/inventory-items/stores/${encodeURIComponent(locationOrBusinessId.trim())}`,
        {
          params: {
            include_unavailable: includeUnavailable,
            ...(ownerPreview && { owner_preview: true }),
            ...(foodOnly && { food_only: true }),
            ...(anonymousOrigin && {
              origin_lat: anonymousOrigin.lat,
              origin_lng: anonymousOrigin.lng,
            }),
          },
        }
      );
      if (!data.success) {
        setStore(null);
        setError(data.message || 'Store not found');
        return;
      }
      setStore(data.data?.store ?? null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load store');
      setStore(null);
    } finally {
      setLoading(false);
    }
  }, [
    api,
    enabled,
    locationOrBusinessId,
    includeUnavailable,
    ownerPreview,
    foodOnly,
    anonymousOrigin,
  ]);

  useEffect(() => {
    setStore(null);
    void fetchStore();
  }, [fetchStore]);

  return { store, loading, error, refetch: fetchStore };
}
