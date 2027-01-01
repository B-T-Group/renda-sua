import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  SafeAreaInsetsContext,
  SafeAreaView,
  initialWindowMetrics,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { SegmentedButtons, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTheme } from '../../contexts/ThemeContext';
import { ReferralBonusEntryCard } from '../../components/referrals/ReferralBonusEntryCard';
import { AgentContractBanner } from '../../components/agent/AgentContractBanner';
import { useStore } from '../../stores/RootStore';
import { useAgentEarningsSummary } from '../../hooks/useAgentEarningsSummary';
import { useAgentXafWallet } from '../../hooks/useAgentXafWallet';
import { resolveDisplayCurrency, useUserCurrency } from '../../hooks/useUserCurrency';
import { useOpenOrders } from '../../hooks/useOpenOrders';
import { useOpenOrderClaim } from '../../hooks/useOpenOrderClaim';
import { useDedicatedStoreLocationIds } from '../../hooks/useDedicatedStoreLocationIds';
import { compareOpenOrdersForAgent } from '../../utils/agentOpenOrderCard';
import { useAgentOrders } from '../../hooks/useAgentOrders';
import { useAgentVerificationStatus } from '../../hooks/useAgentVerificationStatus';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { NoticeBanner } from '../../components/common/NoticeBanner';
import { ListCardSkeleton } from '../../components/common/DashboardSkeleton';
import { SkeletonBone } from '../../components/common/SkeletonBone';
import { ActionLoadingDialog } from '../../components/feedback/ActionLoadingDialog';
import type { ActionLoadingKind } from '../../components/feedback/actionLoadingKinds';
import { APP_FEATURES } from '../../constants/appFeatures';
import type { Order } from '../../types/agent';
import { resolveAgentOrderPrimaryAction } from '../../utils/agentOrderPrimaryAction';
import { usePostSignupCreditShopNavigation } from '../../hooks/usePostSignupCreditShopNavigation';
import { SimpleMessageDialog } from '../../components/dialogs/SimpleMessageDialog';
import { ConfirmActionDialog } from '../../components/dialogs/ConfirmActionDialog';
import { useConfirmedActionTransition } from '../../hooks/useConfirmedActionTransition';
import { CompleteDeliveryPinDialog } from '../../components/dialogs/CompleteDeliveryPinDialog';
import { DeliveryCompleteSuccessModal } from '../../components/dialogs/DeliveryCompleteSuccessModal';
import { RequestPayAtDeliveryDialog } from '../../components/dialogs/RequestPayAtDeliveryDialog';
import { MobilePaymentPhoneVerifyModal } from '../../components/dialogs/MobilePaymentPhoneVerifyModal';
import { useActiveDeliveryPinForComplete } from '../../hooks/useActiveDeliveryPinForComplete';
import { agentApi } from '../../services/agentApi';
import { mergeOrderForDeliverySuccess } from '../../utils/mergeOrderForDeliverySuccess';
import {
  AGENT_LIST_LIFECYCLE_CONFIRM,
  isAgentListLifecycleBusy,
  type AgentListLifecycleAction,
} from '../../utils/agentListLifecycleConfirm';
import { cashPickupCopy, isCashAtDeliveryOrder, type CashAtDeliveryOrderLike } from '../../utils/cashAtDelivery';
import { OrderCardCompact } from '../../components/agent/OrderCardCompact';
import { OrderCardActive } from '../../components/agent/OrderCardCompact';
import { statusToPrimaryAction } from '../../components/agent/DeliveryStatusIndicator';
import { ActionsNeededSection } from '../../components/common/ActionsNeededSection';
import { NotificationBellButton } from '../../components/common/NotificationBellButton';
import { TintedHeaderBlock } from '../../components/common/TintedHeaderBlock';
import { AgentActivationChecklist } from '../../components/agent/AgentActivationChecklist';
import { AgentNowSection } from '../../components/agent/AgentNowSection';
import { FeatureCard } from '../../components/common/FeatureCard';
import AgentStayNearbyTip from '../../components/agent/AgentStayNearbyTip';
import { DesignatedHomeOffersSection } from '../../components/dedicated/DesignatedHomeOffersSection';
import { useActionsNeeded } from '../../hooks/useActionsNeeded';
import type { AppNavScreen } from '../../navigation/AppNavigator';
import { useUnreadNotificationsCount } from '../../hooks/useNotifications';
import { useAgentFocus } from '../../hooks/useAgentFocus';
import { useMobilePaymentPhones } from '../../hooks/useMobilePaymentPhones';
import { mobilePaymentPhonesApi } from '../../services/mobilePaymentPhonesApi';
import { ProfilePhotoTipIllustration } from '../../components/illustrations/ProfilePhotoTipIllustration';
import { useProfileMe } from '../../hooks/useProfileMe';
import {
  agentClaimEnabled,
  agentIdVerificationPending,
  agentNeedsContract,
  agentNeedsIdUpload,
  agentNeedsMomoSetup,
} from '../../utils/agentClaimSetupGate';
import { useAgentContractStatus } from '../../hooks/useAgentContractStatus';
import { resolveClaimReadiness } from '../../utils/claimReadiness';
import {
  filterAgentHomeActionsNeeded,
  shouldHideAgentNowHero,
} from '../../utils/agentHomeActiveDelivery';
import { useAgentHomeFocus } from '../../contexts/AgentHomeFocusContext';
import { useAgentPayBoard } from '../../hooks/useAgentPayBoard';
import {
  businessReferralPayoutSchedule,
  payoutCountryCode,
} from '../../utils/businessReferralPayoutSchedule';
import {
  agentHomeMode,
  tutorialTracksFor,
  type AgentBothTab,
  type AgentTutorialTrack,
  earnMoney,
} from '../../utils/agentHomeMode';
import { markTutorialSeen, unseenTutorialTracks } from '../../utils/agentTutorialSeen';
import type { AgentFocus } from '../../types/agentFocus';
import { AgentEarnChoice } from '../../components/agent/home/AgentEarnChoice';
import { AgentEarnTutorial } from '../../components/agent/home/AgentEarnTutorial';
import { useLauncherSuppressor } from '../../components/assistant/launcher/useLauncherSuppressor';
import { setAgentEarnFlowCovering } from '../../utils/agentEarnFlowChrome';
import { AgentFocusSwitchSheet } from '../../components/agent/home/AgentFocusSwitchSheet';
import { AgentHomeSwitchLink } from '../../components/agent/home/AgentHomeSwitchLink';
import { AgentProspectingHome } from '../../components/agent/home/AgentProspectingHome';
import { AgentTodayStrip } from '../../components/agent/home/AgentTodayStrip';
import { AgentDeliveriesTabSkeleton } from '../../components/agent/home/AgentDeliveriesTabSkeleton';
import {
  shouldMountAgentActivation,
  shouldShowAgentStayNearbyTip,
  type AgentActivationVisibility,
} from '../../utils/agentActivationVisibility';
import {
  updateAgentActivationProgress,
  useAgentActivationProgress,
} from '../../utils/agentActivationStorage';
import { getProfileMeCache, setProfileMeCache } from '../../utils/dashboardDataCache';
import { ActiveDeliveriesCarousel } from '../../components/agent/home/ActiveDeliveriesCarousel';

const MAX_HOME_AVAILABLE = 2;
type LifecycleActionKey = AgentListLifecycleAction;

type EdgeInsets = { top: number; right: number; bottom: number; left: number };

function mergeInsets(a: EdgeInsets, b?: EdgeInsets | null): EdgeInsets {
  return {
    top: Math.max(a.top, b?.top ?? 0),
    right: Math.max(a.right, b?.right ?? 0),
    bottom: Math.max(a.bottom, b?.bottom ?? 0),
    left: Math.max(a.left, b?.left ?? 0),
  };
}

function EarnFlowShell({
  insets,
  children,
}: {
  insets: EdgeInsets;
  children: ReactNode;
}) {
  useLauncherSuppressor(true);
  const flowInsets = mergeInsets(insets, initialWindowMetrics?.insets);
  return (
    <SafeAreaInsetsContext.Provider value={flowInsets}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { auth, market } = useStore();
  const navigation = useNavigation<{
    navigate: (name: AppNavScreen) => void;
    getParent: () => { navigate: (name: AppNavScreen) => void } | undefined;
  }>();

  const {
    focus,
    needsChoice,
    saveFocus,
    saving: focusSaving,
    userId,
    showDelivery,
  } = useAgentFocus(true);
  const mode = agentHomeMode(focus);
  const [bothTab, setBothTab] = useState<AgentBothTab>('deliveries');
  const showDeliveriesView = showDelivery && (mode !== 'both' || bothTab === 'deliveries');
  const showBusinessesView = mode === 'commercial' || (mode === 'both' && bothTab === 'businesses');
  const [choiceDone, setChoiceDone] = useState(false);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [tutorialTracks, setTutorialTracks] = useState<AgentTutorialTrack[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  // The earned strip only shows in 'both' mode.
  const { board: payBoard, refetch: refetchPayBoard } = useAgentPayBoard('all', mode === 'both');
  const { me, loading: profileLoading, refetch: refetchProfile } = useProfileMe(!!auth.isAuthenticated);
  const { summary, refetch: refetchEarnings } = useAgentEarningsSummary(true);
  const { currency: meCurrency, country: meCountry } = useUserCurrency(!!auth.isAuthenticated);
  const referralSchedule = businessReferralPayoutSchedule(
    payoutCountryCode(meCountry, market.selectedCountryCode)
  );
  const knownVerified = me?.agent?.is_verified === true;
  const {
    openOrders,
    loading: openOrdersLoading,
    refetch: refetchOpenOrders,
    canClaim: ordersCanClaim,
    claimOrder,
    claimOrderWithTopup,
  } = useOpenOrders(showDelivery);
  const contractStatus = useAgentContractStatus(showDelivery);
  const {
    isVerified,
    idDocumentStatus,
    loading: verificationLoading,
    error: verificationError,
    refetch: refetchVerification,
  } = useAgentVerificationStatus({ enabled: showDelivery, knownVerified });
  const {
    categorized: agentOrdersCategorized,
    loading: agentOrdersLoading,
    refetch: refetchActiveOrders,
    pickUp,
    startTransit,
    outForDelivery,
    markDelivered,
    completeDelivery,
    initiatePayAtDeliveryPayment,
  } = useAgentOrders({ activeOnly: true, enabled: showDelivery });
  const {
    run: runLifecycleTransition,
    pendingOrderId: dismissingConfirmOrderId,
    onClosed: onLifecycleConfirmClosed,
  } = useConfirmedActionTransition();
  const [lifecycle, setLifecycle] = useState<{ orderId: string; key: LifecycleActionKey; cashMessage?: string } | null>(null);
  const [actionBusyOrderId, setActionBusyOrderId] = useState<string | null>(null);
  const [loadingOverlayKind, setLoadingOverlayKind] = useState<ActionLoadingKind | null>(null);
  const [completePinOrder, setCompletePinOrder] = useState<Order | null>(null);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [completeSubmitting, setCompleteSubmitting] = useState(false);
  const [deliverySuccessOrder, setDeliverySuccessOrder] = useState<Order | null>(null);
  const [requestPayOrder, setRequestPayOrder] = useState<Order | null>(null);
  const [payDialogLoading, setPayDialogLoading] = useState(false);
  const completePinVisible = completePinOrder !== null;
  const {
    autoSharedPin,
    autoPinMessageId,
    resolvingSharedPin,
    noSharedPin,
    resetSharedPinState,
  } = useActiveDeliveryPinForComplete(completePinOrder?.id, completePinVisible);
  const {
    currency: walletCurrency,
    refetch: refetchWallet,
    refetchStripe,
    isStripeRail: walletIsStripeRail,
    stripeReady: walletStripeReady,
    stripeSettled: walletStripeSettled,
    stripeError: walletStripeError,
    startStripeOnboarding,
  } = useAgentXafWallet(!!auth.isAuthenticated, meCurrency);

  // Wait until the payment rail is settled before fetching MoMo phones so Stripe-rail
  // agents never fire /mobile-payment-phones, and skip the activation probe when already verified.
  const shouldFetchMomoPhones =
    showDelivery && walletStripeSettled && !walletIsStripeRail && !knownVerified;
  const {
    phones,
    fetchPhones,
    hasVerifiedPhone: rawHasVerifiedPhone,
    settled: rawPhonesSettled,
    error: phonesError,
  } = useMobilePaymentPhones(shouldFetchMomoPhones);
  const hasVerifiedPhone = knownVerified ? true : rawHasVerifiedPhone;
  const phonesSettled = knownVerified
    ? true
    : !walletStripeSettled
      ? false
      : rawPhonesSettled;

  const displayCurrency = resolveDisplayCurrency(
    walletCurrency,
    meCurrency,
    summary?.currency
  );

  const tabScrollBottomPad = useMainTabContentBottomPadding(24);

  const [refreshing, setRefreshing] = useState(false);
  const [deliveriesSettled, setDeliveriesSettled] = useState(false);
  useEffect(() => {
    if (!openOrdersLoading && !agentOrdersLoading && !profileLoading) {
      setDeliveriesSettled(true);
    }
  }, [openOrdersLoading, agentOrdersLoading, profileLoading]);

  const [infoDialog, setInfoDialog] = useState<{ title: string; message: string } | null>(null);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const dedicatedLocationIds = useDedicatedStoreLocationIds();
  const claim = useOpenOrderClaim({
    orders: openOrders,
    refetch: refetchOpenOrders,
    claimOrder,
    claimOrderWithTopup,
    isStripeRail: walletIsStripeRail,
  });

  const { setHomeFocused } = useAgentHomeFocus();
  const {
    items: actionsNeededItems,
    dismissableCount: actionsDismissableCount,
    refresh: refreshActionsNeeded,
    dismissAll,
  } = useActionsNeeded('agent');
  usePostSignupCreditShopNavigation(true);
  const { unreadCount: notifUnreadCount } = useUnreadNotificationsCount();

  const idVerificationPending = agentIdVerificationPending({
    isStripeRail: walletIsStripeRail,
    isVerified,
    idDocumentStatus,
  });
  const needsIdUpload = agentNeedsIdUpload({
    isStripeRail: walletIsStripeRail,
    isVerified,
    idDocumentStatus,
  });
  const needsMomoSetup = agentNeedsMomoSetup({
    isStripeRail: walletIsStripeRail,
    isVerified,
    idDocumentStatus,
  });
  const idRejected =
    !walletIsStripeRail && !isVerified && idDocumentStatus === 'rejected';
  const claimReadiness = resolveClaimReadiness({
    isStripeRail: walletIsStripeRail,
    isVerified,
    idDocumentStatus,
    locationReady: true,
  });
  const showVerificationBanner =
    !verificationLoading &&
    !ordersCanClaim &&
    !(walletIsStripeRail && walletStripeReady);

  useFocusEffect(
    useCallback(() => {
      setHomeFocused(true);
      if (showDelivery && !knownVerified) void refetchVerification();
      void refetchProfile({ silent: true });
      return () => setHomeFocused(false);
    }, [showDelivery, knownVerified, refetchVerification, refetchProfile, setHomeFocused])
  );

  // After Stripe Connect becomes ready, backend sets agent.is_verified; refresh
  // open orders so canClaim flips and the preview banner can disappear.
  const prevStripeReadyRef = useRef(walletStripeReady);
  useEffect(() => {
    const wasReady = prevStripeReadyRef.current === true;
    prevStripeReadyRef.current = walletStripeReady;
    if (walletStripeReady && !wasReady) {
      void refetchOpenOrders();
      void refetchVerification();
    }
  }, [walletStripeReady, refetchOpenOrders, refetchVerification]);

  // MoMo attach/verify flips is_verified the same way — refresh claimable open orders.
  const prevVerifiedRef = useRef(isVerified);
  useEffect(() => {
    const wasVerified = prevVerifiedRef.current === true;
    prevVerifiedRef.current = isVerified;
    if (isVerified && !wasVerified) {
      void refetchOpenOrders();
    }
  }, [isVerified, refetchOpenOrders]);

  const activeOrders = agentOrdersCategorized.active;
  const previewOpenOrders = useMemo(
    () =>
      [...openOrders]
        .sort((a, b) => compareOpenOrdersForAgent(a, b, dedicatedLocationIds))
        .slice(0, MAX_HOME_AVAILABLE),
    [dedicatedLocationIds, openOrders]
  );
  // Active deliveries are top priority: pinned first on Home whatever the tab or focus.
  const showActiveOrdersSection = deliveriesSettled && activeOrders.length > 0;
  // Previously verified agents skip setup. Agents who become verified while
  // setting up payouts continue with the remaining vehicle and availability steps.
  const activationUserId = me?.id ?? null;
  const { progress: activationProgress, settled: activationProgressSettled } =
    useAgentActivationProgress(activationUserId);
  const [activationVisibility, setActivationVisibility] =
    useState<AgentActivationVisibility | null>(null);
  const activationUnverified = !!me?.agent && !knownVerified;

  useEffect(() => {
    if (
      activationUserId &&
      activationUnverified &&
      activationProgressSettled &&
      !activationProgress.started
    ) {
      void updateAgentActivationProgress(activationUserId, { started: true }).catch(
        () => undefined
      );
    }
  }, [
    activationUserId,
    activationUnverified,
    activationProgressSettled,
    activationProgress.started,
  ]);

  const activationPending = shouldMountAgentActivation({
    profileLoaded: !!me?.agent?.id,
    knownVerified,
    progressSettled: activationProgressSettled,
    started: activationProgress.started,
    completed: activationProgress.completed,
  });
  const showActivationChecklist = showDeliveriesView && activationPending;
  const refetchAgentOrders = refetchActiveOrders;
  const refreshActivation = useCallback(async () => {
    const tasks: Array<Promise<unknown>> = [
      refetchVerification(),
      refetchStripe(),
    ];
    if (!walletIsStripeRail) tasks.push(fetchPhones());
    await Promise.all(tasks);
  }, [
    fetchPhones,
    refetchStripe,
    refetchVerification,
    walletIsStripeRail,
  ]);
  const startActivationStripe = useCallback(async () => {
    const ok = await startStripeOnboarding({ inlineErrors: true });
    if (ok !== false) {
      await Promise.all([refetchProfile({ silent: true }), refetchVerification()]);
    }
    return ok;
  }, [refetchProfile, refetchVerification, startStripeOnboarding]);

  const onActivationVehicleSaved = useCallback(
    (vehicleTypeId: string) => {
      const cached = getProfileMeCache();
      if (cached?.value.me.agent && cached.value.me.id === activationUserId) {
        setProfileMeCache({
          ...cached.value,
          me: {
            ...cached.value.me,
            agent: { ...cached.value.me.agent, vehicle_type_id: vehicleTypeId },
          },
        });
      }
    },
    [activationUserId]
  );

  const showStayNearbyTip = shouldShowAgentStayNearbyTip({
    showDeliveriesView,
    activationCompleted: activationProgress.completed,
    activationVisibility: showActivationChecklist ? activationVisibility : null,
  });
  const homeActionsNeededItems = filterAgentHomeActionsNeeded(
    actionsNeededItems,
    showActiveOrdersSection,
    showActivationChecklist
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    try {
      await Promise.all([
        refetchEarnings(),
        showDelivery ? refetchOpenOrders() : Promise.resolve(),
        showDelivery ? refetchAgentOrders() : Promise.resolve(),
        refetchWallet(),
        refetchStripe(),
        refetchPayBoard(),
        showDelivery && !knownVerified ? refetchVerification() : Promise.resolve(),
        refetchProfile(),
        shouldFetchMomoPhones ? fetchPhones() : Promise.resolve(),
        refreshActionsNeeded(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [
    refetchEarnings,
    showDelivery,
    knownVerified,
    shouldFetchMomoPhones,
    refetchOpenOrders,
    refetchAgentOrders,
    refetchWallet,
    refetchStripe,
    refetchPayBoard,
    refetchVerification,
    refetchProfile,
    fetchPhones,
    refreshActionsNeeded,
  ]);

  const goTo = useCallback(
    (route: AppNavScreen) => {
      const root = navigation.getParent();
      if (
        root &&
        (route === 'AgentLocationTracking' ||
          route === 'AgentAccounts' ||
          route === 'UserPurchaseCredits' ||
          route === 'StoresList' ||
          route === 'StoreDetail' ||
          route === 'Earnings' ||
          route === 'AgentBusinessReferral' ||
          route === 'AgentBusinessesHub' ||
          route === 'Documents' ||
          route === 'Profile' ||
          route === 'AssistantChat')
      ) {
        root.navigate(route);
        return;
      }
      navigation.navigate(route);
    },
    [navigation]
  );

  const goToOrderDetail = useCallback(
    (orderId: string) => {
      (navigation as any).navigate('Orders', { screen: 'OrderDetail', params: { orderId } });
    },
    [navigation]
  );

  const runLifecycleAction = useCallback(
    async (orderId: string, key: LifecycleActionKey) => {
      if (key === 'pickUp') await pickUp(orderId);
      else if (key === 'startTransit') await startTransit(orderId);
      else await outForDelivery(orderId);
    },
    [outForDelivery, pickUp, startTransit]
  );

  const handleLifecycleConfirm = useCallback(async () => {
    if (!lifecycle) return;
    const { orderId, key } = lifecycle;
    const overlay: ActionLoadingKind =
      key === 'pickUp' ? 'pick_up' : key === 'startTransit' ? 'start_transit' : 'out_for_delivery';
    await runLifecycleTransition(orderId, () => setLifecycle(null), async () => {
      setLoadingOverlayKind(overlay);
      setActionBusyOrderId(orderId);
      try {
        await runLifecycleAction(orderId, key);
      } catch (e: unknown) {
        Alert.alert(t('common.error'), e instanceof Error ? e.message : String(e));
      } finally {
        setActionBusyOrderId(null);
        setLoadingOverlayKind(null);
      }
    });
  }, [lifecycle, runLifecycleTransition, runLifecycleAction, t]);

  const closeCompletePinDialog = useCallback(() => {
    setCompletePinOrder(null);
    setCompleteError(null);
    resetSharedPinState();
  }, [resetSharedPinState]);

  const startCompleteDelivery = useCallback(
    async (order: Order) => {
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
    },
    [markDelivered, t]
  );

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

  const handlePayAtDeliveryRequest = useCallback(
    async (phoneOverride?: string) => {
      if (!requestPayOrder) return;
      setPayDialogLoading(true);
      setActionBusyOrderId(requestPayOrder.id);
      try {
        await initiatePayAtDeliveryPayment(requestPayOrder.id, phoneOverride);
        setRequestPayOrder(null);
        Alert.alert(
          t('common.done', { defaultValue: 'Done' }),
          t('agent.orders.payAtDelivery.successRequest', { defaultValue: 'Payment request sent.' })
        );
      } catch (e: unknown) {
        Alert.alert(t('common.error'), e instanceof Error ? e.message : String(e));
      } finally {
        setPayDialogLoading(false);
        setActionBusyOrderId(null);
      }
    },
    [initiatePayAtDeliveryPayment, requestPayOrder, t]
  );

  const handleActiveOrderPrimaryAction = useCallback(
    (order: Order) => {
      const action = resolveAgentOrderPrimaryAction(order, {
        markInTransit: APP_FEATURES.AGENT_MARK_AS_IN_TRANSIT,
      });
      switch (action) {
        case 'pickUp':
          setLifecycle({
            orderId: order.id,
            key: 'pickUp',
            ...(isCashAtDeliveryOrder(order as unknown as CashAtDeliveryOrderLike)
              ? { cashMessage: cashPickupCopy(order as unknown as CashAtDeliveryOrderLike, i18n.language).confirmation }
              : {}),
          });
          return;
        case 'startTransit':
          setLifecycle({ orderId: order.id, key: 'startTransit' });
          return;
        case 'outForDelivery':
          setLifecycle({ orderId: order.id, key: 'outForDelivery' });
          return;
        case 'requestPayment':
          setRequestPayOrder(order);
          return;
        case 'completeDelivery':
          void startCompleteDelivery(order);
          return;
        case 'openDetail':
          goToOrderDetail(order.id);
      }
    },
    [goToOrderDetail, i18n.language, startCompleteDelivery]
  );

  const goToAvailableOrders = useCallback(() => {
    (navigation as any).navigate('Orders', { screen: 'OrdersList', params: { filter: 'available' } });
  }, [navigation]);

  const goToDocuments = useCallback(() => {
    goTo('Documents');
  }, [goTo]);

  const goToMomoSetup = useCallback(() => {
    const verified = phones.find((p) => p.is_verified);
    if (!verified) {
      setPhoneModalOpen(true);
      return;
    }
    if (verified.linkedToAgent) {
      goTo('MobilePaymentPhones');
      return;
    }
    void (async () => {
      try {
        await mobilePaymentPhonesApi.attachAgent(verified.id);
        await Promise.all([fetchPhones(), refetchVerification(), refetchOpenOrders()]);
      } catch {
        goTo('MobilePaymentPhones');
      }
    })();
  }, [fetchPhones, goTo, phones, refetchOpenOrders, refetchVerification]);

  const handlePreviewOrderAction = useCallback((order: (typeof openOrders)[number]) => {
    if (contractStatus && agentNeedsContract(contractStatus)) {
      (navigation as any).navigate('AgentAgreement');
      return;
    }
    if (!ordersCanClaim && walletIsStripeRail && !walletStripeReady) {
      void startStripeOnboarding();
      return;
    }
    if (idVerificationPending) {
      setInfoDialog({
        title: t('agent.openOrders.idPendingTitle', 'ID under review'),
        message: t(
          'agent.openOrders.idPendingBody',
          'We received your identification document. A reviewer will approve it soon. You can claim deliveries once your account is verified.'
        ),
      });
      return;
    }
    if (needsIdUpload) {
      goToDocuments();
      return;
    }
    if (needsMomoSetup) {
      goToMomoSetup();
      return;
    }
    void claim.startClaim(order);
  }, [
    claim,
    contractStatus,
    goToDocuments,
    goToMomoSetup,
    idVerificationPending,
    needsIdUpload,
    needsMomoSetup,
    navigation,
    ordersCanClaim,
    startStripeOnboarding,
    t,
    walletIsStripeRail,
    walletStripeReady,
  ]);

  const homeClaimEnabled = agentClaimEnabled({
    ordersCanClaim,
    stripeBypass: walletIsStripeRail && walletStripeReady,
    contract: contractStatus,
  });
  const needsContract = Boolean(contractStatus && agentNeedsContract(contractStatus));
  const claimBlockedLabel = !homeClaimEnabled
    ? needsContract
      ? t('agentContract.review', 'Review agreement')
      : walletIsStripeRail
      ? t('agent.openOrders.completeSetupToClaim', 'Complete setup to claim')
      : idVerificationPending
        ? t('agent.openOrders.idPendingCta', 'Pending ID approval')
        : idRejected
          ? t('agent.openOrders.idRejectedCta', 'Re-upload ID')
          : needsMomoSetup
            ? t('agent.openOrders.completeSetupToClaim', 'Complete setup to claim')
            : t('agent.openOrders.uploadIdToClaim', 'Upload ID to claim')
    : undefined;

  /** Save a focus pick, then queue the tutorial tracks this agent has not seen yet. */
  const applyFocus = useCallback(
    async (next: AgentFocus) => {
      await saveFocus(next);
      setBothTab('deliveries');
      const unseen = userId ? await unseenTutorialTracks(userId, tutorialTracksFor(next)) : [];
      setTutorialTracks(unseen);
    },
    [saveFocus, userId]
  );

  const handleChoice = useCallback(
    async (next: AgentFocus) => {
      setChoiceError(null);
      try {
        await applyFocus(next);
        setChoiceDone(true);
      } catch {
        setChoiceError(t('agent.earnHome.choice.saveError', 'Could not save your choice. Try again.'));
      }
    },
    [applyFocus, t]
  );

  const handleSwitch = useCallback(
    async (next: AgentFocus) => {
      setSwitchError(null);
      try {
        await applyFocus(next);
        setSwitchOpen(false);
      } catch {
        setSwitchError(t('agent.earnHome.choice.saveError', 'Could not save your choice. Try again.'));
      }
    },
    [applyFocus, t]
  );

  const closeTutorial = useCallback(() => {
    if (userId) void markTutorialSeen(userId, tutorialTracks);
    setTutorialTracks([]);
  }, [tutorialTracks, userId]);

  const tutorialCode = me?.referral_code?.trim() || me?.agent?.agent_code?.trim() || null;
  const showChoice = needsChoice && !choiceDone;
  const showTutorial = tutorialTracks.length > 0;
  const earnFlowCovering = showChoice || showTutorial;

  useLayoutEffect(() => {
    setAgentEarnFlowCovering(earnFlowCovering);
    return () => setAgentEarnFlowCovering(false);
  }, [earnFlowCovering]);

  const earnFlow = earnFlowCovering ? (
    <Modal
      visible
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={showChoice ? undefined : closeTutorial}
    >
      <EarnFlowShell insets={insets}>
        {showChoice ? (
          <AgentEarnChoice
            saving={focusSaving}
            error={choiceError}
            onContinue={(f) => void handleChoice(f)}
          />
        ) : (
          <AgentEarnTutorial
            visible={showTutorial}
            tracks={tutorialTracks}
            schedule={referralSchedule}
            code={tutorialCode}
            onClose={closeTutorial}
            embedded
          />
        )}
      </EarnFlowShell>
    </Modal>
  ) : null;

  const goToActiveOrders = useCallback(() => {
    (navigation as any).navigate('Orders', { screen: 'OrdersList', params: { filter: 'active' } });
  }, [navigation]);

  if (showChoice) {
    return <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>{earnFlow}</View>;
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.pageBackground }]}
      edges={[]}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabScrollBottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[colors.primary.main]}
          />
        }
      >
        <TintedHeaderBlock
          style={{
            marginHorizontal: spacing.md,
            marginBottom: spacing.sm,
            paddingBottom: spacing.sm,
            borderTopLeftRadius: borderRadius.lg,
            borderTopRightRadius: borderRadius.lg,
          }}
          contentStyle={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs }}
        >
          <View style={styles.header}>
            <Text variant="titleLarge" style={[styles.pageTitle, { color: colors.text.primary, flex: 1 }]}>
              {t('agent.earnHome.home.title', 'Home')}
            </Text>
            <NotificationBellButton
              unreadCount={notifUnreadCount}
              onPress={() => (navigation as any).navigate('NotificationsCenter')}
            />
          </View>
        </TintedHeaderBlock>
        {/* Active deliveries first: top priority, above setup, tabs and available work. */}
        {showActiveOrdersSection ? (
          <ActiveDeliveriesCarousel
            orders={activeOrders}
            onSeeAll={goToActiveOrders}
            renderCard={(order) => (
              <OrderCardActive
                order={order}
                prominent
                testID={`home-active-card-${order.id}`}
                style={activeOrders.length > 1 ? styles.carouselCard : styles.carouselCardSingle}
                primaryActionLabel={
                  order.payment_method === 'cash_at_delivery' && order.current_status === 'out_for_delivery'
                    ? i18n.language?.toLowerCase().startsWith('en')
                      ? 'Confirm cash received'
                      : 'Confirmer l’encaissement'
                    : statusToPrimaryAction(order.current_status, t) ?? t('common.details', 'Details')
                }
                onPrimaryAction={() => handleActiveOrderPrimaryAction(order)}
                onViewDetails={() => goToOrderDetail(order.id)}
                isBusy={isAgentListLifecycleBusy(order.id, actionBusyOrderId ?? dismissingConfirmOrderId, lifecycle?.orderId)}
              />
            )}
          />
        ) : null}
        <View style={{ paddingHorizontal: spacing.md }}>
          <AgentContractBanner />
          <ReferralBonusEntryCard style={{ marginBottom: spacing.sm }} />
          {showDeliveriesView && deliveriesSettled ? (
            <AgentNowSection
              readiness={claimReadiness}
              showTodayCount={false}
              hideActiveDeliveryCard={
                showActiveOrdersSection && shouldHideAgentNowHero(activeOrders.length)
              }
            />
          ) : null}
          <ActionsNeededSection
            items={homeActionsNeededItems}
            dismissableCount={actionsDismissableCount}
            onMarkAllRead={() => void dismissAll()}
          />
        </View>

        {mode === 'both' ? (
          <View style={{ paddingHorizontal: spacing.md, marginBottom: spacing.sm, gap: spacing.sm }}>
            <Pressable
              testID="home-earned-strip"
              accessibilityRole="button"
              onPress={() => (navigation as any).navigate('Pay')}
              style={[
                styles.earnedStrip,
                { backgroundColor: colors.surface, borderColor: colors.divider, ...swiftRadius.card },
              ]}
            >
              <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
                {t('agent.earnHome.home.earnedSoFar', 'Earned so far')}
              </Text>
              {payBoard ? (
                <Text variant="titleLarge" style={{ color: colors.cta.main, fontWeight: '700' }}>
                  {earnMoney(payBoard.summary?.earnedAmount ?? 0, payBoard.summary?.currency ?? displayCurrency, i18n.language)}
                </Text>
              ) : (
                <SkeletonBone height={22} width={88} />
              )}
            </Pressable>
            <SegmentedButtons
              value={bothTab}
              onValueChange={(value) => setBothTab(value as AgentBothTab)}
              buttons={[
                { value: 'deliveries', label: t('agent.earnHome.home.tabDeliveries', 'Deliveries') },
                { value: 'businesses', label: t('agent.earnHome.home.tabBusinesses', 'Businesses') },
              ]}
            />
          </View>
        ) : null}

        {(mode === 'both' || showDeliveriesView) ? (
        <View style={showDeliveriesView ? undefined : styles.hiddenTab} testID={showDeliveriesView ? 'home-deliveries-tab' : 'home-deliveries-tab-hidden'}>
        {!deliveriesSettled ? (
          <AgentDeliveriesTabSkeleton includeToday={mode !== 'both'} />
        ) : (
        <>
        {/* Action items only when they need the agent: setup, rejected ID, photo, designated offers. */}
        <View style={{ paddingHorizontal: spacing.md }}>
          {!me?.profile_picture_url && !auth.displayProfilePhotoUri ? (
            <FeatureCard
              title={t('ftue.education.agentPhotoTipTitle', 'Tip: add a profile photo')}
              message={t(
                'ftue.education.agentPhotoTipMessage',
                'A clear photo helps clients trust who is picking up and delivering their order.'
              )}
              illustration={<ProfilePhotoTipIllustration size={96} />}
              actionLabel={t('ftue.education.agentPhotoTipAction', 'Add photo')}
              onAction={() => goTo('Profile')}
            />
          ) : null}
          {showActivationChecklist && me?.agent?.id ? (
            <AgentActivationChecklist
              key={me.id}
              userId={me.id}
              agentId={me.agent.id}
              vehicleTypeId={me.agent.vehicle_type_id}
              isVerified={isVerified}
              idDocumentStatus={idDocumentStatus}
              verificationLoading={verificationLoading}
              verificationError={verificationError}
              isStripeRail={walletIsStripeRail}
              stripeReady={walletStripeReady}
              stripeSettled={walletStripeSettled}
              stripeError={walletStripeError}
              hasVerifiedPhone={hasVerifiedPhone}
              phonesSettled={phonesSettled}
              phonesError={phonesError}
              onSetupStripe={startActivationStripe}
              onSetupMobileMoney={goToMomoSetup}
              onRefresh={refreshActivation}
              onVehicleSaved={onActivationVehicleSaved}
              onVisibilityChange={setActivationVisibility}
            />
          ) : null}
          {showStayNearbyTip ? <AgentStayNearbyTip /> : null}
        </View>
        {/* Rejected ID only — other setup lives in the activation checklist. */}
        {showVerificationBanner && idRejected ? (
          <NoticeBanner
            style={{ marginHorizontal: spacing.md, marginBottom: spacing.sm }}
            tone="warning"
            icon="card-account-details-outline"
            message={t(
              'agent.openOrders.idRejectedBanner',
              'Your identification document was rejected. Please upload a new valid government ID (driver’s license, passport, or national ID) to continue.'
            )}
            actionLabel={t('agent.openOrders.idRejectedCta', 'Re-upload ID')}
            onAction={goToDocuments}
          />
        ) : null}

        <DesignatedHomeOffersSection
          onAccepted={() => {
            void refetchOpenOrders();
            void refetchAgentOrders();
          }}
        />

        {mode !== 'both' ? (
          <View style={{ paddingHorizontal: spacing.md }}>
            <AgentTodayStrip
              earned={summary ? summary.todayEarnings : null}
              deliveries={summary?.todayDeliveryCount ?? null}
              active={summary?.activeOrderCount ?? null}
              currency={displayCurrency}
              onPress={() => goTo('Earnings')}
            />
          </View>
        ) : null}

        {/* ── SECTION 1: Available Deliveries ── */}
        <View style={[styles.section, { paddingHorizontal: spacing.md }]}>
          <View style={styles.sectionHeader}>
            <Text variant="titleMedium" style={[styles.sectionTitle, { color: colors.text.primary }]}>
              {t('agent.earnHome.home.available', 'Available deliveries')}
            </Text>
            {openOrders.length > 0 && (
              <View style={[styles.countBadge, { backgroundColor: colors.primaryTint, borderRadius: borderRadius.full }]}>
                <Text variant="labelSmall" style={{ color: colors.primary.main, fontWeight: '700' }}>
                  {openOrders.length}
                </Text>
              </View>
            )}
          </View>
          {openOrders.some(
            (order) =>
              order.my_dedicated_store ||
              (order.business_location?.id != null &&
                dedicatedLocationIds.has(order.business_location.id))
          ) ? (
            <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
              {t(
                'agent.openOrders.yourStoreHint',
                'Orders from your dedicated stores are tagged Your store. Upcoming dedicated slots are listed above.'
              )}
            </Text>
          ) : null}
        </View>

        {openOrdersLoading && openOrders.length === 0 ? (
          <View style={{ marginHorizontal: spacing.md }}>
            <ListCardSkeleton count={2} />
          </View>
        ) : previewOpenOrders.length === 0 ? (
          <View
            style={[
              styles.emptyState,
              {
                backgroundColor: colors.surface,
                borderRadius: borderRadius.md,
                borderColor: colors.divider,
                marginHorizontal: spacing.md,
              },
            ]}
          >
            <MaterialCommunityIcons name="package-variant-closed" size={36} color={colors.text.disabled} />
            <Text variant="bodyMedium" style={[styles.emptyText, { color: colors.text.secondary }]}>
              {t('agent.openOrders.noOrdersFound', 'No orders available right now')}
            </Text>
            <Text variant="bodySmall" style={[styles.emptySubtext, { color: colors.text.disabled }]}>
              {t('agent.earnHome.home.checkBackSoon', 'Pull down to refresh.')}
            </Text>
          </View>
        ) : (
          <>
            {previewOpenOrders.map((order) => (
              <OrderCardCompact
                key={order.id}
                order={order}
                onAccept={() => handlePreviewOrderAction(order)}
                onViewDetails={() => goToOrderDetail(order.id)}
                claimEnabled={homeClaimEnabled}
                acceptLabel={claimBlockedLabel}
                dedicatedLocationIds={dedicatedLocationIds}
              />
            ))}
            {openOrders.length > MAX_HOME_AVAILABLE && (
              <Pressable
                onPress={goToAvailableOrders}
                style={({ pressed }) => [
                  styles.viewAllRow,
                  { marginHorizontal: spacing.md, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text variant="labelMedium" style={[styles.viewAllText, { color: colors.primary.main }]}>
                  {t('agent.earnHome.home.seeAllAvailable', 'See all {{count}} available', { count: openOrders.length })}
                </Text>
                <MaterialCommunityIcons name="arrow-right" size={16} color={colors.primary.main} />
              </Pressable>
            )}
            {openOrders.length > 0 && openOrders.length <= MAX_HOME_AVAILABLE && (
              <Pressable
                onPress={goToAvailableOrders}
                style={({ pressed }) => [
                  styles.viewAllRow,
                  { marginHorizontal: spacing.md, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text variant="labelMedium" style={[styles.viewAllText, { color: colors.primary.main }]}>
                  {t('agent.openOrders.title', 'View Available Orders')}
                </Text>
                <MaterialCommunityIcons name="arrow-right" size={16} color={colors.primary.main} />
              </Pressable>
            )}
          </>
        )}
        </>
        )}
        </View>
        ) : null}

        {(mode === 'both' || showBusinessesView) ? (
          <View
            style={[
              { paddingHorizontal: spacing.md },
              showBusinessesView ? undefined : styles.hiddenTab,
            ]}
            testID={showBusinessesView ? 'home-businesses-tab' : 'home-businesses-tab-hidden'}
          >
            <AgentProspectingHome
              compact={mode === 'both'}
              refreshKey={refreshKey}
              onOpenBusinesses={() =>
                (navigation.getParent() as any)?.navigate('AgentBusinessesHub', { tab: 'referred' })
              }
            />
          </View>
        ) : null}

        <AgentHomeSwitchLink mode={mode} onPress={() => setSwitchOpen(true)} />
      </ScrollView>

      {earnFlow}
      <AgentFocusSwitchSheet
        visible={switchOpen}
        current={focus ?? 'both'}
        saving={focusSaving}
        error={switchError}
        onDismiss={() => {
          setSwitchOpen(false);
          setSwitchError(null);
        }}
        onSave={(f) => void handleSwitch(f)}
      />
      <SimpleMessageDialog
        visible={infoDialog != null}
        title={infoDialog?.title ?? ''}
        message={infoDialog?.message ?? ''}
        dismissLabel={t('common.ok', 'OK')}
        onDismiss={() => setInfoDialog(null)}
      />
      {claim.dialogs}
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
      <RequestPayAtDeliveryDialog
        visible={!!requestPayOrder}
        order={requestPayOrder}
        submitting={payDialogLoading}
        onDismiss={() => setRequestPayOrder(null)}
        onSendRequest={handlePayAtDeliveryRequest}
      />
      <ActionLoadingDialog
        visible={
          dismissingConfirmOrderId == null &&
          (loadingOverlayKind != null ||
            (actionBusyOrderId !== null && !completePinVisible && requestPayOrder === null))
        }
        action={loadingOverlayKind ?? 'generic_update'}
        message={undefined}
      />
      <MobilePaymentPhoneVerifyModal
        visible={phoneModalOpen}
        mode={phones[0] ? 'verify' : 'add'}
        initialPhone={phones[0] ?? null}
        attachAgentOnSuccess
        onDismiss={() => setPhoneModalOpen(false)}
        onCompleted={() => {
          void fetchPhones();
          void refetchVerification();
          void refetchOpenOrders();
          setPhoneModalOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hiddenTab: { display: 'none' },
  carouselCard: { flex: 1, marginHorizontal: 0, marginBottom: 0 },
  carouselCardSingle: { marginHorizontal: 0, marginBottom: 0 },
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingTop: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 4,
    paddingTop: 4,
    gap: 8,
  },
  pageTitle: { fontWeight: '700' },
  earnedStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  section: { marginBottom: 8 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: { fontWeight: '700' },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    minWidth: 24,
    alignItems: 'center',
  },
  emptyState: {
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  emptyText: { textAlign: 'center', fontWeight: '600' },
  emptySubtext: { textAlign: 'center', lineHeight: 18 },
  viewAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 10,
    justifyContent: 'flex-end',
    marginBottom: 4,
  },
  viewAllText: { fontWeight: '700' },
});
