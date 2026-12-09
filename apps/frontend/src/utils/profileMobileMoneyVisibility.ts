import { isMobileMoneyCountry } from './mobileMoneyCountry';

export type ProfileMobileMoneyVisibilityInput = {
  /** True until GET /users/me has resolved, so the card cannot flash. */
  railUnresolved?: boolean;
  /**
   * From GET /users/me `is_stripe_enabled`, which the backend sets via
   * PaymentRoutingService.resolveRailForCountry — the same rule as
   * useIsStripeRail / GET /stripe-connect/status. Prefer this over a new request.
   */
  isStripeEnabled?: boolean;
  profileCountry?: string | null;
  hasLinkedPhones?: boolean;
};

/**
 * Whether the Profile "Mobile Money number" card should render.
 * Stripe-rail users never see it. Checkout continues to use the seller's
 * market country, not this helper.
 */
export function shouldShowProfileMobileMoneySection(
  input: ProfileMobileMoneyVisibilityInput
): boolean {
  if (input.railUnresolved) return false;
  if (input.isStripeEnabled === true) return false;
  if (isMobileMoneyCountry(input.profileCountry)) return true;
  return input.isStripeEnabled === false && input.hasLinkedPhones === true;
}
