import { isEatInOrder } from '../../utils/orderTable';
import { CashAtDeliveryMerchantCard } from '../../components/business/CashAtDeliveryMerchantCard';
import { useCallback, useState, type ComponentProps } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Button,
  SegmentedButtons,
  Text,
} from 'react-native-paper';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { BottomOverlaySnackbar } from '../../components/feedback/BottomOverlaySnackbar';
import { BusinessOrderHeroCard } from '../../components/business/BusinessOrderHeroCard';
import { OrderArrivedBanner } from '../../components/business/OrderArrivedBadge';
import { BusinessOrderTimingCard } from '../../components/business/BusinessOrderTimingCard';
import { BusinessOrderItemsCard } from '../../components/business/BusinessOrderItemsCard';
import { BusinessOrderRowActions } from '../../components/business/BusinessOrderRowActions';
import { BusinessCashPickupBanner } from '../../components/business/BusinessCashPickupBanner';
import { PickupNoshowSheet } from '../../components/business/PickupNoshowSheet';
import { FirstOrderJourneyCard } from '../../components/business/FirstOrderJourneyCard';
import { SectionCard } from '../../components/common/SectionCard';
import { ContactCard } from '../../components/orders/shared/ContactCard';
import { InfoRow } from '../../components/common/InfoRow';
import { OrderPhaseBanner } from '../../components/orders/OrderPhaseBanner';
import { BusinessOrderTableSection } from '../../components/business/BusinessOrderTableSection';
import { ShippingTrackingCard } from '../../components/orders/ShippingTrackingCard';
import { useTheme } from '../../contexts/ThemeContext';
import { useBusinessOrderDetail } from '../../hooks/business/useBusinessOrderDetail';
import { useDashboardAggregates } from '../../hooks/business/useDashboardAggregates';
import { useFirstOrderJourney } from '../../hooks/business/useFirstOrderJourney';
import type { Address } from '../../types/agent';
import { getBusinessOrderActions } from '../../utils/businessOrderActions';
import { useOrdersApi } from '../../contexts/OrdersApiContext';
import { useFailedDeliveryReturn } from '../../hooks/useFailedDeliveryReturn';
import { SellerReturnSection } from '../../components/failedReturn/SellerReturnSection';
import { orderMayHaveReturn } from '../../utils/failedDeliveryReturn';
import {
  businessOrderAgentLabel,
  isStorePickupOrder,
} from '../../utils/businessOrderListDisplay';
import { isCarrierShipping } from '../../utils/fulfillmentMethod';
import { recipientContact } from '../../orders/model/helpers';
import { orderToPhaseInput, resolveOrderPhase } from '../../utils/orderPhase';
import { BusinessLegacyOrderSummaryCard } from '../../components/business/BusinessLegacyOrderSummaryCard';
import { BusinessEarningsCard } from '../../components/business/BusinessEarningsCard';

function ContactLinkRow({
  icon,
  value,
  href,
  color,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  value: string;
  href: string;
  color: string;
}) {
  return (
    <Pressable
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}
      onPress={() => void Linking.openURL(href)}
      accessibilityRole="link"
    >
      <MaterialCommunityIcons name={icon} size={16} color={color} />
      <Text style={{ color, flex: 1 }} numberOfLines={2}>
        {value}
      </Text>
    </Pressable>
  );
}

type OrderDetailParams = {
  orderId: string;
  openMessages?: boolean;
  highlightMessageId?: string;
};

type Props = {
  route: RouteProp<{ OrderDetail: OrderDetailParams }, 'OrderDetail'> | {
    params: OrderDetailParams;
    key: string;
    name: string;
  };
  navigation: NativeStackNavigationProp<Record<string, object | undefined>>;
};

type BusinessTab = 'details' | 'delivery';

function formatAddress(addr: Address | undefined): string {
  if (!addr) return '—';
  return [addr.address_line_1, addr.address_line_2, addr.city, addr.state, addr.postal_code, addr.country]
    .filter(Boolean)
    .join(', ');
}

function formatWhen(locale: string, iso: string): string {
  return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function OrderDetailBusinessView({ route, navigation }: Props) {
  const { orderId } = route.params;
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { mode } = useOrdersApi();
  const { order, loading, error, refetch } = useBusinessOrderDetail(orderId);
  // Only the owner answers a return, and only a failed order can have one.
  const { value: failedReturn, refetch: refetchReturn } = useFailedDeliveryReturn(
    orderId,
    mode === 'owner' && orderMayHaveReturn(order?.current_status)
  );
  const { data: aggregates } = useDashboardAggregates(Boolean(order?.business_id));
  const firstOrderJourney = useFirstOrderJourney({
    order,
    businessId: order?.business_id,
    ordersTotal: aggregates?.ordersTotal,
    source: 'detail',
  });

  const [tab, setTab] = useState<BusinessTab>('details');
  const ordersApi = useOrdersApi();
  const [snack, setSnack] = useState<string | null>(null);
  const [cashActing, setCashActing] = useState(false);
  const [cashNoshowOpen, setCashNoshowOpen] = useState(false);

  // Returns the refetch promise so blocking loaders stay up until the detail is fresh.
  const onOrderMutated = useCallback(() => refetch(), [refetch]);

  if (loading && !order) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator size="large" color={colors.primary.main} />
      </View>
    );
  }

  if (error || !order) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground, padding: 24 }]}>
        <Text style={{ color: colors.error.main, textAlign: 'center' }}>
          {error ?? t('orders.notFound', 'Order not found')}
        </Text>
        <Button mode="contained" onPress={() => navigation.goBack()} style={{ marginTop: spacing.md }}>
          {t('common.back', 'Back')}
        </Button>
      </View>
    );
  }

  const clientName = [order.client?.user?.first_name, order.client?.user?.last_name].filter(Boolean).join(' ');
  const clientPhone = order.client?.user?.phone_number;
  const clientEmail = order.client?.user?.email?.trim() || null;
  const recipient = recipientContact(order);
  const agentLabel = businessOrderAgentLabel(order);
  const agentPhone = order.assigned_agent?.user?.phone_number;
  const agentEmail = order.assigned_agent?.user?.email?.trim() || null;
  const isPickup = isStorePickupOrder(order);
  const eatIn = isEatInOrder(order);
  const isShipping = isCarrierShipping(order.fulfillment_method);
  const phaseInfo = resolveOrderPhase(orderToPhaseInput(order), 'business');
  const showStickyActions =
    phaseInfo.primaryActionId !== 'none' &&
    getBusinessOrderActions(order, { mode }).length > 0;

  const itemsCardStyle = {
    marginBottom: spacing.xs,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.divider,
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
      <ScrollView
        contentContainerStyle={{
          padding: spacing.sm,
          paddingBottom: showStickyActions ? 160 : spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => {
              void refetch();
              if (failedReturn) void refetchReturn();
            }}
          />
        }
      >
        <CashAtDeliveryMerchantCard order={order as any} onUpdated={() => { void refetch(); }} />
        <OrderArrivedBanner order={order} />
        <BusinessOrderHeroCard order={order} locale={locale} onRefetch={() => void refetch()} />
        <BusinessOrderTimingCard order={order} locale={locale} />

        <BusinessCashPickupBanner
          order={order}
          acting={cashActing}
          onConfirmCashReceived={async () => {
            setCashActing(true);
            try {
              await ordersApi.completeCashPickup(order.id);
              setSnack(t('cashAtPickup.merchant.cashCollected', 'Cash received — order completed'));
              try {
                await onOrderMutated();
              } catch {
                // A failed refresh must not surface as a completion error.
              }
            } catch (e: unknown) {
              setSnack(e instanceof Error ? e.message : t('business.orders.actionFailed', 'Action failed'));
            } finally {
              setCashActing(false);
            }
          }}
          onOpenNoShow={() => setCashNoshowOpen(true)}
        />

        {failedReturn ? (
          <SellerReturnSection
            order={order}
            ret={failedReturn}
            style={{ marginBottom: spacing.xs }}
          />
        ) : null}

        {order.acceptance_state === 'scheduled' ? (
          <SectionCard
            title={t('business.orders.scheduled', 'Scheduled')}
            style={{ marginBottom: spacing.xs }}
          >
            <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
              {order.acceptance_activates_at
                ? t(
                    'business.orders.scheduledDetail',
                    'Confirm by {{when}} to keep this order on track. You can confirm earlier.',
                    {
                      when: formatWhen(locale, order.acceptance_activates_at),
                    }
                  )
                : t(
                    'business.orders.scheduledEarly',
                    'Confirm this order to keep it on track.'
                  )}
            </Text>
          </SectionCard>
        ) : null}

        {firstOrderJourney ? (
          <FirstOrderJourneyCard journey={firstOrderJourney} />
        ) : (
          <OrderPhaseBanner order={order} role="business" />
        )}

        <BusinessOrderTableSection
          order={order}
          onSaved={() => void refetch()}
          onNotify={(msg) => setSnack(msg)}
        />

        {/* Net-pricing orders: businesses see their earnings card instead of the buyer's payment summary. */}
        {Number(order.pricing_version) >= 2 ? null : (
          <BusinessLegacyOrderSummaryCard
            order={order}
            locale={locale}
            cardStyle={itemsCardStyle}
          />
        )}

        {recipient ? (
          <View style={{ marginBottom: spacing.xs }}>
            <ContactCard
              title={t('orders.deliveryContactRecipient', 'Recipient')}
              contact={{
                ...recipient,
                subtitle: t('orders.recipientReceives', 'Receives this order'),
              }}
            />
          </View>
        ) : null}

        <SegmentedButtons
          value={tab}
          onValueChange={(v) => setTab(v as BusinessTab)}
          style={{ marginBottom: spacing.sm }}
          density="small"
          buttons={[
            { value: 'details', label: t('business.orders.tabDetails', 'Details') },
            {
              value: 'delivery',
              label: isShipping
                ? t('business.orders.tabShipping', 'Shipping')
                : eatIn
                ? t('orders.eatIn.eatIn', 'Eat in')
                : isPickup
                ? t('business.orders.tabFulfillment', 'Pickup')
                : t('business.orders.tabDelivery', 'Delivery'),
            },
          ]}
        />

        {tab === 'details' ? (
          <>
            <BusinessOrderItemsCard order={order} locale={locale} cardStyle={itemsCardStyle} />
            <BusinessEarningsCard
              order={order}
              locale={locale}
              cardStyle={itemsCardStyle}
              onNotify={(msg) => setSnack(msg)}
            />
          </>
        ) : null}

        {tab === 'delivery' ? (
          <>
            <SectionCard
              title={t('business.orders.detailClient', 'Customer')}
              style={{ marginBottom: spacing.xs }}
            >
              <InfoRow
                icon="account-outline"
                label={t('common.name', 'Name')}
                value={clientName || '—'}
              />
              {clientEmail ? (
                <ContactLinkRow
                  icon="email-outline"
                  value={clientEmail}
                  href={`mailto:${clientEmail}`}
                  color={colors.primary.main}
                />
              ) : null}
              {clientPhone ? (
                <ContactLinkRow
                  icon="phone"
                  value={clientPhone}
                  href={`tel:${clientPhone}`}
                  color={colors.primary.main}
                />
              ) : null}
            </SectionCard>

            <SectionCard
              title={
                eatIn
                  ? t('orders.eatIn.section', 'Eat in at')
                  : isPickup
                  ? t('business.orders.detailPickupLocation', 'Store pickup')
                  : isShipping
                    ? t('orders.shipping.shipTo', 'Ship to')
                    : t('business.orders.detailLocations', 'Pickup & delivery')
              }
              style={{ marginBottom: spacing.xs }}
            >
              <InfoRow
                icon="store-outline"
                label={
                  eatIn
                    ? t('business.orders.card.restaurant', 'Restaurant')
                    : t('business.orders.card.pickupLocation', 'Pickup')
                }
                value={
                  [order.business_location?.name, formatAddress(order.business_location?.address)]
                    .filter(Boolean)
                    .join(' · ') || '—'
                }
                vertical
              />
              {!isPickup ? (
                <InfoRow
                  icon="map-marker-outline"
                  label={t('orders.deliveryAddressLabel', 'Delivery address')}
                  value={formatAddress(order.delivery_address) || '—'}
                  vertical
                />
              ) : null}
            </SectionCard>

            {isShipping ? (
              <ShippingTrackingCard
                carrier={order.shipping_carrier}
                trackingNumber={order.shipping_tracking_number}
                shippedAt={order.shipped_at}
              />
            ) : null}

            {!isPickup && !isShipping ? (
              <SectionCard
                title={t('business.orders.card.agent', 'Agent')}
                style={{ marginBottom: spacing.xs }}
              >
                <InfoRow
                  icon="account-tie-outline"
                  label={t('common.name', 'Name')}
                  value={agentLabel ?? t('business.orders.card.unassignedAgent', 'Not assigned yet')}
                />
                {agentEmail ? (
                  <ContactLinkRow
                    icon="email-outline"
                    value={agentEmail}
                    href={`mailto:${agentEmail}`}
                    color={colors.primary.main}
                  />
                ) : null}
                {agentPhone ? (
                  <ContactLinkRow
                    icon="phone"
                    value={agentPhone}
                    href={`tel:${agentPhone}`}
                    color={colors.primary.main}
                  />
                ) : null}
              </SectionCard>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {showStickyActions ? (
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.divider,
            backgroundColor: colors.surface,
            paddingHorizontal: spacing.sm,
            paddingTop: spacing.xs,
            paddingBottom: insets.bottom + spacing.sm,
          }}
        >
          <BusinessOrderRowActions order={order} onSuccess={onOrderMutated} />
        </View>
      ) : null}

      <PickupNoshowSheet
        visible={cashNoshowOpen}
        order={order}
        onDismiss={() => setCashNoshowOpen(false)}
        onSuccess={async () => {
          try {
            await onOrderMutated();
          } catch {
            // Ignore refresh failures; the no-show itself succeeded.
          } finally {
            setCashNoshowOpen(false);
          }
        }}
      />

      <BottomOverlaySnackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={3000}>
        {snack}
      </BottomOverlaySnackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
