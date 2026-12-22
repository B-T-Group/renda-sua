import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { StatusPill } from '../common/StatusPill';
import { canSignalArrival, hasArrived, type OrderArrivedLike } from '../../utils/orderArrived';
import { clientTableLabel, tableCore } from '../../utils/orderTable';
import { OrderArrivedBadge } from './OrderArrivedBadge';

type GlanceOrder = OrderArrivedLike & {
  table_label?: string | null;
  payment_status?: string | null;
};

/** Arrived / not checked in, paid, and table — visible on iPad order rows. */
export function OrderGlanceChips({ order }: { order: GlanceOrder }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const table = clientTableLabel(order);
  const paid =
    order.payment_status === 'paid' || order.payment_status === 'authorized';
  const unpaid =
    order.payment_status === 'pending' || order.payment_status === 'unpaid';

  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, maxWidth: '100%', alignSelf: 'stretch' }}
      testID="order-glance-chips"
    >
      {hasArrived(order) ? <OrderArrivedBadge order={order} /> : null}
      {canSignalArrival(order) ? (
        <StatusPill
          compact
          label={t('orders.arrived.notCheckedIn', 'Not checked in')}
          backgroundColor={colors.warningTint}
          textColor={colors.warning.dark}
        />
      ) : null}
      {paid ? (
        <StatusPill
          compact
          label={t('orders.glance.paid', 'Paid')}
          backgroundColor={colors.successTint}
          textColor={colors.success.dark}
        />
      ) : unpaid ? (
        <StatusPill
          compact
          label={t('orders.glance.unpaid', 'Unpaid')}
          backgroundColor={colors.warningTint}
          textColor={colors.warning.dark}
        />
      ) : null}
      {table ? (
        <StatusPill
          compact
          label={t('orders.glance.table', 'Table {{table}}', { table: tableCore(table) })}
          backgroundColor={colors.primaryTint}
          textColor={colors.primary.main}
        />
      ) : null}
    </View>
  );
}
