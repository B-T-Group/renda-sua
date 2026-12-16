import React, { useCallback } from 'react';
import { observer } from 'mobx-react-lite';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RoleIntroScreen } from '@/screens/shared/roleIntro/RoleIntroScreen';
import { useStore } from '@/stores/RootStore';
import type { EnrollStackParamList } from '@/navigation/types';
import { isRoleIntroPersona } from '@/utils/navigateAfterPersonaEnrolled';

type Props = NativeStackScreenProps<EnrollStackParamList, 'EnrollPersonaRoleIntro'>;

/**
 * Entry point after an existing user adds a role: the same 3 slides as signup,
 * once per role on this device, then the usual "Role added" success screen.
 */
function EnrollPersonaRoleIntroScreenBase({ navigation, route }: Props) {
  const { targetPersona } = route.params;
  const { ftue } = useStore();

  const onDone = useCallback(() => {
    const goToSuccess = () => {
      navigation.replace('EnrollPersonaSuccess', { targetPersona });
    };
    if (!isRoleIntroPersona(targetPersona)) {
      goToSuccess();
      return;
    }
    void ftue.markRoleIntroSeen(targetPersona).then(goToSuccess);
  }, [ftue, navigation, targetPersona]);

  if (!isRoleIntroPersona(targetPersona)) {
    return null;
  }

  return <RoleIntroScreen persona={targetPersona} onDone={onDone} />;
}

export const EnrollPersonaRoleIntroScreen = observer(EnrollPersonaRoleIntroScreenBase);
export default EnrollPersonaRoleIntroScreen;
