import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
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
  onAddProducts?: () => void;
}

/**
 * Prominent Business Dashboard setup card:
 * - Non-Stripe (Mobile Money): 2 steps only — Sign your contract + Add your first products.
 * - Stripe-rail: Sign your contract + Set up Stripe payouts.
 * Automatically hides once all applicable steps are complete.
 */
export const BusinessOperationalSetupCard: React.FC<BusinessOperationalSetupCardProps> = ({
  status,
  onSignContract,
  onSetupStripePayouts,
  onAddProducts,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const state = resolveDashboardSetupState(status);

  if (!state.visible) return null;

  const contractPrimary = !state.contract.done;
  const secondStepDone = state.payouts.applicable
    ? state.payouts.done
    : state.products.done;
  const secondStepPrimary = state.contract.done && !secondStepDone;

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
          'Review and sign the Rendasua agreement so your store can go live.'
        );

  const contractCta = state.contract.inProgress
    ? t('business.dashboardSetup.contractCtaContinue', 'Finish signing')
    : t('business.dashboardSetup.contractCta', 'Sign contract');

  const isStripe = state.payouts.applicable && state.payouts.rail === 'stripe';

  const handleContract = () => {
    if (onSignContract) {
      onSignContract();
      return;
    }
    navigate('/business/onboarding');
  };

  const handleAddProducts = () => {
    if (onAddProducts) {
      onAddProducts();
      return;
    }
    navigate('/business/items/add');
  };

  return (
    <Card
      variant="outlined"
      data-testid="business-operational-setup-card"
      sx={{
        mb: 2.5,
        borderColor: 'primary.light',
        borderWidth: 1.5,
        borderRadius: 2.5,
        bgcolor: 'background.paper',
      }}
    >
      <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
        <Stack
          direction="row"
          alignItems="flex-start"
          justifyContent="space-between"
          spacing={1.5}
          sx={{ mb: 1.75 }}
        >
          <Box>
            <Typography variant="subtitle1" fontWeight={700} sx={{ lineHeight: 1.25 }}>
              {t('business.dashboardSetup.title', 'Finish setting up your business')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              {state.products.applicable
                ? t(
                    'business.dashboardSetup.subtitleTwoSteps',
                    'Just 2 steps to open your store.'
                  )
                : t(
                    'business.dashboardSetup.subtitle',
                    'Complete these steps to activate your store and receive payouts.'
                  )}
            </Typography>
          </Box>
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            data-testid="business-setup-progress-chip"
            label={t('business.dashboardSetup.progress', '{{done}} of {{total}} done', {
              done: state.doneCount,
              total: state.totalCount,
            })}
            sx={{ fontWeight: 600, flexShrink: 0 }}
          />
        </Stack>

        <Stack spacing={1.25}>
          {/* Step 1: Sign your contract */}
          <SetupStepRow
            testId="business-setup-step-contract"
            stepNumber={1}
            done={state.contract.done}
            primary={contractPrimary}
            hasError={state.contract.hasError}
            badgeLabel={
              state.contract.done
                ? t('business.dashboardSetup.done', 'Done')
                : t('business.dashboardSetup.required', 'Required')
            }
            badgeTone={state.contract.done ? 'success' : 'warning'}
            icon={<DescriptionOutlinedIcon fontSize="small" />}
            title={t('business.dashboardSetup.contractTitle', 'Sign your contract')}
            description={contractDescription}
            cta={
              !state.contract.done ? (
                <Button
                  size="small"
                  variant={contractPrimary ? 'contained' : 'outlined'}
                  onClick={handleContract}
                  data-testid="business-setup-contract-cta"
                  sx={{ textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}
                >
                  {contractCta}
                </Button>
              ) : null
            }
          />

          {/* Step 2 (Non-Stripe): Add your first products */}
          {state.products.applicable ? (
            <SetupStepRow
              testId="business-setup-step-products"
              stepNumber={2}
              done={state.products.done}
              primary={secondStepPrimary}
              hasError={false}
              badgeLabel={
                state.products.done
                  ? t('business.dashboardSetup.done', 'Done')
                  : t('business.dashboardSetup.next', 'Next')
              }
              badgeTone={state.products.done ? 'success' : 'neutral'}
              icon={<Inventory2OutlinedIcon fontSize="small" />}
              title={t('business.dashboardSetup.productsTitle', 'Add your first products')}
              description={t(
                'business.dashboardSetup.productsDesc',
                'Take a photo, check the name and price, then publish.'
              )}
              cta={
                !state.products.done ? (
                  <Button
                    size="small"
                    variant={secondStepPrimary ? 'contained' : 'outlined'}
                    onClick={handleAddProducts}
                    data-testid="business-setup-products-cta"
                    sx={{ textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}
                  >
                    {t('business.dashboardSetup.productsCta', 'Add products')}
                  </Button>
                ) : null
              }
            />
          ) : null}

          {/* Step 2 (Stripe-rail): Connect Stripe payouts (unchanged) */}
          {isStripe ? (
            <SetupStepRow
              testId="business-setup-step-payouts"
              stepNumber={2}
              done={state.payouts.done}
              primary={secondStepPrimary}
              hasError={false}
              badgeLabel={
                state.payouts.done
                  ? t('business.dashboardSetup.done', 'Done')
                  : t('business.dashboardSetup.required', 'Required')
              }
              badgeTone={state.payouts.done ? 'success' : 'warning'}
              icon={<AccountBalanceOutlinedIcon fontSize="small" />}
              title={t('business.dashboardSetup.payoutsTitle', 'Payout account')}
              description={
                state.payouts.inProgress
                  ? t(
                      'business.dashboardSetup.payoutsStripeInProgressDesc',
                      'Finish your Stripe verification details so we can send your earnings.'
                    )
                  : t(
                      'business.dashboardSetup.payoutsStripeDesc',
                      'Connect your payout account with Stripe so we can transfer your earnings.'
                    )
              }
              cta={
                !state.payouts.done ? (
                  <StripePayoutStepButton
                    primary={secondStepPrimary}
                    inProgress={state.payouts.inProgress}
                    onOverride={onSetupStripePayouts}
                  />
                ) : null
              }
            />
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
};

interface StripePayoutStepButtonProps {
  primary: boolean;
  inProgress: boolean;
  onOverride?: () => void;
}

const StripePayoutStepButton: React.FC<StripePayoutStepButtonProps> = ({
  primary,
  inProgress,
  onOverride,
}) => {
  const { t } = useTranslation();
  const { loading, startOnboarding } = useStripeConnect();

  const label = inProgress
    ? t('business.dashboardSetup.payoutsCtaContinue', 'Continue setup')
    : t('business.dashboardSetup.payoutsCta', 'Set up payouts');

  return (
    <Button
      size="small"
      variant={primary ? 'contained' : 'outlined'}
      disabled={loading}
      onClick={() => {
        if (onOverride) {
          onOverride();
          return;
        }
        void startOnboarding();
      }}
      data-testid="business-setup-payouts-cta"
      sx={{ textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}
    >
      {label}
    </Button>
  );
};

interface SetupStepRowProps {
  testId: string;
  stepNumber: number;
  done: boolean;
  primary: boolean;
  hasError: boolean;
  badgeLabel: string;
  badgeTone: 'success' | 'warning' | 'neutral';
  icon: React.ReactNode;
  title: string;
  description: string;
  cta: React.ReactNode;
}

const SetupStepRow: React.FC<SetupStepRowProps> = ({
  testId,
  stepNumber,
  done,
  primary,
  hasError,
  badgeLabel,
  badgeTone,
  icon,
  title,
  description,
  cta,
}) => {
  const badgeColor =
    badgeTone === 'success'
      ? 'success.main'
      : badgeTone === 'warning'
        ? 'warning.dark'
        : 'text.secondary';

  return (
    <Box
      data-testid={testId}
      sx={{
        p: 1.5,
        borderRadius: 2,
        border: 1,
        borderColor: done
          ? 'success.light'
          : hasError
            ? 'error.light'
            : primary
              ? 'primary.main'
              : 'divider',
        bgcolor: done ? 'action.hover' : 'background.default',
        opacity: done ? 0.88 : 1,
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.25}
        alignItems={{ xs: 'stretch', sm: 'center' }}
        justifyContent="space-between"
      >
        <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ minWidth: 0, flex: 1 }}>
          <Box
            sx={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              mt: 0.15,
              bgcolor: done
                ? 'success.main'
                : primary
                  ? 'primary.main'
                  : 'action.selected',
              color: done || primary ? 'common.white' : 'text.secondary',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {done ? <CheckCircleIcon sx={{ fontSize: 18 }} /> : stepNumber}
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
              <Stack direction="row" alignItems="center" spacing={0.75} sx={{ minWidth: 0 }}>
                <Box sx={{ color: done ? 'success.main' : 'text.secondary', display: 'flex' }}>
                  {icon}
                </Box>
                <Typography variant="body2" fontWeight={700} noWrap>
                  {title}
                </Typography>
              </Stack>
              <Typography
                variant="caption"
                fontWeight={600}
                sx={{ color: badgeColor, flexShrink: 0 }}
              >
                {badgeLabel}
              </Typography>
            </Stack>
            {!done ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.35 }}>
                {description}
              </Typography>
            ) : null}
          </Box>
        </Stack>
        {cta ? <Box sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }}>{cta}</Box> : null}
      </Stack>
    </Box>
  );
};
