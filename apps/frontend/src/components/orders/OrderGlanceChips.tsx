import { Chip, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { canSignalArrival, hasArrived } from '../../utils/orderArrived';
import { clientTableLabel, tableCore } from '../../utils/orderTable';

type GlanceOrder = {
  eat_in?: boolean | null;
  eat_in_unavailable?: boolean | null;
  current_status?: string | null;
  client_arrived_at?: string | null;
  table_label?: string | null;
  payment_status?: string | null;
};

export function OrderGlanceChips({ order }: { order: GlanceOrder }) {
  const { t } = useTranslation();
  const table = clientTableLabel(order);
  const paid =
    order.payment_status === 'paid' || order.payment_status === 'authorized';
  const unpaid = order.payment_status === 'pending' || order.payment_status === 'unpaid';

  return (
    <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" data-testid="order-glance-chips">
      {hasArrived(order) ? (
        <Chip size="small" color="success" label={t('orders.arrived.badge', 'Arrived')} />
      ) : canSignalArrival(order) ? (
        <Chip size="small" variant="outlined" label={t('orders.arrived.notCheckedIn', 'Not checked in')} />
      ) : null}
      {paid ? (
        <Chip size="small" color="success" variant="outlined" label={t('orders.glance.paid', 'Paid')} />
      ) : unpaid ? (
        <Chip size="small" color="warning" variant="outlined" label={t('orders.glance.unpaid', 'Unpaid')} />
      ) : null}
      {table ? (
        <Chip
          size="small"
          label={t('orders.glance.table', 'Table {{table}}', { table: tableCore(table) })}
        />
      ) : null}
    </Stack>
  );
}
