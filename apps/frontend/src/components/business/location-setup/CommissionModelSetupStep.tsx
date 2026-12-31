import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import {
  Box,
  Button,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommissionModeChoices,
  useCommissionLocationPricing,
} from '../CommissionModeChoices';
import { formatCommissionRate } from '../../../utils/commissionExample';
import {
  type CommissionPricingMode,
  normalizeCommissionPricingMode,
} from '../../../utils/buyerPrice';

export interface CommissionModelSetupStepProps {
  value: CommissionPricingMode;
  onChange: (mode: CommissionPricingMode) => void;
  isRestaurant: boolean;
  countryCode?: string | null;
  countryName?: string | null;
  currencyCode?: string | null;
  onChangeRestaurant?: () => void;
  prefilledFromName?: string | null;
  hideTitle?: boolean;
}

export const CommissionModelSetupStep: React.FC<
  CommissionModelSetupStepProps
> = ({
  value,
  onChange,
  isRestaurant,
  countryCode,
  countryName,
  currencyCode,
  onChangeRestaurant,
  prefilledFromName = null,
  hideTitle = false,
}) => {
  const { t, i18n } = useTranslation();
  const pricing = useCommissionLocationPricing({
    country: countryCode,
    isRestaurant,
    currency: currencyCode,
  });
  const selectedMode = normalizeCommissionPricingMode(value);
  const pct =
    pricing.rate == null
      ? '—'
      : formatCommissionRate(pricing.rate, i18n?.language);

  const businessTypeLabel = isRestaurant
    ? t('locationSetup.commissionModel.typeRestaurant', 'Restaurant')
    : t('locationSetup.commissionModel.typeRetail', 'Retail / other');

  const pillSummary = countryName
    ? t(
        'locationSetup.commissionModel.rateSummaryWithMarket',
        '{{type}} · {{pct}}% commission · {{market}}',
        { type: businessTypeLabel, pct, market: countryName }
      )
    : t(
        'locationSetup.commissionModel.rateSummary',
        '{{type}} · {{pct}}% commission',
        { type: businessTypeLabel, pct }
      );

  return (
    <Stack spacing={2} data-testid="commission-model-setup-step">
      {!hideTitle && (
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {t(
              'locationSetup.commissionModel.title',
              'How should Rendasua’s commission work?'
            )}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t(
              'locationSetup.commissionModel.subtitle',
              'Choose how you set prices at this location.'
            )}
          </Typography>
        </Box>
      )}

      {prefilledFromName ? (
        <Paper
          variant="outlined"
          data-testid="commission-prefill-banner"
          sx={{
            px: 1.5,
            py: 1,
            borderRadius: 1.5,
            bgcolor: 'rgba(25, 118, 210, 0.06)',
            borderColor: 'rgba(25, 118, 210, 0.25)',
          }}
        >
          <Stack direction="row" spacing={1} alignItems="flex-start">
            <ContentCopyOutlinedIcon
              fontSize="small"
              color="primary"
              sx={{ mt: 0.2, flexShrink: 0 }}
            />
            <Box>
              <Typography
                variant="body2"
                sx={{ fontWeight: 600, color: 'primary.dark' }}
              >
                {t(
                  'locationSetup.prefillBanner',
                  'Prefilled from your primary location — change if needed'
                )}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {prefilledFromName}
              </Typography>
            </Box>
          </Stack>
        </Paper>
      ) : null}

      <Box
        data-testid="commission-rate-pill"
        sx={{
          px: 1.5,
          py: 1,
          borderRadius: 1.5,
          bgcolor: '#F6F4EE',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {pillSummary}
        </Typography>
        {onChangeRestaurant ? (
          <Button
            size="small"
            variant="text"
            onClick={onChangeRestaurant}
            data-testid="commission-change-restaurant-btn"
            sx={{ minWidth: 'auto', px: 1, fontWeight: 600 }}
          >
            {t('common.change', 'Change')}
          </Button>
        ) : null}
      </Box>

      <CommissionModeChoices
        value={selectedMode}
        onChange={onChange}
        country={countryCode}
        isRestaurant={isRestaurant}
        currency={pricing.currency}
        testIdPrefix="commission-setup"
        includedBadge={t('locationSetup.commissionModel.recommended', 'Recommended')}
      />

      <Typography variant="caption" color="text.secondary">
        {t(
          'locationSetup.commissionModel.footnote',
          'Example prices before taxes. Change this anytime in Location settings.'
        )}
      </Typography>
    </Stack>
  );
};

export default CommissionModelSetupStep;
