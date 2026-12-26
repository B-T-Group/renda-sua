import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import RestaurantOutlinedIcon from '@mui/icons-material/RestaurantOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import {
  Alert,
  Box,
  Divider,
  Paper,
  Radio,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicBusinessPricing } from '../../../hooks/usePublicBusinessPricing';

export interface RestaurantSetupStepProps {
  value: boolean | null;
  onChange: (isRestaurant: boolean) => void;
  countryCode?: string | null;
  countryName?: string | null;
  error?: string | null;
  hideTitle?: boolean;
}

export const RestaurantSetupStep: React.FC<RestaurantSetupStepProps> = ({
  value,
  onChange,
  countryCode,
  countryName,
  error = null,
  hideTitle = false,
}) => {
  const { t } = useTranslation();
  const { pricing, loading } = usePublicBusinessPricing(countryCode);

  const restaurantPct = pricing?.restaurantCommissionPercent ?? 5;
  const retailPct =
    pricing?.itemCommissionPercent ??
    (countryCode?.trim().toUpperCase() === 'CA' ? 12 : 7);

  const retailRateLabel = countryName
    ? t(
        'locationSetup.restaurant.retailCommissionInMarket',
        'Commission in {{market}}',
        { market: countryName }
      )
    : t('locationSetup.restaurant.retailCommission', 'Retail commission');

  const options: Array<{
    key: 'yes' | 'no';
    boolValue: boolean;
    icon: React.ReactNode;
    title: string;
    description: string;
    rateLabel: string;
    ratePct: number;
  }> = [
    {
      key: 'yes',
      boolValue: true,
      icon: <RestaurantOutlinedIcon fontSize="small" />,
      title: t(
        'locationSetup.restaurant.yesTitle',
        'Yes, we serve prepared meals / food'
      ),
      description: t(
        'locationSetup.restaurant.yesDescription',
        'Restaurants, cafés and places that prepare meals. Your location will appear in Food.'
      ),
      rateLabel: t(
        'locationSetup.restaurant.restaurantCommission',
        'Restaurant commission'
      ),
      ratePct: restaurantPct,
    },
    {
      key: 'no',
      boolValue: false,
      icon: <StorefrontOutlinedIcon fontSize="small" />,
      title: t(
        'locationSetup.restaurant.noTitle',
        'No, retail / products / other'
      ),
      description: t(
        'locationSetup.restaurant.noDescription',
        'Shops selling products, packaged groceries, rentals or other goods.'
      ),
      rateLabel: retailRateLabel,
      ratePct: retailPct,
    },
  ];

  return (
    <Stack spacing={2} data-testid="restaurant-setup-step">
      {!hideTitle && (
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {t(
              'locationSetup.restaurant.title',
              'Is this location a restaurant?'
            )}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t(
              'locationSetup.restaurant.subtitle',
              'Your answer determines your commission and where customers find you.'
            )}
          </Typography>
        </Box>
      )}

      {error ? <Alert severity="error">{error}</Alert> : null}

      <Stack
        spacing={1.5}
        role="radiogroup"
        aria-label={t(
          'locationSetup.restaurant.title',
          'Is this location a restaurant?'
        )}
      >
        {options.map((opt) => {
          const selected = value === opt.boolValue;
          return (
            <Paper
              key={opt.key}
              variant="outlined"
              data-testid={`restaurant-option-${opt.key}`}
              onClick={() => onChange(opt.boolValue)}
              sx={{
                p: 2,
                borderRadius: 2,
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? 'primary.main' : 'divider',
                bgcolor: selected ? 'rgba(25, 118, 210, 0.04)' : 'background.paper',
                cursor: 'pointer',
                transition: 'border-color 140ms ease, background-color 140ms ease',
              }}
            >
              <Stack direction="row" spacing={1.5} alignItems="flex-start">
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: 1.5,
                    bgcolor: selected ? 'primary.light' : 'action.hover',
                    color: selected ? 'primary.contrastText' : 'text.secondary',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    mt: 0.25,
                  }}
                >
                  {opt.icon}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {opt.title}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 0.25 }}
                  >
                    {opt.description}
                  </Typography>
                </Box>
                <Radio
                  checked={selected}
                  value={opt.key}
                  onChange={() => onChange(opt.boolValue)}
                  inputProps={
                    {
                      'aria-label': opt.title,
                      'data-testid': `restaurant-radio-${opt.key}`,
                    } as React.InputHTMLAttributes<HTMLInputElement>
                  }
                  sx={{ p: 0.5 }}
                />
              </Stack>

              <Divider sx={{ my: 1.5 }} />

              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
              >
                <Typography variant="body2" color="text.secondary">
                  {opt.rateLabel}
                </Typography>
                {loading && !pricing ? (
                  <Skeleton width={36} height={20} />
                ) : (
                  <Typography
                    variant="subtitle2"
                    sx={{ fontWeight: 700, color: 'primary.dark' }}
                  >
                    {opt.ratePct}%
                  </Typography>
                )}
              </Stack>
            </Paper>
          );
        })}
      </Stack>

      <Stack direction="row" spacing={1} alignItems="flex-start">
        <InfoOutlinedIcon
          fontSize="small"
          sx={{ color: 'text.secondary', mt: 0.15, flexShrink: 0 }}
        />
        <Typography variant="caption" color="text.secondary">
          {t(
            'locationSetup.restaurant.note',
            'Choose No if you only sell packaged food or groceries. You can change this later in Location settings.'
          )}
        </Typography>
      </Stack>
    </Stack>
  );
};

export default RestaurantSetupStep;
