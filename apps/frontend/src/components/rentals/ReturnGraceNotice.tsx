import { AlarmOn, HourglassBottom, WarningAmber } from '@mui/icons-material';
import { Alert, Chip, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { BOOKING_CLOCK, formatZonedWhen } from '../../utils/rentalStartWindow';
import {
  type BufferBookingFields,
  graceEndIso,
  reportedReturnTiming,
  returnGraceHours,
  returnGraceState,
} from '../../utils/rentals/rentalBuffers';

interface Props {
  booking: BufferBookingFields & { status: string };
  timeZone: string;
}

const IN_PROGRESS = new Set(['active', 'awaiting_return']);

/** Return due → grace → overdue for a booking with a frozen return buffer (rentals_buffers_enabled). */
export function ReturnGraceNotice({ booking, timeZone }: Props) {
  const { t, i18n } = useTranslation();
  const state = returnGraceState(booking, Date.now(), timeZone);
  const graceEnd = graceEndIso(booking);
  if (!state || !IN_PROGRESS.has(booking.status) || booking.renter_reported_returned_at) return null;
  const when = (iso: string) => formatZonedWhen(iso, BOOKING_CLOCK, i18n.language, timeZone);
  const due = booking.return_due_at || booking.end_at || '';
  const end = graceEnd ? when(graceEnd) : when(due);
  if (state === 'due') {
    return (
      <Alert severity="info" icon={<AlarmOn />} sx={{ mb: 2 }} data-testid="return-grace-due">
        <Typography fontWeight={700}>{t('rentals.grace.returnBy', 'Return by {{due}}', { due: when(due) })}</Typography>
        {graceEnd ? (
          <Typography variant="body2">
            {t('rentals.grace.graceUntil', '+ {{hours}}h grace until {{graceEnd}}', { hours: returnGraceHours(booking), graceEnd: end })}
          </Typography>
        ) : null}
      </Alert>
    );
  }
  if (state === 'grace') {
    return (
      <Alert severity="warning" icon={<HourglassBottom />} sx={{ mb: 2 }} data-testid="return-grace-window">
        <Typography fontWeight={700}>{t('rentals.grace.windowUntil', 'Grace window until {{graceEnd}}', { graceEnd: end })}</Typography>
        <Typography variant="body2">{t('rentals.grace.noFeeNow', 'No late fee if returned now')}</Typography>
      </Alert>
    );
  }
  return (
    <Alert severity="error" icon={<WarningAmber />} sx={{ mb: 2 }} data-testid="return-grace-overdue">
      <Typography fontWeight={700}>{t('rentals.grace.overdueSince', 'Overdue since {{graceEnd}}', { graceEnd: end })}</Typography>
      <Typography variant="body2">{t('rentals.grace.lateFees', 'Hourly late fees apply until the return is confirmed.')}</Typography>
    </Alert>
  );
}

/** Business view: where the renter's own return report sits against due and the grace end. */
export function ReportedReturnTimingChip({ booking, timeZone }: Props) {
  const { t } = useTranslation();
  const timing = reportedReturnTiming(booking, timeZone);
  if (!timing) return null;
  if (timing.kind === 'onTime') {
    return <Chip size="small" color="success" label={t('rentals.grace.returnedOnTime', 'Returned on time')} data-testid="reported-return-timing" />;
  }
  if (timing.kind === 'inGrace') {
    return (
      <Chip size="small" color="success" variant="outlined" data-testid="reported-return-timing"
        label={t('rentals.grace.withinGrace', 'Within {{hours}}h grace · no late fee', { hours: timing.hours })} />
    );
  }
  return (
    <Chip size="small" color="warning" data-testid="reported-return-timing"
      label={t('rentals.grace.pastGrace', '{{hours}}h past grace · late fee applies', { hours: timing.hours })} />
  );
}
