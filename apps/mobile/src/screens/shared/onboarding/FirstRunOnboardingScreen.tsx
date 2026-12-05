import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { observer } from 'mobx-react-lite';
import { useTheme } from '../../../contexts/ThemeContext';
import { PersonaIntentPane } from '../../../components/onboarding/PersonaIntentPane';
import { LanguageFlagToggle } from '../../../components/common/LanguageFlagToggle';
import { useFirstRunOnboarding, type OnboardingFinishResult } from './useFirstRunOnboarding';

type Props = {
  onFinished: (result: OnboardingFinishResult) => void;
};

function FirstRunOnboardingScreenBase({ onFinished }: Props) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { onSelectIntent } = useFirstRunOnboarding({ onFinished });

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.pageBackground,
          paddingTop: insets.top + spacing.sm,
          paddingBottom: insets.bottom + spacing.md,
        },
      ]}
    >
      <View style={[styles.topBar, { paddingHorizontal: spacing.md }]}>
        <LanguageFlagToggle />
      </View>
      <PersonaIntentPane onSelect={onSelectIntent} />
    </View>
  );
}

export const FirstRunOnboardingScreen = observer(FirstRunOnboardingScreenBase);
export default FirstRunOnboardingScreen;

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
});
