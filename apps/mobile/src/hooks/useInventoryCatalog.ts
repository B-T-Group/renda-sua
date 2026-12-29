import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchAuthenticatedInventoryItems,
  fetchPublicInventoryItems,
} from '../services/inventoryItemsApi';
import type {
  CatalogInventoryItem,
  DiscoverySortMode,
  InventorySortMode,
  SortControlState,
} from '../types/inventoryCatalog';
import type { CatalogStore } from '../types/stores';
import { filterFoodCatalogItems } from '../utils/foodAvailability';
import { useRefreshOnPricingChange } from './useRefreshOnPricingChange';

const PAGE_SIZE = 25;
/** Page size of the Shop browse feed and search results. */
export const BROWSE_PAGE_SIZE = 50;

export interface UseInventoryCatalogOptions {
  search: string;
  sort: InventorySortMode | DiscoverySortMode;
  countryCode?: string;
  state?: string;
  origin?: { lat: number; lng: number } | null;
  category?: string;
  subcategory?: string;
  brand?: string;
  business_name?: string;
  collection?: string;
  business_id?: string;
  business_location_id?: string;
  /** Merchant preview: include unavailable / bypass visibility when owner. */
  owner_preview?: boolean;
  /** Restrict the list to cooked food sold by restaurants (the Food tab). */
  food_only?: boolean;
  /** Only export_available items for the viewer market. */
  export_only?: boolean;
  /** With export_only: exports shipped FROM this country (not into the viewer market). */
  origin_country?: string;
  /** When true, GET /inventory-items uses Bearer + active persona (client catalog). */
  withAuth?: boolean;
  /**
   * When false the hook skips fetching and returns an empty loading state.
   * Defaults to true. Use to defer the first fetch until prerequisites (e.g.
   * supported-country list) are ready.
   */
  enabled?: boolean;
  /**
   * Prerequisites (e.g. the device location check) are still settling and the first
   * fetch is deferred via `enabled: false`. Keeps `loading` true so the screen shows
   * its skeleton instead of the empty state.
   */
  pending?: boolean;
  /** When true (discovery flag on), send include_unavailable=true so sold-out items appear after in-stock ones. */
  includeUnavailable?: boolean;
  /** Items per request. Defaults to 25. */
  pageSize?: number;
  /** Ask the API to keep similar items together within each page (default unfiltered browse only). */
  clusterSimilar?: boolean;
}

export function useInventoryCatalog({
  search,
  sort,
  countryCode,
  state,
  origin,
  category,
  subcategory,
  brand,
  business_name,
  collection,
  business_id,
  business_location_id,
  owner_preview,
  food_only,
  export_only,
  origin_country,
  withAuth = false,
  enabled = true,
  pending = false,
  includeUnavailable = false,
  pageSize = PAGE_SIZE,
  clusterSimilar = false,
}: UseInventoryCatalogOptions) {
  const [items, setItems] = useState<CatalogInventoryItem[]>([]);
  const [matchedStores, setMatchedStores] = useState<CatalogStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [effectiveSort, setEffectiveSort] = useState<DiscoverySortMode | undefined>(undefined);
  const [sortControl, setSortControl] = useState<SortControlState | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);
  // Home lanes (Shop / Food / Exports) share one mounted catalog on client Home, so the
  // previous lane's rows would stay visible until the new lane's first page arrives.
  // Clear them during render on a lane change so the skeleton shows right away.
  const laneKey = [
    food_only === true ? 'food' : 'shop',
    export_only === true ? `export:${origin_country?.trim().toUpperCase() ?? ''}` : '',
  ].join('|');
  const [activeLaneKey, setActiveLaneKey] = useState(laneKey);
  if (laneKey !== activeLaneKey) {
    setActiveLaneKey(laneKey);
    setItems([]);
    setMatchedStores([]);
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setPage(1);
    setTotalPages(0);
    setTotal(0);
  }

  const runFetch = useCallback(
    async (nextPage: number, append: boolean) => {
      if (!enabled) return;
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const fetchList = withAuth ? fetchAuthenticatedInventoryItems : fetchPublicInventoryItems;
        const envelope = await fetchList(
          {
            page: nextPage,
            limit: pageSize,
            search: search.trim() || undefined,
            sort,
            ...(countryCode && { country_code: countryCode }),
            ...(state?.trim() && { state: state.trim() }),
            ...(origin && { origin_lat: origin.lat, origin_lng: origin.lng }),
            ...(category?.trim() && { category: category.trim() }),
            ...(subcategory?.trim() && { subcategory: subcategory.trim() }),
            ...(brand?.trim() && { brand: brand.trim() }),
            ...(business_name?.trim() && { business_name: business_name.trim() }),
            ...(business_id?.trim() && { business_id: business_id.trim() }),
            ...(business_location_id?.trim() && {
              business_location_id: business_location_id.trim(),
            }),
            ...(owner_preview === true && { owner_preview: true }),
            ...(collection?.trim() && { collection: collection.trim() }),
            ...(food_only === true && { food_only: true }),
            ...(export_only === true && { export_only: true }),
            ...(export_only === true &&
              origin_country?.trim() && { origin_country: origin_country.trim().toUpperCase() }),
            ...(includeUnavailable && { include_unavailable: true }),
            ...(clusterSimilar && { cluster_similar: true }),
          },
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        if (!envelope.success) {
          setError(envelope.message || 'Request failed');
          return;
        }
        const {
          items: chunk,
          totalPages: tp,
          total: t,
          discovery,
          matched_stores,
        } = envelope.data;
        const visible =
          food_only === true ? filterFoodCatalogItems(chunk) : chunk;
        // If the API ignored food_only, do not keep a marketplace-sized total
        // or page in more non-food rows.
        const leakedNonFood = food_only === true && visible.length !== chunk.length;
        setTotalPages(leakedNonFood ? 1 : tp);
        setTotal(leakedNonFood ? visible.length : t);
        setPage(nextPage);
        setItems((prev) => (append ? [...prev, ...visible] : visible));
        if (!append) {
          setMatchedStores(matched_stores ?? []);
        }
        setEffectiveSort(discovery?.sort);
        setSortControl(discovery?.sort_control);
      } catch (e: unknown) {
        if (controller.signal.aborted) return;
        if (e instanceof Error && e.name === 'AbortError') return;
        const msg = e instanceof Error ? e.message : 'Failed to load';
        setError(msg);
        if (!append) {
          setItems([]);
          setMatchedStores([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      search,
      sort,
      countryCode,
      state,
      origin?.lat,
      origin?.lng,
      category,
      subcategory,
      brand,
      business_name,
      business_id,
      business_location_id,
      owner_preview,
      collection,
      food_only,
      export_only,
      origin_country,
      withAuth,
      enabled,
      includeUnavailable,
      pageSize,
      clusterSimilar,
    ]
  );

  useEffect(() => {
    if (!enabled) {
      abortRef.current?.abort();
      abortRef.current = null;
      setItems([]);
      setMatchedStores([]);
      setLoading(pending);
      setLoadingMore(false);
      setPage(1);
      setTotalPages(0);
      setTotal(0);
      return;
    }
    setPage(1);
    void runFetch(1, false);
    return () => {
      abortRef.current?.abort();
    };
  }, [runFetch, enabled, pending]);

  const loadMore = useCallback(() => {
    if (loading || loadingMore || page >= totalPages) return;
    void runFetch(page + 1, true);
  }, [loading, loadingMore, page, totalPages, runFetch]);

  const refetch = useCallback(() => runFetch(1, false), [runFetch]);
  const markPricingFresh = useRefreshOnPricingChange(refetch, enabled);
  useEffect(() => {
    markPricingFresh();
  }, [runFetch, enabled, markPricingFresh]);

  return {
    items,
    matchedStores,
    loading,
    loadingMore,
    error,
    page,
    totalPages,
    total,
    loadMore,
    refetch,
    effectiveSort,
    sortControl,
  };
}
