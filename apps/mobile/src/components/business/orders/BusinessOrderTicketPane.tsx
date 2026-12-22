import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessOrder } from '@/types/business/orders';
import { businessOrderItemsAmount } from '@/utils/businessOrderAmount';
import { formatCurrency } from '@/utils/formatters';
import { counterItemCountLabel, counterServiceLabel } from '@/utils/businessOrderCounterDisplay';
import {
  isCancelledOrderStatus,
  isCompletedOrderStatus,
  isResolvedRefundOrderStatus,
} from '@/utils/orderListGrouping';
import { BusinessOrderItemsCard } from '../BusinessOrderItemsCard';
import { BusinessOrderRowActions } from '../BusinessOrderRowActions';
import { OrderGlanceChips } from '../OrderGlanceChips';

export function BusinessOrderTicketPane({
  order,
  showBack,
  onBack,
  onOpenFull,
  onOrderMutated,
}: {
  order: BusinessOrder | null;
  showBack?: boolean;
  onBack?: () => void;
  onOpenFull: (orderId: string) => void;
  onOrderMutated?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, spacing } = useTheme();
  const shown = order;
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';

  if (!shown) {
    return (
      <View style={{ flex: 1, padding: spacing.md, justifyContent: 'center' }}>
        <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>
          {t('business.orders.counter.pickOrder', 'Select an order to see the items and the next action.')}
        </Text>
      </View>
    );
  }

  const client = [shown.client?.user?.first_name, shown.client?.user?.last_name].filter(Boolean).join(' ');
  const status = shown.current_status ?? '';
  const closed =
    isCompletedOrderStatus(status) ||
    isCancelledOrderStatus(status) ||
    isResolvedRefundOrderStatus(status);

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="order-ticket-pane">
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
        {showBack ? (
          <Pressable accessibilityRole="button" onPress={onBack} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
              {t('business.orders.counter.backToQueue', 'Back to queue')}
            </Text>
          </Pressable>
        ) : null}
        <Text variant="titleLarge" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {counterServiceLabel(shown, t)}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
          {(client || t('business.orders.counter.customer', 'Customer')) + ' · #' + (shown.order_number ?? '')}
        </Text>
        <OrderGlanceChips order={shown} />
        <Text variant="labelLarge" style={{ color: colors.text.primary }}>
          {counterItemCountLabel(shown, t)}
        </Text>
        <BusinessOrderItemsCard
          order={shown}
          locale={locale}
          cardStyle={{ backgroundColor: colors.pageBackground, borderRadius: 12, padding: spacing.sm }}
        />
        <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {formatCurrency(businessOrderItemsAmount(shown), shown.currency || 'XAF', locale)}
        </Text>
        {closed ? (
          <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
            {t('common.orderStatus.' + shown.current_status, shown.current_status ?? '')}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => onOpenFull(shown.id)}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
            {t('business.orders.counter.fullOrder', 'Full order')}
          </Text>
        </Pressable>
      </ScrollView>
      {closed ? null : (
        <View style={{ padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider }}>
          <BusinessOrderRowActions order={shown} onSuccess={onOrderMutated} variant="full" />
        </View>
      )}
    </View>
  );
}
