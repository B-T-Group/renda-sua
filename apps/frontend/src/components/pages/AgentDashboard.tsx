import { Assignment } from '@mui/icons-material';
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
  Typography,
} from '@mui/material';
import React, { useEffect, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useAgentEarningsSummary } from '../../hooks/useAgentEarningsSummary';
import { useAgentOrders } from '../../hooks/useAgentOrders';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useMobilePaymentPhones } from '../../hooks/useMobilePaymentPhones';
import AssistantHomeEntry from '../common/AssistantHomeEntry';
import { AgentPaymentPlanActions } from '../common/AgentPaymentPlanActions';
import { MobilePaymentPhoneVerifyModal } from '../dialogs/MobilePaymentPhoneVerifyModal';
import { useAgentFocus } from '../../hooks/useAgentFocus';
import { setAgentEarnFlowCovering } from '../../utils/agentEarnFlowChrome';
import { getOrderStatusBoxColor } from '../orders/shared';
import OpenOrdersPage from './OpenOrdersPage';
import { AgentContractBanner } from '../agent/AgentContractBanner';
import { AgentDesignatedBanner } from '../agent/AgentDesignatedBanner';
import { AgentEarnChoice } from '../agent/home/AgentEarnChoice';
import { AgentEarnTutorial } from '../agent/home/AgentEarnTutorial';
import { AgentFocusSwitchDialog } from '../agent/home/AgentFocusSwitchDialog';
import { AgentHomeSwitchLink } from '../agent/home/AgentHomeSwitchLink';
import { AgentProspectingHome } from '../agent/home/AgentProspectingHome';
import { AgentTodayStrip } from '../agent/home/AgentTodayStrip';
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
 * - Deliveries: Today strip, active orders, available orders, assistant.
 * - Prospecting: referral code, businesses (or a teaching empty state), assistant.
 * - Both: Today strip, then Deliveries / Businesses tabs.
 * Action items (contract, designated offers, MoMo number, payment plans) show only when needed.
 * Referral payout projection and objectives live in the wallet hub (/accounts); My stores in the header menu.
 */
const AgentDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { profile } = useUserProfileContext();
  const { isStripeRail } = useIsStripeRail();
  const { hasVerifiedPhone, phones, fetchPhones } = useMobilePaymentPhones(
    !isStripeRail && !!profile?.agent
  );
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
  const { orders, loading: ordersLoading } = useAgentOrders();
  const schedule = businessReferralPayoutSchedule(profile?.country);
  const currency = summary?.currency || profile?.currency || schedule.currency;

  const orderCountByStatus = useMemo(() => {
    const counts: Record<string, number> = {};
    orders
      .filter((o) => o.current_status !== 'cancelled')
      .forEach((o) => {
        counts[o.current_status] = (counts[o.current_status] ?? 0) + 1;
      });
    return counts;
  }, [orders]);

  const ordersTotalNonCancelled = useMemo(
    () => orders.filter((o) => o.current_status !== 'cancelled').length,
    [orders]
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

  const activeOrdersCard = (
    <Card
      variant="outlined"
      sx={{
        cursor: 'pointer',
        borderRadius: swiftRadius.card,
        '&:hover': { bgcolor: 'action.hover' },
      }}
      onClick={() => navigate('/orders')}
      data-testid="home-active-orders"
    >
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Assignment color="primary" />
          <Typography variant="subtitle1" fontWeight="600">
            {t('common.orders', 'Orders')}
          </Typography>
        </Box>
        {ordersLoading ? (
          <Skeleton variant="text" width={80} height={32} />
        ) : (
          <Typography variant="h5" color="primary" fontWeight="bold">
            {ordersTotalNonCancelled}
          </Typography>
        )}
        {!ordersLoading && Object.keys(orderCountByStatus).length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.5 }}>
            {Object.entries(orderCountByStatus)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([status, n]) => (
                <Box
                  key={status}
                  sx={{
                    bgcolor: getOrderStatusBoxColor(status),
                    color: 'text.primary',
                    px: 1,
                    py: 0.5,
                    borderRadius: 1,
                    fontSize: '0.75rem',
                    fontWeight: 500,
                  }}
                >
                  {t(`common.orderStatus.${status}`, status)}: {n}
                </Box>
              ))}
          </Box>
        )}
      </CardContent>
    </Card>
  );

  return (
    <>
      <Container maxWidth="lg" sx={{ py: 1.5, width: '100%' }}>
        {/* Action items: each one renders only when the agent needs to act. */}
        <AgentContractBanner />
        {profile?.agent ? <AgentDesignatedBanner /> : null}
        {!isStripeRail && profile?.agent && !hasVerifiedPhone ? (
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
              {ordersLoading && orders.length === 0 ? (
                <Card variant="outlined" sx={{ borderRadius: swiftRadius.card }} data-testid="home-deliveries-loading">
                  <CardContent>
                    <Skeleton variant="text" width="40%" height={28} />
                    <Skeleton variant="text" width="20%" height={36} />
                  </CardContent>
                </Card>
              ) : (
                activeOrdersCard
              )}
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
                salePercent={schedule.salePercent}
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
