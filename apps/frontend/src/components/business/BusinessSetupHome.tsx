import {
  CheckCircleOutline,
  ErrorOutline,
  RadioButtonUnchecked,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import type { BusinessVerificationStatus } from '../../hooks/useBusinessVerification';
import { isCashOnlyVerificationStatus } from '../../utils/cashAtPickup';
import {
  isStorePreviewDone,
  markStorePreviewDone,
} from '../../utils/businessSetup';
import { isOrderAlertsTodoCompleted } from '../../utils/orderAlertsTodoStorage';
import {
  SetupAgreementIllustration,
  SetupCatalogIllustration,
} from '../illustrations/BusinessSetupIllustrations';
import { swiftRadius } from '../../theme/themeUtils';

export interface BusinessSetupHomeProps {
  status: BusinessVerificationStatus;
  mainInterest: 'sell_items' | 'rent_items' | 'both';
  businessId?: string;
  reachability?: {
    hasPush: boolean;
    whatsappReady: boolean;
    locationAlertPhoneSet: boolean | null;
  };
  /** Soft catalog progress when the MM rail omits steps.catalog. */
  hasAnyItem?: boolean;
  onRefresh?: () => Promise<void> | void;
}

type SetupStepId = 'agreement' | 'catalog' | 'previewStore' | 'reachability';

type SetupStep = {
  id: SetupStepId;
  label: string;
  description: string;
  done: boolean;
  current: boolean;
  error?: boolean;
  to?: string;
  cta?: string;
  pendingNote?: string;
};

export const BusinessSetupHome: React.FC<BusinessSetupHomeProps> = ({
  status,
  mainInterest,
  businessId,
  reachability,
  hasAnyItem = false,
  onRefresh,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [previewDone, setPreviewDone] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const catalog = status.steps.catalog;
  const agreementSigned = status.steps.agreement?.complete === true;
  const hasCatalogItem =
    hasAnyItem ||
    Boolean(
      catalog?.hasApprovedItem ||
        catalog?.hasPendingItem ||
        catalog?.hasApprovedRental ||
        catalog?.hasPendingRental
    );

  const handleRefresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!businessId) {
      setPreviewDone(false);
      return;
    }
    setPreviewDone(isStorePreviewDone(businessId));
  }, [businessId]);

  const steps = useMemo(
    () =>
      buildSetupSteps({
        status,
        businessId,
        reachability,
        previewDone,
        hasCatalogItem,
        t,
      }),
    [status, businessId, reachability, previewDone, hasCatalogItem, t]
  );

  const current = steps.find((s) => s.current && !s.done) ?? steps.find((s) => !s.done);
  const catalogPath =
    mainInterest === 'rent_items'
      ? '/business/rentals/catalog'
      : '/business/items';
  const addItemsPath =
    mainInterest === 'rent_items'
      ? '/business/onboarding/add-rental-item'
      : '/business/onboarding/first-sale-item';
  const addItemsLabel =
    mainInterest === 'rent_items'
      ? t('business.setup.ctaAddRental', 'Add rental')
      : t('business.setup.ctaAddProduct', 'Add items');
  const viewItemsLabel =
    mainInterest === 'rent_items'
      ? t('business.setup.ctaViewRentals', 'View rentals')
      : t('business.setup.ctaViewItems', 'View items');

  return (
    <Card
      sx={{
        mb: 3,
        borderRadius: swiftRadius.card,
        border: 1,
        borderColor: 'primary.light',
      }}
    >
      <CardContent>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          sx={{ mb: 2 }}
        >
          {current ? <StepIllustration stepId={current.id} /> : null}
          <Box sx={{ flex: 1 }}>
            <Typography variant="h5" gutterBottom>
              {t('business.setup.title', 'Set up your store')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t(
                'business.setup.subtitle',
                'Complete these steps to go live and accept orders. Operational tools like orders appear after setup.'
              )}
            </Typography>
          </Box>
        </Stack>

        {isCashOnlyVerificationStatus(status) ? (
          <Alert severity="info" sx={{ mb: 2 }} data-testid="setup-cash-only-banner">
            {t(
              'business.cashAtPickup.cashOnlyBannerTitle',
              'Cash at Pickup active · Mobile Money coming soon'
            )}
            {' — '}
            {t(
              'business.cashAtPickup.cashOnlySetupSub',
              'No payout setup required. Sign the agreement, add your products or menu, and share your store right away.'
            )}
          </Alert>
        ) : null}

        <Stack spacing={1.5}>
          {steps.map((step) => (
            <SetupStepRow
              key={step.id}
              step={step}
              onPreviewClick={() => {
                if (step.id !== 'previewStore' || !businessId) return;
                markStorePreviewDone(businessId);
                setPreviewDone(true);
              }}
            />
          ))}
        </Stack>

        {current?.pendingNote ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            {current.pendingNote}
          </Typography>
        ) : null}

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }}>
          {current?.to && current.cta ? (
            <Button
              variant="contained"
              color="primary"
              onClick={() => {
                if (current.id === 'previewStore' && businessId) {
                  markStorePreviewDone(businessId);
                  setPreviewDone(true);
                }
                navigate(current.to!);
              }}
            >
              {current.cta}
            </Button>
          ) : null}
          {agreementSigned ? (
            <Button
              variant="outlined"
              color="primary"
              onClick={() => navigate(addItemsPath)}
            >
              {addItemsLabel}
            </Button>
          ) : null}
          {agreementSigned ? (
            <Button
              variant="outlined"
              color="primary"
              onClick={() => navigate(catalogPath)}
            >
              {viewItemsLabel}
            </Button>
          ) : null}
          {onRefresh ? (
            <Button
              variant="outlined"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
            >
              {t('common.refresh', 'Refresh')}
            </Button>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
};

function StepIllustration({ stepId }: { stepId: SetupStepId }) {
  const { t } = useTranslation();
  const label = t('business.setup.illustrationLabel', 'Setup step');
  if (stepId === 'agreement') {
    return <SetupAgreementIllustration label={label} />;
  }
  return <SetupCatalogIllustration label={label} />;
}

function SetupStepRow({
  step,
  onPreviewClick,
}: {
  step: SetupStep;
  onPreviewClick: () => void;
}) {
  const errored = step.error === true && !step.done;
  const highlighted = step.current && !step.done;
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 2,
        p: 1.5,
        borderRadius: 1,
        bgcolor: errored
          ? 'action.hover'
          : highlighted
            ? 'action.hover'
            : 'transparent',
        border: 1,
        borderColor: errored
          ? 'error.main'
          : highlighted
            ? 'primary.light'
            : 'divider',
      }}
    >
      <Box sx={{ display: 'flex', gap: 1, flex: 1, minWidth: 0 }}>
        {step.done ? (
          <CheckCircleOutline color="success" fontSize="small" sx={{ mt: 0.25 }} />
        ) : errored ? (
          <ErrorOutline color="error" fontSize="small" sx={{ mt: 0.25 }} />
        ) : (
          <RadioButtonUnchecked
            color={highlighted ? 'primary' : 'disabled'}
            fontSize="small"
            sx={{ mt: 0.25 }}
          />
        )}
        <Box>
          <Typography
            variant="subtitle2"
            color={
              step.done ? 'text.secondary' : errored ? 'error.main' : 'text.primary'
            }
            sx={{ textDecoration: step.done ? 'line-through' : 'none' }}
          >
            {step.label}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {step.description}
          </Typography>
          {step.pendingNote ? (
            <Typography
              variant="body2"
              color={errored ? 'error.main' : 'text.secondary'}
              sx={{ mt: 0.5 }}
            >
              {step.pendingNote}
            </Typography>
          ) : null}
        </Box>
      </Box>
      {!step.done && step.to && step.cta ? (
        <Button
          component={RouterLink}
          to={step.to}
          size="small"
          variant={highlighted || errored ? 'contained' : 'outlined'}
          color={errored ? 'error' : 'primary'}
          onClick={onPreviewClick}
          sx={{ flexShrink: 0 }}
        >
          {step.cta}
        </Button>
      ) : null}
    </Box>
  );
}

type BuildParams = {
  status: BusinessVerificationStatus;
  businessId?: string;
  reachability?: BusinessSetupHomeProps['reachability'];
  previewDone: boolean;
  hasCatalogItem: boolean;
  t: (key: string, defaultValue: string) => string;
};

function buildAgreementStep(params: BuildParams): SetupStep {
  const { status, t } = params;
  return {
    id: 'agreement',
    label: t('business.setup.stepAgreement', 'Sign merchant agreement'),
    description: t(
      'business.setup.stepAgreementDesc',
      'Accept the partnership terms to sell on Rendasua.'
    ),
    done: status.steps.agreement?.complete === true,
    current: status.nextAction === 'sign_agreement',
    to: '/business/merchant-agreement',
    cta: status.contract?.boldSignEnabled
      ? t('business.contract.viewStatus', 'View signing status')
      : t('business.setup.ctaAgreement', 'Sign agreement'),
  };
}

function buildReachabilityStep(params: BuildParams): SetupStep | null {
  const reachability = params.reachability;
  if (!reachability) return null;
  const locationMissing = reachability.locationAlertPhoneSet === false;
  const done =
    isOrderAlertsTodoCompleted() ||
    (reachability.hasPush &&
      reachability.whatsappReady &&
      reachability.locationAlertPhoneSet !== false);
  let description = params.t(
    'business.setup.stepReachabilityDesc',
    'Keep at least one fast alert channel on so your kitchen notices new orders.'
  );
  if (!reachability.hasPush && !reachability.whatsappReady) {
    description = params.t(
      'business.setup.stepReachabilityMissingBoth',
      'Turn on push notifications or WhatsApp alerts so you do not miss new orders.'
    );
  } else if (!reachability.hasPush) {
    description = params.t(
      'business.setup.stepReachabilityMissingPush',
      'Allow browser notifications on this device for instant order alerts.'
    );
  } else if (!reachability.whatsappReady) {
    description = params.t(
      'business.setup.stepReachabilityMissingWhatsapp',
      'Turn on WhatsApp order updates so your team has a backup alert channel.'
    );
  } else if (locationMissing) {
    description = params.t(
      'business.setup.stepReachabilityMissingLocationPhone',
      'Add a kitchen or till phone on a location so WhatsApp reminders reach the right device.'
    );
  }
  return {
    id: 'reachability',
    label: params.t('business.setup.stepReachability', 'Stay reachable for new orders'),
    description,
    done,
    current: !done,
    to: locationMissing ? '/business/locations' : '/settings/notifications',
    cta: locationMissing
      ? params.t('business.setup.ctaReachabilityLocations', 'Update locations')
      : params.t('business.setup.ctaReachabilityNotifications', 'Open notification settings'),
  };
}

function buildSetupSteps(params: BuildParams): SetupStep[] {
  const steps: SetupStep[] = [buildAgreementStep(params)];
  const reachability = buildReachabilityStep(params);
  if (reachability) {
    steps.push(reachability);
  }
  // ID (MM) and Stripe Connect are optional post-go-live verified-badge tips,
  // not required setup steps.
  if (params.businessId && params.hasCatalogItem) {
    steps.push({
      id: 'previewStore',
      label: params.t('business.setup.stepPreview', 'Preview your store'),
      description: params.t(
        'business.setup.stepPreviewDesc',
        'See how customers will discover your products.'
      ),
      done: params.previewDone,
      current: false,
      to: `/store/${params.businessId}?preview=1`,
      cta: params.t('stores.previewCtaButton', 'Preview store'),
    });
  }
  return steps;
}
