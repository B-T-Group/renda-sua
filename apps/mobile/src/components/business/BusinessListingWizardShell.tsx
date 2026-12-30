import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Appbar, Button, Text } from 'react-native-paper';
import { ProgressTrail } from '@/components/common/ProgressTrail';
import { useTheme } from '@/contexts/ThemeContext';

export interface BusinessListingWizardShellProps {
  title: string;
  stepIndex: number;
  stepCount: number;
  stepLabel: string;
  progressLabel: string;
  onBack: () => void;
  onRestart?: () => void;
  /** Hides the numbered step header and progress trail (e.g. loading or result screens). */
  hideProgress?: boolean;
  subPageRow?: React.ReactNode;
  children: React.ReactNode;
}

/** Shared chrome for sale-item and rental photo wizards. */
export function BusinessListingWizardShell({
  title,
  stepIndex,
  stepCount,
  stepLabel,
  progressLabel,
  onBack,
  onRestart,
  hideProgress = false,
  subPageRow,
  children,
}: BusinessListingWizardShellProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const restartLabel = t('business.onboarding.firstSale.restartConfirm', 'Start over');

  return (
    <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
      <Appbar.Header mode="small" elevated>
        <Appbar.BackAction onPress={onBack} />
        <Appbar.Content title={title} />
        {onRestart && (
          <Button
            testID="wizard-restart-button"
            mode="text"
            compact
            icon="restart"
            onPress={onRestart}
            textColor={colors.primary.main}
            accessibilityLabel={restartLabel}
          >
            {restartLabel}
          </Button>
        )}
      </Appbar.Header>
      {!hideProgress ? (
        <View style={styles.progressWrap}>
          <Text variant="labelMedium" style={{ color: colors.text.secondary, marginBottom: 4 }}>
            {progressLabel}
            {' · '}
            {stepLabel}
          </Text>
          <ProgressTrail steps={stepCount} current={stepIndex} accessibilityLabel={stepLabel} />
          {subPageRow}
        </View>
      ) : subPageRow ? (
        <View style={styles.progressWrap}>{subPageRow}</View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  progressWrap: { paddingHorizontal: 16, paddingVertical: 8 },
});
