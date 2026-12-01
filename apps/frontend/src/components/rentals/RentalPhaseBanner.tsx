import React from 'react';
import { Chip, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import {
  resolveBookingPhase,
  resolveRentalPhase,
  type RentalPhaseRole,
} from '../../utils/rentalPhase';

const PHASE_DEFAULTS: Record<string, string> = {
  'rentals.phases.requested': 'Requested',
  'rentals.phases.offerReady': 'Offer ready',
  'rentals.phases.reserved': 'Reserved — pay at pickup',
  'rentals.phases.readyForPickup': 'Ready for pickup',
  'rentals.phases.inProgress': 'In progress',
  'rentals.phases.done': 'Done',
};

const NEXT_STEP_DEFAULTS: Record<string, string> = {
  'rentals.nextStep.requestedClient':
    'Waiting for the business to respond to your request.',
  'rentals.nextStep.requestedBusiness':
    'Review this request and accept or decline.',
  'rentals.nextStep.offerReadyClient': 'Book this offer to reserve your rental.',
  'rentals.nextStep.offerReadyBusiness':
    'Waiting for the client to complete booking.',
  'rentals.nextStep.proposedClient': 'Complete payment to confirm this booking.',
  'rentals.nextStep.proposedBusiness': 'Waiting for the client to complete payment.',
  'rentals.nextStep.reservedClient':
    'On the pickup day, tap Start rental at the business. Pay then if it is still due.',
  'rentals.nextStep.reservedBusiness':
    'The renter starts this rental on the pickup day. Hand over the item after it starts.',
  'rentals.nextStep.confirmedClient':
    'On the pickup day, tap Start rental when you are with the business.',
  'rentals.nextStep.confirmedBusiness':
    'The renter starts this rental. Hand over the item after it starts.',
  'rentals.nextStep.activeClient':
    'Your rental is in progress. Return the item by the booked end time.',
  'rentals.nextStep.activeBusiness':
    'Rental in progress. Confirm return when the item is back.',
  'rentals.nextStep.awaitingReturnClient':
    'Please return the item. The business will confirm the return.',
  'rentals.nextStep.awaitingReturnBusiness':
    'Confirm return when the item is back to settle the booking.',
  'rentals.nextStep.completed': 'This rental is complete.',
  'rentalInspection.bannerReview':
    'Review the condition report, then accept it to start the rental.',
  'rentalInspection.bannerWaiting':
    'Waiting for the renter to accept the condition report. No PIN is needed.',
};

const REVIEW_CHIP = { bgcolor: '#0A4FB518', color: '#0A4FB5', borderColor: '#0A4FB544' };
const WAITING_CHIP = { bgcolor: '#B4530918', color: '#B45309', borderColor: '#B4530944' };

function inspectionChipTone(nextStepKey?: string): 'review' | 'waiting' | null {
  if (nextStepKey === 'rentalInspection.bannerWaiting') return 'waiting';
  if (nextStepKey === 'rentalInspection.bannerReview') return 'review';
  return null;
}

interface Props {
  bookingStatus?: string | null;
  requestStatus?: string | null;
  role: RentalPhaseRole;
  /** Detail screens pass the pill label so awaiting return is not the phase name. */
  chipLabel?: string;
  /** Replaces the status next-step when an inspected rental does not use a PIN. */
  nextStepKey?: string;
  /** Optional primary action rendered under the banner */
  action?: React.ReactNode;
  /** Hide the status chip when the page already shows the status elsewhere. */
  hideChip?: boolean;
}

export const RentalPhaseBanner: React.FC<Props> = ({
  bookingStatus,
  requestStatus,
  role,
  chipLabel,
  nextStepKey,
  action,
  hideChip,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const info =
    bookingStatus != null && bookingStatus !== ''
      ? resolveBookingPhase(bookingStatus, role)
      : resolveRentalPhase({ requestStatus, bookingStatus }, role);

  const stepKey = nextStepKey ?? info.nextStepKey;
  const tone = inspectionChipTone(nextStepKey);
  if (!stepKey && info.phase === 'done' && !bookingStatus) {
    return null;
  }

  return (
    <Stack
      spacing={1.5}
      sx={{
        p: 2,
        borderRadius: 2,
        border: 1,
        borderColor: alpha(theme.palette.info.main, 0.35),
        bgcolor: alpha(theme.palette.info.main, 0.08),
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
        {hideChip ? null : (
          <Chip
            size="small"
            label={chipLabel || t(info.labelKey, PHASE_DEFAULTS[info.labelKey] ?? info.phase)}
            color={tone ? undefined : 'info'}
            variant="outlined"
            sx={{ fontWeight: 700, ...(tone === 'waiting' ? WAITING_CHIP : {}), ...(tone === 'review' ? REVIEW_CHIP : {}) }}
          />
        )}
        <Typography variant="caption" color="info.main" fontWeight={700}>
          {t('rentals.nextStep.label', 'Next step')}
        </Typography>
      </Stack>
      {stepKey ? (
        <Typography variant="body2" color="text.primary">
          {t(stepKey, NEXT_STEP_DEFAULTS[stepKey] ?? '')}
        </Typography>
      ) : null}
      {action}
    </Stack>
  );
};

export default RentalPhaseBanner;
