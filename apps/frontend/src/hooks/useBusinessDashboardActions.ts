import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from './useApiClient';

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

export function useBusinessDashboardActions() {
  const api = useApiClient();
  const { t } = useTranslation();
  const [raw, setRaw] = useState<ActionDto[]>([]);

  const refresh = useCallback(async () => {
    if (!api) return;
    try {
      const res = await api.get<{
        success?: boolean;
        data?: { actions?: ActionDto[] };
      }>('/dashboard/actions');
      setRaw(res.data?.data?.actions ?? []);
    } catch {
      setRaw([]);
    }
  }, [api]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  return { items, refresh };
}
