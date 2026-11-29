import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing } from '../../theme/spacing';
import type { SlotPreferencesState } from '../../hooks/useSlotPreferences';
import PreferredSlotsToggles from '../agent/PreferredSlotsToggles';
import DedicatedAutoAssignToggle from '../agent/DedicatedAutoAssignToggle';

interface Props {
  state: SlotPreferencesState;
  /** The auto-assign switch only matters once the agent covers a store. */
  hasStores: boolean;
}

/** "When can you deliver?" section of the Dedicated tab (same data as Settings → Availability). */
export default function DedicatedSlotsCard({ state, hasStores }: Props) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();

  return (
    <View style={{ gap: spacing.xs }} testID="dedicated-slots-card">
      <Text variant="titleSmall" accessibilityRole="header" style={{ color: colors.text.primary, fontWeight: '700' }}>
        {t('agent.myBusinesses.slotsTitle', 'When can you deliver?')}
      </Text>
      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
        {t('slotPrefs.helper', "You'll only get scheduled orders and postings for the times you turn on.")}
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.md },
        ]}
      >
        {state.prefs ? (
          <>
            <PreferredSlotsToggles state={state} variant="large" />
            {hasStores ? <DedicatedAutoAssignToggle state={state} /> : null}
          </>
        ) : state.error ? (
          <View style={styles.errorRow} testID="dedicated-slots-error">
            <Text variant="bodySmall" style={{ flex: 1, color: colors.error.main }}>
              {t('slotPrefs.loadError', 'Could not load your times.')}
            </Text>
            <Button compact mode="text" onPress={() => void state.reload()}>
              {t('dedicatedAgents.retry', 'Retry')}
            </Button>
          </View>
        ) : (
          <ActivityIndicator />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, padding: spacing.md },
  errorRow: { flexDirection: 'row', alignItems: 'center' },
});
