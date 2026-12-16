/**
 * Agent opt-in: when I'm the only eligible dedicated agent for a store and time, assign
 * scheduled orders to me directly instead of sending an offer. Shares the slot-preferences
 * state (same endpoint), so its toast uses the Snackbar of PreferredSlotsToggles.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Surface, Switch, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing } from '../../theme/spacing';
import type { SlotPreferencesState } from '../../hooks/useSlotPreferences';

interface Props {
  state: SlotPreferencesState;
}

export default function DedicatedAutoAssignToggle({ state }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { prefs, autoAssign, autoAssignSaving, setAutoAssign } = state;
  const title = t('slotPrefs.autoAssign.title', "Assign me directly when I'm the only dedicated agent");

  return (
    <Surface elevation={1} style={[styles.card, { backgroundColor: colors.background.paper }]}>
      <View style={styles.row}>
        <Text variant="titleSmall" style={[styles.title, { color: colors.text.primary }]}>
          {title}
        </Text>
        <Switch
          testID="auto-assign-toggle"
          accessibilityLabel={title}
          value={autoAssign}
          disabled={!prefs || autoAssignSaving}
          onValueChange={setAutoAssign}
        />
      </View>
      <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.xs }}>
        {t(
          'slotPrefs.autoAssign.helper',
          "If you're the only dedicated agent for a store and time, scheduled orders go straight to you instead of arriving as an offer. With two or more dedicated agents, everyone gets an offer."
        )}
      </Text>
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: spacing.lg, padding: spacing.md, borderRadius: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { flex: 1, fontWeight: '600' },
});
