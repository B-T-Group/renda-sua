/**
 * Whether the web agent dashboard "Verify your mobile money number" alert
 * may render.
 *
 * `isStripeRail` and `hasVerifiedPhone` default to false, so a finished
 * Stripe account or a MoMo account that already has a verified number would
 * flash the alert until those requests settle.
 */

export type AgentMomoAlertState = {
  isAgent: boolean;
  railSettled: boolean;
  railError: string | null;
  isStripeRail: boolean;
  phonesSettled: boolean;
  phonesError: string | null;
  hasVerifiedPhone: boolean;
};

export type AgentMomoAlertVisibility = 'loading' | 'error' | 'hidden' | 'visible';

export function agentMomoAlertVisibility(
  s: AgentMomoAlertState
): AgentMomoAlertVisibility {
  if (!s.isAgent) return 'hidden';
  if (!s.railSettled) return 'loading';
  if (s.railError) return 'error';
  if (s.isStripeRail) return 'hidden';
  if (!s.phonesSettled) return 'loading';
  if (s.phonesError) return 'error';
  return s.hasVerifiedPhone ? 'hidden' : 'visible';
}
