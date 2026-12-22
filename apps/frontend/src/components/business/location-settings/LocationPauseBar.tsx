import { PauseCircleOutline, StorefrontOutlined } from '@mui/icons-material';
import { Box, Button, Menu, MenuItem, Paper, Stack, Typography } from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocationAvailability } from '../../../hooks/useLocationAvailability';
import type { PauseDuration } from '../../../hooks/useBusinessAvailability';
import {
  formatPauseEnd,
  ordersAvailabilityState,
} from '../../../utils/locationOrdersAvailability';

const PAUSES: PauseDuration[] = ['15m', '1h', 'until_tomorrow', 'indefinite'];

export const LocationPauseBar: React.FC<{
  locationId: string;
  locationName: string;
  canManage?: boolean;
}> = ({ locationId, locationName, canManage = true }) => {
  const { t, i18n } = useTranslation();
  const availability = useLocationAvailability(locationId);
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const locationPaused = availability.data?.accepting_orders === false;
  const businessPaused = availability.data?.business_accepting_orders === false;
  const state = ordersAvailabilityState({
    accepting_orders: availability.data?.effective_accepting === false ? false : true,
    paused_until:
      availability.data?.paused_until ?? availability.data?.business_paused_until,
  });
  const accepting = !availability.loading && availability.data?.effective_accepting !== false;
  const title = availability.loading
    ? t('business.locations.orders.loading', 'Checking orders…')
    : businessPaused
      ? t('orders.pause.allStoresPaused', 'All stores are paused')
      : accepting
        ? t('business.locations.orders.accepting', 'Accepting orders')
        : state.kind === 'paused_until'
          ? t('business.locations.orders.pausedUntil', {
              defaultValue: 'Orders paused until {{time}}',
              time: formatPauseEnd(state.until, i18n.language),
            })
          : t('business.locations.orders.paused', 'Orders paused');

  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, mb: 2 }} data-testid="orders-location-pause">
      <Stack direction="row" spacing={1.5} alignItems="center">
        {accepting || availability.loading ? (
          <StorefrontOutlined color="success" />
        ) : (
          <PauseCircleOutline color="warning" />
        )}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" color="text.secondary" noWrap>
            {locationName}
          </Typography>
          <Typography variant="subtitle1" fontWeight={700} data-testid="orders-location-pause-state">
            {title}
          </Typography>
        </Box>
        {!canManage || availability.loading ? null : accepting ? (
          <Button
            variant="outlined"
            data-testid="orders-pause-store"
            disabled={availability.mutating}
            onClick={(event) => setAnchor(event.currentTarget)}
          >
            {t('orders.pause.store', 'Pause store')}
          </Button>
        ) : locationPaused && !businessPaused ? (
          <Button
            variant="contained"
            data-testid="orders-resume-store"
            disabled={availability.mutating}
            onClick={() => void availability.resume()}
          >
            {t('business.locations.orders.resume', 'Resume')}
          </Button>
        ) : null}
      </Stack>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {PAUSES.map((duration) => (
          <MenuItem
            key={duration}
            onClick={() => {
              setAnchor(null);
              void availability.pause(duration);
            }}
          >
            {pauseLabel(duration, t)}
          </MenuItem>
        ))}
      </Menu>
    </Paper>
  );
};

function pauseLabel(duration: PauseDuration, t: (key: string, fallback: string) => string) {
  if (duration === '15m') return t('business.locations.orders.durations.15m', '15 minutes');
  if (duration === '1h') return t('business.locations.orders.durations.1h', '1 hour');
  if (duration === 'until_tomorrow') {
    return t('business.locations.orders.durations.until_tomorrow', 'Until tomorrow');
  }
  return t('business.locations.orders.durations.indefinite', 'Until I resume');
}

export default LocationPauseBar;
