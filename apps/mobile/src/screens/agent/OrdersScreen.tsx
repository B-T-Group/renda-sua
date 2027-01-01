import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Text } from 'react-native-paper';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { useAgentHomeFocus } from '../../contexts/AgentHomeFocusContext';
import { useAgentOrders } from '../../hooks/useAgentOrders';
import { useMyOrdersLive } from '../../hooks/useMyOrdersLive';
import { useActiveDeliveryPinForComplete } from '../../hooks/useActiveDeliveryPinForComplete';
import { useFailedDeliveryReasons } from '../../hooks/useFailedDeliveryReasons';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { agentApi } from '../../services/agentApi';
import type { OrdersStackParamList } from '../shared/orderDetail/types';
import type { Order } from '../../types/agent';
import { mergeOrderForDeliverySuccess } from '../../utils/mergeOrderForDeliverySuccess';
import { CompleteDeliveryPinDialog } from '../../components/dialogs/CompleteDeliveryPinDialog';
import { DeliveryCompleteSuccessModal } from '../../components/dialogs/DeliveryCompleteSuccessModal';
import { FailDeliveryReasonDialog } from '../../components/dialogs/FailDeliveryReasonDialog';
import { MarkPaidCashExceptionDialog } from '../../components/dialogs/MarkPaidCashExceptionDialog';
import { RequestPayAtDeliveryDialog } from '../../components/dialogs/RequestPayAtDeliveryDialog';
import { ConfirmActionDialog } from '../../components/dialogs/ConfirmActionDialog';
import { useConfirmedActionTransition } from '../../hooks/useConfirmedActionTransition';
import { ActionLoadingDialog } from '../../components/feedback/ActionLoadingDialog';
import { OrderCardActive, OrderCardCompact } from '../../components/agent/OrderCardCompact';
import { OrderMapView } from '../../components/agent/OrderMapView';
import { OrderViewToggle, type OrderViewMode } from '../../components/agent/OrderViewToggle';
import { useAvailableOrdersPanel } from '../../hooks/useAvailableOrdersPanel';
import { useAgentEarningsSummary } from '../../hooks/useAgentEarningsSummary';
import { useAgentFocus } from '../../hooks/useAgentFocus';
import { earnMoney } from '../../utils/agentHomeMode';
import { normalizeAgentFocus } from '../../types/agentFocus';
import {
  buildAgentOrdersHubSections,
  matchesAgentOrderSearch,
  normalizeAgentOrdersFilter,
  type AgentOrdersFilter,
} from '../../utils/agentOrdersHub';
import { statusToPrimaryAction } from '../../components/agent/DeliveryStatusIndicator';
import type { ActionLoadingKind } from '../../components/feedback/actionLoadingKinds';
import { OrdersActivityGroupedFooter } from '../../components/orders/OrdersActivityGroupedFooter';
import { resolveAgentOrderPrimaryAction } from '../../utils/agentOrderPrimaryAction';
import { APP_FEATURES } from '../../constants/appFeatures';
import {
  AGENT_LIST_LIFECYCLE_CONFIRM,
  isAgentListLifecycleBusy,
  type AgentListLifecycleAction,
} from '../../utils/agentListLifecycleConfirm';
import { cashPickupCopy, isCashAtDeliveryOrder, type CashAtDeliveryOrderLike } from '../../utils/cashAtDelivery';

type Nav = NativeStackNavigationProp<OrdersStackParamList, 'OrdersList'>;
type HubRoute = RouteProp<OrdersStackParamList, 'OrdersList'>;
type HubSection = 'active' | 'available' | 'completed' | 'cancelled';
type HubRow =
  | { kind: 'section'; key: string; section: HubSection; count: number }
  | { kind: 'active'; key: string; order: Order }
  | { kind: 'past'; key: string; order: Order }
  | { kind: 'banners'; key: string }
  | { kind: 'availableEmpty'; key: string }
  | { kind: 'available'; key: string; order: Order };
type LifecycleActionKey = AgentListLifecycleAction;

/** Determine the single primary action for a card given its status. */
function primaryActionForOrder(
  order: Order,
  callbacks: {
    onPickUp: () => void;
    onStartTransit: () => void;
    onOutForDelivery: () => void;
    onCompleteDelivery: () => void;
    onRequestPayment: () => void;
  }
): (() => void) | null {
  const action = resolveAgentOrderPrimaryAction(order, {
    markInTransit: APP_FEATURES.AGENT_MARK_AS_IN_TRANSIT,
  });
  switch (action) {
    case 'pickUp':
      return callbacks.onPickUp;
    case 'startTransit':
      return callbacks.onStartTransit;
    case 'outForDelivery':
      return callbacks.onOutForDelivery;
    case 'completeDelivery':
      return callbacks.onCompleteDelivery;
    case 'requestPayment':
      return callbacks.onRequestPayment;
    case 'openDetail':
      return null;
  }
}

export default function OrdersScreen({ navigation, route }: { navigation: Nav; route: HubRoute }) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const { setOrdersFocused } = useAgentHomeFocus();
  const listBottomPadding = useMainTabContentBottomPadding();
  const failLang = i18n.language?.startsWith('fr') ? 'fr' : 'en';
  const { reasons: failReasons } = useFailedDeliveryReasons(failLang);

  const {
    categorized,
    loading,
    error,
    refetch,
    pickUp,
    startTransit,
    outForDelivery,
    completeDelivery,
    markDelivered,
    failDelivery,
    dropOrder,
    initiatePayAtDeliveryPayment,
    markPaidInCashException,
  } = useAgentOrders();
  // Live updates for the agent's assigned orders while this tab is focused.
  useMyOrdersLive({
    onChange: () => {
      void refetch();
      void refetchSummary();
    },
  });

  const [actionBusyOrderId, setActionBusyOrderId] = useState<string | null>(null);
  const [filter, setFilter] = useState<AgentOrdersFilter>(() => normalizeAgentOrdersFilter(route.params?.filter));
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<OrderViewMode>('list');
  const available = useAvailableOrdersPanel();
  const { summary, refetch: refetchSummary } = useAgentEarningsSummary(true);
  const { focus } = useAgentFocus(true);
  // Prospecting-only agents keep their own orders here but don't get claimable ones.
  const showAvailable = normalizeAgentFocus(focus) !== 'commercial';
  const requestedFilter = route.params?.filter;

  const refreshAll = useCallback(async () => {
    await Promise.all([refetch(), available.refetch(), refetchSummary()]);
  }, [available, refetch, refetchSummary]);

  // Every focus (tab press, back from detail, old Active / Available links)
  // lands on the requested filter, or All. The Active-delivery banner is
  // hidden here because this list already pins those orders.
  useFocusEffect(
    useCallback(() => {
      setOrdersFocused(true);
      setFilter(normalizeAgentOrdersFilter(requestedFilter));
      if (requestedFilter) navigation.setParams({ filter: undefined });
      void refetch();
      void refetchSummary();
      return () => setOrdersFocused(false);
    }, [navigation, refetch, refetchSummary, requestedFilter, setOrdersFocused])
  );

  const [loadingOverlayKind, setLoadingOverlayKind] = useState<ActionLoadingKind | null>(null);
  const {
    run: runLifecycleTransition,
    pendingOrderId: dismissingConfirmOrderId,
    onClosed: onLifecycleConfirmClosed,
  } = useConfirmedActionTransition();
  const [lifecycle, setLifecycle] = useState<{ orderId: string; key: LifecycleActionKey; cashMessage?: string } | null>(null);
  const [completePinOrder, setCompletePinOrder] = useState<Order | null>(null);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [completeSubmitting, setCompleteSubmitting] = useState(false);
  const [deliverySuccessOrder, setDeliverySuccessOrder] = useState<Order | null>(null);
  const [failOrder, setFailOrder] = useState<Order | null>(null);
  const [failReasonId, setFailReasonId] = useState('');
  const [failNotes, setFailNotes] = useState('');
  const [failSubmitting, setFailSubmitting] = useState(false);
  const [requestPayOrder, setRequestPayOrder] = useState<Order | null>(null);
  const [cashOrder, setCashOrder] = useState<Order | null>(null);
  const [payDialogLoading, setPayDialogLoading] = useState(false);

  const completePinVisible = completePinOrder !== null;
  const {
    autoSharedPin,
    autoPinMessageId,
    resolvingSharedPin,
    noSharedPin,
    resetSharedPinState,
  } = useActiveDeliveryPinForComplete(completePinOrder?.id, completePinVisible);

  const closeCompletePinDialog = useCallback(() => {
    setCompletePinOrder(null);
    setCompleteError(null);
    resetSharedPinState();
  }, [resetSharedPinState]);

  const openDetail = useCallback((orderId: string) => navigation.navigate('OrderDetail', { orderId }), [navigation]);

  const runDropOrder = useCallback(
    async (orderId: string) => {
      setLoadingOverlayKind('drop_order');
      setActionBusyOrderId(orderId);
      try { await dropOrder(orderId); }
      catch (e: unknown) { Alert.alert(t('common.error'), e instanceof Error ? e.message : String(e)); }
      finally { setActionBusyOrderId(null); setLoadingOverlayKind(null); }
    },
    [dropOrder, t]
  );

  const confirmDropOrder = useCallback(
    (order: Order) => {
      Alert.alert(
        t('agent.orders.detail.dropDialogTitle', 'Drop this order?'),
        t('agent.orders.detail.dropConfirm', 'This will release the order back to available.'),
        [
          { text: t('common.cancel', 'Cancel'), style: 'cancel' },
          { text: t('agent.orders.detail.dropOrder', 'Drop order'), style: 'destructive', onPress: () => void runDropOrder(order.id) },
        ]
      );
    },
    [runDropOrder, t]
  );

  const handleLifecycleConfirm = useCallback(async () => {
    if (!lifecycle) return;
    const { orderId, key } = lifecycle;
    const overlayKind: ActionLoadingKind =
      key === 'pickUp' ? 'pick_up' : key === 'startTransit' ? 'start_transit' : 'out_for_delivery';
    await runLifecycleTransition(orderId, () => setLifecycle(null), async () => {
      setLoadingOverlayKind(overlayKind);
      setActionBusyOrderId(orderId);
      try {
        if (key === 'pickUp') await pickUp(orderId);
        else if (key === 'startTransit') await startTransit(orderId);
        else await outForDelivery(orderId);
      } catch (e: unknown) {
        Alert.alert(t('common.error'), e instanceof Error ? e.message : String(e));
      } finally {
        setActionBusyOrderId(null);
        setLoadingOverlayKind(null);
      }
    });
  }, [lifecycle, runLifecycleTransition, outForDelivery, pickUp, startTransit, t]);

  const handleCompleteWithSharedPin = useCallback(async () => {
    const snap = completePinOrder;
    if (!snap) return;
    setCompleteSubmitting(true);
    setCompleteError(null);
    setActionBusyOrderId(snap.id);
    try {
      const res = await completeDelivery(snap.id, {
        useLatestSharedPin: true,
        pinMessageId: autoPinMessageId ?? undefined,
      });
      closeCompletePinDialog();
      setDeliverySuccessOrder(mergeOrderForDeliverySuccess(snap, res.order ?? null));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setCompleteError(msg);
      Alert.alert(t('common.error'), msg);
    } finally {
      setCompleteSubmitting(false);
      setActionBusyOrderId(null);
    }
  }, [autoPinMessageId, closeCompletePinDialog, completeDelivery, completePinOrder, t]);

  const handleCompleteDeliverySubmit = useCallback(
    async (pin: string) => {
      const trimmed = pin.trim();
      const snap = completePinOrder;
      if (!snap || trimmed.length !== 4) {
        setCompleteError(t('orders.completeDelivery.invalidPin', 'The PIN must be exactly 4 digits.'));
        return;
      }
      setCompleteSubmitting(true);
      setCompleteError(null);
      setActionBusyOrderId(snap.id);
      try {
        const res = await completeDelivery(snap.id, { pin: trimmed });
        closeCompletePinDialog();
        setDeliverySuccessOrder(mergeOrderForDeliverySuccess(snap, res.order ?? null));
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        setCompleteError(msg);
        Alert.alert(t('common.error'), msg);
      } finally {
        setCompleteSubmitting(false);
        setActionBusyOrderId(null);
      }
    },
    [closeCompletePinDialog, completeDelivery, completePinOrder, t]
  );

  const handleFailConfirm = useCallback(async () => {
    if (!failOrder || !failReasonId) return;
    setFailSubmitting(true);
    setActionBusyOrderId(failOrder.id);
    try {
      await failDelivery(failOrder.id, failReasonId, failNotes.trim() || undefined);
      setFailOrder(null);
      setFailReasonId('');
      setFailNotes('');
    } catch (e: unknown) {
      Alert.alert(t('common.error'), e instanceof Error ? e.message : String(e));
    } finally {
      setFailSubmitting(false);
      setActionBusyOrderId(null);
    }
  }, [failDelivery, failNotes, failOrder, failReasonId, t]);

  const handlePayAtDeliveryRequest = useCallback(
    async (phoneOverride?: string) => {
      if (!requestPayOrder) return;
      setPayDialogLoading(true);
      setActionBusyOrderId(requestPayOrder.id);
      try {
        await initiatePayAtDeliveryPayment(requestPayOrder.id, phoneOverride);
        setRequestPayOrder(null);
        Alert.alert(t('common.done', { defaultValue: 'Done' }), t('agent.orders.payAtDelivery.successRequest', { defaultValue: 'Payment request sent.' }));
      } catch (e: unknown) {
        Alert.alert(t('common.error'), e instanceof Error ? e.message : String(e));
      } finally {
        setPayDialogLoading(false);
        setActionBusyOrderId(null);
      }
    },
    [initiatePayAtDeliveryPayment, requestPayOrder, t]
  );

  const handleCashException = useCallback(
    async (notes: string) => {
      if (!cashOrder) return;
      setPayDialogLoading(true);
      setActionBusyOrderId(cashOrder.id);
      try {
        await markPaidInCashException(cashOrder.id, notes);
        setCashOrder(null);
        Alert.alert(t('common.done', { defaultValue: 'Done' }), t('agent.orders.payAtDelivery.successCash', { defaultValue: 'Cash exception recorded.' }));
      } catch (e: unknown) {
        Alert.alert(t('common.error'), e instanceof Error ? e.message : String(e));
      } finally {
        setPayDialogLoading(false);
        setActionBusyOrderId(null);
      }
    },
    [cashOrder, markPaidInCashException, t]
  );

  const getPrimaryAction = useCallback(
    (order: Order) => {
      const onPickUp = () =>
        setLifecycle({
          orderId: order.id,
          key: 'pickUp',
          ...(isCashAtDeliveryOrder(order as unknown as CashAtDeliveryOrderLike)
            ? { cashMessage: cashPickupCopy(order as unknown as CashAtDeliveryOrderLike, i18n.language).confirmation }
            : {}),
        });
      const onStartTransit = () => setLifecycle({ orderId: order.id, key: 'startTransit' });
      const onOutForDelivery = () => setLifecycle({ orderId: order.id, key: 'outForDelivery' });
      const onCompleteDelivery = () => {
        void (async () => {
          setActionBusyOrderId(order.id);
          try {
            const state = await agentApi.orders.getDeliveryConfirmation(order.id);
            if (state.usesLegacyPin) {
              setCompletePinOrder(order);
              setCompleteError(null);
              return;
            }
            await markDelivered(order.id);
            Alert.alert(
              t('common.done', { defaultValue: 'Done' }),
              t('orders.clientConfirm.agentWaiting', 'Waiting for the client to confirm')
            );
          } catch (e: unknown) {
            Alert.alert(t('common.error'), e instanceof Error ? e.message : String(e));
          } finally {
            setActionBusyOrderId(null);
          }
        })();
      };
      const onRequestPayment = () => setRequestPayOrder(order);
      return primaryActionForOrder(order, { onPickUp, onStartTransit, onOutForDelivery, onCompleteDelivery, onRequestPayment });
    },
    [i18n.language, markDelivered, t]
  );

  const showQuickActionLoadingOverlay =
    dismissingConfirmOrderId == null &&
    (actionBusyOrderId !== null && completePinOrder === null && failOrder === null && requestPayOrder === null && cashOrder === null);

  const sections = useMemo(
    () =>
      buildAgentOrdersHubSections({
        active: categorized.active,
        available: available.orders,
        completed: categorized.completed,
        cancelled: categorized.cancelled,
        filter,
        query,
        showAvailable,
      }),
    [available.orders, categorized, filter, query, showAvailable]
  );

  const counts = {
    active: categorized.active.length,
    available: showAvailable ? available.orders.length : 0,
  };

  // Counts live in the stat tiles above the list, so chips stay short enough to fit.
  const filterChips: { id: AgentOrdersFilter; label: string }[] = [
    { id: 'all', label: t('agent.ordersHub.filterAll', 'All') },
    { id: 'active', label: t('agent.ordersHub.filterActive', 'Active') },
    ...(showAvailable
      ? [{ id: 'available' as const, label: t('agent.ordersHub.filterAvailable', 'Available') }]
      : []),
    { id: 'completed', label: t('agent.ordersHub.filterCompleted', 'Completed') },
  ];

  const rows = useMemo(() => {
    const out: HubRow[] = [];
    if (sections.active.length > 0) {
      out.push({ kind: 'section', key: 'h-active', section: 'active', count: sections.active.length });
      sections.active.forEach((o) => out.push({ kind: 'active', key: `a-${o.id}`, order: o }));
    }
    if (showAvailable && (filter === 'all' || filter === 'available')) {
      out.push({ kind: 'section', key: 'h-available', section: 'available', count: sections.available.length });
      out.push({ kind: 'banners', key: 'banners' });
      if (sections.available.length === 0) out.push({ kind: 'availableEmpty', key: 'available-empty' });
      sections.available.forEach((o) => out.push({ kind: 'available', key: `v-${o.id}`, order: o }));
    }
    if (filter === 'completed') {
      if (sections.completed.length > 0) {
        out.push({ kind: 'section', key: 'h-completed', section: 'completed', count: sections.completed.length });
        sections.completed.forEach((o) => out.push({ kind: 'past', key: `c-${o.id}`, order: o }));
      }
      if (sections.cancelled.length > 0) {
        out.push({ kind: 'section', key: 'h-cancelled', section: 'cancelled', count: sections.cancelled.length });
        sections.cancelled.forEach((o) => out.push({ kind: 'past', key: `x-${o.id}`, order: o }));
      }
    }
    return out;
  }, [filter, sections, showAvailable]);

  const nothingAtAll =
    rows.length === 0 && (filter !== 'all' || (sections.completed.length === 0 && sections.cancelled.length === 0));

  const renderActiveCard = useCallback(
    (item: Order, prominent: boolean) => {
      const primaryActionLabel = statusToPrimaryAction(item.current_status, t) ?? t('common.details', 'Details');
      const primaryAction = getPrimaryAction(item);
      const isBusy = isAgentListLifecycleBusy(item.id, actionBusyOrderId ?? dismissingConfirmOrderId, lifecycle?.orderId);
      return (
        <OrderCardActive
          order={item}
          prominent={prominent}
          testID={prominent ? `orders-active-card-${item.id}` : `orders-past-card-${item.id}`}
          primaryActionLabel={primaryActionLabel}
          onPrimaryAction={primaryAction ? primaryAction : () => openDetail(item.id)}
          onViewDetails={() => openDetail(item.id)}
          isBusy={isBusy}
        />
      );
    },
    [actionBusyOrderId, getPrimaryAction, lifecycle?.orderId, openDetail, t]
  );

  const sectionTitle = useCallback(
    (section: HubSection) => {
      switch (section) {
        case 'active':
          return t('agent.ordersHub.sectionActive', 'In progress');
        case 'available':
          return t('agent.ordersHub.sectionAvailable', 'Available to claim');
        case 'completed':
          return t('agent.orders.sectionCompleted', 'Delivered');
        case 'cancelled':
          return t('agent.orders.sectionCancelled', 'Cancelled');
      }
    },
    [t]
  );

  const renderItem = useCallback(
    ({ item: row }: { item: HubRow }) => {
      switch (row.kind) {
        case 'section':
          return (
            <View style={[styles.sectionRow, { paddingHorizontal: spacing.md }]} testID={`orders-section-${row.section}`}>
              <Text variant="titleSmall" style={[styles.sectionTitle, { color: colors.text.primary }]}>
                {sectionTitle(row.section)}
              </Text>
              <View style={[styles.countBadge, { backgroundColor: colors.primaryTint, borderRadius: borderRadius.full }]}>
                <Text variant="labelSmall" style={{ color: colors.primary.main, fontWeight: '700' }}>
                  {row.count}
                </Text>
              </View>
            </View>
          );
        case 'active':
          return renderActiveCard(row.order, true);
        case 'past':
          return renderActiveCard(row.order, false);
        case 'banners':
          return <View>{available.banners}</View>;
        case 'availableEmpty':
          return (
            <View
              style={[
                styles.inlineEmpty,
                { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.md, marginHorizontal: spacing.md },
              ]}
            >
              <MaterialCommunityIcons name="package-variant-closed" size={28} color={colors.text.disabled} />
              <Text variant="bodyMedium" style={[styles.inlineEmptyText, { color: colors.text.secondary }]}>
                {query.trim()
                  ? t('agent.ordersHub.noSearchMatch', 'No orders match your search.')
                  : t('agent.ordersHub.noneAvailable', 'No deliveries to claim right now. Pull down to refresh.')}
              </Text>
            </View>
          );
        case 'available':
          return (
            <OrderCardCompact
              order={row.order}
              onAccept={() => available.handleAccept(row.order)}
              onViewDetails={() => openDetail(row.order.id)}
              isBusy={available.claimingId === row.order.id}
              claimEnabled={available.effectiveCanClaim}
              acceptLabel={available.effectiveCanClaim ? undefined : available.claimBlockedLabel}
              dedicatedLocationIds={available.dedicatedLocationIds}
            />
          );
      }
    },
    [available, borderRadius.full, borderRadius.md, colors, openDetail, query, renderActiveCard, sectionTitle, spacing.md, t]
  );

  const keyExtractor = useCallback((row: HubRow) => row.key, []);
  const getItemType = useCallback((row: HubRow) => row.kind, []);
  const earnedToday = summary
    ? earnMoney(summary.todayEarnings, summary.currency, i18n.language)
    : '—';

  const statsHeader = (
    <View style={[styles.statsGrid, { paddingHorizontal: spacing.md }]} testID="orders-stats">
      {(
        [
          { id: 'active', value: String(counts.active), label: t('agent.ordersHub.statActive', 'In progress'), onPress: () => setFilter('active') },
          ...(showAvailable
            ? [{ id: 'available', value: String(counts.available), label: t('agent.ordersHub.statAvailable', 'To claim'), onPress: () => setFilter('available') }]
            : []),
          { id: 'deliveredToday', value: summary ? String(summary.todayDeliveryCount) : '—', label: t('agent.ordersHub.statDeliveredToday', 'Delivered today'), onPress: () => setFilter('completed') },
          { id: 'earnedToday', value: earnedToday, label: t('agent.ordersHub.statEarnedToday', 'Earned today'), onPress: () => (navigation as any).getParent()?.navigate('Pay'), money: true },
        ] as { id: string; value: string; label: string; onPress: () => void; money?: boolean }[]
      ).map((tile) => (
        <Pressable
          key={tile.id}
          testID={`orders-stat-${tile.id}`}
          onPress={tile.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${tile.label}: ${tile.value}`}
          style={({ pressed }) => [
            styles.statTile,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              ...swiftRadius.card,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text
            variant="titleLarge"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.statValue, { color: tile.money ? colors.success.dark : colors.text.primary }]}
          >
            {tile.value}
          </Text>
          <Text variant="labelSmall" numberOfLines={1} style={{ color: colors.text.secondary }}>
            {tile.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const loadingFirst = (loading || available.loading) && rows.length === 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
      <View style={[styles.header, { paddingHorizontal: spacing.md }]}>
        <View style={styles.headerRow}>
          <Text variant="headlineSmall" style={[styles.title, { color: colors.text.primary }]}>
            {t('agent.ordersHub.title', 'Orders')}
          </Text>
          {showAvailable ? <OrderViewToggle mode={viewMode} onToggle={setViewMode} /> : null}
          <Pressable
            onPress={() => void refreshAll()}
            hitSlop={8}
            accessibilityLabel={t('common.refresh', 'Refresh')}
            style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.7 : 1 }]}
          >
            <MaterialCommunityIcons name="refresh" size={22} color={colors.text.secondary} />
          </Pressable>
        </View>

        <View
          style={[
            styles.searchBar,
            { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.md },
          ]}
        >
          <MaterialCommunityIcons name="magnify" size={18} color={colors.text.secondary} />
          <TextInput
            testID="orders-search"
            style={[styles.searchInput, { color: colors.text.primary }]}
            placeholder={t('agent.ordersHub.searchPlaceholder', 'Order #, business or address')}
            placeholderTextColor={colors.text.disabled}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={12} accessibilityLabel={t('common.clear', 'Clear')}>
              <MaterialCommunityIcons name="close-circle" size={18} color={colors.text.secondary} />
            </Pressable>
          ) : null}
        </View>

        {viewMode === 'list' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {filterChips.map(({ id, label }) => {
              const selected = filter === id;
              return (
                <Pressable
                  key={id}
                  testID={`orders-filter-${id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setFilter(id)}
                  style={({ pressed }) => [
                    styles.chip,
                    {
                      backgroundColor: selected ? colors.primary.main : colors.surface,
                      borderColor: selected ? colors.primary.main : colors.divider,
                      borderRadius: borderRadius.full,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    variant="labelMedium"
                    style={[styles.chipText, { color: selected ? colors.primary.contrast : colors.text.secondary }]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {viewMode === 'map' && showAvailable ? (
        <OrderMapView
          orders={available.orders.filter((o) => matchesAgentOrderSearch(o, query))}
          onAccept={available.handleAccept}
          onViewDetails={openDetail}
          busyOrderId={available.claimingId}
          refreshing={available.loading}
          onRefresh={() => void available.refetch()}
          contentBottomPadding={listBottomPadding}
          claimEnabled={available.effectiveCanClaim}
          claimBlockedLabel={available.claimBlockedLabel}
          dedicatedLocationIds={available.dedicatedLocationIds}
        />
      ) : (
      <FlashList
        data={loadingFirst ? [] : rows}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
        renderItem={renderItem}
        style={styles.list}
        contentContainerStyle={{ paddingTop: spacing.xs, paddingBottom: listBottomPadding }}
        alwaysBounceVertical={Platform.OS === 'ios'}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={statsHeader}
        // Rows arrive from two sources (own orders, then claimable ones); keep the list
        // at the top instead of anchoring to whichever row rendered first.
        maintainVisibleContentPosition={{ disabled: true }}
        ListFooterComponent={
          filter === 'all' ? (
            <OrdersActivityGroupedFooter
              completed={sections.completed}
              cancelled={sections.cancelled}
              renderOrder={(order) => renderActiveCard(order, false)}
            />
          ) : null
        }
        refreshControl={
          <RefreshControl
            refreshing={loading && rows.length > 0}
            onRefresh={() => void refreshAll()}
            colors={[colors.primary.main]}
          />
        }
        ListEmptyComponent={
          loadingFirst ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={colors.primary.main} />
            </View>
          ) : error ? (
            <View style={styles.centered}>
              <MaterialCommunityIcons name="cloud-off-outline" size={48} color={colors.text.disabled} />
              <Text variant="bodyMedium" style={[styles.emptyText, { color: colors.text.secondary }]}>
                {t('common.listLoadError', 'Unable to load orders.')}
              </Text>
              <Pressable onPress={() => void refreshAll()} style={{ padding: 8 }}>
                <Text variant="labelMedium" style={{ color: colors.primary.main, fontWeight: '700' }}>
                  {t('common.retry', 'Retry')}
                </Text>
              </Pressable>
            </View>
          ) : nothingAtAll ? (
            <View style={styles.emptyState} testID="orders-empty">
              <MaterialCommunityIcons name="truck-delivery-outline" size={56} color={colors.text.disabled} />
              <Text variant="titleMedium" style={[styles.emptyTitle, { color: colors.text.primary }]}>
                {query.trim()
                  ? t('agent.ordersHub.noSearchMatch', 'No orders match your search.')
                  : t('agent.ordersHub.emptyTitle', 'No orders here yet')}
              </Text>
              {!query.trim() ? (
                <Text variant="bodyMedium" style={[styles.emptyText, { color: colors.text.secondary }]}>
                  {t('agent.ordersHub.emptyBody', 'Deliveries you claim show up here, with the ones you can claim below them.')}
                </Text>
              ) : null}
            </View>
          ) : null
        }
      />
      )}

      {available.dialogs}
      <ConfirmActionDialog
        visible={lifecycle != null}
        onClosed={onLifecycleConfirmClosed}
        title={
          lifecycle
            ? t(
                AGENT_LIST_LIFECYCLE_CONFIRM[lifecycle.key].titleKey,
                AGENT_LIST_LIFECYCLE_CONFIRM[lifecycle.key].titleDef
              )
            : ''
        }
        message={
          lifecycle?.cashMessage
            ? lifecycle.cashMessage
            : lifecycle
            ? t(
                AGENT_LIST_LIFECYCLE_CONFIRM[lifecycle.key].messageKey,
                AGENT_LIST_LIFECYCLE_CONFIRM[lifecycle.key].messageDef
              )
            : ''
        }
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('common.confirm', 'Confirm')}
        onDismiss={() => setLifecycle(null)}
        onConfirm={() => void handleLifecycleConfirm()}
      />

      <CompleteDeliveryPinDialog
        visible={completePinVisible}
        onDismiss={closeCompletePinDialog}
        onSubmit={(pin) => void handleCompleteDeliverySubmit(pin)}
        onSubmitSharedPin={() => void handleCompleteWithSharedPin()}
        submitting={completeSubmitting}
        errorText={completeError}
        onPinEdited={() => setCompleteError(null)}
        autoSharedPin={autoSharedPin}
        resolvingSharedPin={resolvingSharedPin}
        noSharedPin={noSharedPin}
      />

      <DeliveryCompleteSuccessModal
        visible={!!deliverySuccessOrder}
        order={deliverySuccessOrder}
        onClose={() => setDeliverySuccessOrder(null)}
      />

      <FailDeliveryReasonDialog
        visible={!!failOrder}
        orderNumber={failOrder?.order_number ?? ''}
        reasons={failReasons}
        selectedReasonId={failReasonId}
        notes={failNotes}
        loading={failSubmitting}
        onSelectReason={setFailReasonId}
        onChangeNotes={setFailNotes}
        onDismiss={() => { if (!failSubmitting) { setFailOrder(null); setFailReasonId(''); setFailNotes(''); } }}
        onConfirm={() => void handleFailConfirm()}
      />

      <RequestPayAtDeliveryDialog
        visible={!!requestPayOrder}
        order={requestPayOrder}
        submitting={payDialogLoading}
        onDismiss={() => setRequestPayOrder(null)}
        onSendRequest={handlePayAtDeliveryRequest}
      />

      <MarkPaidCashExceptionDialog
        visible={!!cashOrder}
        order={cashOrder}
        submitting={payDialogLoading}
        onDismiss={() => setCashOrder(null)}
        onConfirm={handleCashException}
      />

      <ActionLoadingDialog
        visible={showQuickActionLoadingOverlay}
        action={loadingOverlayKind ?? 'generic_update'}
        message={undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 16, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginBottom: 10 },
  title: { fontWeight: '700', flex: 1 },
  iconBtn: { padding: 6 },
  chipsRow: { flexDirection: 'row', gap: 6, paddingTop: 10 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'ios' ? 10 : 4,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  statTile: { flexGrow: 1, flexBasis: '45%', borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  statValue: { fontWeight: '700' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, marginBottom: 8 },
  sectionTitle: { fontWeight: '700' },
  countBadge: { paddingHorizontal: 8, paddingVertical: 2, minWidth: 24, alignItems: 'center' },
  inlineEmpty: { alignItems: 'center', gap: 6, padding: 20, borderWidth: StyleSheet.hairlineWidth, marginBottom: 8 },
  inlineEmptyText: { textAlign: 'center' },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1 },
  chipText: { fontWeight: '600' },
  list: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40, gap: 12 },
  emptyState: { alignItems: 'center', padding: 40, gap: 10 },
  emptyTitle: { textAlign: 'center', fontWeight: '700' },
  emptyText: { textAlign: 'center', lineHeight: 22 },
});
