import type { CheckoutBlocker, ResolvedCheckoutConfig } from '../types/checkout';

/** First blocking error when preflight resolved and checkout cannot proceed. */
export function checkoutPreflightBlocker(
  config: ResolvedCheckoutConfig | null | undefined,
  loading: boolean
): CheckoutBlocker | null {
  if (loading || !config) return null;
  if (config.can_proceed) return null;
  return config.blocking_errors[0] ?? null;
}

/** Maps known checkout error codes to localized client-facing copy. */
export function localizeCheckoutErrorMessage(
  code: string | null | undefined,
  fallbackMessage: string | null | undefined,
  t: (key: string, defaultValue: string) => string
): string | null {
  if (code === 'MIXED_COMMISSION_PRICING_MODES') {
    return t(
      'client.placeOrder.mixedCommissionPricingModes',
      'Your cart contains items from locations with different pricing models. Please place separate orders for each location.'
    );
  }
  return fallbackMessage || null;
}
