import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Divider, List, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessOrder } from '../../types/business/orders';
import { formatCurrency } from '../../utils/formatters';
import { businessOrderItemsAmount } from '../../utils/businessOrderAmount';
import { paymentPillLabel } from '../../utils/paymentStatusDisplay';
import { OrderStatusHistoryTimeline } from '../../screens/shared/orderDetail/OrderStatusHistoryTimeline';

type Props = {
  order: BusinessOrder;
  locale: string;
  cardStyle?: object;
};

function formatWhen(locale: string, iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Legacy (pre net-pricing) orders on the business order screen. Shows the order date,
 * payment status, the item amount and status history. Never the client's service fee,
 * delivery fee, taxes the business does not receive, or the client receipt
 * (Samuel, 2026-12-13). Net-priced orders show BusinessEarningsCard instead.
 */
export function BusinessLegacyOrderSummaryCard({ order, locale, cardStyle }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const [historyOpen, setHistoryOpen] = useState(false);
  const cur = order.currency || 'XAF';
  const history = order.order_status_history ?? [];
  const itemsAmount = businessOrderItemsAmount(order);

  return (
    <View style={cardStyle ?? undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: borderRadius.sm,
            backgroundColor: colors.primaryTint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <MaterialCommunityIcons name="receipt-text-outline" size={22} color={colors.primary.main} />
        </View>
        <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {t('business.orders.summaryTitle', 'Order summary')}
        </Text>
      </View>
      <Divider style={{ marginBottom: spacing.sm }} />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10, gap: 12 }}>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, flex: 1 }}>
          {t('orders.clientManage.orderDate', 'Order date')}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
          {formatWhen(locale, order.created_at)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10, gap: 12 }}>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, flex: 1 }}>
          {t('orders.clientManage.paymentLabel', 'Payment')}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
          {paymentPillLabel(order.payment_status, t)}
        </Text>
      </View>

      <Divider style={{ marginVertical: spacing.sm }} />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm }}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {t('business.orders.itemsAmount', 'Items amount')}
        </Text>
        <Text variant="headlineSmall" style={{ color: colors.primary.main, fontWeight: '800' }}>
          {formatCurrency(itemsAmount, cur, locale)}
        </Text>
      </View>

      {history.length > 0 ? (
        <List.Accordion
          title={t('orders.clientManage.historyTitle', 'Status history')}
          description={t('orders.clientManage.historyCount', '{{count}} updates', { count: history.length })}
          expanded={historyOpen}
          onPress={() => setHistoryOpen((o) => !o)}
          titleStyle={{ fontWeight: '700', color: colors.text.primary, fontSize: 15 }}
          descriptionStyle={{ color: colors.text.secondary, fontSize: 12 }}
          style={{
            backgroundColor: colors.pageBackground,
            borderRadius: borderRadius.sm,
            marginHorizontal: -4,
            marginBottom: spacing.sm,
          }}
        >
          <OrderStatusHistoryTimeline entries={history} locale={locale} />
        </List.Accordion>
      ) : null}
    </View>
  );
}
