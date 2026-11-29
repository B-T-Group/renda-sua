import { HourglassBottom, Schedule } from '@mui/icons-material';
import { Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { ListingBuffers } from '../../utils/rentals/rentalBuffers';

/** Pickup window and return grace for a listing; renders nothing while rentals_buffers_enabled is off. */
export function ListingBufferPolicy({ buffers }: { buffers: ListingBuffers | null }) {
  const { t } = useTranslation();
  if (!buffers) return null;
  const grace = buffers.returnBufferHours;
  return (
    <Stack spacing={0.5} data-testid="listing-buffer-policy">
      <Stack direction="row" spacing={1} alignItems="center">
        <Schedule fontSize="small" color="primary" />
        <Typography variant="body2">
          {t('rentals.buffers.pickupWithin', 'Pick up within {{hours}}h of start time', { hours: buffers.pickupWindowHours })}
        </Typography>
      </Stack>
      {grace > 0 ? (
        <Stack direction="row" spacing={1} alignItems="center">
          <HourglassBottom fontSize="small" color="primary" />
          <Typography variant="body2">
            {t('rentals.buffers.returnGrace', '{{hours}}h penalty-free return grace', { hours: grace })}
          </Typography>
        </Stack>
      ) : null}
      {grace > 0 ? (
        <Typography variant="caption" color="text.secondary">
          {t('rentals.buffers.betweenRentals', 'Times next to another booking include a {{hours}}h return buffer between rentals.', { hours: grace })}
        </Typography>
      ) : null}
    </Stack>
  );
}
