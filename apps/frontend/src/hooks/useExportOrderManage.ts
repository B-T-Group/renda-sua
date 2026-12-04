import { useMemo } from 'react';
import type { ExportOrderManageHandlers } from '../components/export-orders/ExportOrderManagePanel';
import {
  useExportOrders,
  type ExportOrderManageScope,
} from './useExportOrders';

/** Same pipeline actions for admins and for the selling business on its own orders. */
export function useExportOrderManage(
  scope: ExportOrderManageScope,
  id: string
): ExportOrderManageHandlers {
  const { manage } = useExportOrders();
  return useMemo<ExportOrderManageHandlers>(
    () => ({
      review: (decision, notes) =>
        manage(scope, id, 'review', {
          decision,
          notes: notes?.trim() || undefined,
        }),
      quoteAndProforma: async ({ withQuote, leadTimeDays, lines }) => {
        if (withQuote && leadTimeDays) {
          await manage(scope, id, 'manufacturer-quote', { leadTimeDays });
        }
        return manage(scope, id, 'proforma', {
          lines,
          depositRate: 0.4,
          validityDays: 7,
        });
      },
      markReady: () => manage(scope, id, 'mark-ready'),
      ship: (input) => manage(scope, id, 'ship', input),
    }),
    [manage, scope, id]
  );
}
