/** Expected card hold at authorization: rental due plus deposit. */
export function expectedCardHold(booking: {
  total_amount?: number | string | null;
  security_deposit_amount?: number | string | null;
  reservation_fee_amount?: number | string | null;
  reservation_fee_status?: string | null;
  card_pay_at_pickup?: boolean | null;
  status?: string | null;
}): number {
  const total = Math.max(0, Number(booking.total_amount) || 0);
  const deposit = Math.max(0, Number(booking.security_deposit_amount) || 0);
  const pickup = booking.card_pay_at_pickup === true && booking.status === 'reserved';
  const feePaid =
    pickup && booking.reservation_fee_status === 'paid'
      ? Math.max(0, Number(booking.reservation_fee_amount) || 0)
      : 0;
  return Number((total - feePaid + deposit).toFixed(2));
}

export function cardHoldMatches(expected: number, actual: number): boolean {
  if (!(expected > 0) || !(actual > 0)) return true;
  return Math.abs(expected - actual) < 0.01;
}

export function cardCurrencyMatches(bookingCurrency?: string | null, txCurrency?: string | null): boolean {
  if (!bookingCurrency || !txCurrency) return true;
  return bookingCurrency.trim().toUpperCase() === txCurrency.trim().toUpperCase();
}

export function capturableCardStatus(status?: string | null): boolean {
  return status === 'requires_capture' || status === 'succeeded';
}

/** Stripe capture_before must still cover the rental end when the charge exposes it. */
export function captureBeforeCoversEnd(captureBefore: number | null | undefined, endAt: Date): boolean {
  if (captureBefore == null || !Number.isFinite(captureBefore)) return true;
  return captureBefore * 1000 >= endAt.getTime();
}

export function chargeCaptureBefore(pi: {
  latest_charge?: { payment_method_details?: { card?: { capture_before?: number | null } | null } | null } | string | null;
  charges?: { data?: Array<{ payment_method_details?: { card?: { capture_before?: number | null } | null } | null }> };
}): number | null {
  const charge = typeof pi.latest_charge === 'object' ? pi.latest_charge : pi.charges?.data?.[0];
  const before = charge?.payment_method_details?.card?.capture_before;
  return typeof before === 'number' ? before : null;
}
