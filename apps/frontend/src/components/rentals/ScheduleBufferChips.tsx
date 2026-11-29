import { Chip, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { BusinessRentalScheduleRow } from '../../hooks/useRentalApi';
import { BOOKING_CLOCK, formatZonedTime } from '../../utils/rentalStartWindow';
import { confirmationTimeZone } from '../../utils/rentals/confirmationFormat';
import { graceEndIso, pickupDeadlineOf, returnGraceHours, returnGraceState } from '../../utils/rentals/rentalBuffers';

const BEFORE_START = new Set(['reserved', 'confirmed']);
const IN_PROGRESS = new Set(['active', 'awaiting_return']);

/** Buffer caption and pickup / grace / overdue chip on a schedule day card (rentals_buffers_enabled). */
export function ScheduleBufferChips({ row }: { row: BusinessRentalScheduleRow }) {
  const { t, i18n } = useTranslation();
  const zone = confirmationTimeZone(row.rental_location_listing?.business_location?.address?.country, row.currency);
  const clock = (iso: string) => formatZonedTime(iso, BOOKING_CLOCK, i18n.language, zone);
  const graceEnd = graceEndIso(row);
  const deadline = pickupDeadlineOf(row);
  const state = IN_PROGRESS.has(row.status) && !row.renter_reported_returned_at ? returnGraceState(row, Date.now(), zone) : null;
  if (!graceEnd && !deadline) return null;
  return (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.5 }} data-testid="schedule-buffer">
      {graceEnd ? (
        <Typography variant="caption" color="text.secondary">
          {t('business.rentals.buffers.blockedUntil', 'Blocked until {{time}} ({{hours}}h buffer)', { time: clock(graceEnd), hours: returnGraceHours(row) })}
        </Typography>
      ) : null}
      {deadline && BEFORE_START.has(row.status) ? (
        <Chip size="small" color="info" label={t('business.rentals.buffers.pickupBy', 'Pickup by {{time}}', { time: clock(deadline) })} />
      ) : null}
      {state === 'grace' && graceEnd ? (
        <Chip size="small" color="warning" label={t('business.rentals.buffers.inGrace', 'In grace until {{time}}', { time: clock(graceEnd) })} />
      ) : null}
      {state === 'overdue' ? <Chip size="small" color="error" label={t('business.rentals.buffers.overdue', 'Overdue')} /> : null}
    </Stack>
  );
}
