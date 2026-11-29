type Translate = (key: string, fallback: string) => string;

interface StartError {
  code?: string;
  data?: { code?: string; pickup_deadline_at?: string | null } | null;
}

/** Start refusals added with the pickup window (409 from POST /rentals/bookings/:id/start); null for any other error. */
export function startErrorMessage(err: unknown, t: Translate): string | null {
  const e = err as StartError | null | undefined;
  const code = e?.code ?? e?.data?.code;
  if (code === 'RENTAL_UNIT_STILL_IN_USE') {
    return t('rentals.start.unitInUse', "The item hasn't been returned from an earlier rental yet. Ask the business when it will be ready.");
  }
  if (code === 'RENTAL_START_WINDOW' && e?.data?.pickup_deadline_at) {
    return t('rentals.start.pickupClosedBody', 'The pickup window for this rental has closed.');
  }
  return null;
}
