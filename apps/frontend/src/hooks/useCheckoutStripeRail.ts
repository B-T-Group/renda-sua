type CheckoutMethod = 'STRIPE' | 'MOBILE_MONEY';

export function resolveCheckoutStripeRail(
  checkoutMethod: CheckoutMethod | undefined,
  country: string | null | undefined,
  paymentSystems: Array<{ country?: string | null; name?: string | null }>
): boolean {
  if (checkoutMethod) return checkoutMethod === 'STRIPE';
  const itemCountry = country?.toUpperCase();
  if (!itemCountry) return false;
  return paymentSystems.some(
    (system) =>
      system.country?.toUpperCase() === itemCountry &&
      system.name?.toLowerCase() === 'stripe'
  );
}

export function resolvePickupPaymentTiming(
  isStripe: boolean
): 'pay_now' | 'pay_at_pickup' {
  return isStripe ? 'pay_now' : 'pay_at_pickup';
}

// Early exits return no groups and a placeholder checkout method.
export function getPreflightCheckoutMethod(
  preflight: { checkout_method?: CheckoutMethod; groups?: unknown[] } | null
): CheckoutMethod | undefined {
  return preflight?.groups?.length ? preflight.checkout_method : undefined;
}
