import { onStoreSetupChange } from '../../utils/storeSetupEvents';
import {
  dashboardCacheKeys as setupCacheKeys,
  invalidateDashboardCache as invalidateSetupCache,
} from '../../utils/dashboardDataCache';
import {
  AccountBalanceWallet as CashReconciliationIcon,
  AdminPanelSettings,
  ChecklistRtl,
  Error as ErrorIcon,
  MoreHoriz,
  SwapHoriz,
} from '@mui/icons-material';
import { Alert, Box, Button, ButtonBase, CircularProgress, Container, Skeleton, Stack, Typography, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAiReadyCleanupCards } from '../../hooks/useAiReadyCleanupCards';
import { useBusinessDashboardModules } from '../../hooks/useBusinessDashboardModules';
import { useBusinessFocus } from '../../hooks/useBusinessFocus';
import { useBusinessHomeOrders } from '../../hooks/useBusinessHomeOrders';
import { useBusinessHomeReveal } from '../../hooks/useBusinessHomeReveal';
import { useBusinessVerification } from '../../hooks/useBusinessVerification';
import { useBusinessDashboardActions } from '../../hooks/useBusinessDashboardActions';
import { useClientFlags } from '../../hooks/useClientFlags';
import { useDashboardAggregates } from '../../hooks/useDashboardAggregates';
import { usePendingFailedPickupsCount } from '../../hooks/usePendingFailedPickupsCount';
import { setAgentEarnFlowCovering } from '../../utils/agentEarnFlowChrome';
import type { BusinessFocus } from '../../utils/businessFocus';
import {
  businessAttentionItems,
  businessHomeTracks,
  catalogAttentionPath,
  exceptionKindsToShow,
  isTrackEmpty,
  markBusinessTutorialSeen,
  preselectBusinessFocus,
  setupStepsLeft,
  unseenBusinessTutorialTracks,
  type BusinessHomeTrack,
} from '../../utils/businessHomeMode';
import { splitHomeOrders } from '../../utils/businessHomeOrders';
import { ordersPeriodForRange } from '../../utils/businessHomeStats';
import { isSetupMode, markGoLiveCelebrated, shouldShowGoLiveCelebration } from '../../utils/businessSetup';
import { hasAnyItemForFocus, mobileMoneyBlockers } from '../../utils/businessTodoChecklist';
import { brandTokens } from '../../theme/brandTokens';
import { BusinessDashboardRentalRequests } from '../business/BusinessDashboardRentalRequests';
import { BusinessGoLiveCard } from '../business/home/BusinessGoLiveCard';
import { BusinessOperationalSetupCard } from '../business/home/BusinessOperationalSetupCard';
import { FirstPaidOrderMomoCard } from '../business/home/FirstPaidOrderMomoCard';
import { OptionalIdVerificationCard } from '../business/home/OptionalIdVerificationCard';
import { resolveDashboardSetupState } from '../../utils/businessDashboardSetup';
import BusinessDashboardModuleCard from '../business/BusinessDashboardModuleCard';
import {
  FinishStoreSetupBanner,
  FinishStoreSetupDialog,
} from '../business/location-setup/FinishStoreSetupDialog';
import { useApiClient } from '../../hooks/useApiClient';
import {
  fetchStoreSetupStatus,
  type StoreSetupStatus,
} from '../../utils/signupDraftApi';
import { fetchBusinessOnboardingStatus } from '../../utils/signupDraftApi';
import BusinessPreviewStoreCta from '../business/BusinessPreviewStoreCta';
import { BusinessStoreQrCard } from '../business/BusinessStoreQrCard';
import { BusinessSellingTipsCard } from '../business/home/BusinessSellingTipsCard';
import { BusinessBoostHomeCard } from '../business/boosts/BusinessBoostHomeCard';
import { shouldSuggestBoost } from '../../utils/boostEligibility';
import BusinessReelsPerformanceCta from '../business/BusinessReelsPerformanceCta';
import { useShareBusinessStore } from '../../hooks/useShareBusinessStore';
import {
  BusinessHomeCelebration,
  BusinessHomeStatusRow,
  BusinessHomeTodoCard,
} from '../business/home/BusinessHomeExtras';
import { MerchantStatusChip } from '../business/MerchantStatusChip';
import { BusinessFocusChoice } from '../business/home/BusinessFocusChoice';
import { BusinessFocusSwitchDialog } from '../business/home/BusinessFocusSwitchDialog';
import { BusinessFocusTutorial } from '../business/home/BusinessFocusTutorial';
import {
  BusinessAddBlock,
  BusinessAttentionBlock,
  BusinessFirstListingHero,
  BusinessHandoversBlock,
  BusinessHomeSideSkeleton,
  BusinessHomeTabSkeleton,
  BusinessOrdersBlock,
  BusinessTodayBlock,
} from '../business/home/BusinessHomeBlocks';
import { StripePayoutBanner } from '../business/StripePayoutBanner';
import SEOHead from '../seo/SEOHead';
import { BrandHero, onDarkContainedSx, onDarkOutlinedSx } from '../common/BrandHero';

/**
 * Business Home: four blocks for what the business does (sell, rent, or both),
 * one Admin button for admins, and a link to change the focus. Everything that
 * used to stack below moved to To-do (/business/dashboard/todo) unchanged.
 */
const BusinessDashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isFr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [welcomeBackBanner, setWelcomeBackBanner] = useState(
    () => searchParams.get('welcome_back') === '1'
  );
  const { profile, loading: profileLoading } = useUserProfileContext();
  const businessId = profile?.business?.id;
  const apiClient = useApiClient();
  const [storeSetupStatus, setStoreSetupStatus] = useState<StoreSetupStatus | null>(null);
  const [finishStoreOpen, setFinishStoreOpen] = useState(false);
  const [finishStoreLocationId, setFinishStoreLocationId] = useState<
    string | null
  >(null);
  useEffect(
    () =>
      onStoreSetupChange((change) => {
        if (businessId)
          invalidateSetupCache(setupCacheKeys.locations(businessId));
        setStoreSetupStatus((prev) => {
          if (!prev) return prev;
          const locations = (prev.locations ?? []).map((l) => {
            const done = change.completed.find(
              (c) => c.locationId === l.locationId
            );
            return done
              ? {
                  ...l,
                  completed: true,
                  hoursConfirmed: true,
                  isRestaurant: done.isRestaurant ?? l.isRestaurant,
                  commissionPricingMode:
                    done.commissionPricingMode ?? l.commissionPricingMode,
                }
              : l;
          });
          return {
            ...prev,
            locations,
            completed: locations.length
              ? locations.every((l) => l.completed)
              : prev.completed,
          };
        });
      }),
    [businessId]
  );
  useEffect(() => {
    if (searchParams.get('welcome_back') === '1') {
      setWelcomeBackBanner(true);
      const next = new URLSearchParams(searchParams);
      next.delete('welcome_back');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!businessId) return;
    let active = true;
    void fetchStoreSetupStatus(apiClient)
      .then(async (res) => {
        if (!active) return;
        setStoreSetupStatus(res);
        if (res?.missingLocation) {
          const onboarding = await fetchBusinessOnboardingStatus(apiClient).catch(() => null);
          if (active && onboarding?.onboardingRequired) {
            navigate('/onboarding/business', { replace: true });
            return;
          }
        }
        if (
          active &&
          searchParams.get('open_setup') === '1' &&
          res &&
          !res.completed &&
          !res.missingLocation
        ) {
          setFinishStoreOpen(true);
          const next = new URLSearchParams(searchParams);
          next.delete('open_setup');
          setFinishStoreLocationId(null);
          setSearchParams(next, { replace: true });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiClient, businessId, navigate, searchParams, setSearchParams]);
  const {
    aggregates,
    loading: aggregatesLoading,
    loaded: aggregatesLoaded,
    error: aggregatesError,
  } = useDashboardAggregates(businessId);
  const {
    status: verificationStatus,
    loaded: verificationLoaded,
    outdated: verificationOutdated,
    refresh: refreshVerification,
  } = useBusinessVerification(!!businessId);
  const shareStore = useShareBusinessStore();
  const { items: actionsNeededItems, loaded: actionsLoaded } = useBusinessDashboardActions();
  const { flags } = useClientFlags();
  const setupMode = isSetupMode(verificationStatus);
  const aiReady = useAiReadyCleanupCards(!!businessId);
  const mainInterest = profile?.business?.main_interest ?? 'sell_items';
  const { hasAdminAccess } = useBusinessDashboardModules({
    aggregates,
    isRentalFocused: mainInterest === 'rent_items',
  });
  const currency = profile?.currency || 'XAF';

  const { focus, needsChoice, saveFocus, saving, userId } = useBusinessFocus();
  const currentFocus: BusinessFocus = focus ?? 'sell_items';
  const tracks = businessHomeTracks(currentFocus);
  const isBoth = tracks.length === 2;
  const [bothTab, setBothTab] = useState<BusinessHomeTrack>('sell');
  const [rentRequestCount, setRentRequestCount] = useState<number | null>(null);
  const sells = tracks.includes('sell');
  // Failed pickups are sale orders: rent-only stores never show the card, so skip the request.
  const { count: pendingFailedPickupsCount } = usePendingFailedPickupsCount(sells);
  const { orders, loading: ordersLoading } = useBusinessHomeOrders(businessId, sells);
  const needActionCount = useMemo(() => splitHomeOrders(orders).needsYou.length, [orders]);
  // Two columns from md (900px); below that the single-column order is unchanged.
  const wide = useMediaQuery(useTheme().breakpoints.up('md'));

  // —— Ask once, then the tutorial for tracks this user has not seen ——
  const [choiceDone, setChoiceDone] = useState(false);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [tutorialTracks, setTutorialTracks] = useState<BusinessHomeTrack[]>([]);
  const saveError = t('business.focus.choice.saveError');

  const applyFocus = useCallback(
    async (next: BusinessFocus) => {
      await saveFocus(next);
      setBothTab('sell');
      setTutorialTracks(userId ? unseenBusinessTutorialTracks(userId, businessHomeTracks(next)) : []);
    },
    [saveFocus, userId]
  );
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
    if (userId) markBusinessTutorialSeen(userId, tutorialTracks);
    setTutorialTracks([]);
  }, [tutorialTracks, userId]);

  const showChoice = needsChoice && !choiceDone;
  const showTutorial = tutorialTracks.length > 0;
  const flowCovering = showChoice || showTutorial;
  // Same chrome switch as the agent earn flow: hides header, footer and floating widgets.
  useLayoutEffect(() => {
    setAgentEarnFlowCovering(flowCovering);
    return () => setAgentEarnFlowCovering(false);
  }, [flowCovering]);

  // —— Go-live card (stays on Home until dismissed) ——
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const goLiveDismissedRef = useRef(false);
  const canAcceptOrders = verificationStatus?.can_accept_orders === true;
  useEffect(() => {
    if (setupMode || !canAcceptOrders || !businessId) {
      if (!canAcceptOrders) setGoLiveOpen(false);
      return;
    }
    if (goLiveDismissedRef.current) return;
    setGoLiveOpen(shouldShowGoLiveCelebration(verificationStatus, businessId));
  }, [setupMode, canAcceptOrders, verificationStatus, businessId]);
  const dismissGoLive = useCallback(() => {
    goLiveDismissedRef.current = true;
    setGoLiveOpen(false);
    if (businessId) markGoLiveCelebrated(businessId);
  }, [businessId]);

  // —— Block data ——
  const stepsLeft = setupStepsLeft(verificationStatus);
  const attentionFor = (track: BusinessHomeTrack) =>
    businessAttentionItems({
      track,
      setupMode,
      verificationBlocking: !setupMode && verificationStatus != null && verificationStatus.can_accept_orders === false,
      aggregates,
      aiReadyCount: aiReady.cards.length,
      // To-do items and tips are counted once, on the To-do summary card below.
      healthNeedsFix: false,
    });
  const goTodo = () => navigate('/business/dashboard/todo');
  const hideTodoCard =
    setupMode ||
    (verificationStatus != null && verificationStatus.can_accept_orders === false);
  const showReelsPerformanceCta =
    !!flags.reels_enabled && (aggregates?.approvedReelCount ?? 0) > 0;
  const showPreviewStoreCta = !setupMode && !!businessId;
  const exceptionKinds = exceptionKindsToShow({
    cash: aggregates?.pendingCashReconciliationCount,
    failedDeliveries: aggregates?.pendingFailedDeliveriesCount,
    failedPickups: pendingFailedPickupsCount,
  });
  const openAttention = (track: BusinessHomeTrack, kind: string, rejected = 0) => {
    if (kind !== 'catalog') return goTodo();
    navigate(catalogAttentionPath({ track, rejected, rejectedItemId: aggregates?.rejectedItemId }));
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
        onClick={() => openAttention(track, first.kind, first.rejected ?? 0)}
      />
    );
  };

  // First load only: hold one skeleton until the core data and everything that
  // adds a banner or row (status chip, orders, to-do items, AI-ready cards,
  // rental requests) is known, so nothing pops in after the content.
  // Refreshes keep the content on screen.
  const businessSetupKnownHidden =
    profile?.business?.setup_complete === true ||
    profile?.business?.lifecycle_status === 'suspended';
  const homePending =
    (!!businessId && !businessSetupKnownHidden && !verificationLoaded) ||
    !actionsLoaded ||
    (!!businessId && !aiReady.loaded) ||
    (sells && ordersLoading) ||
    (tracks.includes('rent') && rentRequestCount === null);
  const firstLoad = useBusinessHomeReveal(!aggregates && !aggregatesLoaded && !aggregatesError, homePending && !aggregatesError);
  const sellEmpty = isTrackEmpty('sell', aggregates);
  const rentEmpty = isTrackEmpty('rent', aggregates);
  const startFirstItem = () => navigate('/business/onboarding/first-sale-item');
  const startFirstRental = () => navigate('/business/onboarding/add-rental-item');

  const ordersNode = (
    <BusinessOrdersBlock
      orders={orders}
      loading={ordersLoading}
      wide={wide}
      onHandleOrders={() => navigate('/orders')}
      onOpenOrder={(order) => navigate(`/orders/${order.id}`)}
    />
  );
  const addNode = !sellEmpty ? (
    <BusinessAddBlock track="sell" onClick={() => navigate('/business/items/add-from-image')} />
  ) : null;
  const todayNode = !sellEmpty ? (
    <BusinessTodayBlock
      aggregates={aggregates}
      currency={currency}
      loading={aggregatesLoading && !aggregates}
      onClick={() => navigate('/business/analytics')}
      onSalesClick={(range) => navigate(`/orders?period=${ordersPeriodForRange(range)}&view=items`)}
      onOrdersClick={(range) => navigate(`/orders?period=${ordersPeriodForRange(range)}&view=orders`)}
      onViewsClick={() => navigate('/business/analytics')}
      onLikesClick={() => navigate('/business/items')}
    />
  ) : null;
  const exceptionsNode = (
    <>
      {exceptionKinds.length > 0 ? (
        <Box data-testid="home-exceptions" sx={{ mt: 1 }}>
          <Typography variant="subtitle2" color="text.secondary" fontWeight={700} sx={{ mb: 1 }}>
            {t('business.dashboard.sections.exceptions', 'Cash & delivery exceptions')}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
            {exceptionKinds.includes('cash') ? (
              <Box data-testid="home-exception-cash" sx={{ width: '100%' }}>
                <BusinessDashboardModuleCard
                  fullWidth
                  isLoading={aggregatesLoading && !aggregates}
                  module={{
                    title: t('business.dashboard.cashReconciliationTitle', 'Cash reconciliation'),
                    description: t(
                      'business.dashboard.cashReconciliationDescription',
                      'Orders completed with a cash exception—collect mobile payment to settle payouts.'
                    ),
                    icon: <CashReconciliationIcon sx={{ fontSize: 40 }} />,
                    count: aggregates?.pendingCashReconciliationCount ?? 0,
                    color: brandTokens.warning.main,
                    path: '/orders?cashReconciliation=pending',
                    showBadge: true,
                  }}
                />
              </Box>
            ) : null}
            {exceptionKinds.includes('failedDeliveries') ? (
              <Box data-testid="home-exception-failedDeliveries" sx={{ width: '100%' }}>
                <BusinessDashboardModuleCard
                  fullWidth
                  isLoading={aggregatesLoading && !aggregates}
                  module={{
                    title: t('business.dashboard.failedDeliveries', 'Failed deliveries'),
                    description: t(
                      'business.dashboard.failedDeliveriesDescription',
                      'Manage and resolve failed deliveries for your business.'
                    ),
                    icon: <ErrorIcon sx={{ fontSize: 40 }} />,
                    count: aggregates?.pendingFailedDeliveriesCount ?? 0,
                    color: brandTokens.error.main,
                    path: '/business/failed-deliveries',
                    showBadge: true,
                  }}
                />
              </Box>
            ) : null}
            {exceptionKinds.includes('failedPickups') ? (
              <Box data-testid="home-exception-failedPickups" sx={{ width: '100%' }}>
                <BusinessDashboardModuleCard
                  fullWidth
                  isLoading={false}
                  module={{
                    title: t('business.dashboard.failedPickups', 'Failed pickups'),
                    description: t(
                      'business.dashboard.failedPickupsDescription',
                      'Cooked-food pickups marked as failed with partial refunds.'
                    ),
                    icon: <ErrorIcon sx={{ fontSize: 40 }} />,
                    count: pendingFailedPickupsCount,
                    color: brandTokens.error.main,
                    path: '/business/failed-pickups',
                    showBadge: true,
                  }}
                />
              </Box>
            ) : null}
          </Box>
        </Box>
      ) : null}
    </>
  );
  const sellHero = sellEmpty ? <BusinessFirstListingHero track="sell" onClick={startFirstItem} /> : null;

  // Narrow: one column, as before. Wide: orders (and exceptions) in the main
  // column, everything else as side cards.
  const sellView = firstLoad ? (
    <BusinessHomeTabSkeleton track="sell" testId="home-sell-loading" />
  ) : wide ? (
    <>
      {sellHero}
      {ordersNode}
      {exceptionsNode}
    </>
  ) : (
    <>
      {sellHero}
      {ordersNode}
      {addNode}
      {todayNode}
      {exceptionsNode}
      {renderAttention('sell')}
    </>
  );

  const rentView = (
    <>
      {firstLoad ? <BusinessHomeTabSkeleton track="rent" testId="home-rent-loading" /> : null}
      {/* Kept mounted under the skeleton so its request count is ready for the segment. */}
      <Box sx={firstLoad ? { display: 'none' } : undefined}>
        {rentEmpty ? <BusinessFirstListingHero track="rent" onClick={startFirstRental} /> : null}
        <BusinessDashboardRentalRequests
          homeBlock
          show="requests"
          onRequestCount={setRentRequestCount}
          onSeeAll={() => navigate('/business/rentals/requests')}
        />
        {!rentEmpty ? (
          <>
            <BusinessAddBlock track="rent" onClick={startFirstRental} />
            <BusinessHandoversBlock
              handovers={aggregates?.rentalHandoversToday}
              returns={aggregates?.rentalReturnsToday}
              loading={aggregatesLoading && !aggregates}
              onClick={() => navigate('/business/rentals/schedule')}
            >
              <BusinessDashboardRentalRequests show="returns" />
            </BusinessHandoversBlock>
          </>
        ) : null}
        {renderAttention('rent')}
      </Box>
    </>
  );

  if (profileLoading) {
    return (
      <Container maxWidth="sm" sx={{ mt: 4, mb: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Container>
    );
  }
  if (!profile?.business) {
    return (
      <Container maxWidth="sm" sx={{ mt: 4, mb: 4 }}>
        <Alert severity="error">
          <Typography variant="h6" color="text.secondary">
            {t('business.dashboard.noBusinessProfile')}
          </Typography>
        </Alert>
      </Container>
    );
  }

  const showSell = sells && (!isBoth || bothTab === 'sell');
  const showRent = tracks.includes('rent') && (!isBoth || bothTab === 'rent');
  const segment = (track: BusinessHomeTrack, label: string, count: number | null) => {
    const on = bothTab === track;
    return (
      <ButtonBase
        key={track}
        role="tab"
        aria-selected={on}
        data-testid={`home-both-tab-${track}`}
        onClick={() => setBothTab(track)}
        sx={{
          flex: 1,
          height: 44,
          gap: 1,
          borderRadius: 2,
          fontWeight: 700,
          fontSize: 16,
          bgcolor: on ? 'primary.main' : 'transparent',
          color: on ? 'primary.contrastText' : 'text.secondary',
        }}
      >
        {label}
        {count != null && count > 0 ? (
          <Box
            component="span"
            sx={{
              minWidth: 22,
              height: 22,
              px: 0.75,
              borderRadius: 11,
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: on ? 'background.paper' : 'rgba(237,108,2,0.12)',
              color: on ? 'primary.main' : 'warning.dark',
            }}
          >
            {count}
          </Box>
        ) : null}
      </ButtonBase>
    );
  };

  // The one named needs-you card (same model as the To-do page).
  const todoNode = !hideTodoCard ? (
    <BusinessHomeTodoCard
      onClick={goTodo}
      input={{
        userId: profile?.id,
        businessId,
        websiteUrl: profile?.business?.website_url,
        setupMode,
        aggregates,
        mainInterest,
        hasAnyItem: hasAnyItemForFocus(aggregates, mainInterest),
        verificationStatus,
        ...mobileMoneyBlockers(verificationStatus),
        actionItems: actionsNeededItems ?? [],
        aiReadyCardCount: aiReady.cards.length,
        aiTokens: profile?.business?.ai_tokens ?? 0,
        onRefreshVerification: refreshVerification,
        onShare: () => void shareStore(),
      }}
    />
  ) : null;
  const statusNode = <BusinessHomeStatusRow aggregates={aggregates} mainInterest={mainInterest} status={verificationStatus} />;
  const shareNode = showPreviewStoreCta && businessId ? <BusinessStoreQrCard businessId={businessId} /> : null;
  // Selling tips: below the orders and stats blocks, next to the other growth cards.
  const sellingTipsNode =
    showPreviewStoreCta && businessId ? (
      <BusinessSellingTipsCard
        businessId={businessId}
        businessName={profile?.business?.name}
        aggregates={aggregates}
        mainInterest={mainInterest}
        websiteUrl={profile?.business?.website_url}
      />
    ) : null;
  // Boost ads: only for eligible businesses (5+ items, payments supported), plus history for past boosts.
  const boostEligibility = aggregates?.boostEligibility ?? null;
  const boostNode =
    showPreviewStoreCta && businessId && boostEligibility && (boostEligibility.eligible || boostEligibility.hasExistingBoosts)
      ? <BusinessBoostHomeCard eligibility={boostEligibility} />
      : null;
  const boostNudge = !!boostNode && shouldSuggestBoost(boostEligibility);
  const footerBoostNode = boostNudge ? null : boostNode;
  const reelsNode = showReelsPerformanceCta ? (
    <BusinessReelsPerformanceCta views={aggregates?.reelViewCount ?? 0} likes={aggregates?.reelLikeCount ?? 0} />
  ) : null;
  const previewNode = showPreviewStoreCta && businessId ? <BusinessPreviewStoreCta businessId={businessId} /> : null;
  const sideCards = wide && !firstLoad
    ? [
        ...(boostNudge ? [boostNode] : []),
        todoNode,
        statusNode,
        footerBoostNode,
        reelsNode,
        previewNode,
        shareNode,
        showSell ? todayNode : null,
        sellingTipsNode,
        showSell ? addNode : null,
        showSell ? renderAttention('sell') : null,
      ]
    : [];

  const tabViews = (
    <>
      {isBoth ? (
        <Stack
          direction="row"
          role="tablist"
          data-testid="home-both-segment"
          sx={{ p: 0.5, mb: 1.5, border: 1, borderColor: 'divider', borderRadius: 3, bgcolor: 'background.paper' }}
        >
          {segment('sell', t('business.home.both.sell'), ordersLoading ? null : needActionCount)}
          {segment('rent', t('business.home.both.rent'), rentRequestCount)}
        </Stack>
      ) : null}

      {sells ? (
        <Box data-testid={showSell ? 'home-sell-tab' : 'home-sell-tab-hidden'} sx={showSell ? undefined : { display: 'none' }}>
          {sellView}
        </Box>
      ) : null}
      {tracks.includes('rent') ? (
        <Box data-testid={showRent ? 'home-rent-tab' : 'home-rent-tab-hidden'} sx={showRent ? undefined : { display: 'none' }}>
          {rentView}
        </Box>
      ) : null}
    </>
  );

  return (
    <Container maxWidth={wide ? 'lg' : 'sm'} sx={{ mt: 3, mb: 4 }} data-testid="business-home">
      <SEOHead
        title={t('seo.business-dashboard.title')}
        description={t('seo.business-dashboard.description')}
        keywords={t('seo.business-dashboard.keywords')}
      />

      <BrandHero data-testid="business-home-hero">
      <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <Typography variant="h4" component="h1" sx={{ flex: 1, minWidth: 0, color: 'inherit' }} noWrap>
          {t('business.home.title')}
        </Typography>
        {verificationStatus ? (
          <MerchantStatusChip
            lifecycleStatus={verificationStatus?.lifecycle_status}
            canAcceptOrders={verificationStatus?.can_accept_orders}
            isStorefrontVisible={verificationStatus?.is_storefront_visible}
            onDark
          />
        ) : !verificationLoaded ? (
          <Skeleton
            variant="rounded"
            width={60}
            height={24}
            data-testid="home-status-chip-loading"
            sx={{ borderRadius: 3, bgcolor: 'rgba(255,255,255,0.35)' }}
          />
        ) : null}
        <Button
          variant="outlined"
          size="small"
          startIcon={<ChecklistRtl />}
          data-testid="home-todo-link"
          onClick={goTodo}
          sx={{ borderRadius: 5, fontWeight: 700, ...onDarkOutlinedSx }}
        >
          {t('business.todo.open')}
        </Button>
        <Button
          variant="outlined"
          size="small"
          startIcon={<MoreHoriz />}
          data-testid="home-more-link"
          onClick={() => navigate('/business/dashboard/more')}
          sx={{ borderRadius: 5, fontWeight: 700, ...onDarkOutlinedSx }}
        >
          {t('business.home.more')}
        </Button>
        {hasAdminAccess ? (
          <Button
            variant="contained"
            size="small"
            disableElevation
            startIcon={<AdminPanelSettings />}
            data-testid="home-admin-button"
            aria-label={t('business.adminHub.open')}
            onClick={() => navigate('/business/dashboard/admin')}
            sx={{ borderRadius: 5, fontWeight: 700, ...onDarkContainedSx }}
          >
            {t('business.adminHub.button')}
          </Button>
        ) : null}
      </Stack>
      </BrandHero>

      {aggregatesError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {aggregatesError}
        </Alert>
      ) : null}

      <BusinessOperationalSetupCard
        status={verificationStatus}
        loading={
          (!!businessId &&
            !businessSetupKnownHidden &&
            !verificationLoaded &&
            !verificationStatus) ||
          verificationOutdated
        }
      />
      <FirstPaidOrderMomoCard
        status={verificationStatus}
        onConfirmed={() => void refreshVerification()}
      />
      <OptionalIdVerificationCard status={verificationStatus} />

      {!firstLoad && businessId && !resolveDashboardSetupState(verificationStatus).suppressStripePayoutBanner ? (
        <StripePayoutBanner status={verificationStatus} />
      ) : null}

      {!firstLoad ? (
        <>
          <BusinessGoLiveCard
            visible={goLiveOpen && !flowCovering}
            mainInterest={mainInterest === 'rent_items' ? 'rent_items' : 'sell_items'}
            onShare={() => void shareStore()}
            onDismiss={dismissGoLive}
          />
          <BusinessHomeCelebration
            userId={profile?.id}
            aggregates={aggregates}
            mainInterest={mainInterest}
            setupMode={setupMode}
            onShare={() => void shareStore()}
          />
        </>
      ) : null}

      {welcomeBackBanner ? (
        <Alert
          severity="info"
          onClose={() => setWelcomeBackBanner(false)}
          sx={{ mb: 2, borderRadius: 2 }}
          data-testid="welcome-back-banner"
        >
          {isFr ? 'Bon retour !' : 'Welcome back!'}
        </Alert>
      ) : null}

      {wide ? (
        <Box
          data-testid="home-two-column"
          sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 1fr)', gap: 2, alignItems: 'start' }}
        >
          <Box sx={{ minWidth: 0 }}>
            {storeSetupStatus && !storeSetupStatus.completed ? (
              <FinishStoreSetupBanner
                onManageLocation={(id) => navigate('/business/location-settings?location=' + encodeURIComponent(id))}
                status={storeSetupStatus}
                onOpen={(locationId?: string) => {
                  setFinishStoreLocationId(locationId ?? null);
                  setFinishStoreOpen(true);
                }}
                onAddAddress={() => navigate('/onboarding/business')}
              />
            ) : null}
            {tabViews}
          </Box>
          <Box data-testid="home-side-column" sx={{ minWidth: 0 }}>
            {firstLoad ? (
              <BusinessHomeSideSkeleton testId="home-side-loading" />
            ) : (
              sideCards.map((node, i) => (node ? <Box key={i}>{node}</Box> : null))
            )}
          </Box>
        </Box>
      ) : (
        <>
          {storeSetupStatus && !storeSetupStatus.completed ? (
            <FinishStoreSetupBanner
                onManageLocation={(id) => navigate('/business/location-settings?location=' + encodeURIComponent(id))}
              status={storeSetupStatus}
              onOpen={(locationId?: string) => {
                setFinishStoreLocationId(locationId ?? null);
                setFinishStoreOpen(true);
              }}
              onAddAddress={() => navigate('/onboarding/business')}
            />
          ) : null}
          {!firstLoad && boostNudge ? boostNode : null}
          {tabViews}
          {!firstLoad ? (
            <>
              {todoNode}
              {statusNode}
              {footerBoostNode}
              {reelsNode}
              {previewNode}
              {sellingTipsNode}
              {shareNode}
            </>
          ) : null}
        </>
      )}

      <ButtonBase
        data-testid="home-switch-focus"
        onClick={() => {
          setSwitchError(null);
          setSwitchOpen(true);
        }}
        sx={{ width: '100%', py: 1.5, mt: 1, gap: 1, color: 'primary.main', fontWeight: 700, borderRadius: 2 }}
      >
        <SwapHoriz />
        {t('business.focus.switchLink')}
      </ButtonBase>

      {showChoice ? (
        <BusinessFocusChoice
          initial={preselectBusinessFocus(mainInterest, aggregates)}
          saving={saving}
          error={choiceError}
          onContinue={(next) => void handleChoice(next)}
        />
      ) : null}
      <BusinessFocusTutorial open={showTutorial} tracks={tutorialTracks} currency={currency} onClose={closeTutorial} />
      <BusinessFocusSwitchDialog
        open={switchOpen}
        current={currentFocus}
        saving={saving}
        error={switchError}
        onClose={() => setSwitchOpen(false)}
        onSave={(next) => void handleSwitch(next)}
      />
      {storeSetupStatus && !storeSetupStatus.completed && !storeSetupStatus.missingLocation ? (
        <FinishStoreSetupDialog
          open={finishStoreOpen}
          status={storeSetupStatus}
          initialLocationId={finishStoreLocationId}
          onClose={() => setFinishStoreOpen(false)}
          onCompleted={() => {
            setFinishStoreOpen(false);
            setStoreSetupStatus((prev) => (prev ? { ...prev, completed: true } : prev));
          }}
        />
      ) : null}
    </Container>
  );
};

export default BusinessDashboard;
