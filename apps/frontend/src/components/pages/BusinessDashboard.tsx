import { AdminPanelSettings, ChecklistRtl, SwapHoriz } from '@mui/icons-material';
import { Alert, Box, Button, ButtonBase, CircularProgress, Container, Stack, Typography } from '@mui/material';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAiReadyCleanupCards } from '../../hooks/useAiReadyCleanupCards';
import { useBusinessDashboardModules } from '../../hooks/useBusinessDashboardModules';
import { useBusinessFocus } from '../../hooks/useBusinessFocus';
import { useBusinessHomeOrders } from '../../hooks/useBusinessHomeOrders';
import { useBusinessVerification } from '../../hooks/useBusinessVerification';
import { useDashboardAggregates } from '../../hooks/useDashboardAggregates';
import { setAgentEarnFlowCovering } from '../../utils/agentEarnFlowChrome';
import type { BusinessFocus } from '../../utils/businessFocus';
import {
  businessAttentionItems,
  businessHomeTracks,
  isTrackEmpty,
  markBusinessTutorialSeen,
  preselectBusinessFocus,
  setupStepsLeft,
  unseenBusinessTutorialTracks,
  type BusinessHomeTrack,
} from '../../utils/businessHomeMode';
import { isSetupMode, markGoLiveCelebrated, shouldShowGoLiveCelebration } from '../../utils/businessSetup';
import { resolveCatalogHealth } from '../../utils/catalogHealth';
import { BusinessDashboardRentalRequests } from '../business/BusinessDashboardRentalRequests';
import { BusinessGoLiveCelebration } from '../business/BusinessGoLiveCelebration';
import LaunchPromoBanner from '../business/LaunchPromoBanner';
import { MerchantStatusChip } from '../business/MerchantStatusChip';
import { BusinessFocusChoice } from '../business/home/BusinessFocusChoice';
import { BusinessFocusSwitchDialog } from '../business/home/BusinessFocusSwitchDialog';
import { BusinessFocusTutorial } from '../business/home/BusinessFocusTutorial';
import {
  BusinessAddBlock,
  BusinessAttentionBlock,
  BusinessFirstListingHero,
  BusinessHandoversBlock,
  BusinessHomeTabSkeleton,
  BusinessOrdersBlock,
  BusinessTodayBlock,
  ordersNeedingAction,
} from '../business/home/BusinessHomeBlocks';
import SEOHead from '../seo/SEOHead';

/**
 * Business Home: four blocks for what the business does (sell, rent, or both),
 * one Admin button for admins, and a link to change the focus. Everything that
 * used to stack below moved to To-do (/business/dashboard/todo) unchanged.
 */
const BusinessDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { profile, loading: profileLoading } = useUserProfileContext();
  const businessId = profile?.business?.id;
  const { aggregates, loading: aggregatesLoading, error: aggregatesError } = useDashboardAggregates(businessId);
  const { status: verificationStatus, loading: verificationLoading } = useBusinessVerification(!!businessId);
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
  const { orders, loading: ordersLoading } = useBusinessHomeOrders(businessId, sells);
  const needAction = useMemo(() => ordersNeedingAction(orders), [orders]);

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

  // —— Go-live celebration (stays on Home) ——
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
      healthNeedsFix:
        resolveCatalogHealth(aggregates, track === 'rent' ? 'rent_items' : 'sell_items').primary === 'restock',
    });
  const goTodo = () => navigate('/business/dashboard/todo');
  const openAttention = (track: BusinessHomeTrack, kind: string, rejected = 0) => {
    if (kind !== 'catalog') return goTodo();
    const query = rejected > 0 ? '?moderation=rejected' : '';
    navigate(track === 'rent' ? `/business/rentals/catalog${query}` : `/business/items${query}`);
  };
  const renderAttention = (track: BusinessHomeTrack) => {
    const items = attentionFor(track);
    const first = items[0];
    if (!first) return <LaunchPromoBanner status={verificationStatus} loading={verificationLoading} />;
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

  const firstLoad = aggregatesLoading && !aggregates;
  const sellEmpty = isTrackEmpty('sell', aggregates);
  const rentEmpty = isTrackEmpty('rent', aggregates);
  const startFirstItem = () => navigate('/business/onboarding/first-sale-item');
  const startFirstRental = () => navigate('/business/onboarding/add-rental-item');

  const sellView = firstLoad ? (
    <BusinessHomeTabSkeleton testId="home-sell-loading" />
  ) : (
    <>
      {sellEmpty ? <BusinessFirstListingHero track="sell" onClick={startFirstItem} /> : null}
      <BusinessOrdersBlock
        orders={orders}
        loading={ordersLoading}
        onHandleOrders={() => navigate('/orders')}
        onOpenOrder={(order) => navigate(`/orders/${order.id}`)}
      />
      {!sellEmpty ? (
        <>
          <BusinessAddBlock track="sell" onClick={() => navigate('/business/items/add-from-image')} />
          <BusinessTodayBlock
            salesToday={aggregates?.salesToday}
            ordersToday={aggregates?.ordersToday}
            views7d={aggregates?.totalProductViews}
            currency={currency}
            loading={aggregatesLoading && !aggregates}
            onClick={() => navigate('/business/analytics')}
          />
        </>
      ) : null}
      {renderAttention('sell')}
    </>
  );

  const rentView = (
    <>
      {firstLoad ? <BusinessHomeTabSkeleton testId="home-rent-loading" /> : null}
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

  return (
    <Container maxWidth="sm" sx={{ mt: 3, mb: 4 }} data-testid="business-home">
      <SEOHead
        title={t('seo.business-dashboard.title')}
        description={t('seo.business-dashboard.description')}
        keywords={t('seo.business-dashboard.keywords')}
      />

      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
        <Typography variant="h5" fontWeight={700} sx={{ flex: 1, minWidth: 0 }} noWrap>
          {t('business.home.title')}
        </Typography>
        <MerchantStatusChip
          lifecycleStatus={verificationStatus?.lifecycle_status}
          canAcceptOrders={verificationStatus?.can_accept_orders}
          isStorefrontVisible={verificationStatus?.is_storefront_visible}
        />
        <Button
          variant="outlined"
          size="small"
          startIcon={<ChecklistRtl />}
          data-testid="home-todo-link"
          onClick={goTodo}
          sx={{ borderRadius: 5, fontWeight: 700 }}
        >
          {t('business.todo.open')}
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
            sx={{ borderRadius: 5, fontWeight: 700 }}
          >
            {t('business.adminHub.button')}
          </Button>
        ) : null}
      </Stack>

      {aggregatesError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {aggregatesError}
        </Alert>
      ) : null}

      {isBoth ? (
        <Stack
          direction="row"
          role="tablist"
          data-testid="home-both-segment"
          sx={{ p: 0.5, mb: 1.5, border: 1, borderColor: 'divider', borderRadius: 3, bgcolor: 'background.paper' }}
        >
          {segment('sell', t('business.home.both.sell'), ordersLoading ? null : needAction.length)}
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
      <BusinessGoLiveCelebration
        open={goLiveOpen && !flowCovering}
        businessId={profile.business.id}
        mainInterest={mainInterest === 'rent_items' ? 'rent_items' : 'sell_items'}
        onDismiss={dismissGoLive}
      />
    </Container>
  );
};

export default BusinessDashboard;
