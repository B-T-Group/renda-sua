import type { PersonaIntent } from './onboarding';
import type { RoleIntroPersona, RoleIntroTrack } from './roleIntro';
import type { SignupParams } from '../navigation/types';

/**
 * What the pre-signup "What would you like to do today?" choice leads to:
 * that role's 3 intro slides, then Signup with the role preselected.
 *
 * - Buy → client
 * - Sell → business (selling items)
 * - Rent → business with "renting out items" as the main interest (same as the web
 *   `?intent=business_rent`). Renters who want to rent something start from Buy: the
 *   shopper slides cover renting.
 * - Agent (`deliver`) → agent
 * - Explore → no signup, browse as a guest
 */
export type PreSignupPlan = {
  persona: RoleIntroPersona;
  track: RoleIntroTrack;
  signup: SignupParams;
};

export function preSignupPlan(intent: PersonaIntent): PreSignupPlan | null {
  switch (intent) {
    case 'buy':
      return { persona: 'client', track: 'client', signup: { preselectedPersona: 'client', source: 'onboarding' } };
    case 'sell':
      return {
        persona: 'business',
        track: 'business',
        signup: { preselectedPersona: 'business', preselectedMainInterest: 'sell_items', source: 'onboarding' },
      };
    case 'rent':
      return {
        persona: 'business',
        track: 'rent',
        signup: { preselectedPersona: 'business', preselectedMainInterest: 'rent_items', source: 'onboarding' },
      };
    case 'deliver':
      return { persona: 'agent', track: 'agent', signup: { preselectedPersona: 'agent', source: 'onboarding' } };
    default:
      return null;
  }
}
