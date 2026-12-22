import { PauseCircleOutline, StorefrontOutlined } from '@mui/icons-material';
import { Box, Button, Menu, MenuItem, Paper, Stack, Typography } from '@mui/material';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useBusinessAvailability,
  type PauseDuration,
} from '../../../hooks/useBusinessAvailability';
import { useLocationAvailability } from '../../../hooks/useLocationAvailability';
import {
  formatPauseEnd,
  ordersAvailabilityState,
} from '../../../utils/locationOrdersAvailability';

const PAUSES: PauseDuration[] = ['15m', '1h', 'until_tomorrow', 'indefinite'];

/**
 * Pause or resume orders from a location's page. The switch is business-wide,
 * so with more than one location the card says it applies to all of them.
 */
const LocationOrdersCard: React.FC<{ allLocations: boolean; locationId?: string }> = ({
  allLocations,
  locationId,
}) => {
  const { t, i18n } = useTranslation();
  const businessAvailability = useBusinessAvailability(!locationId);
  const locationAvailability = useLocationAvailability(locationId);
  const businessPaused =
    Boolean(locationId) &&
    locationAvailability.data?.business_accepting_orders === false;
  const availability = locationId
    ? {
        accepting: locationAvailability.data?.effective_accepting !== false,
        pausedUntil:
          locationAvailability.data?.paused_until ??
          locationAvailability.data?.business_paused_until ??
          null,
        loading: locationAvailability.loading,
        pause: locationAvailability.pause,
        resume: locationAvailability.resume,
      }
    : businessAvailability;
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const state = ordersAvailabilityState({
    accepting_orders: availability.accepting,
    paused_until: availability.pausedUntil,
  });
  const accepting = state.kind === 'accepting';
  const title = availability.loading
    ? t('business.locations.orders.loading', 'Checking orders…')
    : accepting
      ? t('business.locations.orders.accepting', 'Accepting orders')
      : state.kind === 'paused_until'
        ? t('business.locations.orders.pausedUntil', {
            defaultValue: 'Orders paused until {{time}}',
            time: formatPauseEnd(state.until, i18n.language),
          })
        : t('business.locations.orders.paused', 'Orders paused');

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }} data-testid="location-orders-availability">
      <Stack direction="row" spacing={1.5} alignItems="center">
        {accepting || availability.loading ? (
          <StorefrontOutlined color="success" />
        ) : (
          <PauseCircleOutline color="warning" />
        )}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" fontWeight={700} data-testid="location-orders-state">
            {title}
          </Typography>
          {allLocations && !locationId ? (
            <Typography variant="body2" color="text.secondary">
              {t('business.locations.orders.allLocations', 'Applies to all your locations.')}
            </Typography>
          ) : null}
        </Box>
        {availability.loading ? null : accepting ? (
          <Button
            variant="outlined"
            data-testid="location-pause"
            onClick={(event) => setAnchor(event.currentTarget)}
          >
            {t('orders.pause.store', 'Pause store')}
          </Button>
        ) : businessPaused ? null : (
          <Button
            variant="contained"
            data-testid="location-resume"
            onClick={() => void availability.resume()}
          >
            {t('business.locations.orders.resume', 'Resume')}
          </Button>
        )}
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
  if (duration === 'until_tomorrow') return t('business.locations.orders.durations.until_tomorrow', 'Until tomorrow');
  return t('business.locations.orders.durations.indefinite', 'Until I resume');
}

export default LocationOrdersCard;
