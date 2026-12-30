import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { observer } from 'mobx-react-lite';
import { useTheme } from '../../../contexts/ThemeContext';
import { PersonaIntentPane } from '../../../components/onboarding/PersonaIntentPane';
import { isChooserCompact } from '../../../components/onboarding/chooserLayout';
import { LanguageFlagToggle } from '../../../components/common/LanguageFlagToggle';
import { useFirstRunOnboarding, type OnboardingFinishResult } from './useFirstRunOnboarding';

type Props = {
  onFinished: (result: OnboardingFinishResult) => void;
  /** Shown again after Back from the personalise step: don't re-send started/completed events. */
  revisit?: boolean;
  onLogin?: () => void;
};

function FirstRunOnboardingScreenBase({ onFinished, revisit, onLogin }: Props) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const compact = isChooserCompact(height);
  const { onSelectIntent } = useFirstRunOnboarding({ onFinished, revisit });

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.pageBackground,
          paddingTop: insets.top + (compact ? spacing.xxs : spacing.sm),
          paddingBottom: insets.bottom + (compact ? spacing.xs : spacing.md),
        },
      ]}
    >
      <View style={[styles.topBar, { paddingHorizontal: spacing.md }]}>
        <LanguageFlagToggle />
      </View>
      <PersonaIntentPane onSelect={onSelectIntent} onLogin={onLogin} />
    </View>
  );
}

export const FirstRunOnboardingScreen = observer(FirstRunOnboardingScreenBase);
export default FirstRunOnboardingScreen;

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
});
