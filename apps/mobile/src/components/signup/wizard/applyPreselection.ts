import type { SignupMainInterest } from '../../../services/publicAuthApi';
import type { SignupWizardValues } from './types';
import type { SignupParams } from '../../../navigation/types';

/**
 * Apply the role (and, for business, "renting out") chosen before signup onto the form values.
 * No-op when nothing was preselected.
 */
export function applySignupPreselection(
  values: SignupWizardValues,
  params:
    | Pick<
        SignupParams,
        'preselectedPersona' | 'preselectedMainInterest' | 'preselectedRestaurant'
      >
    | undefined
): SignupWizardValues {
  const persona = params?.preselectedPersona;
  if (!persona) return values;
  const mainInterest: SignupMainInterest | undefined =
    persona === 'business' ? params?.preselectedMainInterest : undefined;
  const isRestaurant =
    persona === 'business' ? params?.preselectedRestaurant === true : false;
  const personasSame = values.personas.length === 1 && values.personas[0] === persona;
  const interestSame = !mainInterest || values.business.mainInterest === mainInterest;
  const restaurantSame = values.isRestaurant === isRestaurant;
  if (personasSame && interestSame && restaurantSame) return values;
  return {
    ...values,
    personas: [persona],
    business: mainInterest ? { ...values.business, mainInterest } : values.business,
    isRestaurant,
  };
}
