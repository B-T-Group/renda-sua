export type BoostEligibility = {
  eligible: boolean;
  reason: 'not_enough_items' | 'payment_country_unsupported' | null;
  reasons: Array<'not_enough_items' | 'payment_country_unsupported'>;
  itemCount: number;
  minItemsRequired: number;
  country: string | null;
  paymentSupported: boolean;
  lastSaleAt?: string | null;
  daysSinceLastSale?: number | null;
  suggestPromoteNoRecentSales?: boolean;
  hasExistingBoosts?: boolean;
};

export function shouldSuggestBoost(e: BoostEligibility | null | undefined): boolean {
  return !!e && e.eligible === true && e.suggestPromoteNoRecentSales === true;
}

/** Eligibility returned by the server when an action is rejected because the business no longer qualifies. */
export function eligibilityFromBoostError(e: unknown): BoostEligibility | null {
  const err = e as { data?: unknown; code?: unknown; response?: { data?: unknown } } | null | undefined;
  const body = (err?.response?.data ?? err?.data) as
    | { code?: unknown; errorCode?: unknown; itemCount?: unknown; minItemsRequired?: unknown }
    | null
    | undefined;
  const code = body?.code ?? body?.errorCode ?? err?.code;
  if (code !== 'BOOST_NOT_ENOUGH_ITEMS' && code !== 'BOOST_PAYMENT_COUNTRY_UNSUPPORTED') return null;
  const unsupported = code === 'BOOST_PAYMENT_COUNTRY_UNSUPPORTED';
  const reason = unsupported ? 'payment_country_unsupported' : 'not_enough_items';
  return {
    eligible: false,
    reason,
    reasons: [reason],
    itemCount: typeof body?.itemCount === 'number' ? body.itemCount : 0,
    minItemsRequired: typeof body?.minItemsRequired === 'number' ? body.minItemsRequired : 5,
    country: null,
    paymentSupported: !unsupported,
  };
}
