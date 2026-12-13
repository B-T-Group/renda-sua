/**
 * Hosted Checkout cannot subtract a discount after tax. Delivery is already
 * nontaxable, so it absorbs the outside-tax discount first and item / fee tax
 * stays on the full lines. Any remainder is a pre-tax coupon (Checkout has no
 * post-tax credit). Amounts are minor units.
 */
export function splitOutsideTaxDiscount(
  deliveryMinor: number,
  outsideMinor: number
): { shippingMinor: number; couponMinor: number } {
  const delivery = Math.max(0, Math.trunc(deliveryMinor) || 0);
  const outside = Math.max(0, Math.trunc(outsideMinor) || 0);
  const fromShipping = Math.min(outside, delivery);
  return {
    shippingMinor: delivery - fromShipping,
    couponMinor: outside - fromShipping,
  };
}
