import { isMobileMoneyCountry } from './placeOrderPhoneValidation';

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
  momoCountryIsos?: readonly string[];
  hasLinkedPhones?: boolean;
};

/**
 * Whether the Profile "Mobile Money number" card should render.
 * Stripe-rail users never see it, even if they have a profile phone or a
 * previously linked number. MoMo-rail users see it when their country is a
 * Mobile Money market, or when they already have a linked number.
 */
export function shouldShowProfileMobileMoneySection(
  input: ProfileMobileMoneyVisibilityInput
): boolean {
  if (input.railUnresolved) return false;
  if (input.isStripeEnabled === true) return false;
  if (isMobileMoneyCountry(input.profileCountry, input.momoCountryIsos)) {
    return true;
  }
  return input.isStripeEnabled === false && input.hasLinkedPhones === true;
}
