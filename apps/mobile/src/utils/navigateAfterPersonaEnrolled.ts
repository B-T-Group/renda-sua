import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RoleIntroPersona } from '@/constants/roleIntro';
import type { EnrollStackParamList } from '@/navigation/types';
import type { PersonaSlug } from '@/types/persona';

export function isRoleIntroPersona(persona: PersonaSlug): persona is RoleIntroPersona {
  return persona === 'agent' || persona === 'business' || persona === 'client';
}

type EnrollNav = Pick<
  NativeStackNavigationProp<EnrollStackParamList>,
  'replace'
>;

/**
 * After a role is added (client from Explain, agent/business from Setup), show
 * that role's intro slides once per device, then the success screen.
 */
export function navigateAfterPersonaEnrolled(
  navigation: EnrollNav,
  targetPersona: PersonaSlug,
  shouldShowRoleIntro: (persona: RoleIntroPersona) => boolean
): void {
  if (isRoleIntroPersona(targetPersona) && shouldShowRoleIntro(targetPersona)) {
    navigation.replace('EnrollPersonaRoleIntro', { targetPersona });
    return;
  }
  navigation.replace('EnrollPersonaSuccess', { targetPersona });
}
