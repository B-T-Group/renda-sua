import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Skeleton,
  Stack,
  Tab,
  Tabs,
} from '@mui/material';
import React, { useEffect, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAgentEarningsSummary } from '../../hooks/useAgentEarningsSummary';
import { AgentCashLedgerPanel } from '../agent/AgentCashLedgerPanel';
import { AgentCashReimbursementsList } from '../agent/AgentCashReimbursements';
import { useAgentOrders } from '../../hooks/useAgentOrders';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useMobilePaymentPhones } from '../../hooks/useMobilePaymentPhones';
import { agentMomoAlertVisibility } from '../../utils/agentMomoAlertVisibility';
import AssistantHomeEntry from '../common/AssistantHomeEntry';
import { AgentPaymentPlanActions } from '../common/AgentPaymentPlanActions';
import { MobilePaymentPhoneVerifyModal } from '../dialogs/MobilePaymentPhoneVerifyModal';
import { useAgentFocus } from '../../hooks/useAgentFocus';
import { setAgentEarnFlowCovering } from '../../utils/agentEarnFlowChrome';
import OpenOrdersPage from './OpenOrdersPage';
import { AgentContractBanner } from '../agent/AgentContractBanner';
import { AgentDesignatedBanner } from '../agent/AgentDesignatedBanner';
import { AgentEarnChoice } from '../agent/home/AgentEarnChoice';
import { AgentEarnTutorial } from '../agent/home/AgentEarnTutorial';
import { AgentFocusSwitchDialog } from '../agent/home/AgentFocusSwitchDialog';
import { AgentHomeSwitchLink } from '../agent/home/AgentHomeSwitchLink';
import { AgentProspectingHome } from '../agent/home/AgentProspectingHome';
import { AgentTodayStrip } from '../agent/home/AgentTodayStrip';
import { AgentActiveOrdersCarousel } from '../agent/home/AgentActiveOrdersCarousel';
import type { AgentFocus } from '../../utils/agentFocus';
import {
  agentHomeMode,
  markTutorialSeen,
  tutorialTracksFor,
  unseenTutorialTracks,
  type AgentBothTab,
  type AgentTutorialTrack,
} from '../../utils/agentHomeMode';
import { businessReferralPayoutSchedule } from '../../utils/businessReferralPayoutSchedule';
import { swiftRadius } from '../../theme/themeUtils';

/**
 * Agent Home by focus (at most 4 blocks):
 * - Active deliveries carousel first (any mode), then:
 * - Deliveries: Today strip, available orders, assistant.
 * - Prospecting: referral code, businesses (or a teaching empty state), assistant.
 * - Both: Today strip, then Deliveries / Businesses tabs.
 * Action items (contract, designated offers, MoMo number, payment plans) show only when needed.
 * Referral payout projection and objectives live in the wallet hub (/accounts); My stores in the header menu.
 */
const AgentDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { profile } = useUserProfileContext();
  const { isStripeRail, settled: railSettled, error: railError } = useIsStripeRail();
  const {
    hasVerifiedPhone,
    phones,
    fetchPhones,
    settled: phonesSettled,
    error: phonesError,
  } = useMobilePaymentPhones(!isStripeRail && !!profile?.agent);
  const momoAlertVisibility = agentMomoAlertVisibility({
    isAgent: !!profile?.agent,
    railSettled,
    railError,
    isStripeRail,
    phonesSettled,
    phonesError,
    hasVerifiedPhone,
  });
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const agentCode = profile?.agent?.agent_code || '';
  const { focus, userId, needsChoice, saving, saveFocus } = useAgentFocus();
  const mode = agentHomeMode(focus);
  const [bothTab, setBothTab] = useState<AgentBothTab>('deliveries');
  const [choiceDone, setChoiceDone] = useState(false);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [tutorialTracks, setTutorialTracks] = useState<AgentTutorialTrack[]>(
    []
  );
  const showDeliveriesView =
    mode === 'deliveries' || (mode === 'both' && bothTab === 'deliveries');
  const showBusinessesView =
    mode === 'prospecting' || (mode === 'both' && bothTab === 'businesses');
  const { summary, loading } = useAgentEarningsSummary(mode !== 'prospecting');
  // Home shows only the active carousel: never pull the full order history here.
  const { categorizedOrders, loading: ordersLoading, refetch: refetchOrders } = useAgentOrders({
    activeOnly: true,
  });
  const schedule = businessReferralPayoutSchedule(profile?.country);
  const currency = summary?.currency || profile?.currency || schedule.currency;

  // Active deliveries are top priority: pinned first on Home whatever the tab or focus.
  const activeOrders = useMemo(
    () =>
      [...categorizedOrders.active, ...categorizedOrders.inProgress] as unknown as Array<
        Record<string, unknown> & { id: string }
      >,
    [categorizedOrders]
  );

  const applyFocus = useCallback(
    async (next: AgentFocus) => {
      await saveFocus(next);
      setBothTab('deliveries');
      setTutorialTracks(
        userId ? unseenTutorialTracks(userId, tutorialTracksFor(next)) : []
      );
    },
    [saveFocus, userId]
  );

  const saveError = t('agent.earnHome.choice.saveError');

  const handleChoice = async (next: AgentFocus) => {
    setChoiceError(null);
    try {
      await applyFocus(next);
      setChoiceDone(true);
    } catch {
      setChoiceError(saveError);
    }
  };

  const handleSwitch = async (next: AgentFocus) => {
    setSwitchError(null);
    try {
      await applyFocus(next);
      setSwitchOpen(false);
    } catch {
      setSwitchError(saveError);
    }
  };

  const closeTutorial = () => {
    if (userId) markTutorialSeen(userId, tutorialTracks);
    setTutorialTracks([]);
  };

  const tutorial = (
    <AgentEarnTutorial
      open={tutorialTracks.length > 0}
      tracks={tutorialTracks}
      schedule={schedule}
      code={agentCode || null}
      onClose={closeTutorial}
    />
  );

  const showChoice = needsChoice && !choiceDone;
  const earnFlowCovering = showChoice || tutorialTracks.length > 0;
  useEffect(() => {
    setAgentEarnFlowCovering(earnFlowCovering);
    return () => setAgentEarnFlowCovering(false);
  }, [earnFlowCovering]);

  if (showChoice) {
    return (
      <>
        <AgentEarnChoice
          saving={saving}
          error={choiceError}
          onContinue={(f) => void handleChoice(f)}
        />
        {tutorial}
      </>
    );
  }

  return (
    <>
      <Container maxWidth="lg" sx={{ py: 1.5, width: '100%' }}>
        <AgentActiveOrdersCarousel
          orders={activeOrders}
          onSeeAll={() => navigate('/orders?filter=active')}
          onActionComplete={() => void refetchOrders()}
        />
        {/* Action items: each one renders only when the agent needs to act. */}
        <AgentContractBanner />
        {profile?.agent ? <AgentDesignatedBanner /> : null}
        {momoAlertVisibility === 'visible' ? (
          <Alert
            severity="warning"
            sx={{ mb: 2 }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => setPhoneModalOpen(true)}
              >
                {t(
                  'mobilePaymentPhone.verifyCta',
                  'Verify mobile money number'
                )}
              </Button>
            }
          >
            {t(
              'mobilePaymentPhone.agentDashboardCta',
              'Verify your mobile money number to receive commission payouts.'
            )}
          </Alert>
        ) : null}
        <AgentPaymentPlanActions />

        <Stack spacing={1.5} sx={{ width: '100%' }}>
          {mode !== 'prospecting' ? (
            <AgentTodayStrip
              earned={summary ? summary.todayEarnings : null}
              deliveries={summary?.todayDeliveryCount ?? null}
              active={summary?.activeOrderCount ?? null}
              currency={currency}
              loading={loading && !summary}
              onClick={() => navigate('/accounts')}
            />
          ) : null}
          {mode === 'both' ? (
            <Tabs
              value={bothTab}
              onChange={(_e, value: AgentBothTab) => setBothTab(value)}
              variant="fullWidth"
              data-testid="home-both-tabs"
              sx={{ borderBottom: 1, borderColor: 'divider' }}
            >
              <Tab
                value="deliveries"
                label={t('agent.earnHome.home.tabDeliveries')}
                sx={{ fontWeight: 700 }}
              />
              <Tab
                value="businesses"
                label={t('agent.earnHome.home.tabBusinesses')}
                sx={{ fontWeight: 700 }}
              />
            </Tabs>
          ) : null}
          {(mode === 'both' || showDeliveriesView) ? (
            <Box
              sx={{ display: showDeliveriesView ? 'block' : 'none' }}
              data-testid={showDeliveriesView ? 'home-deliveries-tab' : 'home-deliveries-tab-hidden'}
            >
              {ordersLoading && activeOrders.length === 0 ? (
                <Card variant="outlined" sx={{ borderRadius: swiftRadius.card }} data-testid="home-deliveries-loading">
                  <CardContent>
                    <Skeleton variant="text" width="40%" height={28} />
                    <Skeleton variant="text" width="20%" height={36} />
                  </CardContent>
                </Card>
              ) : null}
              <AgentCashLedgerPanel />
              <AgentCashReimbursementsList />
            </Box>
          ) : null}
          {(mode === 'both' || showBusinessesView) ? (
            <Box
              sx={{ display: showBusinessesView ? 'block' : 'none' }}
              data-testid={showBusinessesView ? 'home-businesses-tab' : 'home-businesses-tab-hidden'}
            >
              <AgentProspectingHome
                code={agentCode}
                currency={schedule.currency}
                compact={mode === 'both'}
              />
            </Box>
          ) : null}
        </Stack>
      </Container>
      {(mode === 'both' || showDeliveriesView) ? (
        <Box sx={{ display: showDeliveriesView ? 'block' : 'none' }}>
          <OpenOrdersPage />
        </Box>
      ) : null}
      <Container maxWidth="lg">
        <AssistantHomeEntry />
        <AgentHomeSwitchLink mode={mode} onClick={() => setSwitchOpen(true)} />
      </Container>
      <MobilePaymentPhoneVerifyModal
        open={phoneModalOpen}
        mode={phones[0] ? 'verify' : 'add'}
        initialPhone={phones[0] ?? null}
        attachAgentOnSuccess
        onClose={() => setPhoneModalOpen(false)}
        onCompleted={() => {
          void fetchPhones();
          setPhoneModalOpen(false);
        }}
      />
      <AgentFocusSwitchDialog
        open={switchOpen}
        current={focus ?? 'both'}
        saving={saving}
        error={switchError}
        onClose={() => {
          setSwitchOpen(false);
          setSwitchError(null);
        }}
        onSave={(f) => void handleSwitch(f)}
      />
      {tutorial}
    </>
  );
};

export default AgentDashboard;
