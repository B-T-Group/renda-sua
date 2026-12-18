import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import PhoneAndroidOutlinedIcon from '@mui/icons-material/PhoneAndroidOutlined';
import { Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { BusinessVerificationStatus } from '../../../hooks/useBusinessVerification';
import { useStripeConnect } from '../../../hooks/useStripeConnect';
import { resolveDashboardSetupState } from '../../../utils/businessDashboardSetup';

export interface BusinessOperationalSetupCardProps {
  status: BusinessVerificationStatus | null | undefined;
  /** Optional overrides (useful in tests or custom hosts). */
  onSignContract?: () => void;
  onSetupStripePayouts?: () => void;
  onSetupMobileMoneyPayouts?: () => void;
}

/**
 * Prominent Business Dashboard card for the two essential operational setup steps:
 * signing the merchant contract and setting up payouts (Stripe Connect or Mobile Money).
 * Automatically hides once all applicable steps are complete.
 */
export const BusinessOperationalSetupCard: React.FC<BusinessOperationalSetupCardProps> = ({
  status,
  onSignContract,
  onSetupStripePayouts,
  onSetupMobileMoneyPayouts,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const state = resolveDashboardSetupState(status);

  if (!state.visible) return null;

  const contractPrimary = !state.contract.done;
  const payoutsPrimary = state.contract.done && !state.payouts.done;

  const contractDescription = state.contract.hasError
    ? t(
        'business.dashboardSetup.contractErrorDesc',
        'Your previous contract could not be completed. Review and sign again to activate your store.'
      )
    : state.contract.inProgress
      ? t(
          'business.dashboardSetup.contractInProgressDesc',
          'Your contract has been sent. Open and finish signing to activate your store.'
        )
      : t(
          'business.dashboardSetup.contractDesc',
          'Review and sign the Rendasua agreement so your store can accept orders.'
        );

  const contractCta = state.contract.inProgress
    ? t('business.dashboardSetup.contractCtaContinue', 'Finish signing')
    : t('business.dashboardSetup.contractCta', 'Sign contract');

  const isStripe = state.payouts.rail === 'stripe';
  const payoutTitle = isStripe
    ? t('business.dashboardSetup.payoutsTitle', 'Payout account')
    : t('business.dashboardSetup.payoutsMmTitle', 'Mobile Money payouts');

  const payoutDescription = isStripe
    ? state.payouts.inProgress
      ? t(
          'business.dashboardSetup.payoutsStripeInProgressDesc',
          'Finish your Stripe verification details so we can send your earnings.'
        )
      : t(
          'business.dashboardSetup.payoutsStripeDesc',
          'Connect your payout account with Stripe so we can transfer your earnings.'
        )
    : t(
        'business.dashboardSetup.payoutsMmDesc',
        'Confirm your Mobile Money number so we can send your earnings.'
      );

  const payoutCta = isStripe
    ? state.payouts.inProgress
      ? t('business.dashboardSetup.payoutsCtaFinish', 'Finish payout setup')
      : t('business.dashboardSetup.payoutsCta', 'Set up payouts')
    : t('business.dashboardSetup.payoutsMmCta', 'Verify payout number');

  const handleSignContract = () => {
    if (onSignContract) {
      onSignContract();
      return;
    }
    navigate('/business/merchant-agreement');
  };

  const handleMobileMoneyPayouts = () => {
    if (onSetupMobileMoneyPayouts) {
      onSetupMobileMoneyPayouts();
      return;
    }
    navigate('/business/locations');
  };

  return (
    <Card
      variant="outlined"
      data-testid="dashboard-operational-setup-card"
      sx={{
        mb: 2,
        borderRadius: 3,
        borderWidth: 1.5,
        borderColor: 'primary.main',
        bgcolor: 'background.paper',
      }}
    >
      <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
        <Stack
          direction="row"
          alignItems="flex-start"
          justifyContent="space-between"
          spacing={1.5}
          sx={{ mb: 2 }}
        >
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="h6" fontWeight={700} color="text.primary">
              {t('business.dashboardSetup.title', 'Finish setting up your business')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              {state.totalCount === 2
                ? t(
                    'business.dashboardSetup.subtitle',
                    'Complete these 2 steps to accept orders and get paid.'
                  )
                : t(
                    'business.dashboardSetup.subtitleSingle',
                    'Complete this step to activate your store.'
                  )}
            </Typography>
          </Box>
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            data-testid="dashboard-setup-progress-badge"
            label={t('business.dashboardSetup.progress', '{{done}} of {{total}} done', {
              done: state.doneCount,
              total: state.totalCount,
            })}
            sx={{ fontWeight: 700, flexShrink: 0 }}
          />
        </Stack>

        <Stack spacing={1.25}>
          <SetupStepRow
            testId="dashboard-setup-step-contract"
            title={t('business.dashboardSetup.contractTitle', 'Merchant contract')}
            description={contractDescription}
            done={state.contract.done}
            statusLabel={
              state.contract.done
                ? t('business.dashboardSetup.statusDone', 'Completed')
                : state.contract.hasError
                  ? t('business.dashboardSetup.statusActionNeeded', 'Action needed')
                  : state.contract.inProgress
                    ? t('business.dashboardSetup.statusInProgress', 'In progress')
                    : t('business.dashboardSetup.statusRequired', 'Required')
            }
            primary={contractPrimary}
            isError={state.contract.hasError}
            icon={<DescriptionOutlinedIcon fontSize="small" />}
            action={
              <Button
                data-testid="dashboard-setup-cta-contract"
                variant={contractPrimary ? 'contained' : 'outlined'}
                color={state.contract.hasError ? 'error' : 'primary'}
                disableElevation
                onClick={handleSignContract}
                sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }}
              >
                {contractCta}
              </Button>
            }
          />

          {state.payouts.applicable ? (
            <SetupStepRow
              testId="dashboard-setup-step-payouts"
              title={payoutTitle}
              description={payoutDescription}
              done={state.payouts.done}
              statusLabel={
                state.payouts.done
                  ? t('business.dashboardSetup.statusDone', 'Completed')
                  : state.payouts.inProgress
                    ? t('business.dashboardSetup.statusInProgress', 'In progress')
                    : t('business.dashboardSetup.statusRequired', 'Required')
              }
              primary={payoutsPrimary}
              icon={
                isStripe ? (
                  <AccountBalanceOutlinedIcon fontSize="small" />
                ) : (
                  <PhoneAndroidOutlinedIcon fontSize="small" />
                )
              }
              action={
                isStripe ? (
                  <StripePayoutCtaButton
                    label={payoutCta}
                    primary={payoutsPrimary}
                    onOverride={onSetupStripePayouts}
                  />
                ) : (
                  <Button
                    data-testid="dashboard-setup-cta-payouts"
                    variant={payoutsPrimary ? 'contained' : 'outlined'}
                    color="primary"
                    disableElevation
                    onClick={handleMobileMoneyPayouts}
                    sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }}
                  >
                    {payoutCta}
                  </Button>
                )
              }
            />
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
};

/** Only mounts useStripeConnect(false) when an incomplete Stripe payout CTA is actually rendered. */
const StripePayoutCtaButton: React.FC<{
  label: string;
  primary: boolean;
  onOverride?: () => void;
}> = ({ label, primary, onOverride }) => {
  const { startOnboarding, loading } = useStripeConnect(false);
  return (
    <Button
      data-testid="dashboard-setup-cta-payouts"
      variant={primary ? 'contained' : 'outlined'}
      color="primary"
      disableElevation
      disabled={loading}
      onClick={() => {
        if (onOverride) {
          onOverride();
          return;
        }
        void startOnboarding();
      }}
      sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }}
    >
      {label}
    </Button>
  );
};

interface SetupStepRowProps {
  testId: string;
  title: string;
  description: string;
  done: boolean;
  statusLabel: string;
  primary: boolean;
  isError?: boolean;
  icon: React.ReactNode;
  action: React.ReactNode;
}

const SetupStepRow: React.FC<SetupStepRowProps> = ({
  testId,
  title,
  description,
  done,
  statusLabel,
  primary,
  isError = false,
  icon,
  action,
}) => {
  if (done) {
    return (
      <Stack
        direction="row"
        alignItems="center"
        spacing={1.25}
        data-testid={testId}
        sx={{
          px: 1.5,
          py: 1.25,
          borderRadius: 2,
          border: 1,
          borderColor: 'success.main',
          bgcolor: 'rgba(22, 163, 74, 0.06)',
        }}
      >
        <CheckCircleIcon color="success" fontSize="small" />
        <Typography
          variant="subtitle2"
          color="text.secondary"
          sx={{ flex: 1, textDecoration: 'line-through', fontWeight: 600 }}
        >
          {title}
        </Typography>
        <Typography variant="caption" color="success.main" fontWeight={700}>
          {statusLabel}
        </Typography>
      </Stack>
    );
  }

  return (
    <Box
      data-testid={testId}
      sx={{
        p: 1.75,
        borderRadius: 2,
        border: 1,
        borderColor: isError
          ? 'error.main'
          : primary
            ? 'primary.main'
            : 'divider',
        bgcolor: 'rgba(10, 79, 181, 0.04)',
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        alignItems={{ xs: 'stretch', sm: 'center' }}
        justifyContent="space-between"
        spacing={1.5}
      >
        <Stack direction="row" alignItems="flex-start" spacing={1.5} sx={{ flex: 1, minWidth: 0 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              bgcolor: isError ? 'error.main' : 'primary.main',
              color: 'primary.contrastText',
              mt: 0.25,
            }}
          >
            {icon}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
              <Typography variant="subtitle2" fontWeight={700} color="text.primary">
                {title}
              </Typography>
              <Typography
                variant="caption"
                fontWeight={700}
                color={isError ? 'error.main' : 'warning.dark'}
              >
                {statusLabel}
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              {description}
            </Typography>
          </Box>
        </Stack>

        {action}
      </Stack>
    </Box>
  );
};

export default BusinessOperationalSetupCard;
