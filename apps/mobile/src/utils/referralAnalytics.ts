import { capturePostHogEvent } from '../services/posthog';

export type ReferrerType = 'agent' | 'business';

/** Rendasua referrals are shared as codes; the code itself is not sent. */
export function trackReferralShared(
  referrerType: ReferrerType,
  method: 'copy' | 'native_share',
  source: string
): void {
  try {
    capturePostHogEvent('referral_shared', {
      referrer_type: referrerType,
      share_method: method,
      share_source: source,
    });
  } catch {
    // Analytics must never interrupt sharing.
  }
}
