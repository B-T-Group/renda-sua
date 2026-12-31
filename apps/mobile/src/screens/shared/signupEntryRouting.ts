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
 * The legacy "Your details" wizard is only the manual step behind
 * "Continue with email or phone", which passes the presignup choices.
 * Every other entry to the Signup route starts in the identity-last flow.
 */
export function resolveSignupEntry(params: SignupParams | undefined): SignupEntryStart {
  if (params?.presignup) return { kind: 'manual' };
  const persona = params?.preselectedPersona;
  if (!persona) return { kind: 'chooser' };
  if (persona !== 'business') return { kind: 'presignup', role: persona };
  if (params?.preselectedRestaurant) {
    return { kind: 'presignup', role: 'business', activities: ['restaurant'], stage: 'businessName' };
  }
  if (params?.preselectedMainInterest === 'rent_items') {
    return { kind: 'presignup', role: 'business', activities: ['rentals'], stage: 'businessName' };
  }
  return { kind: 'presignup', role: 'business' };
}

/** Map a welcome-card choice to the identity-last pre-signup start (same as AppNavigator). */
export function presignupStartForIntent(
  intent: string
): Extract<SignupEntryStart, { kind: 'presignup' }> | null {
  if (intent === 'sell') return { kind: 'presignup', role: 'business' };
  if (intent === 'restaurant')
    return { kind: 'presignup', role: 'business', activities: ['restaurant'], stage: 'businessName' };
  if (intent === 'rent')
    return { kind: 'presignup', role: 'business', activities: ['rentals'], stage: 'businessName' };
  if (intent === 'deliver') return { kind: 'presignup', role: 'agent' };
  if (intent === 'buy') return { kind: 'presignup', role: 'client' };
  return null;
}
