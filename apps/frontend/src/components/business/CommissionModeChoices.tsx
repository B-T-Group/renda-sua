import type React from 'react';
import { Box, Chip, Paper, Radio, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { usePublicBusinessPricing } from '../../hooks/usePublicBusinessPricing';
import type { CommissionPricingMode } from '../../utils/buyerPrice';
import {
  commissionCountryCode,
  commissionExampleCurrency,
  commissionExampleRate,
  commissionExampleText,
} from '../../utils/commissionExample';

export interface CommissionLocationProps {
  country?: string | null;
  isRestaurant?: boolean | null;
  currency?: string | null;
}

export function useCommissionLocationPricing({
  country,
  isRestaurant,
  currency,
}: CommissionLocationProps) {
  const code = commissionCountryCode(country);
  const { pricing, loading } = usePublicBusinessPricing(code);
  const mismatch =
    pricing?.countryCode && code
      ? commissionCountryCode(pricing.countryCode) !== code
      : false;
  return {
    rate:
      loading || mismatch ? null : commissionExampleRate(pricing, isRestaurant),
    currency: commissionExampleCurrency(code, currency),
  };
}

interface Props extends CommissionLocationProps {
  value: CommissionPricingMode;
  onChange: (mode: CommissionPricingMode) => void;
  disabled?: boolean;
  testIdPrefix: 'commission-setup' | 'commission-mode';
}

export function CommissionModeChoices({
  value,
  onChange,
  disabled = false,
  testIdPrefix,
  ...location
}: Props) {
  const { t, i18n } = useTranslation();
  const fr = Boolean(i18n?.language?.toLowerCase().startsWith('fr'));
  const pricing = useCommissionLocationPricing(location);
  const recommended = t(
    'business.locations.commissionMode.recommended',
    'Recommended'
  );
  const recommendedReason = t(
    'business.locations.commissionMode.includedRecommendedReason',
    'Simple prices for your customers'
  );
  const options: Array<{ mode: CommissionPricingMode; label: string }> = [
    {
      mode: 'added_to_price',
      label: fr ? 'Prix net + commission' : 'Net price + commission',
    },
    {
      mode: 'included_in_price',
      label: fr ? 'Commission incluse' : 'Commission included',
    },
  ];

  return (
    <Stack
      spacing={1.5}
      role="radiogroup"
      aria-label={t(
        'business.locations.commissionMode.title',
        'Commission pricing model'
      )}
    >
      {options.map(({ mode, label }) => {
        const selected = value === mode;
        const example = commissionExampleText(
          mode,
          pricing.rate,
          pricing.currency,
          i18n?.language
        );
        return (
          <Paper
            key={mode}
            variant="outlined"
            data-testid={`${testIdPrefix}-option-${mode}`}
            onClick={() => {
              if (!disabled) onChange(mode);
            }}
            sx={{
              p: 2,
              borderRadius: 2,
              borderWidth: selected ? 2 : 1,
              borderColor: selected ? 'primary.main' : 'divider',
              cursor: disabled ? 'default' : 'pointer',
              opacity: disabled && !selected ? 0.65 : 1,
            }}
          >
            <Stack direction="row" alignItems="center" spacing={1}>
              <Radio
                checked={selected}
                disabled={disabled}
                value={mode}
                onChange={() => {
                  if (!disabled) onChange(mode);
                }}
                inputProps={
                  {
                    'aria-label':
                      mode === 'included_in_price'
                        ? label + ', ' + recommended
                        : label,
                    'data-testid': `${testIdPrefix}-radio-${mode}`,
                  } as React.InputHTMLAttributes<HTMLInputElement>
                }
                sx={{ p: 0.5 }}
              />
              <Box
                sx={{
                  flex: 1,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  {label}
                </Typography>
                {mode === 'included_in_price' ? (
                  <Chip
                    size="small"
                    color="primary"
                    variant="outlined"
                    label={recommended}
                    data-testid={testIdPrefix + '-recommended-badge'}
                  />
                ) : null}
              </Box>
            </Stack>
            {mode === 'included_in_price' ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {recommendedReason}
              </Typography>
            ) : null}
            {example ? (
              <Box>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 1 }}
                  data-testid={`commission-example-${mode}`}
                >
                  {example}
                </Typography>
              </Box>
            ) : null}
          </Paper>
        );
      })}
    </Stack>
  );
}
