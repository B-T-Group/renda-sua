import { businessOrderCardAmounts } from '../../utils/businessOrderCardAmounts';
import { isEatInOrder } from '../../utils/orderTable';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Divider, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { StatusPill } from '../common/StatusPill';
import { FoodServiceStyleLabel } from '../orders/FoodServiceStyleLabel';
import { shadows } from '../../theme/shadows';
import { useLanguage } from '../../hooks/useLanguage';
import type { BusinessOrder } from '../../types/business/orders';
import { buildBusinessOrderViewModel } from '../../orders/model/buildBusinessOrderViewModel';
import { useOrderViewModelContext } from '../../orders/model/useOrderViewModelContext';
import {
  deliveryAddressOneLine,
  orderStatusStripeColor,
} from '../../utils/clientOrderListDisplay';
import {
  businessOrderAgentLabel,
  businessOrderItemTitle,
  businessOrderLineCount,
  businessOrderPickupLocation,
  businessOrderUnitsCount,
  formatOrderTimeWindowLabel,
  isStorePickupOrder,
  orderListThumbUrls,
} from '../../utils/businessOrderListDisplay';
import { formatCurrency } from '../../utils/formatters';
import { BusinessOrderRowActions } from './BusinessOrderRowActions';
import { OrderItemThumbStack } from './OrderItemThumbStack';
import { OrderArrivedBadge } from './OrderArrivedBadge';

export interface BusinessOrderListRowProps {
  order: BusinessOrder;
  onPressDetails?: () => void;
  onOrderMutated?: () => void;
}

export function BusinessOrderListRow({
  order,
  onPressDetails,
  onOrderMutated,
}: BusinessOrderListRowProps) {
  const { t } = useTranslation();
  const { currentLanguage } = useLanguage();
  const locale = currentLanguage === 'fr' ? 'fr-FR' : 'en-US';
  const { colors, spacing, swiftRadius } = useTheme();
  const vmCtx = useOrderViewModelContext();
  const vm = useMemo(
    () => buildBusinessOrderViewModel(order, vmCtx),
    [order, vmCtx]
  );

  const status = order.current_status || 'unknown';
  const statusLabel = vm.statusMessage;
  const cur = order.currency || 'XAF';
  const stripeColor = useMemo(() => orderStatusStripeColor(status, colors), [status, colors]);
  const itemTitle = useMemo(() => businessOrderItemTitle(order), [order]);
  const pickupLoc = useMemo(() => businessOrderPickupLocation(order), [order]);
  const deliveryLine = useMemo(() => deliveryAddressOneLine(order), [order]);
  const agentLabel = useMemo(() => businessOrderAgentLabel(order), [order]);
  const isPickup = isStorePickupOrder(order);
  const units = businessOrderUnitsCount(order);
  const lineCount = businessOrderLineCount(order);
  const thumbUrls = useMemo(() => orderListThumbUrls(order), [order]);
  const slotLabel = useMemo(
    () => formatOrderTimeWindowLabel(order, locale),
    [order, locale]
  );

  const clientName =
    vm.customer?.name ||
    [order.client?.user?.first_name, order.client?.user?.last_name]
      .filter(Boolean)
      .join(' ');

  const chipTint = stripeColor + '28';
  const chipBorder = stripeColor + '55';
  const pendingCash = order.reconciliation_status === 'pending_manual_reconciliation';

  return (
    <View style={{ marginBottom: spacing.sm }}>
      <View
        style={[
          {
            flexDirection: 'row',
            ...swiftRadius.card,
            overflow: 'hidden',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.divider,
            backgroundColor: colors.surface,
          },
          shadows.sm,
        ]}
      >
        <View style={{ width: 4, backgroundColor: stripeColor }} />
        <View style={{ flex: 1, padding: spacing.md }}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              marginBottom: spacing.sm,
            }}
          >
            <Text variant="titleSmall" style={{ fontWeight: '700', color: colors.text.primary }}>
              #{order.order_number}
            </Text>
            <FoodServiceStyleLabel order={order} />
            <OrderArrivedBadge order={order} />
            <StatusPill
              compact
              label={statusLabel}
              backgroundColor={chipTint}
              borderColor={chipBorder}
              textColor={colors.text.primary}
            />
            {vm.requiredAction && vm.primaryActionId !== 'none' ? (
              <StatusPill
                compact
                icon="clipboard-check-outline"
                label={vm.requiredAction}
                backgroundColor={colors.warning.main + '22'}
                textColor={colors.warning.dark}
              />
            ) : null}
            {units > 0 ? (
              <StatusPill
                compact
                icon="package-variant-closed"
                label={t('business.orders.card.unitsBadge', '{{count}} units', { count: units })}
                backgroundColor={colors.primaryTint}
                textColor={colors.primary.main}
              />
            ) : null}
            {pendingCash ? (
              <StatusPill
                compact
                icon="cash"
                label={t('business.orders.cashPending', 'Cash recon.')}
                backgroundColor={colors.warningTint}
                textColor={colors.text.primary}
              />
            ) : null}
            {order.acceptance_state === 'scheduled' ? (
              <StatusPill
                compact
                icon="clock-outline"
                label={
                  order.acceptance_activates_at
                    ? t('business.orders.scheduledActivates', 'Activates {{when}}', {
                        when: new Date(order.acceptance_activates_at).toLocaleString(locale, {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        }),
                      })
                    : t('business.orders.scheduled', 'Scheduled')
                }
                backgroundColor={colors.primaryTint}
                textColor={colors.primary.main}
              />
            ) : null}
          </View>

          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
            <OrderItemThumbStack
              urls={thumbUrls}
              overflowCount={Math.max(0, lineCount - thumbUrls.length)}
            />

            <View style={{ flex: 1, minWidth: 0 }}>
              {itemTitle ? (
                <Text variant="titleMedium" style={{ fontWeight: '600', color: colors.text.primary }} numberOfLines={2}>
                  {itemTitle}
                </Text>
              ) : null}
              {clientName ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <MaterialCommunityIcons name="account-outline" size={16} color={colors.text.secondary} />
                  <Text variant="bodyMedium" style={{ flex: 1, color: colors.text.secondary }} numberOfLines={1}>
                    {t('business.orders.card.clientLabel', 'Client:')}{' '}
                    <Text style={{ fontWeight: '700', color: colors.text.primary }}>{clientName}</Text>
                  </Text>
                </View>
              ) : null}

              <View style={{ marginTop: spacing.sm, gap: 6 }}>
                {pickupLoc ? (
                  <MetaRow
                    icon="store-outline"
                    label={
                      isEatInOrder(order)
                        ? t('orders.eatIn.eatIn', 'Eat in')
                        : t('business.orders.card.pickupLocation', 'Pickup')
                    }
                    value={pickupLoc}
                    colors={colors}
                  />
                ) : null}
                {slotLabel ? (
                  <MetaRow
                    icon="clock-outline"
                    label={
                      isPickup
                        ? t('business.orders.card.pickupSlot', 'Pickup slot')
                        : t('business.orders.card.deliverySlot', 'Delivery slot')
                    }
                    value={slotLabel}
                    colors={colors}
                  />
                ) : null}
                {!isPickup && deliveryLine ? (
                  <MetaRow
                    icon="map-marker-outline"
                    label={t('business.orders.card.deliveryTo', 'Deliver to')}
                    value={deliveryLine}
                    colors={colors}
                  />
                ) : null}
                {!isPickup ? (
                  <MetaRow
                    icon="account-tie-outline"
                    label={t('business.orders.card.agent', 'Agent')}
                    value={
                      agentLabel ??
                      t('business.orders.card.unassignedAgent', 'Not assigned yet')
                    }
                    colors={colors}
                    muted={!agentLabel}
                  />
                ) : null}
              </View>
            </View>
          </View>

          <BusinessOrderMoney order={order} currency={cur} locale={locale} />

          <BusinessOrderRowActions order={order} onSuccess={onOrderMutated} />

          {onPressDetails ? (
            <>
              <Divider style={{ marginVertical: spacing.md }} />
              <Pressable
                onPress={onPressDetails}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: 4,
                  opacity: pressed ? 0.85 : 1,
                })}
                accessibilityRole="button"
              >
                <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '600' }}>
                  {t('business.orders.card.viewDetails', 'Full details')}
                </Text>
                <MaterialCommunityIcons name="chevron-right" size={22} color={colors.primary.main} />
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function MetaRow({
  icon,
  label,
  value,
  colors,
  muted,
}: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  value: string;
  colors: ReturnType<typeof useTheme>['colors'];
  muted?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
      <MaterialCommunityIcons name={icon} size={16} color={colors.text.secondary} style={{ marginTop: 2 }} />
      <Text variant="bodySmall" style={{ flex: 1, color: muted ? colors.text.disabled : colors.text.secondary }} numberOfLines={2}>
        <Text style={{ fontWeight: '600', color: colors.text.primary }}>{label}: </Text>
        {value}
      </Text>
    </View>
  );
}

/**
 * Money on a business order card: the items at the business's own price, the tax on them
 * (Canada) and what the business earns. Never the client's service fee or a total that
 * includes it. Untaxed currencies (XAF) show the Items row only.
 */
function BusinessOrderMoney({
  order,
  currency,
  locale,
}: {
  order: BusinessOrder;
  currency: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const amounts = useMemo(() => businessOrderCardAmounts(order), [order]);
  const kinds = amounts.taxKinds
    .map((k) => t('orders.clientManage.taxLine.' + k, k.toUpperCase()))
    .join('/');
  const taxLabel = amounts.taxExempt
    ? t('business.orders.card.itemTaxExempt', 'Item tax (tax exempt)')
    : kinds
      ? t('business.orders.card.itemTaxKinds', 'Item tax ({{kinds}})', { kinds })
      : t('business.orders.card.itemTax', 'Item tax');
  const row = (label: string, value: string, testID: string) => (
    <View
      testID={testID}
      style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, paddingVertical: 2 }}
    >
      <Text variant="bodyMedium" style={{ color: colors.text.secondary, flexShrink: 1 }}>
        {label}
      </Text>
      <Text variant="bodyMedium" style={{ fontWeight: '600', color: colors.text.primary }}>
        {value}
      </Text>
    </View>
  );
  return (
    <View
      testID="business-order-card-money"
      style={{
        marginTop: spacing.md,
        paddingTop: spacing.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: colors.divider,
      }}
    >
      {row(
        t('business.orders.card.itemsYourPrice', 'Items (your price)'),
        formatCurrency(amounts.itemsAmount, currency, locale),
        'business-order-card-items'
      )}
      {amounts.showTax
        ? row(taxLabel, formatCurrency(amounts.itemTax, currency, locale), 'business-order-card-tax')
        : null}
      {amounts.showTax && amounts.youEarn != null ? (
        <View
          testID="business-order-card-earn"
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginTop: spacing.xs,
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: borderRadius.md,
            backgroundColor: colors.primaryTint,
          }}
        >
          <Text variant="titleSmall" style={{ fontWeight: '700', color: colors.primary.main }}>
            {t('business.orders.card.youEarn', 'You earn')}
          </Text>
          <Text variant="titleMedium" style={{ fontWeight: '800', color: colors.primary.main }}>
            {formatCurrency(amounts.youEarn, currency, locale)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
