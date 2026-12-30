import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reaction } from 'mobx';
import { Share } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BusinessRootStackParamList } from '../../navigation/types';
import type { BusinessModuleCardModel } from '../../components/business/BusinessModuleCard';
import { useDashboardAggregates } from './useDashboardAggregates';
import { usePendingFailedPickupsCount } from './usePendingFailedPickupsCount';
import { useBusinessActiveOrders } from './useBusinessActiveOrders';
import type { BusinessOrderActionId } from '../../utils/businessOrderActions';
import { useBusinessCashReconcileOrders } from './useBusinessCashReconcileOrders';
import { mergeOrdersById } from '../../utils/businessHomeOrders';
import { useProfileMe } from '../useProfileMe';
import { useBusinessVerificationStatus } from '../useBusinessVerificationStatus';
import { useMobilePaymentPhones } from '../useMobilePaymentPhones';
import { businessApi } from '../../services/businessApi';
import { businessVerificationApi } from '../../services/businessVerificationApi';
import { useTheme } from '../../contexts/ThemeContext';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import { useActionsNeeded } from '../useActionsNeeded';
import { useAiReadyCards } from './useAiReadyCards';
import {
  getDashboardAggregatesCache,
  getProfileMeCache,
  getVerificationStatusCache,
} from '../../utils/dashboardDataCache';

import {
  hasCatalogItem,
  isSetupMode,
  markGoLiveCelebrated,
  shouldShowGoLiveCelebration,
} from '../../utils/merchantSetup';
import {
  isMmPhoneReminderDismissed,
  markMmPhoneReminderDismissed,
  resolveMmPhoneReminderVariant,
  shouldShowMmPhoneReminder,
  type MmPhoneReminderVariant,
} from '../../utils/mmPhoneReminder';
import type {
  MobilePaymentPhone,
  MobilePaymentPhoneModalMode,
} from '../../types/mobilePaymentPhone';
import type { BusinessLocation } from '../../types/business/locations';
import type { BusinessOrder } from '../../types/business/orders';
import { useStore } from '../../stores/RootStore';
import {
  ensureFirstOrderPinForOrder,
  reconcileStaleFirstOrderPin,
} from '../../utils/firstOrderPinSync';
import { getEnv } from '../../config/auth0';
import { storeWebUrl } from '../../utils/storeWebUrl';
import {
  buildReadinessSteps,
  resolveMerchantTip,
  type ReadinessStepId,
} from '../../utils/businessStoreReadiness';
import { resolveCatalogHealth } from '../../utils/catalogHealth';
import { resolveQuietHomeNextAction } from '../../utils/resolveQuietHomeNextAction';
import { subscribeTipsRemindersChanged } from '../../utils/tipsRemindersSync';
import {
  navigateBusinessCatalogTab,
  navigateBusinessOrdersTab,
  navigateBusinessRentals,
  navigateBusinessSaleItems,
} from '../../utils/navigateBusinessTabs';
import {
  ordersPeriodForRange,
  type HomeStatsRange,
} from '../../utils/businessHomeStats';
import {
  buildActiveOrderCardModel,
  type ActiveOrderCardModel,
} from '../../utils/buildActiveOrderCardModel';

/** Returning to Home inside this window reuses the cached core data. */
const DASHBOARD_RETURN_FRESH_MS = 10_000;

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

function locationNeedsVerifiedPhone(loc: BusinessLocation): boolean {
  return loc.is_active && loc.mobile_payment_phone?.is_verified !== true;
}

export function useBusinessDashboardScreen(
  options: { variant?: 'home' | 'todo' } = {}
) {
  const isHomeDashboard = options.variant !== 'todo';
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { flags } = useClientFlags();
  const navigation = useNavigation<Nav>();
  const { ftue, incomingOrder } = useStore();
  const { data, loading, error, refresh } = useDashboardAggregates();
  const activeOrdersState = useBusinessActiveOrders(isHomeDashboard);
  const cashOrdersState = useBusinessCashReconcileOrders(isHomeDashboard);
  const homeOrders = useMemo(
    () => mergeOrdersById(activeOrdersState.orders, cashOrdersState.orders),
    [activeOrdersState.orders, cashOrdersState.orders]
  );

  useEffect(() => {
    return reaction(
      () => incomingOrder.liveRevision,
      () => {
        void refresh({ silent: true });
      }
    );
  }, [incomingOrder, refresh]);
  const { me, loading: profileLoading, refetch: refetchMe } = useProfileMe();
  const mainInterest = me?.business?.main_interest ?? 'sell_items';
  const sells = mainInterest !== 'rent_items';
  const businessSetupKnownHidden =
    me?.business?.setup_complete === true ||
    me?.business?.lifecycle_status === 'suspended';
  const verification = useBusinessVerificationStatus();
  const [tipEpoch, setTipEpoch] = useState(0);
  const [activeOrderCtaOrder, setActiveOrderCtaOrder] =
    useState<BusinessOrder | null>(null);
  const [activeOrderCtaRequestId, setActiveOrderCtaRequestId] = useState(0);
  const [activeOrderCtaActionId, setActiveOrderCtaActionId] =
    useState<BusinessOrderActionId | null>(null);
  const [tipsRemindersOverride, setTipsRemindersOverride] = useState<
    boolean | null
  >(null);
  const markedTipIdRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribeTipsRemindersChanged((enabled) => {
      setTipsRemindersOverride(enabled);
    });
  }, []);
  const isMobileMoneyRail = verification.status?.paymentRail === 'mobile_money';
  const { phones, fetchPhones, verificationMethod } = useMobilePaymentPhones(
    !!isMobileMoneyRail
  );
  const [chooserOpen, setChooserOpen] = useState(false);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [phoneModalMode, setPhoneModalMode] =
    useState<MobilePaymentPhoneModalMode>('add');
  const [phoneModalInitial, setPhoneModalInitial] =
    useState<MobilePaymentPhone | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [phoneReminderDismissed, setPhoneReminderDismissed] = useState<
    boolean | null
  >(null);
  const {
    items: actionsNeededItems,
    totalCount: actionsNeededTotal,
    dismissableCount: actionsNeededDismissableCount,
    refresh: refreshActionsNeeded,
    dismissAll: dismissAllActionsNeeded,
    loaded: actionsNeededLoaded,
  } = useActionsNeeded('business');
  const aiReady = useAiReadyCards({
    enabled: true,
    reelsEnabled: !!flags.reels_enabled,
    onChanged: () => void refreshActionsNeeded(),
  });
  const refreshAiReady = aiReady.refresh;

  const ordersModule: BusinessModuleCardModel = useMemo(() => {
    const orderCountByStatus = activeOrdersState.orders.reduce<
      Record<string, number>
    >((acc, order) => {
      const status = order.current_status || 'unknown';
      acc[status] = (acc[status] ?? 0) + 1;
      return acc;
    }, {});
    return {
      id: 'orders',
      title: t('business.dashboard.ordersTitle', 'Orders'),
      description: t(
        'business.dashboard.ordersDescription',
        'View and manage customer orders, track delivery status, and handle fulfillment.'
      ),
      icon: 'clipboard-list-outline',
      count: activeOrdersState.activeCount,
      orderCountByStatus,
      showBadge: activeOrdersState.activeCount > 0,
      onPress: () => navigateBusinessOrdersTab(navigation),
    };
  }, [t, navigation, activeOrdersState.activeCount, activeOrdersState.orders]);

  const cashModule: BusinessModuleCardModel = useMemo(
    () => ({
      id: 'cash',
      title: t('business.dashboard.cashReconciliationTitle', 'Cash reconciliation'),
      description: t(
        'business.dashboard.cashReconciliationDescription',
        'Pay-at-delivery orders with a cash exception—collect mobile payment per order.'
      ),
      icon: 'cash-multiple',
      testID: 'home-exception-cash',
      count: data?.pendingCashReconciliationCount ?? 0,
      accentColor: colors.warning.dark,
      showBadge: true,
      onPress: () =>
        navigateBusinessOrdersTab(navigation, { cashReconciliation: true }),
    }),
    [t, data, navigation, colors.warning.dark]
  );

  const failedModule: BusinessModuleCardModel = useMemo(
    () => ({
      id: 'failed',
      title: t('business.dashboard.failedDeliveries', 'Failed deliveries'),
      description: t(
        'business.dashboard.failedDeliveriesDescription',
        'Manage and resolve failed deliveries for your business.'
      ),
      icon: 'alert-circle-outline',
      testID: 'home-exception-failedDeliveries',
      count: data?.pendingFailedDeliveriesCount ?? 0,
      accentColor: colors.error.dark,
      showBadge: true,
      onPress: () => navigation.navigate('BusinessFailedDeliveriesList'),
    }),
    [t, data, navigation, colors.error.dark]
  );

  // Failed pickups are sale orders: rent-only stores never show the card, so skip the request.
  const { count: pendingFailedPickupsCount, refresh: refreshFailedPickups } =
    usePendingFailedPickupsCount(isHomeDashboard && sells);

  const failedPickupsModule: BusinessModuleCardModel = useMemo(
    () => ({
      id: 'failedPickups',
      title: t('business.dashboard.failedPickups', 'Failed pickups'),
      description: t(
        'business.dashboard.failedPickupsDescription',
        'Cooked-food pickups marked as failed with partial refunds.'
      ),
      icon: 'food-off-outline',
      testID: 'home-exception-failedPickups',
      count: pendingFailedPickupsCount,
      showBadge: pendingFailedPickupsCount > 0,
      onPress: () => navigation.navigate('BusinessFailedPickupsList'),
    }),
    [t, navigation, pendingFailedPickupsCount]
  );

  const itemsModule: BusinessModuleCardModel = useMemo(
    () => ({
      id: 'items',
      title: t('business.dashboard.itemsTitle', 'Items'),
      description: t(
        'business.dashboard.itemsDescription',
        'Manage your product catalog and update product information.'
      ),
      icon: 'package-variant',
      count: data?.itemCount ?? 0,
      onPress: () =>
        navigateBusinessSaleItems(
          navigation,
          me?.business?.main_interest ?? 'sell_items'
        ),
    }),
    [t, data, navigation, me?.business?.main_interest]
  );

  const locationsModule: BusinessModuleCardModel = useMemo(
    () => ({
      id: 'locations',
      title: t('business.dashboard.locationsTitle', 'Locations'),
      description: t(
        'business.dashboard.locationsDescription',
        'Manage your business locations, addresses, and operational settings.'
      ),
      icon: 'map-marker-outline',
      count: data?.locationCount ?? 0,
      onPress: () => navigation.navigate('BusinessLocationsList'),
    }),
    [t, data, navigation]
  );

  const teamModule: BusinessModuleCardModel = useMemo(
    () => ({
      id: 'team',
      title: t('delegation.team.title', 'Team'),
      description: t(
        'delegation.team.menuSubtitle',
        'Invite people to manage orders at a location'
      ),
      icon: 'account-multiple-outline',
      count: null,
      onPress: () => navigation.navigate('BusinessTeam'),
    }),
    [t, navigation]
  );

  const rentalsModule: BusinessModuleCardModel = useMemo(
    () => ({
      id: 'rentals',
      title: t('business.dashboard.rentalsTitle', 'Rentals'),
      description: t(
        'business.dashboard.rentalsDescription',
        'Manage rental catalog, booking requests, and schedule.'
      ),
      icon: 'calendar-clock',
      count: data?.rentalItemCount ?? 0,
      onPress: () =>
        navigateBusinessRentals(
          navigation,
          me?.business?.main_interest ?? 'sell_items'
        ),
    }),
    [t, data, navigation, me?.business?.main_interest]
  );

  const deliveryModules = useMemo(() => {
    if ((data?.ordersTotal ?? 0) > 0 || activeOrdersState.activeCount > 0) {
      return [ordersModule];
    }
    return [];
  }, [ordersModule, data?.ordersTotal, activeOrdersState.activeCount]);
  const catalogModules = useMemo(
    () => [itemsModule, rentalsModule, locationsModule, teamModule],
    [itemsModule, rentalsModule, locationsModule, teamModule]
  );
  // Only surface when there is pending work — hide empty exception cards.
  const exceptionModules = useMemo(() => {
    const modules: BusinessModuleCardModel[] = [];
    if ((cashModule.count ?? 0) > 0) modules.push(cashModule);
    if ((failedModule.count ?? 0) > 0) modules.push(failedModule);
    if ((failedPickupsModule.count ?? 0) > 0) modules.push(failedPickupsModule);
    return modules;
  }, [cashModule, failedModule, failedPickupsModule]);
  const refreshDashboard = useCallback(async () => {
    await Promise.all([
      refresh({ silent: true }),
      refetchMe({ silent: true }),
      verification.refetch({ silent: true }),
      refreshActionsNeeded(),
      refreshAiReady(),
      isHomeDashboard ? activeOrdersState.refresh() : Promise.resolve(),
      isHomeDashboard ? cashOrdersState.refresh() : Promise.resolve(),
      isMobileMoneyRail ? fetchPhones() : Promise.resolve(),
      isHomeDashboard && sells ? refreshFailedPickups() : Promise.resolve(),
    ]);
  }, [
    refresh,
    refetchMe,
    verification.refetch,
    refreshActionsNeeded,
    refreshAiReady,
    activeOrdersState.refresh,
    cashOrdersState.refresh,
    isHomeDashboard,
    sells,
    isMobileMoneyRail,
    fetchPhones,
    refreshFailedPickups,
  ]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshDashboard();
    } finally {
      setRefreshing(false);
    }
  }, [refreshDashboard]);

  // First focus: the hooks already fetch on mount, except AI-ready cards (focus-driven).
  // On return: refetch only what is stale. Active orders, cash rows and actions
  // needed refresh themselves on focus, so they are not called again here.
  const firstFocusRef = useRef(true);
  const refreshOnReturn = useCallback(async () => {
    const stale = (updatedAt?: number) =>
      !updatedAt || Date.now() - updatedAt >= DASHBOARD_RETURN_FRESH_MS;
    await Promise.all([
      stale(getDashboardAggregatesCache()?.updatedAt) ? refresh({ silent: true }) : Promise.resolve(),
      stale(getProfileMeCache()?.updatedAt) ? refetchMe({ silent: true }) : Promise.resolve(),
      stale(getVerificationStatusCache()?.updatedAt)
        ? verification.refetch({ silent: true })
        : Promise.resolve(),
      refreshAiReady(),
      isMobileMoneyRail ? fetchPhones() : Promise.resolve(),
      isHomeDashboard && sells ? refreshFailedPickups() : Promise.resolve(),
    ]);
  }, [
    refresh,
    refetchMe,
    verification.refetch,
    refreshAiReady,
    isMobileMoneyRail,
    fetchPhones,
    isHomeDashboard,
    sells,
    refreshFailedPickups,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        void refreshAiReady();
        return;
      }
      void refreshOnReturn();
    }, [refreshOnReturn, refreshAiReady])
  );

  const quietCatalogModules = useMemo(() => {
    if (mainInterest === 'both') {
      return [itemsModule, rentalsModule, locationsModule];
    }
    if (mainInterest === 'rent_items') {
      const secondary =
        (data?.itemCount ?? 0) > 0 ? [itemsModule] : [];
      return [rentalsModule, ...secondary, locationsModule];
    }
    const secondary =
      (data?.rentalItemCount ?? 0) > 0 ? [rentalsModule] : [];
    return [itemsModule, ...secondary, locationsModule];
  }, [
    mainInterest,
    itemsModule,
    rentalsModule,
    locationsModule,
    data?.itemCount,
    data?.rentalItemCount,
  ]);
  const initialLoading = (loading || profileLoading) && !data;
  const aggregatesReady = !loading;
  const rentalItemCount = data?.rentalItemCount ?? 0;
  const itemCount = data?.itemCount ?? 0;
  // Hide modules while the first verification fetch is in flight unless /users/me already confirms setup is complete.
  const setupMode =
    (!businessSetupKnownHidden && verification.loading && verification.status == null) ||
    isSetupMode(verification.status);
  const interestItemCount =
    mainInterest === 'both'
      ? itemCount + rentalItemCount
      : mainInterest === 'rent_items'
        ? rentalItemCount
        : itemCount;
  const showSetupPreviewStore =
    setupMode &&
    (hasCatalogItem(verification.status) || interestItemCount > 0);
  const phoneReminderVariant: MmPhoneReminderVariant | null = setupMode
    ? null
    : resolveMmPhoneReminderVariant(verification.status);
  const showMobilePaymentPhoneCta =
    !setupMode &&
    phoneReminderDismissed !== null &&
    shouldShowMmPhoneReminder(
      verification.status,
      phoneReminderDismissed === true
    );
  const hasVerifiedPhone = phones.some((p) => p.is_verified);
  const mobilePaymentPhoneCtaVariant: 'none' | 'link' | 'confirm' =
    phones.length === 0 ? 'none' : hasVerifiedPhone ? 'link' : 'confirm';
  const showIdReviewCard =
    isMobileMoneyRail &&
    !setupMode &&
    !!verification.status?.steps.identity &&
    verification.status.steps.identity.status !== 'approved' &&
    verification.status.steps.identity.status !== 'missing';

  const attachPhoneToNeedingLocations = useCallback(
    async (phoneId: string) => {
      const res = await businessApi.locations.list();
      const needing = (res.data?.business_locations ?? []).filter(
        locationNeedsVerifiedPhone
      );
      await Promise.all(
        needing.map((loc) =>
          businessApi.locations.update(loc.id, {
            mobile_payment_phone_id: phoneId,
          })
        )
      );
    },
    []
  );

  const finishPhoneLink = useCallback(
    async (phone: MobilePaymentPhone) => {
      if (!phone.is_verified) return;
      await attachPhoneToNeedingLocations(phone.id);
      setChooserOpen(false);
      setPhoneModalOpen(false);
      setPhoneModalInitial(null);
      await fetchPhones();
      await verification.refetch();
    },
    [attachPhoneToNeedingLocations, fetchPhones, verification]
  );

  const onOpenMobilePaymentPhoneVerify = useCallback(() => {
    if (phones.length === 0) {
      setPhoneModalMode('add');
      setPhoneModalInitial(null);
      setPhoneModalOpen(true);
      return;
    }
    setChooserOpen(true);
  }, [phones.length]);

  const onDismissPhoneChooser = useCallback(() => {
    setChooserOpen(false);
  }, []);

  const onSelectDashboardPhone = useCallback(
    (phone: MobilePaymentPhone) => {
      void (async () => {
        await finishPhoneLink(phone);
        if (setupMode && phone.is_verified) {
          navigation.navigate('BusinessSetupStepSuccess', {
            step: 'mobileMoney',
            variant: 'continue',
          });
        }
      })();
    },
    [finishPhoneLink, setupMode, navigation]
  );

  const onVerifyChooserPhone = useCallback((phone: MobilePaymentPhone) => {
    setChooserOpen(false);
    setPhoneModalMode('verify');
    setPhoneModalInitial(phone);
    setPhoneModalOpen(true);
  }, []);

  const onAddDashboardPhone = useCallback(() => {
    setChooserOpen(false);
    setPhoneModalMode('add');
    setPhoneModalInitial(null);
    setPhoneModalOpen(true);
  }, []);

  const onDismissMobilePaymentPhoneVerify = useCallback(() => {
    setPhoneModalOpen(false);
    setPhoneModalInitial(null);
  }, []);

  const onMobilePaymentPhoneVerified = useCallback(
    (phone: MobilePaymentPhone) => {
      void (async () => {
        await finishPhoneLink(phone);
        if (setupMode) {
          navigation.navigate('BusinessSetupStepSuccess', {
            step: 'mobileMoney',
            variant: 'continue',
          });
        }
      })();
    },
    [finishPhoneLink, setupMode, navigation]
  );
  const showFirstSaleCta =
    !setupMode &&
    aggregatesReady &&
    !profileLoading &&
    (mainInterest === 'sell_items' || mainInterest === 'both') &&
    (data?.itemCount ?? 0) === 0;
  const showFirstRentalCta =
    !setupMode &&
    aggregatesReady &&
    !profileLoading &&
    (mainInterest === 'rent_items' || mainInterest === 'both') &&
    rentalItemCount === 0;

  const firstReelNudgeKey = 'dashboard:first-reel-cta';
  const hasAnyCatalogItem =
    (data?.itemCount ?? 0) > 0 || (data?.rentalItemCount ?? 0) > 0;
  const hasCreatedReel =
    (data?.reelCount ?? data?.approvedReelCount ?? 0) > 0;
  const showFirstReelCta =
    !setupMode &&
    aggregatesReady &&
    !profileLoading &&
    flags.reels_enabled &&
    hasAnyCatalogItem &&
    !hasCreatedReel &&
    tipEpoch >= 0 &&
    ftue.isNudgeEligible(firstReelNudgeKey);

  const approvedReelCount = data?.approvedReelCount ?? 0;
  const showReelsPerformanceCta =
    !setupMode &&
    aggregatesReady &&
    !profileLoading &&
    flags.reels_enabled &&
    approvedReelCount > 0;
  const reelViewCount = data?.reelViewCount ?? 0;
  const reelLikeCount = data?.reelLikeCount ?? 0;

  useEffect(() => {
    if (!showFirstReelCta) return;
    void ftue.markNudgeShown(firstReelNudgeKey);
  }, [ftue, showFirstReelCta]);

  const onStartFirstItem = useCallback(() => {
    navigation.navigate('BusinessAddItemFromImage');
  }, [navigation]);

  const onStartFirstRental = useCallback(() => {
    navigation.navigate('BusinessAddRentalFromImage');
  }, [navigation]);

  const onCreateFirstReel = useCallback(() => {
    void ftue.convertNudge(firstReelNudgeKey);
    navigation.navigate('BusinessAddReel');
  }, [ftue, navigation]);

  const onDismissFirstReelCta = useCallback(() => {
    void ftue.dismissNudge(firstReelNudgeKey);
    setTipEpoch((n) => n + 1);
  }, [ftue]);

  const onOpenMyReels = useCallback(() => {
    navigation.navigate('BusinessMyReels');
  }, [navigation]);

  const onSetupSignAgreement = useCallback(() => {
    navigation.navigate('BusinessMerchantAgreement');
  }, [navigation]);

  const onSetupPayouts = useCallback(() => {
    navigation.navigate('BusinessConfigurePayments');
  }, [navigation]);

  const onSetupUploadId = useCallback(() => {
    navigation.navigate('Documents', { returnToDashboard: true });
  }, [navigation]);

  const onSetupAddProduct = useCallback(() => {
    if (mainInterest === 'rent_items') {
      navigation.navigate('BusinessAddRentalFromImage', { returnToDashboard: true });
      return;
    }
    navigation.navigate('BusinessAddItemFromImage', { returnToDashboard: true });
  }, [mainInterest, navigation]);

  const onSetupManageLocations = useCallback(() => {
    navigation.navigate('BusinessLocationsList');
  }, [navigation]);

  const onSetupViewItems = useCallback(() => {
    if (mainInterest === 'rent_items') {
      navigateBusinessRentals(navigation, mainInterest);
      return;
    }
    navigateBusinessSaleItems(navigation, mainInterest);
  }, [mainInterest, navigation]);

  const onSetupRefresh = useCallback(async () => {
    try {
      await businessVerificationApi.refreshContract();
    } catch {
      // Status refresh still useful if contract refresh fails.
    }
    await verification.refetch();
  }, [verification]);

  const onOpenInsights = useCallback(() => {
    navigation.navigate('BusinessInsights');
  }, [navigation]);

  // Today's figures open the Orders tab on Today (sales: By item, orders: Orders).
  // salesNavAt changes on every tap so an Orders tab that is already mounted applies it again.
  const onOpenTodaySales = useCallback(() => {
    navigateBusinessOrdersTab(navigation, {
      initialPeriod: 'today',
      initialView: 'items',
      salesNavAt: Date.now(),
    });
  }, [navigation]);
  const onOpenTodayOrders = useCallback(() => {
    navigateBusinessOrdersTab(navigation, {
      initialPeriod: 'today',
      initialView: 'orders',
      salesNavAt: Date.now(),
    });
  }, [navigation]);

  // Home stats tiles open Orders on the period shown on the card (7 days by default, or Today).
  const onOpenSalesForRange = useCallback(
    (range: HomeStatsRange) => {
      navigateBusinessOrdersTab(navigation, {
        initialPeriod: ordersPeriodForRange(range),
        initialView: 'items',
        salesNavAt: Date.now(),
      });
    },
    [navigation]
  );
  const onOpenOrdersForRange = useCallback(
    (range: HomeStatsRange) => {
      navigateBusinessOrdersTab(navigation, {
        initialPeriod: ordersPeriodForRange(range),
        initialView: 'orders',
        salesNavAt: Date.now(),
      });
    },
    [navigation]
  );
  // Likes: the Catalog lists each item with its like count.
  const onOpenCatalogLikes = useCallback(() => {
    navigateBusinessCatalogTab(navigation);
  }, [navigation]);

  const businessId = me?.business?.id;
  const showPreviewStoreCta = !!businessId && !error;
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const goLiveDismissedRef = useRef(false);
  const canAcceptOrders = verification.status?.can_accept_orders === true;

  const prevBusinessIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (businessId && businessId !== prevBusinessIdRef.current) {
      goLiveDismissedRef.current = false;
      setPhoneReminderDismissed(null);
    }
    prevBusinessIdRef.current = businessId;
  }, [businessId]);

  useEffect(() => {
    if (!businessId || activeOrdersState.loading) return;
    const activeIds = activeOrdersState.orders.map((order) => order.id);
    const isLegacyNudgeConverted =
      !ftue.isNudgeEligible('first-order-onboarding');
    for (const order of activeOrdersState.orders) {
      void ensureFirstOrderPinForOrder(order, {
        businessId,
        ordersTotal: data?.ordersTotal,
        isLegacyNudgeConverted,
        source: 'dashboard',
      });
    }
    void reconcileStaleFirstOrderPin(
      businessId,
      activeIds,
      async (orderId) => {
        try {
          const res = await businessApi.orders.getById(orderId);
          return res.order ?? null;
        } catch {
          return null;
        }
      },
      { convertNudge: (id) => ftue.convertNudge(id) }
    );
  }, [
    activeOrdersState.loading,
    activeOrdersState.orders,
    businessId,
    data?.ordersTotal,
    ftue,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!businessId || !isMobileMoneyRail) {
      setPhoneReminderDismissed(false);
      return;
    }
    void isMmPhoneReminderDismissed(businessId).then((dismissed) => {
      if (!cancelled) setPhoneReminderDismissed(dismissed);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, isMobileMoneyRail]);

  const onDismissMobilePaymentPhoneReminder = useCallback(() => {
    setPhoneReminderDismissed(true);
    if (businessId) {
      void markMmPhoneReminderDismissed(businessId);
    }
  }, [businessId]);

  useEffect(() => {
    let cancelled = false;
    if (setupMode || !canAcceptOrders || !businessId) {
      if (!canAcceptOrders) setGoLiveOpen(false);
      return;
    }
    if (goLiveDismissedRef.current) return;
    void shouldShowGoLiveCelebration(verification.status, businessId).then(
      (show) => {
        if (!cancelled && !goLiveDismissedRef.current) setGoLiveOpen(show);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [setupMode, canAcceptOrders, businessId, verification.status]);

  const onPreviewStore = useCallback(() => {
    if (!businessId) return;
    navigation.navigate('StoreDetail', { businessId, previewMode: true });
  }, [businessId, navigation]);

  const onDismissGoLive = useCallback(() => {
    goLiveDismissedRef.current = true;
    setGoLiveOpen(false);
    if (businessId) {
      void markGoLiveCelebrated(businessId);
    }
  }, [businessId]);

  const actionsNeededPendingFocus = useMemo(
    () =>
      actionsNeededItems.some(
        (a) =>
          a.kind === 'item_proposal_pending' ||
          a.kind === 'rental_proposal_pending'
      ),
    [actionsNeededItems]
  );

  const tipsRemindersEnabled =
    tipsRemindersOverride ?? data?.tipsRemindersEnabled !== false;

  const readinessSteps = useMemo(
    () =>
      buildReadinessSteps({
        aggregates: data,
        verification: verification.status,
        mainInterest,
        aiTokens: me?.business?.ai_tokens ?? 0,
        tipsRemindersEnabled,
        actionsNeededPendingFocus,
        isNudgeEligible: (id) => ftue.isNudgeEligible(id),
      }),
    [
      data,
      verification.status,
      mainInterest,
      me?.business?.ai_tokens,
      tipsRemindersEnabled,
      actionsNeededPendingFocus,
      ftue,
      tipEpoch,
    ]
  );

  const merchantTip = useMemo(
    () =>
      setupMode
        ? null
        : resolveMerchantTip({
            aggregates: data,
            verification: verification.status,
            mainInterest,
            aiTokens: me?.business?.ai_tokens ?? 0,
            tipsRemindersEnabled,
            actionsNeededPendingFocus,
            isNudgeEligible: (id) => ftue.isNudgeEligible(id),
          }),
    [
      setupMode,
      data,
      verification.status,
      mainInterest,
      me?.business?.ai_tokens,
      tipsRemindersEnabled,
      actionsNeededPendingFocus,
      ftue,
      tipEpoch,
    ]
  );

  const quietHomeMode =
    !setupMode && activeOrdersState.orders.length === 0;
  const fulfillmentMode =
    !setupMode && activeOrdersState.orders.length > 0;

  const catalogHealth = useMemo(
    () => resolveCatalogHealth(data, mainInterest),
    [data, mainInterest]
  );

  const quietNextAction = useMemo(() => {
    if (!quietHomeMode) return null;
    return resolveQuietHomeNextAction({
      aggregates: data,
      verification: verification.status,
      mainInterest,
      aiTokens: me?.business?.ai_tokens ?? 0,
      tipsRemindersEnabled,
      actionsNeededPendingFocus,
      actionsNeededCount: actionsNeededItems.length,
      showIdReview: showIdReviewCard,
      showMmPhoneConfirm: showMobilePaymentPhoneCta,
      isNudgeEligible: (id) => ftue.isNudgeEligible(id),
      skipReachDuplicateTips: true,
    });
  }, [
    quietHomeMode,
    data,
    verification.status,
    mainInterest,
    me?.business?.ai_tokens,
    tipsRemindersEnabled,
    actionsNeededPendingFocus,
    actionsNeededItems.length,
    showIdReviewCard,
    showMobilePaymentPhoneCta,
    ftue,
    tipEpoch,
  ]);

  useEffect(() => {
    const tipId =
      quietHomeMode && quietNextAction
        ? quietNextAction.kind === 'tip' || quietNextAction.kind === 'celebration'
          ? quietNextAction.id
          : null
        : merchantTip?.id ?? null;
    if (!tipId) return;
    const key = `merchant-tip:${tipId}`;
    if (markedTipIdRef.current === key) return;
    markedTipIdRef.current = key;
    void ftue.markNudgeShown(key);
  }, [ftue, quietHomeMode, quietNextAction, merchantTip]);

  const onReadinessStepPress = useCallback(
    (id: ReadinessStepId) => {
      if (id === 'logo' || id === 'hours') {
        navigation.navigate('BusinessLocationsList');
        return;
      }
      if (id === 'catalog_10') {
        onSetupAddProduct();
        return;
      }
      if (id === 'mm_phone') {
        onOpenMobilePaymentPhoneVerify();
        return;
      }
      if (id === 'first_reel') {
        navigation.navigate('BusinessAddReel');
      }
    },
    [navigation, onOpenMobilePaymentPhoneVerify, onSetupAddProduct]
  );

  const onShareStorefront = useCallback(async () => {
    if (!businessId) return;
    const url = storeWebUrl(businessId, getEnv().apiUrl);
    await Share.share({
      message: t('stores.shareMessage', 'Check out {{name}} on Rendasua: {{url}}', {
        name: me?.business?.name ?? t('stores.unnamed', 'Store'),
        url,
      }),
      url,
    });
  }, [businessId, me?.business?.name, t]);

  const runActiveOrderCta = useCallback(
    (order: BusinessOrder, model: ActiveOrderCardModel) => {
      if (model.destination.kind === 'refunds') {
        navigation.navigate('BusinessRefundsList');
        return;
      }
      if (model.destination.kind === 'perform_action') {
        setActiveOrderCtaActionId(null);
        setActiveOrderCtaOrder(order);
        setActiveOrderCtaRequestId((n) => n + 1);
        return;
      }
      navigation.navigate('BusinessOrderDetail', { orderId: order.id });
    },
    [navigation]
  );

  const openActiveOrder = useCallback(
    (order: BusinessOrder, _model: ActiveOrderCardModel) => {
      if (incomingOrder.visible && incomingOrder.orderId === order.id) {
        return;
      }
      navigation.navigate('BusinessOrderDetail', { orderId: order.id });
    },
    [incomingOrder.visible, incomingOrder.orderId, navigation]
  );

  const onActiveOrderCta = useCallback(
    (order: BusinessOrder, model: ActiveOrderCardModel) => {
      if (incomingOrder.visible && incomingOrder.orderId === order.id) {
        return;
      }
      runActiveOrderCta(order, model);
    },
    [incomingOrder.visible, incomingOrder.orderId, runActiveOrderCta]
  );

  /** Decline from a Needs you card: the existing cancel flow, with its reason picker. */
  const onActiveOrderDecline = useCallback(
    (order: BusinessOrder) => {
      if (incomingOrder.visible && incomingOrder.orderId === order.id) {
        return;
      }
      setActiveOrderCtaActionId('cancel');
      setActiveOrderCtaOrder(order);
      setActiveOrderCtaRequestId((n) => n + 1);
    },
    [incomingOrder.visible, incomingOrder.orderId]
  );

  // Returns a promise that settles once the home lists are fresh, so blocking loaders cover the refresh.
  const onActiveOrderCtaSuccess = useCallback(
    () =>
      Promise.all([
        activeOrdersState.refresh(),
        cashOrdersState.refresh(),
        refreshActionsNeeded(),
      ]),
    [activeOrdersState.refresh, cashOrdersState.refresh, refreshActionsNeeded]
  );

  const onMerchantTipAction = useCallback(() => {
    if (!merchantTip) return;
    void ftue.convertNudge(`merchant-tip:${merchantTip.id}`);
    setTipEpoch((n) => n + 1);
    const id = merchantTip.id;
    if (
      id === 'catalog_goal' ||
      id === 'catalog_variety' ||
      id === 'views_10_congrats'
    ) {
      onSetupAddProduct();
      return;
    }
    if (id === 'first_order_congrats') {
      const first = activeOrdersState.orders[0];
      if (first) {
        const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
        onActiveOrderCta(first, buildActiveOrderCardModel(first, t, locale));
        return;
      }
      navigateBusinessOrdersTab(navigation);
      return;
    }
    if (id === 'catalog_10_congrats' || id === 'share_store') {
      void onShareStorefront();
      return;
    }
    if (id === 'rejected_item') {
      if (mainInterest === 'rent_items') {
        navigateBusinessRentals(navigation, mainInterest, {
          moderationStatus: 'rejected',
        });
        return;
      }
      navigateBusinessSaleItems(navigation, mainInterest, {
        moderationStatus: 'rejected',
      });
      return;
    }
    if (id === 'pending_moderation') {
      onSetupViewItems();
      return;
    }
    if (id === 'restock_top_viewed') {
      onSetupViewItems();
      return;
    }
    if (id === 'ai_photos_pending') {
      onSetupViewItems();
      return;
    }
    if (id === 'ai_tokens_empty' || id === 'ai_photos') {
      navigation.navigate('BusinessAiTokens');
      return;
    }
    if (id === 'logo' || id === 'hours') {
      navigation.navigate('BusinessLocationsList');
      return;
    }
    if (id === 'preview_store') {
      onPreviewStore();
      return;
    }
    if (id === 'insights') {
      onOpenInsights();
    }
  }, [
    merchantTip,
    ftue,
    mainInterest,
    onSetupAddProduct,
    navigation,
    onShareStorefront,
    onSetupViewItems,
    onPreviewStore,
    onOpenInsights,
    activeOrdersState.orders,
    onActiveOrderCta,
    i18n.language,
    t,
  ]);

  const onMerchantTipDismiss = useCallback(() => {
    if (!merchantTip) return;
    const key = `merchant-tip:${merchantTip.id}`;
    if (merchantTip.kind === 'celebration') {
      void ftue.convertNudge(key);
    } else {
      void ftue.dismissNudge(key);
    }
    setTipEpoch((n) => n + 1);
  }, [ftue, merchantTip]);

  const onCatalogHealthPrimary = useCallback(() => {
    const primary = catalogHealth.primary;
    if (primary === 'fix_rejected') {
      if (mainInterest === 'rent_items') {
        navigateBusinessRentals(navigation, mainInterest, {
          moderationStatus: 'rejected',
        });
        return;
      }
      navigateBusinessSaleItems(navigation, mainInterest, {
        moderationStatus: 'rejected',
      });
      return;
    }
    if (primary === 'restock' || primary === 'manage') {
      onSetupViewItems();
      return;
    }
    onSetupAddProduct();
  }, [
    catalogHealth.primary,
    mainInterest,
    navigation,
    onSetupViewItems,
    onSetupAddProduct,
  ]);

  const onQuietNextAction = useCallback(() => {
    if (!quietNextAction) return;
    const id = quietNextAction.id;
    if (quietNextAction.kind === 'tip' || quietNextAction.kind === 'celebration') {
      void ftue.convertNudge(`merchant-tip:${id}`);
      setTipEpoch((n) => n + 1);
    }
    if (id === 'setup_stripe_connect') {
      onSetupPayouts();
      return;
    }
    if (id === 'cannot_accept_orders') {
      if (verification.status?.nextAction === 'upload_id') {
        onSetupUploadId();
        return;
      }
      if (verification.status?.nextAction === 'verify_mobile_payment_phone') {
        onOpenMobilePaymentPhoneVerify();
        return;
      }
      if (verification.status?.nextAction === 'setup_stripe_connect') {
        onSetupPayouts();
        return;
      }
      onSetupRefresh();
      return;
    }
    if (id === 'id_review') {
      onSetupUploadId();
      return;
    }
    if (id === 'confirm_mm_phone') {
      onOpenMobilePaymentPhoneVerify();
      return;
    }
    if (id === 'actions_needed') {
      // Items are listed inline via ActionsNeededSection.
      return;
    }
    if (
      id === 'catalog_goal' ||
      id === 'catalog_variety' ||
      id === 'views_10_congrats'
    ) {
      onSetupAddProduct();
      return;
    }
    if (id === 'first_order_congrats') {
      navigateBusinessOrdersTab(navigation);
      return;
    }
    if (id === 'catalog_10_congrats' || id === 'share_store') {
      void onShareStorefront();
      return;
    }
    if (id === 'rejected_item') {
      if (mainInterest === 'rent_items') {
        navigateBusinessRentals(navigation, mainInterest, {
          moderationStatus: 'rejected',
        });
        return;
      }
      navigateBusinessSaleItems(navigation, mainInterest, {
        moderationStatus: 'rejected',
      });
      return;
    }
    if (id === 'pending_moderation') {
      onSetupViewItems();
      return;
    }
    if (id === 'restock_top_viewed') {
      onSetupViewItems();
      return;
    }
    if (id === 'ai_photos_pending') {
      onSetupViewItems();
      return;
    }
    if (id === 'ai_tokens_empty' || id === 'ai_photos') {
      navigation.navigate('BusinessAiTokens');
      return;
    }
    if (id === 'logo' || id === 'hours') {
      navigation.navigate('BusinessLocationsList');
      return;
    }
    if (id === 'preview_store') {
      onPreviewStore();
      return;
    }
    if (id === 'insights') {
      onOpenInsights();
      return;
    }
    if (id === 'offer_rentals') {
      navigateBusinessRentals(navigation, mainInterest);
      return;
    }
    if (id === 'offer_sale_items') {
      navigateBusinessSaleItems(navigation, mainInterest);
    }
  }, [
    quietNextAction,
    ftue,
    verification.status,
    onSetupUploadId,
    onOpenMobilePaymentPhoneVerify,
    onSetupPayouts,
    onSetupRefresh,
    onSetupAddProduct,
    navigation,
    onShareStorefront,
    mainInterest,
    onSetupViewItems,
    onPreviewStore,
    onOpenInsights,
  ]);

  const onQuietNextDismiss = useCallback(() => {
    if (!quietNextAction) return;
    if (
      quietNextAction.kind !== 'tip' &&
      quietNextAction.kind !== 'celebration'
    ) {
      return;
    }
    const key = `merchant-tip:${quietNextAction.id}`;
    if (quietNextAction.kind === 'celebration') {
      void ftue.convertNudge(key);
    } else {
      void ftue.dismissNudge(key);
    }
    setTipEpoch((n) => n + 1);
  }, [ftue, quietNextAction]);

  return {
    loading: loading || profileLoading,
    initialLoading,
    /** Raw /dashboard/aggregates (Home blocks: today, attention counts, empty state). */
    aggregates: error ? null : (data ?? null),
    aggregatesLoading: loading,
    refreshing,
    error,
    deliveryModules,
    catalogModules,
    quietCatalogModules,
    exceptionModules,
    setupMode,
    quietHomeMode,
    fulfillmentMode,
    mainInterest,
    hasAnyItem: interestItemCount > 0,
    showSetupPreviewStore,
    showFirstSaleCta,
    showFirstRentalCta,
    showFirstReelCta,
    showReelsPerformanceCta,
    reelViewCount,
    reelLikeCount,
    showPreviewStoreCta: !setupMode && showPreviewStoreCta,
    uniqueClientCount: error ? null : (data?.uniqueClientCount ?? null),
    totalProductViews: error ? null : (data?.totalProductViews ?? null),
    catalogHealth,
    quietNextAction,
    onCatalogHealthPrimary,
    onQuietNextAction,
    onQuietNextDismiss,
    onShareStorefront,
    onStartFirstItem,
    onStartFirstRental,
    onCreateFirstReel,
    onDismissFirstReelCta,
    onOpenMyReels,
    onSetupSignAgreement,
    onSetupPayouts,
    onSetupUploadId,
    onSetupAddProduct,
    onSetupManageLocations,
    onSetupViewItems,
    onSetupRefresh,
    onOpenInsights,
    onOpenTodaySales,
    onOpenTodayOrders,
    onOpenSalesForRange,
    onOpenOrdersForRange,
    onOpenCatalogLikes,
    onPreviewStore,
    onRefresh,
    retry: refresh,
    verificationStatus: verification.status,
    verificationLoading: verification.loading,
    verificationOutdated: verification.outdated,
    onRefreshVerification: verification.refetch,
    businessId,
    me,
    businessAccountType: me?.business?.account_type,
    actionsNeededItems,
    refreshActionsNeeded,
    actionsNeededLoaded,
    actionsNeededTotal,
    actionsNeededDismissableCount,
    dismissAllActionsNeeded,
    showIdReviewCard,
    showMobilePaymentPhoneCta,
    mobilePaymentPhoneCtaVariant,
    phoneReminderVariant,
    onDismissMobilePaymentPhoneReminder,
    onOpenMobilePaymentPhoneVerify,
    chooserOpen,
    phones,
    verificationMethod,
    onDismissPhoneChooser,
    onSelectDashboardPhone,
    onVerifyChooserPhone,
    onAddDashboardPhone,
    phoneModalOpen,
    phoneModalMode,
    phoneModalInitial,
    onDismissMobilePaymentPhoneVerify,
    onMobilePaymentPhoneVerified,
    goLiveOpen,
    onDismissGoLive,
    readinessSteps: setupMode ? [] : readinessSteps,
    merchantTip: quietHomeMode ? null : merchantTip,
    onReadinessStepPress,
    onMerchantTipAction,
    onMerchantTipDismiss,
    activeOrders: activeOrdersState.orders,
    homeOrders,
    homeOrdersLoaded: activeOrdersState.loaded && cashOrdersState.loaded,
    activeOrdersCount: activeOrdersState.activeCount,
    onOpenActiveOrder: openActiveOrder,
    onActiveOrderCta,
    activeOrderCtaOrder,
    activeOrderCtaRequestId,
    activeOrderCtaActionId,
    onActiveOrderDecline,
    onActiveOrderCtaSuccess,
    aiReady,
  };
}
