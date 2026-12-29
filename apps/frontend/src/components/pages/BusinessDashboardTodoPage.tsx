import { Alert, Box, CircularProgress, Container, Typography } from '@mui/material';
import React, { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAiReadyCleanupCards } from '../../hooks/useAiReadyCleanupCards';
import { useApiClient } from '../../hooks/useApiClient';
import { useBusinessDashboardActions } from '../../hooks/useBusinessDashboardActions';
import { useBusinessTodoChecklist } from '../../hooks/useBusinessTodoChecklist';
import { useBusinessVerification } from '../../hooks/useBusinessVerification';
import { useDashboardAggregates } from '../../hooks/useDashboardAggregates';
import { useImageEnhancements } from '../../hooks/useImageEnhancements';
import { useLocationTransfers } from '../../hooks/useLocationTransfers';
import { useShareBusinessStore } from '../../hooks/useShareBusinessStore';
import { isSetupMode } from '../../utils/businessSetup';
import { hasAnyItemForFocus, isStoreSuspended, mobileMoneyBlockers, showTodoProgress } from '../../utils/businessTodoChecklist';
import AiReadyCleanupCards from '../business/AiReadyCleanupCards';
import BusinessPreviewStoreCta from '../business/BusinessPreviewStoreCta';
import { BusinessSetupHome } from '../business/BusinessSetupHome';
import { BusinessVerificationBanner } from '../business/BusinessVerificationBanner';
import {
  TodoEmptyState,
  TodoProgressHeader,
  TodoRow,
  TodoSectionLabel,
  TodoTip,
} from '../business/todo/BusinessTodoParts';
import SEOHead from '../seo/SEOHead';

/**
 * To-do: a short checklist of what only the merchant can do, with progress, plus
 * a few dismissible tips. Same list as the mobile app. What is happening now lives
 * on Home; shortcuts, wallet and referral live on the More page.
 */
const BusinessDashboardTodoPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { profile, loading: profileLoading } = useUserProfileContext();
  const { hydrateActivity } = useImageEnhancements();
  const { aggregates, loading: aggregatesLoading, error: aggregatesError } = useDashboardAggregates(
    profile?.business?.id
  );
  const apiClient = useApiClient();
  const {
    status: verificationStatus,
    loading: verificationLoading,
    refresh: refreshVerification,
  } = useBusinessVerification(!!profile?.business?.id);
  const setupMode = isSetupMode(verificationStatus);
  const { items: actionItems } = useBusinessDashboardActions();
  const aiReady = useAiReadyCleanupCards(!!profile?.business?.id);
  const share = useShareBusinessStore();
  const { incoming: incomingTransfers, fetchPending: fetchPendingTransfers } = useLocationTransfers(
    profile?.business?.id
  );

  const handleSetupRefresh = useCallback(async () => {
    try {
      await apiClient.post('/business-contracts/refresh');
    } catch {
      // Status refresh still useful if contract refresh fails.
    }
    await refreshVerification();
  }, [apiClient, refreshVerification]);

  useEffect(() => {
    if (!profile?.business?.id || aggregatesLoading) return;
    void hydrateActivity();
  }, [aggregatesLoading, hydrateActivity, profile?.business?.id]);

  useEffect(() => {
    if (!profile?.business?.id) return;
    void fetchPendingTransfers();
  }, [fetchPendingTransfers, profile?.business?.id]);

  const mainInterest = profile?.business?.main_interest ?? 'sell_items';
  const hasAnyItem = hasAnyItemForFocus(aggregates, mainInterest);
  const { showIdReview, showMmPhoneConfirm } = mobileMoneyBlockers(verificationStatus);

  const checklist = useBusinessTodoChecklist({
    userId: profile?.id,
    businessId: profile?.business?.id,
    websiteUrl: profile?.business?.website_url,
    setupMode,
    aggregates,
    mainInterest,
    hasAnyItem,
    verificationStatus,
    showIdReview,
    showMmPhoneConfirm,
    actionItems: actionItems ?? [],
    aiReadyCardCount: aiReady.cards.length,
    aiTokens: profile?.business?.ai_tokens ?? 0,
    transferRequestId: incomingTransfers[0]?.id,
    onRefreshVerification: refreshVerification,
    onShare: () => void share(),
  });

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

  const ready = !setupMode && !!aggregates && !aggregatesLoading;
  const hasNeedsYou = checklist.rows.length > 0 || checklist.aiReadyOpen;
  const suspended = isStoreSuspended(verificationStatus);

  return (
    <Container maxWidth="sm" sx={{ mt: 3, mb: 4 }} data-testid="business-todo">
      <SEOHead
        title={t('seo.business-dashboard.title')}
        description={t('seo.business-dashboard.description')}
        keywords={t('seo.business-dashboard.keywords')}
      />

      <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>
        {t('business.todo.title')}
      </Typography>

      {aggregatesError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {aggregatesError}
        </Alert>
      ) : null}

      {setupMode && verificationStatus ? (
        <>
          <BusinessSetupHome
            status={verificationStatus}
            mainInterest={mainInterest}
            businessId={profile.business.id}
            hasAnyItem={hasAnyItem}
            onRefresh={handleSetupRefresh}
          />
          {verificationStatus.steps.catalog?.hasApprovedItem ||
          verificationStatus.steps.catalog?.hasPendingItem ||
          verificationStatus.steps.catalog?.hasApprovedRental ||
          verificationStatus.steps.catalog?.hasPendingRental ? (
            <Box sx={{ mb: 2 }}>
              <BusinessPreviewStoreCta businessId={profile.business.id} />
            </Box>
          ) : null}
        </>
      ) : null}

      {!setupMode && !verificationLoading && suspended ? (
        <BusinessVerificationBanner
          status={verificationStatus}
          loading={verificationLoading}
          refresh={refreshVerification}
        />
      ) : null}

      {!setupMode && !ready && !aggregatesError ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress size={28} />
        </Box>
      ) : null}

      {ready ? (
        <>
          {showTodoProgress(checklist.progress, checklist.tips.length) ? (
            <TodoProgressHeader progress={checklist.progress} tipCount={checklist.tips.length} />
          ) : null}

          {hasNeedsYou ? (
            <>
              <TodoSectionLabel label={t('business.todo.section.needsYou', 'Needs you')} />
              {checklist.aiReadyOpen ? (
                <AiReadyCleanupCards
                  cards={aiReady.cards}
                  busyId={aiReady.busyId}
                  failedId={aiReady.failedId}
                  done={aiReady.done}
                  onOpen={(card) => navigate(`/business/items/ai-image-cleanup/${card.jobId}`)}
                  onAccept={(card) => void aiReady.accept(card.id)}
                  onReject={(card) => void aiReady.reject(card.id)}
                />
              ) : null}
              {checklist.rows.map((row) => (
                <TodoRow key={row.kind} row={row} />
              ))}
            </>
          ) : null}

          {checklist.tips.length > 0 ? (
            <>
              <TodoSectionLabel label={t('business.todo.section.tips', 'Tips')} />
              {checklist.tips.map((tip) => (
                <TodoTip key={tip.id} tip={tip} />
              ))}
            </>
          ) : null}

          {checklist.allDone ? <TodoEmptyState onGoHome={() => navigate('/dashboard')} /> : null}
        </>
      ) : null}
    </Container>
  );
};

export default BusinessDashboardTodoPage;
