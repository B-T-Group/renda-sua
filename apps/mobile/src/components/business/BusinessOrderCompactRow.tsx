import { useMemo, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { shadows } from '../../theme/shadows';
import type { BusinessOrder } from '../../types/business/orders';
import { Money } from '../common/Money';
import { StatusPill } from '../common/StatusPill';
import { foodServiceStyle } from '../../utils/cookedFoodOrder';
import { formatCurrency } from '../../utils/formatters';
import { businessOrderItemsAmount } from '../../utils/businessOrderAmount';
import { businessOrderCardAmounts } from '../../utils/businessOrderCardAmounts';
import {
  clockLabel,
  homeOrderCardFacts,
  homeOrderStatusCopy,
  isCashReconciliationOrder,
  isLiveHomeOrder,
  waitingDuration,
} from '../../utils/businessHomeOrders';
import { formatOrderTimeWindowLabel } from '../../utils/businessOrderListDisplay';
import { orderItemImageUrl, orderStatusStripeColor } from '../../utils/clientOrderListDisplay';
import type { OrdersListLayout } from '../../utils/ordersListLayout';
import { BusinessOrderRowActions } from './BusinessOrderRowActions';
import { isCashAtPickupOrder } from '../../utils/cashAtPickup';
import { OrderGlanceChips } from './OrderGlanceChips';

/**
 * Column widths shared by the table rows and the table header, so they always line up.
 * table (iPad portrait): Order + client | Items + status | When | Your price | main action.
 * wide (iPad landscape): Order | Client | Items | When (+ arrived / check-in chips) | Your price | Status | Decline + main action.
 * The wide Order column is only 96pt, too narrow for the "Arrived · 2:16 PM" pill, which used to
 * wrap and spill into the Client column; on wide the glance chips sit under When instead.
 */
const COLS = {
  table: { order: 176, when: 128, amount: 100, actions: 150 },
  wide: { order: 96, when: 196, amount: 132, status: 140, actions: 250 },
} as const;

export interface BusinessOrderCompactRowProps {
  order: BusinessOrder;
  layout: OrdersListLayout;
  onPressDetails: () => void;
  onOrderMutated?: () => void;
  /** Period lists: no inline actions (the lightweight sales rows lack the fields actions need). */
  hideActions?: boolean;
  /** All-locations view: show the store name on the row. */
  showLocation?: boolean;
}

/**
 * One order as one slim row. Phones: two or three short lines with the amount and the main
 * action on the right. Tablets: a table row. Tapping the row opens the full details; the
 * buttons act without opening it. Money is what the business sees: its own price (and, on
 * wide screens, what it earns), never the client's service fee.
 */
export function BusinessOrderCompactRow({
  order,
  layout,
  onPressDetails,
  onOrderMutated,
  hideActions = false,
  showLocation = false,
}: BusinessOrderCompactRowProps) {
  const { t, i18n } = useTranslation();
  const [itemsOpen, setItemsOpen] = useState(false);
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const { colors, spacing, swiftRadius } = useTheme();

  const status = order.current_status || 'unknown';
  const stripe = orderStatusStripeColor(status, colors);
  const facts = useMemo(() => homeOrderCardFacts(order), [order]);
  const amount = businessOrderItemsAmount(order);
  const currency = order.currency || 'XAF';
  const live = isLiveHomeOrder(order);
  const pending = status === 'pending' && !isCashReconciliationOrder(order);
  const clientName = [order.client?.user?.first_name, order.client?.user?.last_name]
    .filter(Boolean)
    .join(' ');
  const itemLine = [
    facts.itemName ? facts.quantity + '× ' + facts.itemName : t('business.home.orders.card.itemFallback', 'Item'),
    facts.moreItems > 0 && !itemsOpen ? '+' + facts.moreItems : null,
  ]
    .filter(Boolean)
    .join(' ');
  const locationLabel = showLocation ? order.business_location?.name?.trim() : '';
  const thumb = order.order_items?.[0] ? orderItemImageUrl(order.order_items[0]) : null;
  const extraLines = itemsOpen ? (order.order_items ?? []).slice(1) : [];

  let statusLabel: string;
  if (pending) {
    statusLabel = t('business.orders.row.waiting', 'Waiting {{duration}}', {
      duration: waitingDuration(order.created_at, i18n.language),
    });
  } else if (live) {
    const copy = homeOrderStatusCopy(order, '');
    statusLabel = t(copy.key, copy.defaultValue, copy.options);
  } else {
    statusLabel = t('common.orderStatus.' + status, status.replace(/_/g, ' '));
  }
  const needsYouStatus = pending || isCashReconciliationOrder(order);

  const slot = facts.dueAt ? null : formatOrderTimeWindowLabel(order, locale);
  const dueTime = facts.dueAt ? clockLabel(facts.dueAt, i18n.language) : '';
  const timing = facts.dueAt
    ? layout !== 'wide'
      ? t('business.orders.row.dueShort', 'Due {{time}}', { time: dueTime })
      : t('business.home.orders.card.dueBy', 'Due by {{time}}', { time: dueTime })
    : order.fulfillment_timing === 'asap'
      ? null
      : slot;
  const fulfillmentLabel = t('business.dashboard.activeOrders.fulfillment.' + facts.fulfillment, facts.fulfillment);
  const fulfillmentIcon =
    facts.fulfillment === 'pickup' ? 'store-marker-outline' : facts.fulfillment === 'shipping' ? 'truck-cargo-container' : 'bike';
  const foodStyle = foodServiceStyle(order);
  const foodStyleLabel = foodStyle
    ? foodStyle === 'eat_in'
      ? t('orders.eatIn.eatIn', 'Eat in')
      : t('orders.eatIn.takeOut', 'Take out')
    : null;
  const a11y = t('business.orders.row.open', 'Open order #{{number}}', { number: order.order_number });

  const chip = (
    <StatusPill
      compact
      label={statusLabel}
      backgroundColor={needsYouStatus ? colors.warningTint : stripe + '28'}
      borderColor={needsYouStatus ? undefined : stripe + '55'}
      textColor={needsYouStatus ? colors.warning.dark : colors.text.primary}
    />
  );
  const cardStyle = [
    styles.card,
    shadows.sm,
    { ...swiftRadius.card, borderColor: colors.divider, backgroundColor: colors.surface },
  ];
  const secondary = (children: ReactNode) => (
    <Text variant="bodySmall" style={{ color: colors.text.secondary }} numberOfLines={1}>
      {children}
    </Text>
  );
  const openRow = (testID: string, style: object, children: ReactNode) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPressDetails}
      style={({ pressed }) => [style, { opacity: pressed ? 0.9 : 1 }]}
    >
      {children}
    </Pressable>
  );
  // Ready Cash at Pickup: show both merchant outcomes (cash received / no-show), stacked full width under the row.
  const cashReady =
    !hideActions &&
    status === 'ready_for_pickup' &&
    order.fulfillment_method === 'pickup' &&
    isCashAtPickupOrder(order);
  const wrap = (children: ReactNode) => (
    <View style={{ marginBottom: spacing.xs }} testID={'order-row-' + order.id}>
      <View style={cardStyle}>
        <View style={{ width: 4, backgroundColor: stripe }} />
        <View style={styles.rowBody}>
          <View style={styles.rowMain}>{children}</View>
          {cashReady ? (
            <View style={styles.cashActions} testID={'order-row-cash-actions-' + order.id}>
              <BusinessOrderRowActions order={order} onSuccess={onOrderMutated} variant="full" />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
  const rowActionsHidden = hideActions || cashReady;

  if (layout === 'compact') {
    return wrap(
      <>
        {openRow(
          'order-row-open-' + order.id,
          styles.compactInfo,
          <>
            <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={1}>
              {'#' + order.order_number}
              {clientName ? (
                <Text variant="bodyMedium" style={{ color: colors.text.secondary, fontWeight: '400' }}>
                  {'  ' + clientName}
                </Text>
              ) : null}
            </Text>
            <View style={styles.itemLine}>
              {thumb ? <Image source={{ uri: thumb }} style={styles.thumb} /> : <View style={[styles.thumb, { backgroundColor: colors.primaryTint }]} />}
              <Text variant="bodyMedium" style={{ color: colors.text.primary, flex: 1 }} numberOfLines={itemsOpen ? 4 : 1}>
                {itemLine}
              </Text>
            </View>
            {extraLines.map((line) => (
              <Text key={line.id} variant="bodySmall" style={{ color: colors.text.secondary }}>
                {(Number(line.quantity) || 1) + '× ' + (line.item_name || '')}
              </Text>
            ))}
            {facts.moreItems > 0 ? (
              <Pressable
                testID={'order-row-expand-' + order.id}
                accessibilityRole="button"
                onPress={() => setItemsOpen((v) => !v)}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <Text variant="labelMedium" style={{ color: colors.primary.main }}>
                  {itemsOpen
                    ? t('business.orders.counter.showLess', 'Show less')
                    : t('business.orders.counter.moreItems', '+{{count}} more', { count: facts.moreItems })}
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.metaLine}>
              {chip}
              {locationLabel ? secondary(locationLabel) : null}
              {timing ? (
                <Text variant="bodySmall" style={{ color: colors.text.secondary, flexShrink: 1 }} numberOfLines={1}>
                  {timing}
                </Text>
              ) : null}
              {foodStyleLabel ? secondary(foodStyleLabel) : null}
              <OrderGlanceChips order={order} />
            </View>
          </>
        )}
        <View style={styles.compactRight}>
          <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPressDetails}>
            <Money testID={'order-row-amount-' + order.id} amount={amount} currency={currency} size="md" numberOfLines={1} />
          </Pressable>
          {rowActionsHidden ? null : <BusinessOrderRowActions order={order} onSuccess={onOrderMutated} variant="inline" />}
        </View>
      </>
    );
  }

  const wide = layout === 'wide';
  const earn = wide ? businessOrderCardAmounts(order) : null;
  const whenBlock = (
    <>
      <View style={styles.whenLine}>
        <MaterialCommunityIcons name={fulfillmentIcon} size={14} color={colors.text.secondary} />
        <Text variant="bodySmall" style={{ color: colors.text.secondary, flexShrink: 1 }} numberOfLines={1}>
          {wide && facts.area ? fulfillmentLabel + ' · ' + facts.area : fulfillmentLabel}
        </Text>
      </View>
      {timing ? (
        <Text variant="bodySmall" style={{ color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>
          {timing}
        </Text>
      ) : null}
    </>
  );
  const amountBlock = (width: number) => (
    <View style={{ width, alignItems: 'flex-end' }}>
      <Money testID={'order-row-amount-' + order.id} amount={amount} currency={currency} size="md" numberOfLines={1} />
      {earn && earn.showTax && earn.youEarn != null ? (
        <Text variant="labelSmall" style={{ color: colors.text.secondary }} numberOfLines={1}>
          {t('business.orders.card.youEarn', 'You earn') + ' ' + formatCurrency(earn.youEarn, currency, locale)}
        </Text>
      ) : null}
    </View>
  );

  if (!wide) {
    const c = COLS.table;
    return wrap(
      <>
        {openRow(
          'order-row-open-' + order.id,
          styles.tableInfo,
          <>
            <View style={{ width: c.order }}>
              <Text variant="titleSmall" style={{ color: colors.primary.main, fontWeight: '700' }} numberOfLines={1}>
                {'#' + order.order_number}
              </Text>
              <Text variant="bodyMedium" style={{ color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>
                {clientName || '–'}
              </Text>
              <OrderGlanceChips order={order} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-start' }}>
              <View style={styles.itemLine}>
                {thumb ? <Image source={{ uri: thumb }} style={styles.thumb} /> : null}
                <Text variant="bodyMedium" style={{ color: colors.text.primary, flex: 1 }} numberOfLines={2}>
                  {itemLine}
                </Text>
              </View>
              {locationLabel ? secondary(locationLabel) : null}
              {chip}
            </View>
            <View style={{ width: c.when }}>{whenBlock}</View>
            {amountBlock(c.amount)}
          </>
        )}
        <View style={[styles.tableActions, { width: c.actions }]}>
          {rowActionsHidden ? null : <BusinessOrderRowActions order={order} onSuccess={onOrderMutated} variant="inline" />}
        </View>
      </>
    );
  }

  const c = COLS.wide;
  return wrap(
    <>
      {openRow(
        'order-row-open-' + order.id,
        styles.tableInfo,
        <>
          <View style={{ width: c.order }} testID={'order-row-order-' + order.id}>
            <Text variant="titleSmall" style={{ color: colors.primary.main, fontWeight: '700' }} numberOfLines={1}>
              {'#' + order.order_number}
            </Text>
          </View>
          <View style={{ flex: 1.2, minWidth: 0 }}>
            <Text variant="bodyMedium" style={{ color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>
              {clientName || '–'}
            </Text>
            {foodStyleLabel ? secondary(foodStyleLabel) : null}
          </View>
          <View style={{ flex: 1.3, minWidth: 0 }}>
            <View style={styles.itemLine}>
              {thumb ? <Image source={{ uri: thumb }} style={styles.thumb} /> : null}
              <Text variant="bodyMedium" style={{ color: colors.text.primary, flex: 1 }} numberOfLines={2}>
                {itemLine}
              </Text>
            </View>
            {locationLabel ? secondary(locationLabel) : null}
          </View>
          <View style={{ width: c.when, alignItems: 'flex-start' }} testID={'order-row-when-' + order.id}>
            {whenBlock}
            <OrderGlanceChips order={order} />
          </View>
          {amountBlock(c.amount)}
          <View style={{ width: c.status, alignItems: 'flex-start' }}>{chip}</View>
        </>
      )}
      <View style={[styles.tableActions, { width: c.actions }]}>
        {rowActionsHidden ? null : <BusinessOrderRowActions order={order} onSuccess={onOrderMutated} variant="inline" showSecondary />}
      </View>
    </>
  );
}

/** Column titles above the table rows (tablet layouts only). */
export function BusinessOrdersTableHeader({ layout }: { layout: OrdersListLayout }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const label = (key: string, fallback: string) => (
    <Text variant="labelMedium" style={{ color: colors.text.secondary, fontWeight: '700' }} numberOfLines={1}>
      {t(key, fallback)}
    </Text>
  );
  const wide = layout === 'wide';
  const c = wide ? COLS.wide : COLS.table;
  return (
    <View testID="orders-table-header" style={styles.header} accessibilityRole="header">
      <View style={styles.headerInfo}>
        {wide ? (
          <>
            <View style={{ width: COLS.wide.order }}>{label('business.orders.table.order', 'Order')}</View>
            <View style={{ flex: 1.2 }}>{label('business.orders.table.client', 'Client')}</View>
            <View style={{ flex: 1.3 }}>{label('business.orders.table.items', 'Items')}</View>
          </>
        ) : (
          <>
            <View style={{ width: COLS.table.order }}>{label('business.orders.table.orderClient', 'Order')}</View>
            <View style={{ flex: 1 }}>{label('business.orders.table.items', 'Items')}</View>
          </>
        )}
        <View style={{ width: c.when }}>{label('business.orders.table.when', 'When')}</View>
        <View style={{ width: c.amount, alignItems: 'flex-end' }}>
          {label('business.orders.table.amount', 'Your price')}
        </View>
        {wide ? (
          <View style={{ width: COLS.wide.status }}>{label('business.orders.table.status', 'Status')}</View>
        ) : null}
      </View>
      <View style={{ width: c.actions }} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  rowBody: { flex: 1, minWidth: 0 },
  rowMain: { flexDirection: 'row', flexGrow: 1 },
  cashActions: { paddingLeft: 12, paddingRight: 12, paddingBottom: 10 },
  compactInfo: { flex: 1, minWidth: 0, paddingVertical: 10, paddingLeft: 12, paddingRight: 8 },
  itemLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 1 },
  thumb: { width: 28, height: 28, borderRadius: 6 },
  metaLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 },
  compactRight: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    paddingVertical: 10,
    paddingRight: 12,
    maxWidth: 148,
  },
  tableInfo: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 8,
  },
  whenLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tableActions: { justifyContent: 'center', alignItems: 'flex-end', paddingRight: 12, paddingVertical: 8 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 4, paddingBottom: 6, paddingTop: 2 },
  headerInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 8 },
});
