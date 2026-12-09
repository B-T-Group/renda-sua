import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOrdersApi } from '../../contexts/OrdersApiContext';
import type { BusinessOrder } from '../../types/business/orders';
import {
  canAssignOrderTable,
  showBusinessTableCard,
  tableCore,
  tableErrorCopy,
} from '../../utils/orderTable';
import { OrderTableCard } from '../orders/OrderTableCard';
import { locationTableErrorCopy } from '../../utils/locationTables';
import { BusinessAssignTableSheet } from './BusinessAssignTableSheet';

/** Business order details: table card + assign/change sheet (eat-in only). */
export function BusinessOrderTableSection({
  order,
  onSaved,
  onNotify,
}: {
  order: BusinessOrder;
  onSaved: () => void;
  onNotify: (message: string) => void;
}) {
  const { t } = useTranslation();
  const ordersApi = useOrdersApi();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!showBusinessTableCard(order)) return null;
  const table = order.table_label?.trim() || null;
  const kitchenHasIt = ['confirmed', 'preparing'].includes(order.current_status ?? '');
  const hint = !kitchenHasIt
    ? null
    : table
      ? t('orders.eatInTable.serveHint', 'Serve it at Table {{table}}, then mark it ready.', {
          table: tableCore(table),
        })
      : t('orders.eatInTable.addHint', 'Add the table so the customer knows where to sit.');

  const submit = async (next: string | null, tableId: string | null = null) => {
    setBusy(true);
    setError(null);
    try {
      await ordersApi.assignTable(order.id, next, tableId);
      setOpen(false);
      onNotify(
        next
          ? t('orders.eatInTable.saved', 'Table saved. The customer was told.')
          : t('orders.eatInTable.removed', 'Table removed.')
      );
      onSaved();
    } catch (e: unknown) {
      const code = (e as { code?: string } | null)?.code;
      const copy = tableErrorCopy(code) ?? locationTableErrorCopy(code);
      setError(
        copy
          ? t(copy.key, copy.fallback)
          : t('orders.eatInTable.saveFailed', 'Could not save the table. Try again.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <OrderTableCard
        role="business"
        table={table}
        canEdit={canAssignOrderTable(order)}
        hint={hint}
        onEdit={() => {
          setError(null);
          setOpen(true);
        }}
      />
      <BusinessAssignTableSheet
        visible={open}
        initialTable={table}
        initialTableId={order.table_id ?? null}
        locationId={order.business_location_id}
        orderId={order.id}
        busy={busy}
        error={error}
        onDismiss={() => setOpen(false)}
        onSubmit={submit}
      />
    </>
  );
}
