import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RECENT_CLIENT_ORDERS_LIMIT } from '../../../services/clientOrdersCache';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  Divider,
  Snackbar,
  Text,
} from 'react-native-paper';
import { AgentLocationMapModal } from '../../../components/client/AgentLocationMapModal';
import { CancellationConfirmSheet } from '../../../components/client/CancellationConfirmSheet';
import { ForfeitDepositCancelDialog } from '../../../components/dialogs/ForfeitDepositCancelDialog';
import { ClientPickupPaymentSheet } from '../../../components/client/ClientPickupPaymentSheet';
import { CompleteOrderReadyNote } from '../../../components/client/CompleteOrderReadyNote';
import { SlideToComplete } from '../../../components/client/SlideToComplete';
import { NoAgentOptionsSheet } from '../../../components/client/NoAgentOptionsSheet';
import { navigateToDeliveryConfirm } from '../../../navigation/rootNavigationRef';
import { ClientConfirmReceiptCard } from '../../../components/client/ClientConfirmReceiptCard';
import { ReportDeliveryProblemDialog } from '../../../components/dialogs/ReportDeliveryProblemDialog';
import { StatusPill } from '../../../components/common/StatusPill';
import { SectionCard } from '../../../components/common/SectionCard';
import { InfoRow } from '../../../components/common/InfoRow';
import { AssistantIconButton } from '../../../components/common/AssistantIconButton';
import { useAssistantEntryTap } from '../../../components/assistant/launcher/useAssistantEntryTap';
import { RateOrderModal, type RateOrderMode } from '../../../components/dialogs/RateOrderModal';
import { shouldPollOrderStatus, useOrderStatusPolling } from '../../../hooks/useOrderStatusPolling';
import { useMyOrdersLive } from '../../../hooks/useMyOrdersLive';
import { clientOrderEndNote } from '../../../utils/clientOrderEndNote';
import { OrderPhaseBanner } from '../../../components/orders/OrderPhaseBanner';
import { ClientCashAtPickupCard } from '../../../components/client/ClientCashAtPickupCard';
import { isCashAtPickupOrder } from '../../../utils/cashAtPickup';
import { DeliveryOverdueNotice } from '../../../components/failedReturn/DeliveryOverdueNotice';
import { isDeliveryOverdue } from '../../../utils/failedDeliveryReturn';
import { OrderFulfillmentCard } from '../../../components/orders/OrderFulfillmentCard';
import { OrderJourneyTimeline } from '../../../components/client/OrderJourneyTimeline';
import { ClientRefundRequestButton } from '../../../components/client/ClientRefundRequestButton';
import { FirstOrderJourneyCard } from '../../../components/client/FirstOrderJourneyCard';
import { ShippingTrackingCard } from '../../../components/orders/ShippingTrackingCard';
import { ContactCard } from '../../../components/orders/shared/ContactCard';
import { OrderBusyDemandBanner } from '../../../components/client/OrderBusyDemandBanner';
import { OrderMessageHeaderButton } from '../../../components/orders/OrderMessageHeaderButton';
import { useTheme } from '../../../contexts/ThemeContext';
import { useMainTabContentBottomPadding } from '../../../hooks/useMainTabContentBottomPadding';
import { useOrderDetail } from '../../../hooks/useOrderDetail';
import { useClientOrders } from '../../../hooks/useClientOrders';
import { useFirstOrderClientJourney } from '../../../hooks/client/useFirstOrderClientJourney';
import { useOrderRatingEligibility } from '../../../hooks/useOrderRatingEligibility';
import { useCancellationPreview } from '../../../hooks/useCancellationPreview';
import { agentApi } from '../../../services/agentApi';
import type { Order, OrderItem } from '../../../types/agent';
import { useStore } from '../../../stores/RootStore';
import { clientCanCancelOrder, clientShowAgentLocation, clientShowNoAgentOptions } from '../../../utils/clientOrderActions';
import { useDeliveryConfirmation } from '../../../hooks/useDeliveryConfirmation';
import {
  clientCanShowConfirmReceipt,
  resolveUsesLegacyPin,
} from '../../../utils/deliveryConfirmationUi';
import { getClientOrderJourney } from '../../../utils/clientOrderJourney';
import { resolveCompleteBarMode } from '../../../utils/completeOrderBar';
import { isOrderRefundRequestAllowed } from '../../../utils/orderRefundWindow';
import { trackCancellationEvent } from '../../../utils/cancellationAnalytics';
import {
  orderItemImageUrl,
  orderStatusStripeColor,
} from '../../../utils/clientOrderListDisplay';
import {
  formatOrderTimeWindowLabel,
  isStorePickupOrder,
  resolveOrderTimeWindow,
} from '../../../utils/businessOrderListDisplay';
import { formatPreferredDate, formatTimeSlotValue } from '../../../utils/deliveryWindowUtils';
import { payAfterPayByDeadline } from '../../../utils/payAfterConfirm';
import { formatCurrency } from '../../../utils/formatters';
import { formatMoney } from '../../../utils/money';
import { isCarrierShipping } from '../../../utils/fulfillmentMethod';
import {
  ORDER_PRIMARY_ACTION_LABEL,
  orderToPhaseInput,
  resolveOrderPhase,
} from '../../../utils/orderPhase';
import {
  assistantViewer,
  canSeeRendaCharacter,
} from '../../../utils/assistantLauncher';
import { OrderClientSummaryCard } from './OrderClientSummaryCard';
import { ClientPayNowCard } from './ClientPayNowCard';
import { isAwaitingDeferredPayment } from '../../../utils/deferredPayment';
import { canClientPayDoorstep } from '../../../utils/doorstepPayment';
import { EatInUnavailableNotice } from '../../../components/orders/EatInUnavailableNotice';
import { ClientTableCard, EatInChip } from '../../../components/orders/OrderTableCard';
import { clientTableLabel, clientTableState, isEatInOrder } from '../../../utils/orderTable';
import { canSignalArrival, hasArrived } from '../../../utils/orderArrived';
import { ClientArrivalControl } from '../../../components/orders/ClientArrivalControl';
import { readyAtCopy } from '../../../utils/readyAt';
import { ClientOrderJourneyCard } from '../../../components/client/ClientOrderJourneyCard';
import { AssignedAgentCard } from '../../../components/orders/shared/AssignedAgentCard';
import {
  buildClientOrderViewModel,
  type ClientOrderViewModel,
  type OrderViewModelContext,
} from '../../../orders/model';
import type { OrderDetailScreenProps } from './types';
import {
  isDepositPending,
  hasLivePendingDepositTx,
  remainingAfterDeposit,
} from '../../../utils/depositResume';
import { leaveClientOrderDetail } from '../../../utils/clientOrderDetailBack';
import { useClientReorderFlow } from '../../../hooks/useClientReorderFlow';
import { ReorderCartConflictSheet } from '../../../components/orders/ReorderCartConflictSheet';

type Props = OrderDetailScreenProps;

const SECTION_GAP = 12;
/** How long the green "Order completed" bar stays after a successful slide. */
const COMPLETE_DONE_VISIBLE_MS = 2400;

type WindowLike = {
  preferred_date?: string | null;
  time_slot_start?: string | null;
  time_slot_end?: string | null;
  slot?: { slot_name?: string | null } | null;
};

function describeWindow(window: WindowLike, locale: string): string {
  const date = window.preferred_date ? formatPreferredDate(window.preferred_date, locale) : '';
  const time =
    window.time_slot_start && window.time_slot_end
      ? `${formatTimeSlotValue(window.time_slot_start, locale)} – ${formatTimeSlotValue(window.time_slot_end, locale)}`
      : '';
  const name = window.slot?.slot_name?.trim();
  const clock = [time, name ? `(${name})` : ''].filter(Boolean).join(' ');
  return [date, clock].filter(Boolean).join(' · ');
}

function formatWhen(locale: string, iso: string): string {
  return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

function itemLabel(item: OrderItem): string {
  const name = item.item?.name ?? item.item_name ?? '—';
  const variant = item.variant_name?.trim();
  return variant ? `${name} · ${variant}` : name;
}

function isTerminalClientOrder(status: string) {
  return ['cancelled', 'failed', 'refunded'].includes(status);
}

function ClientOrderHeroCard({
  order,
  locale,
  status,
  vm,
  journeyTitle,
}: {
  order: Order;
  locale: string;
  status: string;
  vm: ClientOrderViewModel | null;
  journeyTitle: string;
}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const statusLabel = vm?.statusMessage ?? t(`common.orderStatus.${status}`, status);
  const readyAt = readyAtCopy(order, locale);
  const heroTitle = vm?.heroTitle?.trim() ?? '';
  const journeyNorm = journeyTitle.trim().toLowerCase();
  const endNote = useMemo(() => clientOrderEndNote(order), [order]);
  const showHeroTitle =
    heroTitle.length > 0 &&
    heroTitle.toLowerCase() !== statusLabel.trim().toLowerCase() &&
    heroTitle.toLowerCase() !== journeyNorm;

  const shell = useMemo(
    () => ({
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
      marginBottom: SECTION_GAP,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.divider,
    }),
    [borderRadius.md, colors.surface, colors.divider, spacing.sm]
  );

  return (
    <View style={shell}>
      <Text variant="titleLarge" numberOfLines={1} style={{ color: colors.primary.main }}>
        #{order.order_number}
      </Text>
      <View
        style={{
          marginTop: spacing.xxs,
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: spacing.xs,
        }}
      >
        {isEatInOrder(order) ? <EatInChip /> : null}
        <StatusPill
          compact
          label={statusLabel}
          backgroundColor={`${orderStatusStripeColor(status, colors)}28`}
          borderColor={`${orderStatusStripeColor(status, colors)}55`}
          textColor={colors.text.primary}
        />
      </View>
      <Text
        variant="bodySmall"
        style={{ color: colors.text.secondary, marginTop: spacing.xxs }}
        numberOfLines={2}
      >
        {t('orders.clientManage.placedShort', 'Placed')}{' '}
        {formatWhen(locale, order.created_at)}
      </Text>

      {showHeroTitle ? (
        <Text variant="titleMedium" style={{ fontWeight: '700', marginTop: spacing.sm, color: colors.text.primary }}>
          {vm?.heroTitle}
        </Text>
      ) : null}
      {readyAt ? (
        <Text
          testID="order-ready-at"
          variant="titleSmall"
          style={{ color: colors.text.primary, fontWeight: '700', marginTop: spacing.xs }}
        >
          {readyAt.kind === 'at'
            ? t('orders.cookedFood.readyAtAbout', 'Ready at about {{time}}', { time: readyAt.time })
            : t('orders.cookedFood.readyAfterPay', 'Ready about {{m}} min after you pay', {
                m: readyAt.minutes,
              })}
        </Text>
      ) : vm?.etaText ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.xxs }}>
          {vm.etaText}
        </Text>
      ) : null}

      {isTerminalClientOrder(status) && !vm?.heroTitle ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.sm }}>
          {t(`common.orderStatus.${status}`, status)}
        </Text>
      ) : null}

      {endNote?.reason ? (
        <Text variant="bodyMedium" style={{ color: colors.text.primary, marginTop: spacing.sm }}>
          {t(endNote.reason.key, endNote.reason.defaultValue)}
        </Text>
      ) : null}
      {endNote?.refund ? (
        <Text variant="bodyMedium" style={{ color: colors.text.primary, marginTop: spacing.xs, fontWeight: '600' }}>
          {t(endNote.refund.key, {
            defaultValue: endNote.refund.defaultValue,
            amount: endNote.refund.money
              ? formatMoney(endNote.refund.money.amount, endNote.refund.money.currency)
              : '',
          })}
        </Text>
      ) : null}
    </View>
  );
}

export default function OrderDetailClientView({ route, navigation }: Props) {
  const { orderId, rate: rateIntent, highlightMessageId } = route.params;
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const tabPad = useMainTabContentBottomPadding(24);
  const { auth, persona } = useStore();
  const trackEntryTap = useAssistantEntryTap();
  const viewer = assistantViewer(auth.isAuthenticated, persona.activePersona);
  const { order, loading, error, refetch, refreshQuietly, patchOrder } = useOrderDetail(orderId, {
    withAgentEarnings: false,
  });
  // The buyer sees the store accept, the courier assign and so on without leaving the screen.
  useOrderStatusPolling(shouldPollOrderStatus(order?.current_status), refreshQuietly);
  // Push-speed updates between polls; same quiet refresh, only while focused.
  useMyOrdersLive({
    orderId: orderId ?? null,
    onChange: () => {
      void refreshQuietly();
    },
  });

  const openAssistant = useCallback(() => {
    trackEntryTap('header_icon', 'header_icon');
    navigation.navigate(
      'AssistantChat' as never,
      {
        context: {
          type: 'order_detail',
          orderId,
          orderNumber: order?.order_number || undefined,
          orderStatus: order?.current_status || undefined,
        },
      } as never
    );
  }, [
    navigation,
    order?.current_status,
    order?.order_number,
    orderId,
    trackEntryTap,
  ]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <AssistantIconButton
            onPress={openAssistant}
            character={canSeeRendaCharacter(viewer)}
          />
          <OrderMessageHeaderButton
            onPress={() =>
              navigation.navigate('OrderMessages', {
                orderId,
                highlightMessageId,
              })
            }
          />
        </View>
      ),
    });
  }, [highlightMessageId, navigation, openAssistant, orderId, viewer]);
  const { state: confirmState, refetch: refetchConfirm } = useDeliveryConfirmation(
    orderId,
    order?.current_status,
    order?.fulfillment_method
  );
  const usesLegacyPin = resolveUsesLegacyPin(confirmState);
  const canConfirmDelivery = clientCanShowConfirmReceipt({
    status: order?.current_status,
    fulfillmentMethod: order?.fulfillment_method,
    isGift: order?.is_third_party_recipient,
    giftBuyerCanConfirm: confirmState?.giftBuyerCanConfirm,
    usesLegacyPin,
    paymentTiming: order?.payment_timing,
    paymentMethod: order?.payment_method,
    paymentStatus: order?.payment_status,
    payAfterMerchantConfirm: order?.pay_after_merchant_confirm,
  });
  const [problemOpen, setProblemOpen] = useState(false);
  // Newest few orders, shared with Home: enough to tell a first order from a repeat buyer.
  const {
    orders,
    loading: ordersLoading,
    error: ordersError,
    hasMore: hasOlderOrders,
  } = useClientOrders(true, { limit: RECENT_CLIENT_ORDERS_LIMIT });
  const firstOrderJourney = useFirstOrderClientJourney({
    order,
    // A full page means older orders exist, so this cannot be the first order.
    clientOrders: ordersLoading || ordersError ? null : hasOlderOrders ? [] : orders,
  });

  const [mapOpen, setMapOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [forfeitCancelOpen, setForfeitCancelOpen] = useState(false);
  const [cancellingForfeit, setCancellingForfeit] = useState(false);
  
  // For forfeit cancel: fetch cancellation preview to get valid reason IDs
  const { preview: forfeitPreview } = useCancellationPreview(
    forfeitCancelOpen ? orderId : null
  );
  const [noAgentOpen, setNoAgentOpen] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [rateMode, setRateMode] = useState<RateOrderMode | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  // Keeps the green "Order completed" bar on screen for a moment after a successful slide.
  const [completeDone, setCompleteDone] = useState(false);
  useEffect(() => {
    if (!completeDone) return undefined;
    const timer = setTimeout(() => setCompleteDone(false), COMPLETE_DONE_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [completeDone]);
  const [payPickupOpen, setPayPickupOpen] = useState(false);
  const [payPickupLoading, setPayPickupLoading] = useState(false);
  const [payDepositLoading, setPayDepositLoading] = useState(false);
  const [progressOpen, setProgressOpen] = useState(true);
  const scrollRef = useRef<ScrollView>(null);
  const paymentSectionY = useRef(0);
  // Keyed by order + intent so a new deep link (same mounted screen, different
  // order or rate param) auto-opens again instead of being swallowed.
  const consumedRateIntentKey = useRef<string | null>(null);
  // Keyed by order + exhaustion timestamp so re-exhaustion after a later retry
  // auto-opens again, but dismissing once doesn't re-trigger for the same event.
  const consumedNoAgentKey = useRef<string | null>(null);

  const { eligibility, refetch: refetchEligibility } = useOrderRatingEligibility(
    orderId,
    order?.current_status === 'complete'
  );

  const reorderFlow = useClientReorderFlow(orderId, order?.current_status);

  const clientVm = useMemo(() => {
    if (!order) return null;
    const ctx: OrderViewModelContext = {
      t: (key, defaultValue, options) =>
        String(t(key, { defaultValue: defaultValue ?? key, ...(options ?? {}) })),
      now: new Date(),
      locale: i18n.language,
    };
    return buildClientOrderViewModel(order, ctx);
  }, [order, t, i18n.language]);

  // Close any rating sheet left over from a previously viewed order.
  useEffect(() => {
    setRateMode(null);
  }, [orderId]);

  // Auto-open the "no agent found" fallback sheet as soon as the order data
  // shows dispatch was exhausted (covers both direct visits and notification
  // deep links, since DELIVERY_NO_AGENT routes generically to this screen).
  useEffect(() => {
    if (!order || !clientShowNoAgentOptions(order)) return;
    const key = `${orderId}:${order.dispatch_exhausted_at}`;
    if (consumedNoAgentKey.current === key) return;
    consumedNoAgentKey.current = key;
    setNoAgentOpen(true);
  }, [orderId, order]);

  // Auto-open the rating sheet from a push deep link (rate=agent|item).
  // Only mark the intent consumed when the sheet actually opens, so a later
  // eligibility refresh can still honor it.
  useEffect(() => {
    if (!rateIntent || !eligibility) return;
    const key = `${orderId}:${rateIntent}`;
    if (consumedRateIntentKey.current === key) return;
    if (
      (rateIntent === 'agent' && eligibility.canRateAgent) ||
      (rateIntent === 'item' && eligibility.canRateItem)
    ) {
      consumedRateIntentKey.current = key;
      setRateMode(rateIntent);
    }
  }, [orderId, rateIntent, eligibility]);

  if (loading && !order) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <Text>{t('common.loading', 'Loading...')}</Text>
      </View>
    );
  }

  if (error || !order) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground, padding: 24 }]}>
        <Text style={{ color: colors.error.main, textAlign: 'center' }}>{error || t('orders.notFound', 'Order not found')}</Text>
        <Button
          mode="contained"
          onPress={() =>
            leaveClientOrderDetail(navigation, route.params.backTo)
          }
          style={{ marginTop: 16 }}
        >
          {t('common.back', 'Back')}
        </Button>
      </View>
    );
  }

  const status = order.current_status ?? 'unknown';
  const isPickup = isStorePickupOrder(order);
  const eatIn = isEatInOrder(order);
  const tableState = clientTableState(order);
  const readyAtForCard = eatIn ? readyAtCopy(order, locale) : null;
  const slotWindow = resolveOrderTimeWindow(order);
  const slotLabel = formatOrderTimeWindowLabel(order, locale);
  const windowRows =
    isPickup && slotWindow
      ? [slotWindow]
      : order.delivery_time_windows?.length
        ? order.delivery_time_windows
        : slotWindow
          ? [slotWindow]
          : [];
  const windowValue =
    windowRows.map((window) => describeWindow(window, locale)).filter(Boolean).join('\n') ||
    slotLabel;
  const phaseInfo = resolveOrderPhase(
    orderToPhaseInput(order, { usesLegacyPin }),
    'client'
  );
  const primaryActionId = phaseInfo.primaryActionId;
  const canShowRatePrimary = !!(
    eligibility?.canRateAgent || eligibility?.canRateItem
  );
  
  // Check for deposit pending state
  const depositIsPending = isDepositPending(order);
  
  const stickyPrimaryId =
    reorderFlow.enabled
      ? 'reorder'
      : primaryActionId === 'rate' && !canShowRatePrimary
        ? 'none'
        : primaryActionId;
  // Store pickup: a greyed bar before ready, a slide when ready, a plain "Pay now" tap when
  // the remainder is still due at pickup.
  const completeBarMode = resolveCompleteBarMode(order, stickyPrimaryId);
  const completeBarVisible =
    completeBarMode === 'slide' || completeBarMode === 'locked' || completeDone;
  // Cash at Pickup: the store collects the cash and completes the order (or reports a
  // no-show), so the client never gets "Pay now" or "Complete order" here.
  const cashAtPickup = isCashAtPickupOrder(order);
  const awaitingDeferredPayment =
    isAwaitingDeferredPayment(order) && !depositIsPending;
  const showStickyPrimary =
    !(awaitingDeferredPayment && stickyPrimaryId === 'pay') &&
    [
      'pay',
      'rate',
      'complete',
      ...(canConfirmDelivery ? [] : ['confirm_receipt']),
      'reorder',
    ].includes(stickyPrimaryId) &&
    !(cashAtPickup && (stickyPrimaryId === 'pay' || stickyPrimaryId === 'complete'));
  const showPrimaryButton = showStickyPrimary && !completeBarVisible;
  const completeBarState = completeDone
    ? 'done'
    : completeBarMode === 'locked'
      ? 'locked'
      : actionLoading
        ? 'completing'
        : 'ready';
  
  // Determine the label for the sticky primary button
  let primaryLabelKey: string;
  let primaryLabelDefault: string;
  
  if (stickyPrimaryId === 'reorder') {
    primaryLabelKey = 'orders.reorder.cta';
    primaryLabelDefault = 'Reorder';
  } else if (completeBarMode === 'pay') {
    // Ready, but the remainder is still due at pickup: a normal "Pay now" tap.
    if ((order.deposit_amount ?? 0) > 0 && order.deposit_status === 'paid') {
      primaryLabelKey = 'orders.payAtPickup.ctaAmount';
      primaryLabelDefault = 'Pay now · {{amount}}';
    } else {
      primaryLabelKey = 'orders.payAtPickup.cta';
      primaryLabelDefault = 'Pay now';
    }
  } else if (stickyPrimaryId === 'pay') {
    if (depositIsPending) {
      // Deposit pending: show "Pay deposit" CTA
      primaryLabelKey = 'deposit.payDepositCta';
      primaryLabelDefault = 'Pay deposit · {{amount}}';
    } else if (order.payment_timing === 'pay_at_pickup') {
      // Pay at pickup: show remainder when deposit already paid
      if ((order.deposit_amount ?? 0) > 0 && order.deposit_status === 'paid') {
        primaryLabelKey = 'orders.payAtPickup.ctaAmount';
        primaryLabelDefault = 'Pay now · {{amount}}';
      } else {
        primaryLabelKey = 'orders.payAtPickup.cta';
        primaryLabelDefault = 'Pay now';
      }
    } else {
      // Default pay label
      [primaryLabelKey, primaryLabelDefault] = ORDER_PRIMARY_ACTION_LABEL[stickyPrimaryId];
    }
  } else {
    [primaryLabelKey, primaryLabelDefault] = ORDER_PRIMARY_ACTION_LABEL[stickyPrimaryId];
  }
  
  const showCancel = clientCanCancelOrder(order);
  const showNoAgentOptions = clientShowNoAgentOptions(order);
  
  // Determine if cancel should show forfeit warning (Out for delivery or Ready for pickup)
  const isForfeitRiskState = 
    order.current_status === 'out_for_delivery' || 
    order.current_status === 'ready_for_pickup';
  const depositAmount = order.deposit_amount ?? null;
  const showForfeitDialog = showCancel && isForfeitRiskState && depositAmount != null && depositAmount > 0;
  
  const cur = order.currency || 'XAF';
  const showMap = clientShowAgentLocation(status, order.fulfillment_method);
  const isShipping = isCarrierShipping(order.fulfillment_method);
  const journey = getClientOrderJourney(order);
  const journeyTitle = t(journey.titleKey, {
    ...journey.interpolation,
    defaultValue: journey.titleDefault,
  });
  const showArrival = canSignalArrival(order) || hasArrived(order);
  const showStickyBar =
    showPrimaryButton || completeBarVisible || showCancel || showMap || showArrival;
  const scrollPad = {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: showStickyBar ? 140 : tabPad,
  };
  const itemRatingLocked =
    !!eligibility &&
    !eligibility.canRateItem &&
    !!eligibility.itemRatingUnlocksAt &&
    new Date(eligibility.itemRatingUnlocksAt) > new Date() &&
    eligibility.items.some((i) => !i.rated);

  const runCompleteOrder = async (options?: { quiet?: boolean }): Promise<boolean> => {
    setActionLoading(true);
    try {
      if (
        status === 'ready_for_pickup' &&
        resolveOrderPhase(orderToPhaseInput(order), 'client').primaryActionId ===
          'complete'
      ) {
        await agentApi.orders.completePickup(orderId);
      } else {
        await agentApi.orders.complete({ orderId });
      }
      // The slide shows its own green "Order completed" bar, so it skips the snackbar.
      if (!options?.quiet) {
        setSnack(t('messages.orderCompleteSuccess', 'Order completed successfully'));
      }
      void refetch();
      return true;
    } catch (e: unknown) {
      setSnack(
        e instanceof Error
          ? e.message
          : t('messages.orderCompleteError', 'Failed to complete order')
      );
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  const onSlideComplete = async () => {
    if (actionLoading) return;
    if (await runCompleteOrder({ quiet: true })) setCompleteDone(true);
  };

  const runConfirmReceipt = async () => {
    setActionLoading(true);
    try {
      await agentApi.orders.confirmReceipt(orderId);
      setSnack(t('orders.clientConfirm.confirmDone', 'Thanks! Your order is complete.'));
      void refetch();
      void refetchConfirm();
    } catch (e: unknown) {
      setSnack(
        e instanceof Error
          ? e.message
          : t('orders.shipping.receiptFailed', 'Failed to confirm receipt')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const runReportProblem = async (description: string) => {
    setActionLoading(true);
    try {
      await agentApi.orders.reportDeliveryProblem(orderId, description);
      setProblemOpen(false);
      setSnack(t('orders.clientConfirm.problemSubmitted', 'We opened a support case.'));
      void refetch();
      void refetchConfirm();
    } catch (e: unknown) {
      setSnack(
        e instanceof Error
          ? e.message
          : t('common.genericError', 'Something went wrong.')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const runPayAtPickup = async (phoneNumber?: string) => {
    setPayPickupLoading(true);
    try {
      await agentApi.orders.initiatePayAtPickupPayment(orderId, phoneNumber);
      setPayPickupOpen(false);
      const phoneE164 =
        phoneNumber?.trim() ||
        order?.client?.user?.phone_number?.trim() ||
        '';
      navigation.navigate('MobileMoneyAwaitingPayment', {
        orderIds: [orderId],
        phoneE164,
        source: 'pickup',
        orderNumbers: order?.order_number ? [order.order_number] : undefined,
        isDepositOrder: false,
        amountDue: remainingAfterDeposit(order),
        currency: order?.currency || 'XAF',
      });
    } catch (e: unknown) {
      setSnack(
        e instanceof Error
          ? e.message
          : t('orders.payAtPickup.error', 'Failed to start payment')
      );
    } finally {
      setPayPickupLoading(false);
    }
  };

  const runPayDeposit = async (phoneNumber?: string) => {
    if (!order) return;
    setPayDepositLoading(true);
    
    const phoneE164 =
      phoneNumber?.trim() ||
      order.client?.user?.phone_number?.trim() ||
      '';
    const depositAmount = order.deposit_amount ?? 0;
    const amountDue = remainingAfterDeposit(order);
    
    // Poll-only path: if live pending deposit tx exists, navigate directly to await (no POST)
    // Per PE: prefer poll when deposit_mobile_payment_transaction_id is set AND deposit pending
    if (hasLivePendingDepositTx(order)) {
      navigation.navigate('MobileMoneyAwaitingPayment', {
        orderIds: [orderId],
        phoneE164,
        source: 'order-detail',
        orderNumbers: order.order_number ? [order.order_number] : undefined,
        isDepositOrder: true,
        depositAmount,
        amountDue,
        currency: order.currency,
      });
      setPayDepositLoading(false);
      return;
    }
    
    // Retry path: no live pending attempt → POST retry-deposit-payment
    try {
      const response = await agentApi.orders.retryDepositPayment(
        orderId,
        phoneNumber?.trim() ? { phone_number: phoneNumber.trim() } : {}
      );
      
      // Handle 200 with deposit_status "paid": already paid, refresh order
      if (response.deposit_status === 'paid') {
        setSnack(
          response.message ||
          t('deposit.alreadyPaid', 'Deposit is already paid')
        );
        void refetch();
        return;
      }
      
      // Handle 200 with new transaction: navigate to await screen
      if (!response.success) {
        throw new Error(response.message || 'Failed to initiate deposit payment');
      }
      
      navigation.navigate('MobileMoneyAwaitingPayment', {
        orderIds: [orderId],
        phoneE164,
        source: 'order-detail',
        orderNumbers: order.order_number ? [order.order_number] : undefined,
        isDepositOrder: true,
        depositAmount: response.deposit_amount ?? depositAmount,
        amountDue: response.amount_due ?? amountDue,
        currency: order.currency,
      });
    } catch (e: unknown) {
      // Handle ALL 409 codes as soft poll/retry-once: open await/poll without hard error
      // Nest contract (PR #288 @ 1c260326):
      // - DEPOSIT_PAYMENT_PENDING → existing pending tx
      // - DEPOSIT_PAYMENT_PROCESSING → prior MoMo success/authorized, deposit unpaid
      // - CONCURRENT_RETRY_DETECTED → soft race, poll/retry-once
      const errorCode = (e as any)?.code;
      if (
        errorCode === 'DEPOSIT_PAYMENT_PENDING' ||
        errorCode === 'DEPOSIT_PAYMENT_PROCESSING' ||
        errorCode === 'CONCURRENT_RETRY_DETECTED'
      ) {
        navigation.navigate('MobileMoneyAwaitingPayment', {
          orderIds: [orderId],
          phoneE164,
          source: 'order-detail',
          orderNumbers: order.order_number ? [order.order_number] : undefined,
          isDepositOrder: true,
          depositAmount,
          amountDue,
          currency: order.currency,
        });
        return;
      }
      
      // Hard error: show message
      setSnack(
        e instanceof Error
          ? e.message
          : t('deposit.paymentError', 'Failed to start deposit payment')
      );
    } finally {
      setPayDepositLoading(false);
    }
  };

  const onStickyPrimaryPress = () => {
    if (stickyPrimaryId === 'reorder') {
      void reorderFlow.onReorderPress();
      return;
    }
    if (stickyPrimaryId === 'pay') {
      // Check for deposit pending first
      if (depositIsPending) {
        void runPayDeposit();
        return;
      }
      // Cooked-food MoMo after confirm: retry lives in the payment summary card.
      if (
        (order.pay_after_merchant_confirm === true &&
          order.current_status === 'confirmed') ||
        (order.pay_after_agent_assigned === true &&
          order.current_status === 'assigned_to_agent')
      ) {
        scrollRef.current?.scrollTo({ y: paymentSectionY.current, animated: true });
        return;
      }
      // Then check for pay at pickup
      if (order.payment_timing === 'pay_at_pickup') {
        setPayPickupOpen(true);
        return;
      }
      // Default: scroll to payment section
      scrollRef.current?.scrollTo({ y: paymentSectionY.current, animated: true });
      return;
    }
    if (stickyPrimaryId === 'rate') {
      const mode = eligibility?.canRateAgent
        ? 'agent'
        : eligibility?.canRateItem
          ? 'item'
          : null;
      if (mode) setRateMode(mode);
      return;
    }
    if (stickyPrimaryId === 'confirm_receipt') {
      void runConfirmReceipt();
      return;
    }
    if (stickyPrimaryId === 'complete') {
      // Only the "Pay now" tap reaches here; the slide has its own handler.
      if (completeBarMode === 'pay') setPayPickupOpen(true);
      else void runCompleteOrder();
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={scrollPad}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading && !!order}
            onRefresh={() => {
              void refetch();
              void refetchConfirm();
            }}
          />
        }
      >

        {/* ── Timeline ─────────────────────────────────────────────────── */}
        <EatInUnavailableNotice order={order} />
        {awaitingDeferredPayment ? (
          <ClientPayNowCard
            key={order.id}
            order={order}
            onRefetch={() => void refetch()}
            onNotify={(msg) => setSnack(msg)}
            onAwaitingPayment={(params) =>
              navigation.navigate('MobileMoneyAwaitingPayment', params)
            }
          />
        ) : null}

        <ClientOrderHeroCard
          order={order}
          locale={locale}
          status={status}
          vm={clientVm}
          journeyTitle={journeyTitle}
        />

        {completeBarMode === 'slide' ? (
          <CompleteOrderReadyNote
            message={
              eatIn
                ? t('orders.completeOrder.readyNoteEatIn', 'Your food is ready to be served')
                : t('orders.completeOrder.readyNote', 'Your order is ready to collect')
            }
            marginBottom={SECTION_GAP}
          />
        ) : null}

        {tableState ? (
          <ClientTableCard
            state={tableState}
            table={clientTableLabel(order)}
            businessName={order.business?.name ?? order.business_location?.name}
            showArrivalHint={status !== 'complete'}
            marginBottom={SECTION_GAP}
          />
        ) : null}

        {firstOrderJourney ? (
          <>
            <FirstOrderJourneyCard
              journey={firstOrderJourney}
              storeAddress={order.business_location?.address}
              storeName={order.business_location?.name}
            />
            <AssignedAgentCard
              order={order}
              viewer="client"
              marginBottom={SECTION_GAP}
              onMessage={() =>
                navigation.navigate('OrderMessages', {
                  orderId,
                  highlightMessageId,
                })
              }
            />
          </>
        ) : (
          <View style={{ marginBottom: SECTION_GAP }}>
            <ClientOrderJourneyCard
              order={order}
              variant="full"
              onMessageAgent={() =>
                navigation.navigate('OrderMessages', {
                  orderId,
                  highlightMessageId,
                })
              }
            />
            <Pressable
              onPress={() => setProgressOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityState={{ expanded: progressOpen }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: spacing.sm,
                paddingVertical: spacing.xs,
              }}
            >
              <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
                {t('orders.clientManage.progressLabel', 'Progress')}
              </Text>
              <MaterialCommunityIcons
                name={progressOpen ? 'chevron-up' : 'chevron-down'}
                size={22}
                color={colors.primary.main}
              />
            </Pressable>
            {progressOpen ? (
              <OrderJourneyTimeline
                input={orderToPhaseInput(order)}
                eatIn={eatIn}
                agentName={order.assigned_agent?.user?.first_name}
                showMessage={false}
              />
            ) : null}
          </View>
        )}

        {canClientPayDoorstep(order) ? (
          <ClientPayNowCard
            key={order.id}
            order={order}
            onRefetch={() => void refetch()}
            onNotify={(msg) => setSnack(msg)}
            onAwaitingPayment={(params) =>
              navigation.navigate('MobileMoneyAwaitingPayment', params)
            }
          />
        ) : null}

        {!awaitingDeferredPayment &&
        !firstOrderJourney &&
        payAfterPayByDeadline(order) ? (
          <OrderPhaseBanner order={order} role="client" omitNextStep />
        ) : null}

        <ClientCashAtPickupCard order={order} onDisputeSubmitted={() => void refetch()} />

        {isDeliveryOverdue(order) ? (
          <DeliveryOverdueNotice style={{ marginBottom: spacing.md }} />
        ) : null}

        {canConfirmDelivery ? (
          <ClientConfirmReceiptCard
            state={confirmState}
            orderStatus={order.current_status}
            busy={actionLoading}
            onConfirm={() => void runConfirmReceipt()}
            onReportProblem={() => setProblemOpen(true)}
            onOpenConfirmScreen={
              confirmState?.confirmVariant && !confirmState.isStripeRail
                ? () => void navigateToDeliveryConfirm(order.id, 'in_app')
                : undefined
            }
          />
        ) : null}

        {showNoAgentOptions ? (
          <View style={{ marginBottom: SECTION_GAP }}>
            <View
              style={{
                backgroundColor: colors.warning.main + '15',
                borderRadius: borderRadius.md,
                padding: spacing.md,
                gap: spacing.sm,
              }}
            >
              <Text variant="titleSmall" style={{ color: colors.warning.dark }}>
                {t('orders.noAgent.bannerTitle', "We couldn't find a nearby courier")}
              </Text>
              <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                {t(
                  'orders.noAgent.bannerBody',
                  'Switch to store pickup (fee waived) or cancel the order.'
                )}
              </Text>
              <Button mode="contained-tonal" onPress={() => setNoAgentOpen(true)}>
                {t('orders.noAgent.viewOptions', 'View options')}
              </Button>
            </View>
          </View>
        ) : null}

        {order.current_status === 'pending' &&
        (order.busy_extra_prep_minutes ?? 0) > 0 &&
        order.estimated_prep_minutes ? (
          <View style={{ marginBottom: SECTION_GAP }}>
            <OrderBusyDemandBanner
              estimatedPrepMinutes={order.estimated_prep_minutes}
              showActions={false}
            />
          </View>
        ) : null}

        {isShipping ? (
          <ShippingTrackingCard
            carrier={order.shipping_carrier}
            trackingNumber={order.shipping_tracking_number}
            shippedAt={order.shipped_at}
          />
        ) : null}

        {isOrderRefundRequestAllowed(order.completed_at) ? (
          <ClientRefundRequestButton orderId={order.id} />
        ) : null}

        {/* ── Rating CTAs (eligibility-driven) ─────────────────────────── */}
        {eligibility &&
        (eligibility.canRateAgent || eligibility.canRateItem || itemRatingLocked) ? (
          <SectionCard title={t('rating.sectionTitle', 'Rate this order')} style={styles.section}>
            <View style={styles.actionsRow}>
              {eligibility.canRateAgent ? (
                <Button
                  mode="contained"
                  icon="star"
                  onPress={() => setRateMode('agent')}
                  style={styles.actionBtn}
                  contentStyle={styles.actionBtnContent}
                >
                  {t('rating.rateAgentCta', 'Rate delivery agent')}
                </Button>
              ) : null}
              {eligibility.canRateItem ? (
                <Button
                  mode="contained"
                  icon="star"
                  onPress={() => setRateMode('item')}
                  style={styles.actionBtn}
                  contentStyle={styles.actionBtnContent}
                >
                  {t('rating.rateItemsCta', 'Rate your items')}
                </Button>
              ) : null}
            </View>
            {itemRatingLocked && eligibility.itemRatingUnlocksAt ? (
              <Text
                variant="bodySmall"
                style={{ color: colors.text.secondary, marginTop: spacing.xs }}
              >
                {t('rating.itemRatingUnlocksOn', 'You can rate your items from {{date}}', {
                  date: new Date(eligibility.itemRatingUnlocksAt).toLocaleDateString(locale),
                })}
              </Text>
            ) : null}
          </SectionCard>
        ) : null}

        {/* ── Items then payment ────────────────────────────────────────── */}
        <SectionCard title={t('orders.orderItems', 'Items')} style={styles.section}>
          {(order.order_items ?? []).map((oi, idx) => {
            const imageUri = orderItemImageUrl(oi);
            return (
              <View key={oi.id}>
                {idx > 0 ? <Divider style={{ marginVertical: spacing.xs }} /> : null}
                <View style={styles.itemRow}>
                  {imageUri ? (
                    <Image
                      source={{ uri: imageUri }}
                      style={[styles.itemThumb, { backgroundColor: colors.pageBackground }]}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={[styles.itemThumb, styles.itemThumbFallback, { backgroundColor: colors.pageBackground, borderColor: colors.divider }]}>
                      <MaterialCommunityIcons name="package-variant-closed" size={24} color={colors.text.secondary} />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="bodyLarge" numberOfLines={2}>
                      {itemLabel(oi)}
                    </Text>
                    <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
                      {t('orders.quantity', 'Qty')}: {oi.quantity}
                      {oi.total_price != null ? ` · ${formatCurrency(oi.total_price, cur, locale)}` : ''}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
          {order.special_instructions ? (
            <>
              <Divider style={{ marginVertical: spacing.xs }} />
              <InfoRow
                icon="note-outline"
                label={t('orders.specialInstructions', 'Special instructions')}
                value={order.special_instructions}
                vertical
              />
            </>
          ) : null}
        </SectionCard>

        <View onLayout={(event) => { paymentSectionY.current = event.nativeEvent.layout.y; }}>
          <OrderClientSummaryCard
            order={order}
            hideRetryPayment={awaitingDeferredPayment}
            locale={locale}
            cardStyle={styles.section}
            onRefetch={() => void refetch()}
            onNotify={(msg) => setSnack(msg)}
            onAwaitingPayment={(params) =>
              navigation.navigate('MobileMoneyAwaitingPayment', params)
            }
          />
        </View>

        {clientVm?.contacts.recipient ? (
          <View style={styles.section}>
            <ContactCard
              title={t('orders.deliveryContactRecipient', 'Recipient')}
              contact={{
                ...clientVm.contacts.recipient,
                subtitle: t('orders.recipientReceives', 'Receives this order'),
              }}
            />
          </View>
        ) : null}

        <OrderFulfillmentCard
          style={styles.section}
          title={
            eatIn
              ? t('orders.eatIn.section', 'Eat in at')
              : isPickup
                ? t('orders.pickupSection', 'Store pickup')
                : t('orders.deliveryLabel', 'Delivery')
          }
          locale={locale}
          places={[
            {
              icon: eatIn ? ('silverware-fork-knife' as const) : ('storefront-outline' as const),
              label: eatIn
                ? t('orders.eatIn.restaurantLabel', 'Restaurant')
                : isPickup
                  ? t('orders.pickupLabel', 'Pick up from')
                  : t('orders.merchantLocationLabel', 'From store'),
              name: order.business_location?.name,
              address: order.business_location?.address,
            },
            ...(!isPickup
              ? [
                  {
                    icon: 'map-marker-outline' as const,
                    label: t('orders.deliveryAddressLabel', 'Deliver to'),
                    address: order.delivery_address,
                  },
                ]
              : []),
          ]}
          windowLabel={
            eatIn
              ? readyAtForCard?.kind === 'at'
                ? t('orders.eatIn.readyLabel', 'Ready at')
                : null
              : windowValue
                ? isPickup
                  ? t('orders.clientManage.pickupTime', 'Pickup time')
                  : t('orders.clientManage.deliveryTime', 'Delivery time')
                : null
          }
          windowValue={
            eatIn
              ? readyAtForCard?.kind === 'at'
                ? t('orders.cookedFood.aboutTime', 'About {{time}}', { time: readyAtForCard.time })
                : ''
              : windowValue
          }
        />
        {isPickup && clientVm?.contacts.business ? (
          <View style={styles.section}>
            <ContactCard
              title={t('orders.contact.store', 'Store contact')}
              contact={clientVm.contacts.business}
            />
          </View>
        ) : null}

      </ScrollView>

      {showStickyBar ? (
        <View
          style={{
            paddingHorizontal: spacing.sm,
            paddingTop: spacing.sm,
            paddingBottom: insets.bottom + spacing.sm,
            borderTopWidth: 1,
            borderTopColor: colors.divider,
            backgroundColor: colors.surface,
            gap: spacing.sm,
          }}
        >
          {showArrival ? (
            <ClientArrivalControl
              order={order}
              secondary={showPrimaryButton || completeBarVisible}
              onPatch={patchOrder}
              onStale={() => void refreshQuietly()}
            />
          ) : null}
          {completeBarVisible ? (
            <SlideToComplete
              testID="client-complete-order-bar"
              state={completeBarState}
              onComplete={() => void onSlideComplete()}
            />
          ) : showPrimaryButton ? (
            <Button
              mode="contained"
              buttonColor={stickyPrimaryId === 'pay' || completeBarMode === 'pay' ? colors.cta.main : undefined}
              textColor={stickyPrimaryId === 'pay' || completeBarMode === 'pay' ? colors.cta.contrast : undefined}
              loading={
                stickyPrimaryId === 'reorder'
                  ? reorderFlow.loading
                  : actionLoading || payDepositLoading
              }
              onPress={onStickyPrimaryPress}
              accessibilityLabel={
                stickyPrimaryId === 'reorder'
                  ? t('orders.reorder.ctaA11y', 'Reorder this order')
                  : undefined
              }
            >
              {depositIsPending
                ? t('deposit.payDepositCta', 'Pay deposit · {{amount}}', {
                    amount: formatMoney(order.deposit_amount ?? 0, order.currency || 'XAF'),
                  })
                : (stickyPrimaryId === 'pay' || completeBarMode === 'pay') &&
                    order.payment_timing === 'pay_at_pickup' &&
                    (order.deposit_amount ?? 0) > 0 &&
                    order.deposit_status === 'paid'
                  ? t(primaryLabelKey, primaryLabelDefault, {
                      amount: formatMoney(remainingAfterDeposit(order), order.currency || 'XAF'),
                    })
                  : t(primaryLabelKey, primaryLabelDefault)}
            </Button>
          ) : null}
          {showMap ? (
            <Button mode="outlined" icon="map" onPress={() => setMapOpen(true)}>
              {t('orders.viewOnMap', 'View agent on map')}
            </Button>
          ) : null}
          {showCancel && !completeDone ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('orderActions.cancelOrder', 'Cancel order')}
              hitSlop={{ top: 8, bottom: 8, left: 24, right: 24 }}
              style={{ alignSelf: 'center', paddingVertical: spacing.xs }}
              onPress={() => {
                if (showForfeitDialog) {
                  setForfeitCancelOpen(true);
                } else {
                  setCancelOpen(true);
                }
                trackCancellationEvent('cancellation_dialog_opened', {
                  orderId: order.id,
                  orderStatus: status,
                  paymentSource: (order as any).payment_source ?? '',
                });
              }}
            >
              <Text variant="labelLarge" style={{ color: colors.error.main, fontWeight: '600' }}>
                {t('orderActions.cancelOrder', 'Cancel order')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <AgentLocationMapModal visible={mapOpen} orderId={orderId} onDismiss={() => setMapOpen(false)} />
      {!depositIsPending && !cashAtPickup && order.payment_timing === 'pay_at_pickup' ? (
        <ClientPickupPaymentSheet
          visible={payPickupOpen}
          order={order}
          loading={payPickupLoading}
          onDismiss={() => setPayPickupOpen(false)}
          onSubmit={runPayAtPickup}
        />
      ) : null}
      <ReportDeliveryProblemDialog
        visible={problemOpen}
        submitting={actionLoading}
        onDismiss={() => setProblemOpen(false)}
        onSubmit={(description) => void runReportProblem(description)}
      />

      <CancellationConfirmSheet
        visible={cancelOpen}
        order={order}
        onDismiss={() => setCancelOpen(false)}
        onSuccess={() => {
          setCancelOpen(false);
          setSnack(t('orderActions.cancelSuccess', 'Order cancelled successfully.'));
          void refetch();
        }}
      />
      
      <ForfeitDepositCancelDialog
        visible={forfeitCancelOpen}
        mode={order.current_status === 'ready_for_pickup' ? 'ready_for_pickup' : 'out_for_delivery'}
        depositAmount={depositAmount ?? 0}
        currency={order.currency ?? 'XAF'}
        onKeep={() => {
          setForfeitCancelOpen(false);
          trackCancellationEvent('forfeit_cancel_abandoned', {
            orderId: order.id,
            orderStatus: order.current_status,
          });
        }}
        onCancelAndForfeit={async () => {
          setCancellingForfeit(true);
          trackCancellationEvent('forfeit_cancel_confirmed', {
            orderId: order.id,
            orderStatus: order.current_status,
          });
          try {
            // Find a valid cancellation reason from the preview
            // Prefer "other" reason, or use the first available reason
            const availableReasons = forfeitPreview?.availableCancellationReasons ?? [];
            const otherReason = availableReasons.find(r => r.value === 'other');
            const selectedReasonId = otherReason?.id ?? availableReasons[0]?.id ?? 1;
            
            const res = await agentApi.orders.cancel({
              orderId: order.id,
              cancellationReasonId: selectedReasonId,
              notes: 'Cancelled with deposit forfeit',
            });
            if (res.success) {
              setForfeitCancelOpen(false);
              setSnack(t('orderActions.cancelSuccess', 'Order cancelled successfully.'));
              void refetch();
            } else {
              setSnack(res.message ?? t('orderActions.cancelFailed', 'Could not cancel order.'));
            }
          } catch (e: any) {
            setSnack(e?.message ?? t('orderActions.cancelFailed', 'Could not cancel order.'));
          } finally {
            setCancellingForfeit(false);
          }
        }}
        onDismiss={() => setForfeitCancelOpen(false)}
        loading={cancellingForfeit}
      />
      
      <NoAgentOptionsSheet
        visible={noAgentOpen}
        order={order}
        onDismiss={() => setNoAgentOpen(false)}
        onSwitchedToPickup={() => {
          setNoAgentOpen(false);
          setSnack(
            t(
              'orders.noAgent.switchedSuccess',
              'Switched to store pickup. The delivery fee has been waived.'
            )
          );
          void refetch();
        }}
        onCancelInstead={() => {
          setNoAgentOpen(false);
          setCancelOpen(true);
        }}
      />
      <RateOrderModal
        visible={rateMode !== null}
        mode={rateMode ?? 'agent'}
        orderId={orderId}
        orderNumber={order.order_number ?? ''}
        eligibility={eligibility}
        onClose={() => setRateMode(null)}
        onSubmitted={() => {
          setSnack(t('rating.submitted', 'Thanks for your rating!'));
          void refetchEligibility();
        }}
      />
      <ReorderCartConflictSheet
        visible={reorderFlow.sheetOpen}
        allowAdd={reorderFlow.allowAdd}
        otherStoreBlocked={reorderFlow.otherStoreBlocked}
        onReplace={reorderFlow.onReplace}
        onAdd={reorderFlow.onAdd}
        onDismiss={reorderFlow.onDismissSheet}
      />
      <Snackbar
        visible={!!(snack || reorderFlow.snack)}
        onDismiss={() => {
          setSnack(null);
          reorderFlow.setSnack(null);
        }}
        duration={4000}
      >
        {reorderFlow.snack ?? snack}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  section: { marginBottom: SECTION_GAP },
  actionsRow: { flexDirection: 'column', gap: 8 },
  actionBtn: { borderRadius: 16 },
  actionBtnContent: { height: 48 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  itemThumb: { width: 52, height: 52, borderRadius: 10 },
  itemThumbFallback: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
