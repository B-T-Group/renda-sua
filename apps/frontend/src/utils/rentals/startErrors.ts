type Translate = (key: string, fallback: string) => string;

interface StartErrorBody {
  code?: string;
  pickup_deadline_at?: string | null;
}

/** Start refusals added with the pickup window (409 from POST /rentals/bookings/:id/start); null for any other error. */
export function startErrorMessage(err: unknown, t: Translate): string | null {
  const body = (err as { response?: { data?: StartErrorBody } })?.response?.data;
  if (body?.code === 'RENTAL_UNIT_STILL_IN_USE') {
    return t('rentals.start.unitInUse', "The item hasn't been returned from an earlier rental yet. Ask the business when it will be ready.");
  }
  if (body?.code === 'RENTAL_START_WINDOW' && body.pickup_deadline_at) {
    return t('rentals.start.pickupClosedBody', 'The pickup window for this rental has closed.');
  }
  return null;
}
