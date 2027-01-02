import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import {
  Alert,
  Box,
  Paper,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '../../../hooks/useApiClient';
import { invalidateAllLocationsCache } from '../../../utils/dashboardDataCache';

export const LocationNegotiationCard: React.FC<{
  locationId: string;
  isRestaurant: boolean;
  initialEnabled: boolean;
}> = ({ locationId, isRestaurant, initialEnabled }) => {
  const { t } = useTranslation();
  const apiClient = useApiClient();
  const [enabled, setEnabled] = useState(isRestaurant ? false : initialEnabled);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setEnabled(isRestaurant ? false : initialEnabled);
  }, [locationId, isRestaurant, initialEnabled]);
  const [error, setError] = useState<string | null>(null);

  const handleToggle = async (next: boolean) => {
    if (!apiClient || isRestaurant || saving) return;
    setEnabled(next);
    setSaving(true);
    setError(null);
    try {
      await apiClient.patch(`/business-items/locations/${locationId}`, {
        negotiation_enabled: next,
      });
      invalidateAllLocationsCache();
    } catch {
      setEnabled(!next);
      setError(t('priceNegotiation.locationSettings.saveFailed', 'Could not update offer setting.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper
      variant="outlined"
      data-testid="location-negotiation-card"
      sx={{ p: 2, borderRadius: 2.5 }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
        <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ flex: 1 }}>
          <LocalOfferOutlinedIcon color="primary" sx={{ mt: 0.25 }} />
          <Box>
            <Typography variant="subtitle2" fontWeight={700}>
              {t('priceNegotiation.locationSettings.allowOffersTitle', 'Allow offers on all items')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {isRestaurant
                ? t(
                    'priceNegotiation.locationSettings.restaurantExcluded',
                    'Restaurant items never accept offers.'
                  )
                : t(
                    'priceNegotiation.locationSettings.allowOffersSub',
                    'Sets the default for every non-restaurant item at this location. Items can override this individually.'
                  )}
            </Typography>
          </Box>
        </Stack>
        <Switch
          checked={isRestaurant ? false : enabled}
          disabled={isRestaurant || saving}
          onChange={(_, checked) => void handleToggle(checked)}
          inputProps={{ 'aria-label': t('priceNegotiation.locationSettings.allowOffersTitle', 'Allow offers on all items') }}
        />
      </Stack>
      {error ? (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {error}
        </Alert>
      ) : null}
    </Paper>
  );
};
