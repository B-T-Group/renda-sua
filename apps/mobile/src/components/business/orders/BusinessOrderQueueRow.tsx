import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessOrder } from '@/types/business/orders';
import { businessOrderItemsAmount } from '@/utils/businessOrderAmount';
import { waitingDuration } from '@/utils/businessHomeOrders';
import { formatCurrency } from '@/utils/formatters';
import {
  counterItemCountLabel,
  counterLineImage,
  counterOrderOverdue,
  counterQueueLines,
  counterServiceLabel,
} from '@/utils/businessOrderCounterDisplay';
import { OrderGlanceChips } from '../OrderGlanceChips';

const THUMB = 48;

export function BusinessOrderQueueRow({
  order,
  selected,
  onPress,
}: {
  order: BusinessOrder;
  selected: boolean;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const lines = counterQueueLines(order);
  const image = counterLineImage(order.order_items?.[0]);
  const amount = businessOrderItemsAmount(order);
  const client = [order.client?.user?.first_name, order.client?.user?.last_name].filter(Boolean).join(' ');
  const overdue = counterOrderOverdue(order);
  const wait = order.created_at ? waitingDuration(order.created_at, i18n.language) : '';

  return (
    <Pressable
      testID={'order-queue-row-' + order.id}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.row,
        {
          borderColor: selected ? colors.primary.main : colors.divider,
          backgroundColor: selected ? colors.primaryTint : colors.surface,
          borderRadius: borderRadius.md,
          padding: spacing.sm,
          marginBottom: spacing.xs,
        },
      ]}
    >
      <View style={styles.top}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700', flex: 1 }} numberOfLines={1}>
          {counterServiceLabel(order, t)}
        </Text>
        <Text variant="labelMedium" style={{ color: colors.primary.main, fontWeight: '700' }}>
          {'#' + (order.order_number ?? '')}
        </Text>
      </View>
      <View style={styles.meta}>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, flex: 1 }} numberOfLines={1}>
          {client || t('business.orders.counter.customer', 'Customer')}
        </Text>
        {overdue ? (
          <Text variant="labelSmall" style={{ color: colors.error.main, fontWeight: '700' }}>
            {t('business.orders.counter.overdue', 'Overdue')}
          </Text>
        ) : wait ? (
          <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
            {wait}
          </Text>
        ) : null}
      </View>
      <View style={[styles.items, { marginTop: spacing.xs, gap: spacing.sm }]}>
        <View style={[styles.thumb, { backgroundColor: colors.divider, borderRadius: borderRadius.sm }]}>
          {image ? <Image source={{ uri: image }} style={styles.thumbImage} resizeMode="cover" /> : null}
          {lines.moreCount + lines.lines.length > 1 ? (
            <View style={[styles.badge, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
              <Text variant="labelSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
                {'+' + Math.max(0, (order.order_items?.length ?? 1) - 1)}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
            {counterItemCountLabel(order, t)}
          </Text>
          {lines.lines.map((line, index) => (
            <Text key={index} variant="bodyMedium" style={{ color: colors.text.primary }} numberOfLines={1}>
              {line}
            </Text>
          ))}
          {lines.moreCount > 0 ? (
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('business.orders.counter.moreItems', '+{{count}} more', { count: lines.moreCount })}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ marginTop: spacing.xs }}>
        <OrderGlanceChips order={order} />
      </View>
      <Text variant="labelMedium" style={{ color: colors.text.primary, marginTop: spacing.xs, fontWeight: '700' }}>
        {formatCurrency(amount, order.currency || 'XAF', locale)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, minHeight: 72 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  items: { flexDirection: 'row', alignItems: 'flex-start' },
  thumb: { width: THUMB, height: THUMB, overflow: 'hidden' },
  thumbImage: { width: THUMB, height: THUMB },
  badge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
});
