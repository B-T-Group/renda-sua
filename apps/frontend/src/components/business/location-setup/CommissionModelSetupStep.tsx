import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import {
  Box,
  Button,
  Chip,
  Paper,
  Radio,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicBusinessPricing } from '../../../hooks/usePublicBusinessPricing';
import {
  COMMISSION_PRICING_MODE_ADDED,
  COMMISSION_PRICING_MODE_INCLUDED,
  type CommissionPricingMode,
  normalizeCommissionPricingMode,
  priceBreakdownForMode,
} from '../../../utils/buyerPrice';
import { formatCatalogMoney } from '../../../utils/rentalRequestDisplay';
import { examplePriceForMarket } from './locationSetupPresets';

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
  const { pricing } = usePublicBusinessPricing(countryCode);
  const selectedMode = normalizeCommissionPricingMode(value);

  const pct = isRestaurant
    ? pricing?.restaurantCommissionPercent ?? 5
    : pricing?.itemCommissionPercent ??
      (countryCode?.trim().toUpperCase() === 'CA' ? 12 : 7);

  const { currency, samplePrice } = examplePriceForMarket(
    countryCode,
    currencyCode
  );
  const money = (amount: number) =>
    formatCatalogMoney(amount, currency, i18n?.language);

  const addedBreakdown = priceBreakdownForMode(
    samplePrice,
    pct,
    currency,
    COMMISSION_PRICING_MODE_ADDED
  ) ?? {
    mode: COMMISSION_PRICING_MODE_ADDED,
    listedPrice: samplePrice,
    buyerPrice: samplePrice,
    commissionAmount: 0,
    merchantNet: samplePrice,
  };

  const includedBreakdown = priceBreakdownForMode(
    samplePrice,
    pct,
    currency,
    COMMISSION_PRICING_MODE_INCLUDED
  ) ?? {
    mode: COMMISSION_PRICING_MODE_INCLUDED,
    listedPrice: samplePrice,
    buyerPrice: samplePrice,
    commissionAmount: 0,
    merchantNet: samplePrice,
  };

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

  const options: Array<{
    mode: CommissionPricingMode;
    title: string;
    badge?: string;
    subtitle: string;
    commissionLine: string;
    buyerPrice: string;
    merchantNet: string;
    highlightRow: 'buyer' | 'merchant';
  }> = [
    {
      mode: COMMISSION_PRICING_MODE_ADDED,
      title: t(
        'business.locations.commissionMode.addedTitle',
        'Added to buyer price'
      ),
      subtitle: t(
        'locationSetup.commissionModel.addedSubtitle',
        'We add our commission on top of your price.'
      ),
      commissionLine: `+ ${money(addedBreakdown.commissionAmount)}`,
      buyerPrice: money(addedBreakdown.buyerPrice),
      merchantNet: money(addedBreakdown.merchantNet),
      highlightRow: 'buyer',
    },
    {
      mode: COMMISSION_PRICING_MODE_INCLUDED,
      title: t(
        'business.locations.commissionMode.includedTitle',
        'Included in your price'
      ),
      badge: t('locationSetup.commissionModel.recommended', 'Recommended'),
      subtitle: t(
        'locationSetup.commissionModel.includedSubtitle',
        'Buyers pay your price. We deduct our commission from it.'
      ),
      commissionLine: `− ${money(includedBreakdown.commissionAmount)}`,
      buyerPrice: money(includedBreakdown.buyerPrice),
      merchantNet: money(includedBreakdown.merchantNet),
      highlightRow: 'merchant',
    },
  ];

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

      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {t(
          'locationSetup.commissionModel.exampleHeader',
          'Example: you enter a price of {{amount}}',
          { amount: money(samplePrice) }
        )}
      </Typography>

      <Stack
        spacing={1.5}
        role="radiogroup"
        aria-label={t(
          'locationSetup.commissionModel.title',
          'How should Rendasua’s commission work?'
        )}
      >
        {options.map((opt) => {
          const selected = selectedMode === opt.mode;
          return (
            <Paper
              key={opt.mode}
              variant="outlined"
              data-testid={`commission-setup-option-${opt.mode}`}
              onClick={() => onChange(opt.mode)}
              sx={{
                p: 2,
                borderRadius: 2,
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? 'primary.main' : 'divider',
                bgcolor: selected
                  ? 'rgba(25, 118, 210, 0.04)'
                  : 'background.paper',
                cursor: 'pointer',
              }}
            >
              <Stack
                direction="row"
                alignItems="center"
                spacing={1}
                sx={{ mb: 0.5 }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  {opt.title}
                </Typography>
                {opt.badge ? (
                  <Chip
                    size="small"
                    color="primary"
                    variant="outlined"
                    label={opt.badge}
                    sx={{ height: 22, fontWeight: 600 }}
                  />
                ) : null}
                <Box sx={{ flex: 1 }} />
                <Radio
                  checked={selected}
                  value={opt.mode}
                  onChange={() => onChange(opt.mode)}
                  inputProps={
                    {
                      'aria-label': opt.title,
                      'data-testid': `commission-setup-radio-${opt.mode}`,
                    } as React.InputHTMLAttributes<HTMLInputElement>
                  }
                  sx={{ p: 0.5 }}
                />
              </Stack>

              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mb: 1.5 }}
              >
                {opt.subtitle}
              </Typography>

              <Box
                sx={{
                  p: 1.5,
                  borderRadius: 1.5,
                  bgcolor: 'action.hover',
                }}
              >
                <Stack spacing={0.5}>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      {t(
                        'locationSetup.commissionModel.commissionRow',
                        'Rendasua commission ({{pct}}%)',
                        { pct }
                      )}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {opt.commissionLine}
                    </Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: opt.highlightRow === 'buyer' ? 700 : 400,
                        color:
                          opt.highlightRow === 'buyer'
                            ? 'text.primary'
                            : 'text.secondary',
                      }}
                    >
                      {t(
                        'locationSetup.commissionModel.buyerSeesRow',
                        'Price buyers see'
                      )}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: opt.highlightRow === 'buyer' ? 700 : 600,
                        color:
                          opt.highlightRow === 'buyer'
                            ? 'primary.dark'
                            : 'text.primary',
                      }}
                    >
                      {opt.buyerPrice}
                    </Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: opt.highlightRow === 'merchant' ? 700 : 400,
                        color:
                          opt.highlightRow === 'merchant'
                            ? 'text.primary'
                            : 'text.secondary',
                      }}
                    >
                      {t(
                        'business.locations.commissionMode.youReceiveLabel',
                        'You receive'
                      )}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: opt.highlightRow === 'merchant' ? 700 : 600,
                        color:
                          opt.highlightRow === 'merchant'
                            ? 'primary.dark'
                            : 'text.primary',
                      }}
                    >
                      {opt.merchantNet}
                    </Typography>
                  </Stack>
                </Stack>
              </Box>
            </Paper>
          );
        })}
      </Stack>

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
