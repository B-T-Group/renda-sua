/**
 * Maps backend request/booking statuses to a 6-phase user mental model.
 * Keep in sync with apps/frontend/src/utils/rentalPhase.ts
 */

export type RentalPhase =
  | 'requested'
  | 'offer_ready'
  | 'reserved'
  | 'ready_for_pickup'
  | 'in_progress'
  | 'done';

export type RentalPhaseRole = 'client' | 'business';

export type RentalHubGroup = 'action_needed' | 'upcoming' | 'active' | 'past';

export type BusinessActionQueue =
  | 'respond'
  | 'collect_pay'
  | 'start'
  | 'return'
  | 'all';

export interface RentalPhaseInput {
  requestStatus?: string | null;
  bookingStatus?: string | null;
  /** renter_reported_returned_at: the renter says the item is back, the business has not confirmed. */
  returnReportedAt?: string | null;
}

export interface RentalPhaseInfo {
  phase: RentalPhase;
  labelKey: string;
  nextStepKey: string | null;
  hubGroup: RentalHubGroup;
  /** Business action-queue bucket when this row needs ops attention. */
  businessQueue: BusinessActionQueue | null;
}

export const RETURN_AWAITING_CONFIRMATION_LABEL = 'rentals.phases.awaitingConfirmation';
const RETURN_AWAITING_CONFIRMATION_NEXT_STEP = 'rentals.returnReport.waitingTitle';

const PHASE_LABEL: Record<RentalPhase, string> = {
  requested: 'rentals.phases.requested',
  offer_ready: 'rentals.phases.offerReady',
  reserved: 'rentals.phases.reserved',
  ready_for_pickup: 'rentals.phases.readyForPickup',
  in_progress: 'rentals.phases.inProgress',
  done: 'rentals.phases.done',
};

function nextStepKeyFor(
  phase: RentalPhase,
  role: RentalPhaseRole,
  bookingStatus?: string | null
): string | null {
  if (phase === 'done') {
    if (bookingStatus === 'completed') return 'rentals.nextStep.completed';
    return null;
  }
  if (phase === 'requested') {
    return role === 'client'
      ? 'rentals.nextStep.requestedClient'
      : 'rentals.nextStep.requestedBusiness';
  }
  if (phase === 'offer_ready') {
    if (bookingStatus === 'proposed') {
      return role === 'client'
        ? 'rentals.nextStep.proposedClient'
        : 'rentals.nextStep.proposedBusiness';
    }
    return role === 'client'
      ? 'rentals.nextStep.offerReadyClient'
      : 'rentals.nextStep.offerReadyBusiness';
  }
  if (phase === 'reserved') {
    return role === 'client'
      ? 'rentals.nextStep.reservedClient'
      : 'rentals.nextStep.reservedBusiness';
  }
  if (phase === 'ready_for_pickup') {
    return role === 'client'
      ? 'rentals.nextStep.confirmedClient'
      : 'rentals.nextStep.confirmedBusiness';
  }
  if (phase === 'in_progress') {
    if (bookingStatus === 'awaiting_return') {
      return role === 'client'
        ? 'rentals.nextStep.awaitingReturnClient'
        : 'rentals.nextStep.awaitingReturnBusiness';
    }
    return role === 'client'
      ? 'rentals.nextStep.activeClient'
      : 'rentals.nextStep.activeBusiness';
  }
  return null;
}

/** Client My rentals: To do is only an offer to book. Reserved and pickup sit in Upcoming. */
export function clientHubGroup(phase: RentalPhase): RentalHubGroup {
  if (phase === 'done') return 'past';
  if (phase === 'offer_ready') return 'action_needed';
  if (phase === 'in_progress') return 'active';
  return 'upcoming';
}

/** Opens the first filter that has a rental, most urgent first. */
export function preferredClientHub(groups: RentalHubGroup[]): RentalHubGroup {
  if (groups.includes('action_needed')) return 'action_needed';
  if (groups.includes('active')) return 'active';
  if (groups.includes('upcoming')) return 'upcoming';
  if (groups.includes('past')) return 'past';
  return 'upcoming';
}

function hubGroupFor(phase: RentalPhase, role: RentalPhaseRole): RentalHubGroup {
  if (phase === 'done') return 'past';
  if (role === 'client') return clientHubGroup(phase);
  // business hub grouping for request lists
  if (
    phase === 'requested' ||
    phase === 'reserved' ||
    phase === 'ready_for_pickup' ||
    phase === 'in_progress'
  ) {
    return 'action_needed';
  }
  return 'upcoming';
}

function businessQueueFor(
  phase: RentalPhase,
  bookingStatus?: string | null
): BusinessActionQueue | null {
  if (phase === 'requested') return 'respond';
  if (phase === 'reserved') return 'collect_pay';
  if (phase === 'ready_for_pickup') return 'start';
  if (phase === 'in_progress') return 'return';
  if (bookingStatus === 'active' || bookingStatus === 'awaiting_return') {
    return 'return';
  }
  return null;
}

/**
 * Resolve user-facing phase from request and/or booking status.
 * Booking status wins when present (except cancelled/unavailable terminal request states).
 */
export function resolveRentalPhase(
  input: RentalPhaseInput,
  role: RentalPhaseRole = 'client'
): RentalPhaseInfo {
  const req = input.requestStatus ?? null;
  const book = input.bookingStatus ?? null;

  let phase: RentalPhase;

  if (
    book === 'cancelled' ||
    req === 'cancelled' ||
    req === 'unavailable' ||
    req === 'expired' ||
    book === 'completed'
  ) {
    phase = 'done';
  } else if (book === 'active' || book === 'awaiting_return') {
    phase = 'in_progress';
  } else if (book === 'confirmed') {
    phase = 'ready_for_pickup';
  } else if (book === 'reserved') {
    phase = 'reserved';
  } else if (
    book === 'proposed' ||
    req === 'available' ||
    (req === 'booked' && book === 'proposed')
  ) {
    phase = 'offer_ready';
  } else if (req === 'pending' || (!book && !req)) {
    phase = req === 'pending' || !book ? (req === 'pending' ? 'requested' : 'done') : 'done';
  } else if (req === 'booked' && !book) {
    phase = 'done';
  } else {
    phase = 'requested';
  }

  // Refine: pending request with no booking
  if (req === 'pending' && !book) {
    phase = 'requested';
  }
  if (req === 'available' && (!book || book === 'proposed')) {
    phase = 'offer_ready';
  }

  const awaitingConfirmation = phase === 'in_progress' && Boolean(input.returnReportedAt);

  return {
    phase,
    labelKey: awaitingConfirmation ? RETURN_AWAITING_CONFIRMATION_LABEL : PHASE_LABEL[phase],
    nextStepKey:
      awaitingConfirmation && role === 'client'
        ? RETURN_AWAITING_CONFIRMATION_NEXT_STEP
        : nextStepKeyFor(phase, role, book),
    hubGroup: hubGroupFor(phase, role),
    businessQueue: businessQueueFor(phase, book),
  };
}

/** Resolve phase from a booking status alone (booking detail screens). */
export function resolveBookingPhase(
  bookingStatus: string,
  role: RentalPhaseRole = 'client'
): RentalPhaseInfo {
  return resolveRentalPhase({ bookingStatus }, role);
}

/**
 * Label for the booking-detail stepper and status pill.
 * Active stays "In progress". Awaiting return uses the booking-status label
 * so those two steps are not both "In progress".
 * Lists and hubs keep resolveBookingPhase (both statuses remain in_progress).
 * Once the renter reports the return, both read "Awaiting confirmation" until the business confirms.
 */
export const REPORT_REVIEW_STEP = 'report_review';

export function bookingDetailStatusLabelKey(
  status: string,
  options?: { returnReportedAt?: string | null }
): string {
  if (status === REPORT_REVIEW_STEP) return 'rentalInspection.phase.reportReady';
  if (options?.returnReportedAt && (status === 'active' || status === 'awaiting_return')) {
    return RETURN_AWAITING_CONFIRMATION_LABEL;
  }
  if (status === 'awaiting_return') return 'rentals.bookingStatus.awaiting_return';
  return resolveBookingPhase(status).labelKey;
}

/**
 * Period and amount headings on the buyer booking detail, by stage.
 * Offer to pay: request wording. Booked: "Your dates" / "Total". Paid: "Paid".
 * Keep in sync with apps/frontend/src/utils/rentalPhase.ts
 */
export function bookingDetailFactLabels(
  status: string,
  paymentStatus?: string | null
): { periodKey: string; amountKey: string } {
  if (status === 'proposed') {
    return {
      periodKey: 'rentals.clientRequests.requestedPeriod',
      amountKey: 'rentals.clientRequests.quotedTotal',
    };
  }
  const paid = paymentStatus === 'paid' || paymentStatus === 'authorized';
  return {
    periodKey: 'rentals.bookingDetail.yourDates',
    amountKey: paid ? 'rentals.bookingDetail.paid' : 'rentals.bookingDetail.total',
  };
}

export function bookingDetailStepLabelKey(status: string, role: RentalPhaseRole = 'client'): string {
  if (status === REPORT_REVIEW_STEP && role === 'business') {
    return 'rentalInspection.phase.waitingRenter';
  }
  return bookingDetailStatusLabelKey(status);
}

const OPEN_BOOKING_STEPS = [
  'proposed',
  'confirmed',
  'active',
  'awaiting_return',
  'completed',
] as const;

/** The booking-detail stepper is the five steps from the status model. Reserved uses that list. */
export function bookingDetailTimeline(
  _status: string,
  options?: { includeReview?: boolean }
): string[] {
  const steps: string[] = [...OPEN_BOOKING_STEPS];
  if (!options?.includeReview) return steps;
  const at = steps.indexOf('confirmed');
  steps.splice(at + 1, 0, REPORT_REVIEW_STEP);
  return steps;
}

export function bookingDetailTimelineIndex(
  steps: readonly string[],
  status: string,
  options?: { reviewCurrent?: boolean }
): number {
  if (options?.reviewCurrent) {
    const review = steps.indexOf(REPORT_REVIEW_STEP);
    if (review >= 0) return review;
  }
  if (status === 'cancelled') return -1;
  const index = steps.indexOf(status);
  return index >= 0 ? index : 0;
}

/** @deprecated Prefer resolveBookingPhase / resolveRentalPhase nextStepKey */
export function rentalBookingNextStepKey(
  status: string,
  role: RentalPhaseRole
): string | null {
  return resolveBookingPhase(status, role).nextStepKey;
}

export function messagesDefaultExpanded(bookingStatus: string): boolean {
  return (
    bookingStatus === 'confirmed' ||
    bookingStatus === 'active' ||
    bookingStatus === 'awaiting_return' ||
    bookingStatus === 'reserved'
  );
}

export type ClientPrimaryAction =
  | 'book'
  | 'pay'
  | 'start'
  | 'wait'
  | 'rate'
  | 'none';

export type BusinessPrimaryAction =
  | 'respond'
  | 'wait_start'
  | 'confirm_return'
  | 'wait'
  | 'none';

export function clientPrimaryAction(
  phase: RentalPhase,
  bookingStatus?: string | null
): ClientPrimaryAction {
  if (phase === 'offer_ready') return bookingStatus === 'proposed' ? 'pay' : 'book';
  if (phase === 'reserved') return 'wait';
  if (phase === 'ready_for_pickup') return 'start';
  if (phase === 'done' && bookingStatus === 'completed') return 'rate';
  return 'none';
}

export function businessPrimaryAction(
  phase: RentalPhase
): BusinessPrimaryAction {
  if (phase === 'requested') return 'respond';
  if (phase === 'reserved' || phase === 'ready_for_pickup') return 'wait_start';
  if (phase === 'in_progress') return 'confirm_return';
  if (phase === 'offer_ready') return 'wait';
  return 'none';
}

export const BUSINESS_QUEUE_FILTERS: BusinessActionQueue[] = [
  'respond',
  'collect_pay',
  'start',
  'return',
  'all',
];

export function matchesBusinessQueue(
  info: RentalPhaseInfo,
  filter: BusinessActionQueue
): boolean {
  if (filter === 'all') return true;
  return info.businessQueue === filter;
}
