import CampaignOutlined from '@mui/icons-material/CampaignOutlined';
import { Alert, Button, Stack } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useBoostEligibility } from '../../../hooks/useBusinessBoosts';
import type { BoostEligibility } from '../../../utils/boostEligibility';

/** Shown instead of boost controls when the business cannot promote (or eligibility could not load). */
export function BoostUnavailable({
  eligibility,
  onBehalf = false,
  showHistory = false,
  showBack = true,
  onRetry,
  children,
}: {
  eligibility?: BoostEligibility | null;
  onBehalf?: boolean;
  showHistory?: boolean;
  showBack?: boolean;
  onRetry?: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const reasons = eligibility ? (eligibility.reasons?.length ? eligibility.reasons : eligibility.reason ? [eligibility.reason] : []) : [];
  const needsItems = reasons.includes('not_enough_items');

  return (
    <Alert
      severity="info"
      data-testid="boost-unavailable"
      sx={{ mb: 2, borderRadius: 3 }}
    >
      <Stack spacing={1} alignItems="flex-start">
        <strong>
          {eligibility
            ? t('business.boosts.eligibility.unavailableTitle', 'Boosts are not available yet')
            : t('business.boosts.home.title', 'Boost your business')}
        </strong>
        {!eligibility ? (
          <span>{t('business.boosts.eligibility.loadError', 'We couldn’t check whether you can promote your business. Please try again.')}</span>
        ) : null}
        {reasons.includes('payment_country_unsupported') ? (
          <span>{t('business.boosts.eligibility.countryUnsupported', 'Boosts are not available in your country yet. They are available in countries where online payments are supported.')}</span>
        ) : null}
        {eligibility && needsItems ? (
          <span>
            {t('business.boosts.eligibility.notEnoughItems', 'Add at least {{min}} items to promote your business. You currently have {{count}}.', {
              min: eligibility.minItemsRequired,
              count: eligibility.itemCount,
            })}
          </span>
        ) : null}
        {showHistory ? (
          <span>{t('business.boosts.eligibility.history', 'You can still view and manage your previous boosts.')}</span>
        ) : null}
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {!eligibility && onRetry ? (
            <Button variant="contained" data-testid="boost-unavailable-retry" onClick={onRetry}>
              {t('common.retry', 'Retry')}
            </Button>
          ) : null}
          {needsItems && !onBehalf && !reasons.includes('payment_country_unsupported') ? (
            <Button variant="contained" data-testid="boost-unavailable-items" onClick={() => navigate('/business/items')}>
              {t('business.boosts.eligibility.addItems', 'Go to my items')}
            </Button>
          ) : null}
          {children}
          {showBack ? (
            <Button data-testid="boost-unavailable-back" onClick={() => navigate(onBehalf ? '/admin/boosts' : '/dashboard')}>
              {onBehalf ? t('common.back', 'Back') : t('business.boosts.eligibility.backHome', 'Back to Home')}
            </Button>
          ) : null}
        </Stack>
      </Stack>
    </Alert>
  );
}

/** Store page shortcut; reuses the eligibility Home or another boost page already loaded. */
export function BoostStoreButton({ locationId }: { locationId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const eligibility = useBoostEligibility(null, 'refresh');
  if (!eligibility.data?.eligible) return null;
  return (
    <Button
      size="small"
      data-testid="location-boost"
      startIcon={<CampaignOutlined />}
      onClick={() => navigate('/business/boosts/new?location=' + locationId)}
    >
      {t('business.boosts.store.boost', 'Boost this store')}
    </Button>
  );
}
