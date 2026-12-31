import type { SignupParams } from '../../navigation/types';
import type { BusinessActivity, PresignupRole } from './onboarding/PreSignupFlowScreen';

export type SignupEntryStart =
  | { kind: 'manual' }
  | { kind: 'chooser' }
  | {
      kind: 'presignup';
      role: PresignupRole;
      activities?: BusinessActivity[];
      stage?: 'activities' | 'businessName' | 'account';
    };

/**
 * Account-first signup routing: business, agent, and client choices all open
 * at the Account step (SSO or email/phone OTP) with a lightweight role intent.
 * Business details are collected after authentication in BusinessOnboardingScreen.
 */
export function resolveSignupEntry(params: SignupParams | undefined): SignupEntryStart {
  if (params?.presignup) return { kind: 'manual' };
  const persona = params?.preselectedPersona;
  if (!persona) return { kind: 'chooser' };
  if (persona !== 'business') return { kind: 'presignup', role: persona, stage: 'account' };
  if (params?.preselectedRestaurant) {
    return { kind: 'presignup', role: 'business', activities: ['restaurant'], stage: 'account' };
  }
  if (params?.preselectedMainInterest === 'rent_items') {
    return { kind: 'presignup', role: 'business', activities: ['rentals'], stage: 'account' };
  }
  return { kind: 'presignup', role: 'business', stage: 'account' };
}

/** Map a welcome-card choice to the account-first signup start. */
export function presignupStartForIntent(
  intent: string
): Extract<SignupEntryStart, { kind: 'presignup' }> | null {
  if (intent === 'sell') return { kind: 'presignup', role: 'business', stage: 'account' };
  if (intent === 'restaurant')
    return { kind: 'presignup', role: 'business', activities: ['restaurant'], stage: 'account' };
  if (intent === 'rent')
    return { kind: 'presignup', role: 'business', activities: ['rentals'], stage: 'account' };
  if (intent === 'deliver') return { kind: 'presignup', role: 'agent', stage: 'account' };
  if (intent === 'buy') return { kind: 'presignup', role: 'client', stage: 'account' };
  return null;
}
