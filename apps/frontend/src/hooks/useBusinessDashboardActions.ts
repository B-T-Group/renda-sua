import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from './useApiClient';
import {
  dashboardCacheKeys,
  getDashboardCacheGeneration,
  isDashboardCacheFresh,
  readDashboardCache,
  shareInflight,
  writeDashboardCache,
} from '../utils/dashboardDataCache';

type ActionDto = {
  kind?: string;
  count?: number;
  primaryLabel?: string | null;
};

const TITLE_KEYS: Record<string, [string, string]> = {
  item_rejected: ['actionsNeeded.business.itemRejected.title', 'Items rejected'],
  rental_rejected: [
    'actionsNeeded.business.rentalRejected.title',
    'Rental listings rejected',
  ],
  item_proposal_pending: [
    'actionsNeeded.business.itemProposal.title',
    'Items waiting for approval',
  ],
  rental_proposal_pending: [
    'actionsNeeded.business.rentalProposal.title',
    'Rental listings waiting for approval',
  ],
  orders_pending: [
    'actionsNeeded.business.ordersPending.title',
    'Orders waiting for you',
  ],
  failed_deliveries: [
    'actionsNeeded.business.failedDeliveries.title',
    'Failed deliveries',
  ],
  cash_reconciliation: [
    'actionsNeeded.business.cashReconciliation.title',
    'Cash to collect',
  ],
  location_transfer_pending: [
    'actionsNeeded.business.locationTransferPending.title',
    'Location transfer to review',
  ],
  ai_image_cleanup_ready: [
    'actionsNeeded.business.aiImageCleanupReady.title',
    'AI photos are ready',
  ],
};

type ActionsResponse = { success?: boolean; data?: { actions?: ActionDto[] } };

/** GET /dashboard/actions for business Home and To-do (shared cache + in-flight dedupe). */
export function useBusinessDashboardActions() {
  const api = useApiClient();
  const { t } = useTranslation();
  const key = dashboardCacheKeys.actions;
  const [raw, setRaw] = useState<ActionDto[]>(
    () => readDashboardCache<ActionDto[]>(key)?.value ?? []
  );
  /** True once actions are known: from the cache, or after the first request settles. */
  const [loaded, setLoaded] = useState(() => !!readDashboardCache<ActionDto[]>(key));

  const refresh = useCallback(async () => {
    if (!api) return;
    const gen = getDashboardCacheGeneration();
    try {
      const res = await shareInflight(key, () => api.get<ActionsResponse>('/dashboard/actions'));
      if (gen !== getDashboardCacheGeneration()) return;
      const actions = res.data?.data?.actions ?? [];
      writeDashboardCache(key, actions, gen);
      setRaw(actions);
    } catch {
      if (!readDashboardCache(key)) setRaw([]);
    } finally {
      setLoaded(true);
    }
  }, [api, key]);

  useEffect(() => {
    if (isDashboardCacheFresh(key)) return;
    void refresh();
  }, [key, refresh]);

  const items = useMemo(
    () =>
      raw.map((action) => {
        const keys = action.kind ? TITLE_KEYS[action.kind] : undefined;
        const title = keys
          ? t(keys[0], keys[1])
          : (action.primaryLabel ?? '').trim();
        return { kind: action.kind, title, count: action.count ?? 1 };
      }),
    [raw, t]
  );

  return { items, loaded, refresh };
}
