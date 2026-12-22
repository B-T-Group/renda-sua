import { memo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';
import { Money } from '@/components/common/Money';
import { formatCurrency } from '@/utils/formatters';
import type {
  BusinessSalesItem,
  BusinessSalesSummary,
  OrdersPeriodChoice,
  OrdersSalesView,
} from '@/types/business/orderSales';
import { ITEMS_VIEW_PERIODS, ORDERS_VIEW_PERIODS } from '@/utils/businessOrderSales';

const PERIOD_LABELS: Record<OrdersPeriodChoice, [string, string]> = {
  today: ['business.orders.sales.period.today', 'Today'],
  yesterday: ['business.orders.sales.period.yesterday', 'Yesterday'],
  '7d': ['business.orders.sales.period.7d', '7 days'],
  '30d': ['business.orders.sales.period.30d', '30 days'],
  all: ['business.orders.sales.period.all', 'All'],
};

/** Compact period chips: Today, Yesterday, 7 days, All (Orders) or 30 days (By item). */
export const OrdersPeriodChips = memo(function OrdersPeriodChips({
  view,
  period,
  onSelect,
}: {
  view: OrdersSalesView;
  period: OrdersPeriodChoice;
  onSelect: (period: OrdersPeriodChoice) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const periods: OrdersPeriodChoice[] = view === 'items' ? ITEMS_VIEW_PERIODS : ORDERS_VIEW_PERIODS;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.chipsScroll}
      contentContainerStyle={[styles.chips, { gap: spacing.xs, paddingHorizontal: spacing.md }]}
      testID="orders-period-chips"
    >
      {periods.map((p) => {
        const selected = p === period;
        const [key, fallback] = PERIOD_LABELS[p];
        return (
          <Pressable
            key={p}
            testID={'orders-period-' + p}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onSelect(p)}
            style={[
              styles.chip,
              {
                borderColor: selected ? colors.primary.main : colors.divider,
                backgroundColor: selected ? colors.primaryTint : colors.surface,
              },
            ]}
          >
            <Text
              style={[
                styles.chipLabel,
                { color: selected ? colors.primary.main : colors.text.primary },
              ]}
            >
              {t(key, fallback)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});

/** Two-option switch: Orders | By item. */
export const OrdersSalesViewSwitch = memo(function OrdersSalesViewSwitch({
  view,
  onSelect,
}: {
  view: OrdersSalesView;
  onSelect: (view: OrdersSalesView) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const options: Array<{ id: OrdersSalesView; key: string; fallback: string }> = [
    { id: 'orders', key: 'business.orders.sales.view.orders', fallback: 'Orders' },
    { id: 'items', key: 'business.orders.sales.view.items', fallback: 'By item' },
  ];
  return (
    <View
      testID="orders-sales-view-switch"
      accessibilityRole="tablist"
      style={[styles.segment, { backgroundColor: colors.primaryTint }]}
    >
      {options.map((o) => {
        const selected = o.id === view;
        return (
          <Pressable
            key={o.id}
            testID={'orders-sales-view-' + o.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onSelect(o.id)}
            style={[
              styles.segmentOption,
              selected ? [styles.segmentSelected, { backgroundColor: colors.surface }] : null,
            ]}
          >
            <Text
              style={[
                styles.segmentLabel,
                { color: selected ? colors.primary.main : colors.text.secondary },
              ]}
            >
              {t(o.key, o.fallback)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

/** Orders, items sold and the business's own revenue for the period; item tax apart, only when > 0. */
export const OrdersSalesSummaryStrip = memo(function OrdersSalesSummaryStrip({
  summary,
  currency,
}: {
  summary: BusinessSalesSummary;
  currency: string | null;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const cell = (label: string, value: string, testID: string, accent = false) => (
    <View style={styles.summaryCell} testID={testID}>
      <Text variant="labelMedium" style={{ color: colors.text.secondary }} numberOfLines={1}>
        {label}
      </Text>
      <Text
        variant="titleMedium"
        style={{ color: accent ? colors.cta.main : colors.text.primary, fontWeight: '700' }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
  return (
    <View testID="orders-sales-summary" style={[styles.summary, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <View style={styles.summaryRow}>
        {cell(t('business.orders.sales.summary.orders', 'Orders'), String(summary.orderCount), 'orders-sales-summary-orders')}
        {cell(t('business.orders.sales.summary.items', 'Items sold'), String(summary.totalItemsSold), 'orders-sales-summary-items')}
        {cell(
          t('business.orders.sales.summary.revenue', 'Your sales'),
          formatCurrency(summary.merchantRevenue, currency ?? 'XAF', locale),
          'orders-sales-summary-revenue',
          true
        )}
      </View>
      {summary.itemTaxTotal > 0 ? (
        <Text testID="orders-sales-summary-tax" variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 4 }}>
          {t('business.orders.sales.summary.itemTax', 'Item taxes (separate): {{amount}}', {
            amount: formatCurrency(summary.itemTaxTotal, currency ?? 'XAF', locale),
          })}
        </Text>
      ) : null}
    </View>
  );
});

/** One item + variant sold in the period. */
export const SalesByItemRow = memo(function SalesByItemRow({
  item,
  rank,
  fallbackCurrency,
}: {
  item: BusinessSalesItem;
  rank: number;
  fallbackCurrency: string | null;
}) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius } = useTheme();
  const sold = t('business.orders.sales.item.sold', {
    count: item.quantitySold,
    defaultValue_plural: '{{count}} sold',
    defaultValue: '{{count}} sold',
  });
  const orders = t('business.orders.sales.item.orders', {
    count: item.orderCount,
    defaultValue_plural: '{{count}} orders',
    defaultValue: '{{count}} order',
  });
  return (
    <View
      testID={'sales-item-row-' + rank}
      style={[
        styles.itemRow,
        swiftRadius.card,
        { backgroundColor: colors.surface, borderColor: colors.divider, marginBottom: spacing.xs },
      ]}
    >
      {item.thumbnailUrl ? (
        <Image source={{ uri: item.thumbnailUrl }} style={styles.thumb} testID={'sales-item-thumb-' + rank} />
      ) : (
        <View style={[styles.thumb, styles.thumbPlaceholder, { backgroundColor: colors.primaryTint }]} testID={'sales-item-thumb-placeholder-' + rank}>
          <MaterialCommunityIcons name="image-outline" size={22} color={colors.text.secondary} />
        </View>
      )}
      <View style={styles.itemInfo}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={2}>
          {item.itemName}
        </Text>
        {item.variantName ? (
          <View style={[styles.variantBadge, { backgroundColor: colors.primaryTint }]}>
            <Text variant="labelSmall" style={{ color: colors.primary.main }} numberOfLines={1}>
              {item.variantName}
            </Text>
          </View>
        ) : null}
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }} numberOfLines={1}>
          {sold + ' · ' + orders}
        </Text>
      </View>
      <Money amount={item.merchantRevenue} currency={item.currency ?? fallbackCurrency ?? 'XAF'} size="md" numberOfLines={1} testID={'sales-item-revenue-' + rank} />
    </View>
  );
});

const styles = StyleSheet.create({
  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { alignItems: 'center', paddingVertical: 6 },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  chipLabel: { fontSize: 13, fontWeight: '600', includeFontPadding: false },
  segment: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    marginHorizontal: 12,
    marginTop: 4,
  },
  segmentOption: {
    flex: 1,
    minHeight: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentSelected: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentLabel: { fontSize: 14, fontWeight: '700' },
  summary: {
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  summaryRow: { flexDirection: 'row', gap: 12 },
  summaryCell: { flex: 1, minWidth: 0 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 48, height: 48, borderRadius: 8 },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  itemInfo: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  variantBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, marginTop: 3 },
});
