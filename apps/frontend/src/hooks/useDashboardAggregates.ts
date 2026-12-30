import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiClient } from './useApiClient';
import { rememberOwnBoostBusiness } from './useBusinessBoosts';
import { useBusinessOrdersLiveRevision } from './useBusinessOrdersLive';
import {
  dashboardCacheKeys,
  getDashboardCacheGeneration,
  isDashboardCacheFresh,
  readDashboardCache,
  shareInflight,
  writeDashboardCache,
} from '../utils/dashboardDataCache';

export interface TopViewedProduct {
  inventoryItemId: string;
  itemId: string;
  itemName: string;
  imageUrl: string | null;
  viewsCount: number;
}

export interface DashboardAggregates {
  ordersTotal: number;
  ordersByStatus: Record<string, number>;
  pendingCashReconciliationCount: number;
  itemCount: number;
  rentalItemCount: number;
  locationCount: number;
  inventoryCount: number;
  pendingFailedDeliveriesCount: number;
  /** Distinct clients who ordered or rented from this business. */
  uniqueClientCount: number;
  totalProductViews: number;
  productViewsLast7d: number;
  /** All-time shopper likes on the business's active sale items. */
  totalItemLikes?: number;
  topViewedProducts: TopViewedProduct[];
  clientCount?: number;
  agentsVerified?: number;
  agentsUnverified?: number;
  businessesVerified?: number;
  businessesNotVerified?: number;
  approvedItemCount?: number;
  approvedRentalCount?: number;
  hasLogo?: boolean;
  hasOperatingHours?: boolean;
  lastCatalogItemAt?: string | null;
  itemsNeedingAiCleanupCount?: number;
  pendingItemCount?: number;
  rejectedItemCount?: number;
  topViewedOutOfStockCount?: number;
  conditionDeclines90d?: number | null;
  pickupsReached90d?: number | null;
  tipsRemindersEnabled?: boolean;
  /** Rental share of pendingItemCount / rejectedItemCount (those totals include rentals). */
  pendingRentalCount?: number;
  rejectedRentalCount?: number;
  /** The declined sale item, set only when exactly one sale item is declined. */
  rejectedItemId?: string | null;
  /** Today in the owner's timezone; sale orders only (rentals excluded). */
  salesToday?: number;
  ordersToday?: number;
  /** Last 7 calendar days including today, owner's zone; same rules as salesToday. */
  salesLast7d?: number;
  ordersLast7d?: number;
  /** Views (item x viewer rows) whose last view is today / in the last 7 calendar days. */
  productViewsToday?: number;
  productViews7d?: number;
  /** Shopper likes created today / in the last 7 calendar days. */
  itemLikesToday?: number;
  itemLikesLast7d?: number;
  rentalHandoversToday?: number;
  rentalReturnsToday?: number;
  boostEligibility?: import('../utils/boostEligibility').BoostEligibility | null;
  approvedReelCount?: number;
  reelCount?: number;
  reelViewCount?: number;
  reelLikeCount?: number;
}


type AggregatesResponse = { success: boolean; data: DashboardAggregates };

/**
 * GET /dashboard/aggregates, shared across the business dashboard screens:
 * paints from the cache, skips the request when the cached copy is fresh,
 * and dedupes concurrent requests. Live order updates refetch silently.
 */
export function useDashboardAggregates(businessId: string | undefined) {
  const apiClient = useApiClient();
  const key = businessId ? dashboardCacheKeys.aggregates(businessId) : null;
  const cached = key ? readDashboardCache<DashboardAggregates>(key) : null;
  const [data, setData] = useState<DashboardAggregates | null>(cached?.value ?? null);
  const [loading, setLoading] = useState(false);
  /** True once the aggregates are known (cache) or the first request has settled. */
  const [loaded, setLoaded] = useState(!!cached);
  const [error, setError] = useState<string | null>(null);

  const fetchAggregates = useCallback(async (silent = false) => {
    if (!apiClient || !key) {
      if (!silent) {
        setData(null);
        setLoading(false);
      }
      return;
    }
    const hit = readDashboardCache<DashboardAggregates>(key);
    if (hit) setData(hit.value);
    const quiet = silent || !!hit;
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    const gen = getDashboardCacheGeneration();
    try {
      const response = await shareInflight(key, () =>
        apiClient.get<AggregatesResponse>('/dashboard/aggregates')
      );
      if (gen !== getDashboardCacheGeneration()) return;
      if (response.data.success && response.data.data) {
        rememberOwnBoostBusiness(businessId);
        writeDashboardCache(key, response.data.data, gen);
        setData(response.data.data);
        setError(null);
      } else if (!quiet) {
        setData(null);
      }
    } catch (err: any) {
      if (!quiet) {
        setError(err?.response?.data?.error ?? err?.message ?? 'Failed to load dashboard');
        setData(null);
      }
    } finally {
      if (!quiet) setLoading(false);
      setLoaded(true);
    }
  }, [apiClient, key, businessId]);

  const liveRevision = useBusinessOrdersLiveRevision();
  const seenRevision = useRef(liveRevision);

  useEffect(() => {
    rememberOwnBoostBusiness(businessId);
    if (key && isDashboardCacheFresh(key)) {
      setData(readDashboardCache<DashboardAggregates>(key)?.value ?? null);
      return;
    }
    void fetchAggregates();
  }, [fetchAggregates, key, businessId]);

  useEffect(() => {
    if (liveRevision === seenRevision.current) return;
    seenRevision.current = liveRevision;
    void fetchAggregates(true);
  }, [fetchAggregates, liveRevision]);

  return {
    aggregates: data,
    loading,
    loaded,
    error,
    refresh: fetchAggregates,
  };
}
