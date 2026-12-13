/**
 * Whether an order/checkout price breakdown should show its delivery (or shipping) fee row.
 * A delivery fee of 0 (pickup, eat-in, free delivery) is left out, unless the row still
 * carries information: the fee is loading, waiting for an address, failed to calculate,
 * or was discounted/waived from a higher amount (strike-through or "Waived").
 */
export function shouldShowDeliveryFeeRow(
  amount: number | null | undefined,
  options?: {
    pending?: boolean;
    loading?: boolean;
    error?: boolean;
    waived?: boolean;
    fullBefore?: number | null;
  }
): boolean {
  if (options?.pending || options?.loading || options?.error || options?.waived) return true;
  const value = Number(amount ?? 0);
  if (Number.isFinite(value) && value > 0.005) return true;
  const before = Number(options?.fullBefore ?? 0);
  return Number.isFinite(before) && before > (Number.isFinite(value) ? value : 0) + 0.0001;
}
