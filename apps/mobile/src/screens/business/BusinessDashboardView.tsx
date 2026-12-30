import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import {
  initialWindowMetrics,
  SafeAreaInsetsContext,
  useSafeAreaInsets,
  type EdgeInsets,
} from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../stores/RootStore';
import { useUserCurrency } from '../../hooks/useUserCurrency';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { useBusinessFocus } from '../../hooks/business/useBusinessFocus';
import { useBusinessAdminTiles } from '../../hooks/business/useBusinessAdminTiles';
import { useResumableSaleDraft } from '../../hooks/business/useResumableSaleDraft';
import { useBusinessHomeReveal } from '../../hooks/business/useBusinessHomeReveal';
import { useDashboardRentalRequests } from '../../hooks/business/useDashboardRentalRequests';
import { useLauncherSuppressor } from '../../components/assistant/launcher/useLauncherSuppressor';
import { MerchantStatusChip } from '../../components/business/MerchantStatusChip';
import { NotificationBellButton } from '../../components/common/NotificationBellButton';
import { BrandHero } from '../../components/common/BrandHero';
import { SkeletonBone } from '../../components/common/SkeletonBone';
import { DashboardRentalRequests } from '../../components/business/DashboardRentalRequests';
import { ActiveOrderCtaHost } from '../../components/business/ActiveOrderCtaHost';
import { BusinessGoLiveCard } from '../../components/business/home/BusinessGoLiveCard';
import { BusinessOperationalSetupCard } from '../../components/business/home/BusinessOperationalSetupCard';
import { FirstPaidOrderMomoCard } from '../../components/business/home/FirstPaidOrderMomoCard';
import { OptionalIdVerificationCard } from '../../components/business/home/OptionalIdVerificationCard';
import { resolveDashboardSetupState } from '../../utils/businessDashboardSetup';
import { BusinessStripePayoutBanner } from '../../components/payments/BusinessStripePayoutBanner';
import { MobilePaymentPhoneChooserSheet } from '../../components/dialogs/MobilePaymentPhoneChooserSheet';
import { MobilePaymentPhoneVerifyModal } from '../../components/dialogs/MobilePaymentPhoneVerifyModal';
import { BusinessFocusChoice } from '../../components/business/home/BusinessFocusChoice';
import { BusinessFocusTutorial } from '../../components/business/home/BusinessFocusTutorial';
import { BusinessFocusSwitchSheet } from '../../components/business/home/BusinessFocusSwitchSheet';
import {
  BusinessAddBlock,
  BusinessResumeDraftRow,
  BusinessAttentionBlock,
  BusinessFirstListingHero,
  BusinessHandoversBlock,
  BusinessHomeSideSkeleton,
  BusinessHomeTabContent,
  BusinessOrdersBlock,
  BusinessTodayBlock,
} from '../../components/business/home/BusinessHomeBlocks';
import { BusinessModuleCard } from '../../components/business/BusinessModuleCard';
import { BusinessReelsPerformanceCta } from '../../components/business/BusinessReelsPerformanceCta';
import { BusinessPreviewStoreCta } from '../../components/business/BusinessPreviewStoreCta';
import { BusinessFirstReelCta } from '../../components/business/BusinessFirstReelCta';
import {
  BusinessHomeCelebration,
  BusinessHomeStatusRow,
  BusinessHomeTodoCard,
} from '../../components/business/home/BusinessHomeExtras';
import { BusinessStoreQrCard } from '../../components/business/home/BusinessStoreQrCard';
import { BusinessSellingTipsCard } from '../../components/business/home/BusinessSellingTipsCard';
import { BusinessBoostHomeCard } from '../../components/business/boosts/BusinessBoostHomeCard';
import { shouldSuggestBoost } from '../../utils/boostEligibility';
import { BusinessAiReviewSection } from '../../components/business/home/BusinessAiReviewSection';
import { useHomeLayout } from '../../hooks/useHomeLayout';
import { splitTwoColumns } from '../../utils/tabletLayout';
import { splitHomeOrders } from '../../utils/businessHomeOrders';
import type { BusinessFocus } from '../../types/businessFocus';
import {
  businessAttentionItems,
  businessHomeTracks,
  businessTutorialTracksFor,
  catalogAttentionTarget,
  isTrackEmpty,
  preselectBusinessFocus,
  setupStepsLeft,
  type BusinessHomeTrack,
  type BusinessTutorialTrack,
} from '../../utils/businessHomeMode';
import {
  markBusinessTutorialSeen,
  unseenBusinessTutorialTracks,
} from '../../utils/businessTutorialSeen';
import { setAgentEarnFlowCovering } from '../../utils/agentEarnFlowChrome';
import { publishBusinessRentalRequestCount } from '../../utils/businessRentalRequestCount';
import type { useBusinessDashboardScreen } from '../../hooks/business/useBusinessDashboardScreen';

type Props = ReturnType<typeof useBusinessDashboardScreen> & {
  onOpenNotifications?: () => void;
  notificationsUnreadCount?: number;
  onDismissAllActions?: () => void;
  referralBonusCard?: ReactNode;
};

type Nav = { navigate: (screen: string, params?: Record<string, unknown>) => void };

function mergeInsets(a: EdgeInsets, b?: EdgeInsets | null): EdgeInsets {
  return {
    top: Math.max(a.top, b?.top ?? 0),
    right: Math.max(a.right, b?.right ?? 0),
    bottom: Math.max(a.bottom, b?.bottom ?? 0),
    left: Math.max(a.left, b?.left ?? 0),
  };
}

/** Full-screen choice / tutorial host: no launcher, no tab bar, real safe-area insets. */
function FocusFlowShell({ insets, children }: { insets: EdgeInsets; children: ReactNode }) {
  useLauncherSuppressor(true);
  return (
    <SafeAreaInsetsContext.Provider value={mergeInsets(insets, initialWindowMetrics?.insets)}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}

/**
 * Business Home: four blocks for what the business does (sell, rent, or both),
 * one Admin button for admins, and a link to change the focus. Everything that
 * used to stack below lives one tap away on To-do, Menu, and the Admin hub.
 */
export function BusinessDashboardView(props: Props) {
  const {
    initialLoading,
    refreshing,
    error,
    retry,
    onRefresh,
    setupMode,
    verificationStatus,
    aggregates,
    aggregatesLoading,
    aiReady,
    actionsNeededItems,
    refreshActionsNeeded,
    homeOrders,
    homeOrdersLoaded,
    actionsNeededLoaded,
    verificationLoading,
    verificationOutdated,
    onOpenActiveOrder,
    onActiveOrderCta,
    activeOrderCtaOrder,
    activeOrderCtaRequestId,
    activeOrderCtaActionId,
    onActiveOrderDecline,
    onActiveOrderCtaSuccess,
    onStartFirstItem,
    onStartFirstRental,
    onOpenInsights,
    onOpenSalesForRange,
    onOpenOrdersForRange,
    onOpenCatalogLikes,
    onOpenNotifications,
    notificationsUnreadCount = 0,
    mobilePaymentPhoneCtaVariant,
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
    mainInterest,
    exceptionModules,
    showReelsPerformanceCta,
    reelViewCount,
    reelLikeCount,
    onOpenMyReels,
    showPreviewStoreCta,
    onPreviewStore,
    showFirstReelCta,
    onCreateFirstReel,
    onDismissFirstReelCta,
    onShareStorefront,
  } = props;
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, typography, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBottomPadding = useMainTabContentBottomPadding(16);
  const navigation = useNavigation<Nav>();
  const { auth } = useStore();
  const { currency } = useUserCurrency(!!auth.isAuthenticated);
  const { isAdmin } = useBusinessAdminTiles();

  const { focus, needsChoice, saveFocus, saving, userId, me: focusMe, loading: focusLoading } = useBusinessFocus();
  const currentFocus: BusinessFocus = focus ?? 'sell_items';
  const tracks = businessHomeTracks(currentFocus);
  const { draft: saleDraft, ready: saleDraftReady } = useResumableSaleDraft(tracks.includes('sell'));
  const isBoth = tracks.length === 2;
  const [bothTab, setBothTab] = useState<BusinessHomeTrack>('sell');
  const activeTrack = isBoth ? bothTab : tracks[0];
  const showSell = activeTrack === 'sell';
  const focused = useIsFocused();
  const rentalMode = activeTrack === 'rent' ? 'cards' : isBoth ? 'badge' : 'off';
  const rentalRequests = useDashboardRentalRequests(
    focused && userId ? rentalMode : 'off',
    userId ?? ''
  );
  const rentRequestCount = rentalRequests.count;
  useEffect(() => {
    publishBusinessRentalRequestCount(rentRequestCount ?? 0);
  }, [rentRequestCount]);

  // First load only: hold one skeleton until the core data and everything that
  // adds a banner or row (focus, status chip, orders, to-do items, AI-ready
  // cards, the local draft, rental requests) is known, so nothing pops in
  // after the content. Refreshes keep the content on screen.
  const businessSetupKnownHidden =
    focusMe?.business?.setup_complete === true ||
    focusMe?.business?.lifecycle_status === 'suspended';
  const homePending =
    (focusLoading && !focusMe?.business) ||
    (!businessSetupKnownHidden && verificationLoading && !verificationStatus) ||
    !homeOrdersLoaded ||
    !actionsNeededLoaded ||
    !aiReady.loaded ||
    !saleDraftReady ||
    (tracks.includes('rent') && !rentalRequests.loaded);
  const firstLoad = useBusinessHomeReveal(initialLoading && !error, homePending && !error);

  // —— Ask once, then the tutorial for tracks this user has not seen ——
  const [choiceDone, setChoiceDone] = useState(false);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [tutorialTracks, setTutorialTracks] = useState<BusinessTutorialTrack[]>([]);

  const applyFocus = useCallback(
    async (next: BusinessFocus) => {
      await saveFocus(next);
      setBothTab('sell');
      const unseen = userId
        ? await unseenBusinessTutorialTracks(userId, businessTutorialTracksFor(next))
        : [];
      setTutorialTracks(unseen);
    },
    [saveFocus, userId]
  );
  const saveError = t('business.focus.choice.saveError', 'Could not save your choice. Try again.');
  const handleChoice = useCallback(
    async (next: BusinessFocus) => {
      setChoiceError(null);
      try {
        await applyFocus(next);
        setChoiceDone(true);
      } catch {
        setChoiceError(saveError);
      }
    },
    [applyFocus, saveError]
  );
  const handleSwitch = useCallback(
    async (next: BusinessFocus) => {
      setSwitchError(null);
      try {
        await applyFocus(next);
        setSwitchOpen(false);
      } catch {
        setSwitchError(saveError);
      }
    },
    [applyFocus, saveError]
  );
  const closeTutorial = useCallback(() => {
    if (userId) void markBusinessTutorialSeen(userId, tutorialTracks);
    setTutorialTracks([]);
  }, [tutorialTracks, userId]);

  const showChoice = needsChoice && !choiceDone;
  const showTutorial = tutorialTracks.length > 0;
  const flowCovering = showChoice || showTutorial;
  useLayoutEffect(() => {
    setAgentEarnFlowCovering(flowCovering);
    return () => setAgentEarnFlowCovering(false);
  }, [flowCovering]);
  const preselected = preselectBusinessFocus(mainInterest, aggregates);

  // —— Block data ——
  const layout = useHomeLayout();
  const wide = layout !== 'phone';
  const needActionCount = useMemo(() => splitHomeOrders(homeOrders).needsYou.length, [homeOrders]);
  // The orders request is separate from the aggregates: wait for it, not just for the first.
  const ordersLoading = !homeOrdersLoaded;
  const stepsLeft = setupStepsLeft(verificationStatus);
  const attentionFor = (track: BusinessHomeTrack) =>
    businessAttentionItems({
      track,
      setupMode,
      verificationBlocking:
        !setupMode && verificationStatus != null && verificationStatus.can_accept_orders === false,
      aggregates,
      // Cleaned photos and suggestions have their own cards on Home; only reels are counted here.
      aiReadyCount: aiReady.reelCards.length,
      // To-do items and tips are counted once, on the To-do summary card below.
      healthNeedsFix: false,
    });

  const goTodo = useCallback(() => navigation.navigate('BusinessTodo'), [navigation]);
  const hideTodoCard =
    setupMode ||
    (verificationStatus != null && verificationStatus.can_accept_orders === false);

  const exceptionsBlock =
    (exceptionModules ?? []).length > 0 ? (
      <View testID="home-exceptions" style={{ marginTop: 8 }}>
        <Text
          variant="labelLarge"
          style={{ color: colors.text.secondary, fontWeight: '600', marginBottom: 8 }}
        >
          {t('business.dashboard.sections.exceptions', 'Cash & delivery exceptions')}
        </Text>
        {(exceptionModules ?? []).map((m) => (
          <BusinessModuleCard key={m.id} module={m} loading={aggregatesLoading} />
        ))}
      </View>
    ) : null;
  const openAttention = (track: BusinessHomeTrack, kind: string, rejected = 0) => {
    if (kind !== 'catalog') {
      goTodo();
      return;
    }
    const target = catalogAttentionTarget({
      track,
      rejected,
      rejectedItemId: aggregates?.rejectedItemId,
    });
    if (target.screen === 'BusinessItemDetail') {
      navigation.navigate('BusinessItemDetail', target.params);
    } else if (target.screen === 'BusinessRentalsStudio') {
      navigation.navigate('BusinessRentalsStudio', target.params);
    } else {
      navigation.navigate('BusinessItemsList', target.params);
    }
  };
  const openRentalsTab = (tab: 'requests' | 'schedule') => {
    if (isBoth) navigation.navigate('BusinessCatalog', { segment: 'rentals', tab });
    else navigation.navigate('BusinessRequests', { tab });
  };

  const renderAttention = (track: BusinessHomeTrack) => {
    const items = attentionFor(track);
    const first = items[0];
    if (!first) return null;
    return (
      <BusinessAttentionBlock
        item={first}
        track={track}
        setupStepsLeft={stepsLeft}
        total={items.length}
        onPress={() => openAttention(track, first.kind, first.rejected ?? 0)}
      />
    );
  };

  const sellEmpty = isTrackEmpty('sell', aggregates);
  const resumeNode = saleDraft ? (
    <BusinessResumeDraftRow name={saleDraft.name} photoCount={saleDraft.photoCount} onPress={onStartFirstItem} />
  ) : null;
  const sellHero = sellEmpty ? (
    <>
      <BusinessFirstListingHero track="sell" onPress={onStartFirstItem} />
      {resumeNode}
    </>
  ) : null;
  const ordersNode = (
    <BusinessOrdersBlock
      orders={homeOrders}
      loading={ordersLoading}
      onHandleOrders={() =>
        navigation.navigate('BusinessOrders', {
          locationId: undefined,
          locationName: undefined,
          ordersNavAt: Date.now(),
        })
      }
      onOpenOrder={onOpenActiveOrder}
      onPressCta={onActiveOrderCta}
      onDecline={onActiveOrderDecline}
      onOrdersChanged={onActiveOrderCtaSuccess}
      wide={wide}
    />
  );
  // Cleaned photos and AI suggestions, decided right here (they left the To-do list).
  // Shown above the orders block so new businesses don't miss them.
  const pendingSuggestionCount =
    actionsNeededItems.find((a) => a.kind === 'item_proposal_pending')?.count ?? 0;
  const aiReviewNode = (
    <BusinessAiReviewSection
      aiReady={aiReady}
      pendingSuggestionCount={pendingSuggestionCount}
      onSuggestionsEmptied={() => void refreshActionsNeeded()}
    />
  );
  const addNode = !sellEmpty ? (
    <>
      <BusinessAddBlock track="sell" onPress={onStartFirstItem} />
      {resumeNode}
    </>
  ) : null;
  const todayNode = !sellEmpty ? (
    <BusinessTodayBlock
      aggregates={aggregates}
      currency={currency}
      loading={aggregatesLoading && !aggregates}
      onPress={onOpenInsights}
      onPressSales={onOpenSalesForRange}
      onPressOrders={onOpenOrdersForRange}
      onPressViews={onOpenInsights}
      onPressLikes={onOpenCatalogLikes}
    />
  ) : null;

  // Phone: one column, as before. Tablet: orders (and exceptions) in the main
  // column, everything else as side cards.
  const sellView = wide ? (
    <>
      {sellHero}
      {aiReviewNode}
      {ordersNode}
      {exceptionsBlock}
    </>
  ) : (
    <>
      {sellHero}
      {aiReviewNode}
      {ordersNode}
      {addNode}
      {todayNode}
      {exceptionsBlock}
      {renderAttention('sell')}
    </>
  );

  const rentEmpty = isTrackEmpty('rent', aggregates);
  const rentView = (
    <>
      {rentEmpty ? <BusinessFirstListingHero track="rent" onPress={onStartFirstRental} /> : null}
      {!tracks.includes('sell') ? aiReviewNode : null}
      <DashboardRentalRequests
        homeBlock
        show="requests"
        requestState={rentalRequests}
        onSeeAll={() => openRentalsTab('requests')}
      />
      {!rentEmpty ? (
        <>
          <BusinessAddBlock track="rent" onPress={onStartFirstRental} />
          <BusinessHandoversBlock
            handovers={aggregates?.rentalHandoversToday}
            returns={aggregates?.rentalReturnsToday}
            loading={aggregatesLoading && !aggregates}
            onPress={() => openRentalsTab('schedule')}
          >
            <DashboardRentalRequests show="returns" />
          </BusinessHandoversBlock>
        </>
      ) : null}
      {renderAttention('rent')}
    </>
  );

  const segment = (track: BusinessHomeTrack, label: string, count: number | null) => {
    const on = bothTab === track;
    return (
      <Pressable
        key={track}
        testID={`home-both-tab-${track}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => setBothTab(track)}
        style={[
          styles.segment,
          { backgroundColor: on ? colors.primary.main : 'transparent', borderRadius: borderRadius.button },
        ]}
      >
        <Text style={{ color: on ? colors.primary.contrast : colors.text.secondary, fontWeight: '700', fontSize: 16 }}>
          {label}
        </Text>
        {count != null && count > 0 ? (
          <View
            style={[
              styles.segmentCount,
              { backgroundColor: on ? colors.surface : colors.warningTint },
            ]}
          >
            <Text style={{ color: on ? colors.primary.main : colors.warning.main, fontWeight: '700', fontSize: 12 }}>
              {count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  // The one named needs-you card (same model as the To-do screen).
  const todoNode = !hideTodoCard ? <BusinessHomeTodoCard props={props} onPress={goTodo} /> : null;
  const statusNode = (
    <BusinessHomeStatusRow aggregates={aggregates} mainInterest={mainInterest} verificationStatus={verificationStatus} />
  );
  const firstReelNode = showFirstReelCta ? (
    <BusinessFirstReelCta visible onPress={onCreateFirstReel} onDismiss={onDismissFirstReelCta} />
  ) : null;
  const shareNode = showPreviewStoreCta ? <BusinessStoreQrCard /> : null;
  // Selling tips: below the orders and stats blocks, next to the other growth cards.
  const sellingTipsNode = showPreviewStoreCta ? (
    <BusinessSellingTipsCard aggregates={aggregates} mainInterest={mainInterest} me={focusMe} />
  ) : null;
  // Boost ads: only for eligible businesses (5+ items, payments supported), plus history for past boosts.
  const boostEligibility = aggregates?.boostEligibility ?? null;
  const boostNode =
    showPreviewStoreCta && boostEligibility && (boostEligibility.eligible || boostEligibility.hasExistingBoosts)
      ? <BusinessBoostHomeCard eligibility={boostEligibility} />
      : null;
  const boostNudge = !!boostNode && shouldSuggestBoost(boostEligibility);
  const footerBoostNode = boostNudge ? null : boostNode;
  const reelsNode = showReelsPerformanceCta ? (
    <View testID="home-reels-performance">
      <BusinessReelsPerformanceCta
        visible
        views={reelViewCount ?? 0}
        likes={reelLikeCount ?? 0}
        onPress={onOpenMyReels}
      />
    </View>
  ) : null;
  const previewNode = showPreviewStoreCta ? (
    <View testID="home-preview-store">
      <BusinessPreviewStoreCta visible onPress={onPreviewStore} />
    </View>
  ) : null;
  const phoneFooter = !firstLoad ? (
    <>
      {todoNode}
      {statusNode}
      {footerBoostNode}
      {firstReelNode}
      {reelsNode}
      {previewNode}
      {sellingTipsNode}
      {shareNode}
    </>
  ) : null;

  const sideCards: ReactNode[] =
    wide && !firstLoad
      ? [
          ...(boostNudge ? [boostNode] : []),
          todoNode,
          statusNode,
          footerBoostNode,
          firstReelNode,
          reelsNode,
          previewNode,
          shareNode,
          showSell ? todayNode : null,
          sellingTipsNode,
          showSell ? addNode : null,
          showSell ? renderAttention('sell') : null,
        ]
      : [];
  const sideKeyed =
    wide && firstLoad
      ? [
          <View key="side-skeleton">
            <BusinessHomeSideSkeleton testID="home-side-loading" />
          </View>,
        ]
      : sideCards
          .map((node, i) => (node ? <View key={i}>{node}</View> : null))
          .filter((n): n is React.ReactElement => n !== null);

  const tabViews = (
    <>
      {isBoth ? (
        <View
          testID="home-both-segment"
          style={[
            styles.segmentWrap,
            { backgroundColor: colors.surface, borderColor: colors.divider, ...swiftRadius.card },
          ]}
        >
          {segment('sell', t('business.home.both.sell', 'Sell'), firstLoad ? null : needActionCount)}
          {segment('rent', t('business.home.both.rent', 'Rent'), rentRequestCount)}
        </View>
      ) : null}

      <BusinessHomeTabContent track={activeTrack} loading={firstLoad} sell={sellView} rent={rentView} />
    </>
  );

  const [sideLeft, sideRight] = splitTwoColumns(sideKeyed);
  const body =
    layout === 'tablet-landscape' ? (
      <View testID="home-tablet-landscape" style={styles.tabletRow}>
        <View style={styles.tabletMain}>{tabViews}</View>
        <View testID="home-side-column" style={styles.tabletSide}>
          {sideKeyed}
        </View>
      </View>
    ) : layout === 'tablet-portrait' ? (
      <View testID="home-tablet-portrait">
        {tabViews}
        <View testID="home-side-grid" style={styles.tabletGrid}>
          <View style={styles.tabletCol}>{sideLeft}</View>
          <View style={styles.tabletCol}>{sideRight}</View>
        </View>
      </View>
    ) : (
      tabViews
    );

  return (
    <>
      <ScrollView
        testID="business-home"
        style={{ flex: 1, backgroundColor: colors.pageBackground }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + 16,
          paddingBottom: tabBottomPadding,
          paddingHorizontal: 16,
        }}
        alwaysBounceVertical
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[colors.primary.contrast]}
            tintColor={colors.primary.contrast}
            progressBackgroundColor={colors.primary.main}
          />
        }
      >
        {/* Fills the overscroll above the hero so pull-to-refresh stays on brand blue. */}
        <View
          testID="business-home-hero-overscroll"
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ height: 0, overflow: 'visible' }}
        >
          <View
            style={{
              height: 420,
              marginTop: -420,
              marginHorizontal: -16,
              backgroundColor: colors.primary.main,
            }}
          />
        </View>
        <BrandHero
          testID="business-home-hero"
          style={{ marginHorizontal: -16, marginTop: -(insets.top + 16) }}
          contentStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 16 }}
        >
          <View style={styles.titleRow}>
            <Text
              variant="headlineSmall"
              style={[typography.h1, { color: colors.primary.contrast, flex: 1, minWidth: 0 }]}
            >
              {t('business.tabs.dashboard', 'Home')}
            </Text>
            <View style={styles.headerActions}>
              {!verificationStatus && verificationLoading ? (
                <SkeletonBone
                  testID="home-status-chip-loading"
                  height={28}
                  width={84}
                  borderRadius={14}
                  color="rgba(255,255,255,0.35)"
                  style={styles.statusChip}
                />
              ) : null}
              {verificationStatus ? (
                <MerchantStatusChip
                  lifecycle_status={verificationStatus.lifecycle_status}
                  can_accept_orders={verificationStatus.can_accept_orders}
                  is_storefront_visible={verificationStatus.is_storefront_visible}
                  is_verified={verificationStatus.is_verified}
                  style={styles.statusChip}
                  onDark
                />
              ) : null}
              {isAdmin ? (
                <Pressable
                  testID="home-admin-button"
                  accessibilityRole="button"
                  accessibilityLabel={t('business.adminHub.open', 'Open admin tools')}
                  onPress={() => navigation.navigate('BusinessAdminHub')}
                  style={({ pressed }) => [
                    styles.adminBtn,
                    { backgroundColor: colors.surface, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <MaterialCommunityIcons name="shield-crown" size={18} color={colors.primary.main} />
                  <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
                    {t('business.adminHub.button', 'Admin')}
                  </Text>
                </Pressable>
              ) : null}
              {onOpenNotifications ? (
                <NotificationBellButton
                  unreadCount={notificationsUnreadCount}
                  onPress={onOpenNotifications}
                  tone="onDark"
                />
              ) : null}
            </View>
          </View>
        </BrandHero>

        {error ? (
          <View style={{ marginBottom: spacing.md }}>
            <Text style={{ color: colors.error.main, marginBottom: 12 }}>{error}</Text>
            <Button mode="contained" onPress={() => void retry()}>
              {t('common.retry', 'Retry')}
            </Button>
          </View>
        ) : null}

        <BusinessOperationalSetupCard
          status={verificationStatus}
          loading={
            (!businessSetupKnownHidden &&
              !verificationStatus &&
              verificationLoading) ||
            !!verificationOutdated
          }
          onSignContract={props.onSetupSignAgreement}
          onSetupStripePayouts={props.onSetupPayouts}
          onAddProducts={onStartFirstItem}
        />

        <FirstPaidOrderMomoCard
          status={verificationStatus}
          onConfirmed={() => void props.onRefreshVerification()}
        />

        <OptionalIdVerificationCard
          status={verificationStatus}
          onUploadId={() =>
            navigation.navigate('Documents', { returnToDashboard: true })
          }
        />

        {!firstLoad && !resolveDashboardSetupState(verificationStatus).suppressStripePayoutBanner ? (
          <BusinessStripePayoutBanner
            status={verificationStatus}
            onRefreshStatus={props.onRefreshVerification}
          />
        ) : null}

        {!firstLoad ? (
          <>
            <BusinessGoLiveCard
              visible={goLiveOpen && !flowCovering}
              mainInterest={mainInterest}
              onShare={() => void onShareStorefront()}
              onDismiss={onDismissGoLive}
            />
            <BusinessHomeCelebration
              aggregates={aggregates}
              mainInterest={mainInterest}
              setupMode={setupMode}
              onSetupAddProduct={props.onSetupAddProduct}
              onShareStorefront={onShareStorefront}
            />
          </>
        ) : null}

        {!wide && !firstLoad && boostNudge ? boostNode : null}

        {!firstLoad ? props.referralBonusCard : null}

        {body}

        {wide ? null : phoneFooter}

        <View style={styles.spacer} />
        <Pressable
          testID="home-switch-focus"
          accessibilityRole="button"
          onPress={() => {
            setSwitchError(null);
            setSwitchOpen(true);
          }}
          style={styles.switchLink}
        >
          <MaterialCommunityIcons name="swap-horizontal" size={20} color={colors.primary.main} />
          <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
            {t('business.focus.switchLink', 'Change my focus')}
          </Text>
        </Pressable>
      </ScrollView>

      {flowCovering ? (
        <Modal
          visible
          animationType="fade"
          presentationStyle="fullScreen"
          onRequestClose={showChoice ? undefined : closeTutorial}
        >
          <FocusFlowShell insets={insets}>
            {showChoice ? (
              <BusinessFocusChoice
                initial={preselected}
                saving={saving}
                error={choiceError}
                onContinue={(next) => void handleChoice(next)}
              />
            ) : (
              <BusinessFocusTutorial
                visible={showTutorial}
                tracks={tutorialTracks}
                currency={currency}
                onClose={closeTutorial}
              />
            )}
          </FocusFlowShell>
        </Modal>
      ) : null}

      <BusinessFocusSwitchSheet
        visible={switchOpen}
        current={currentFocus}
        saving={saving}
        error={switchError}
        onDismiss={() => setSwitchOpen(false)}
        onSave={(next) => void handleSwitch(next)}
      />
      <MobilePaymentPhoneChooserSheet
        visible={chooserOpen}
        phones={phones}
        verificationMethod={verificationMethod}
        verifyFirst={mobilePaymentPhoneCtaVariant === 'confirm'}
        explain={
          mobilePaymentPhoneCtaVariant === 'confirm'
            ? verificationMethod !== 'transaction'
              ? t(
                  'mobilePaymentPhone.chooseExplainQuestion',
                  'Confirm the number that receives your Mobile Money payouts, or add a new one.'
                )
              : t(
                  'mobilePaymentPhone.dashboardChooseExplain',
                  'We need to verify that this phone number can receive Mobile Money payments. Verify an existing number, or add a new one.'
                )
            : t('mobilePaymentPhone.chooseExplain', 'Choose a verified mobile money number to link, or add a new one.')
        }
        onDismiss={onDismissPhoneChooser}
        onSelect={onSelectDashboardPhone}
        onVerify={onVerifyChooserPhone}
        onAddNew={onAddDashboardPhone}
      />
      <MobilePaymentPhoneVerifyModal
        visible={phoneModalOpen}
        mode={phoneModalMode}
        initialPhone={phoneModalInitial}
        onDismiss={onDismissMobilePaymentPhoneVerify}
        onCompleted={onMobilePaymentPhoneVerified}
      />
      <ActiveOrderCtaHost
        order={activeOrderCtaOrder}
        requestId={activeOrderCtaRequestId}
        actionId={activeOrderCtaActionId}
        onSuccess={onActiveOrderCtaSuccess}
      />
    </>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusChip: { alignSelf: 'center' },
  adminBtn: { height: 40, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  segmentWrap: { flexDirection: 'row', padding: 4, borderWidth: 1, marginBottom: 12 },
  segment: { flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  segmentCount: { minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  spacer: { flexGrow: 1, minHeight: 16 },
  tabletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  tabletMain: { flex: 1.35, minWidth: 0 },
  tabletSide: { flex: 1, minWidth: 0 },
  tabletGrid: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  tabletCol: { flex: 1, minWidth: 0 },
  switchLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12 },
});
