/**
 * Stripe payout banner: when is a Stripe-rail merchant owed money that cannot be
 * sent yet? Pure logic so the show/hide rules are unit-tested.
 *
 * Mirrors backend `StripeConnectService.isPayoutReady`: a Connect account is
 * payout-ready only when charges_enabled AND payouts_enabled.
 */

export interface PayoutWalletRow {
  currency: string;
  available_balance: number;
  business_location_id?: string | null;
  is_active?: boolean;
}

export interface PayoutBlockAmount {
  currency: string;
  amount: number;
}

/** Same rule as backend isPayoutReady (charges AND payouts). */
export function isConnectPayoutReady(
  status: { chargesEnabled?: boolean; payoutsEnabled?: boolean } | null | undefined
): boolean {
  return !!status?.chargesEnabled && !!status?.payoutsEnabled;
}

/**
 * Money that sits in the merchant's location wallets (per currency, largest
 * first), or null when the banner must stay hidden: not on the Stripe rail
 * (Mobile Money merchants), Connect already payout-ready or still unknown, or
 * nothing waiting.
 */
export function getStripePayoutBlock(input: {
  paymentRail?: 'stripe' | 'mobile_money' | 'cash_only' | null;
  /** null/undefined while the Connect status is still loading. */
  payoutReady?: boolean | null;
  accounts?: readonly PayoutWalletRow[] | null;
}): PayoutBlockAmount[] | null {
  if (input.paymentRail !== 'stripe') return null;
  if (input.payoutReady !== false) return null;
  const totals = new Map<string, number>();
  for (const a of input.accounts ?? []) {
    if (!a.business_location_id || a.is_active === false) continue;
    const balance = Math.round((Number(a.available_balance) || 0) * 100) / 100;
    if (balance <= 0) continue;
    const code = (a.currency || '').toUpperCase();
    totals.set(code, Math.round(((totals.get(code) ?? 0) + balance) * 100) / 100);
  }
  if (totals.size === 0) return null;
  return [...totals.entries()]
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => b.amount - a.amount);
}

/** True when the rail is Stripe and Connect is known to be not payout-ready. */
export function needsPayoutBalanceCheck(input: {
  paymentRail?: 'stripe' | 'mobile_money' | 'cash_only' | null;
  payoutReady?: boolean | null;
}): boolean {
  return input.paymentRail === 'stripe' && input.payoutReady === false;
}
