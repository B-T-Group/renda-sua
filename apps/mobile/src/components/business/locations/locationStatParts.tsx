import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTheme } from '../../../contexts/ThemeContext';
import { StatusPill } from '../../common/StatusPill';
import type { LocationChip, LocationChipTone } from '../../../utils/businessLocationStats';
import { spacing } from '../../../theme/spacing';

/** Label over a value, used in the stat rows of cards. */
export function StatCell({
  label,
  value,
  color,
  flex = 1,
  last = false,
  testID,
}: {
  label: string;
  value: string;
  color?: string;
  flex?: number;
  last?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.cell,
        {
          flex,
          borderRightWidth: last ? 0 : StyleSheet.hairlineWidth,
          borderRightColor: colors.divider,
        },
      ]}
    >
      <Text variant="labelSmall" style={{ color: colors.text.secondary }} numberOfLines={1}>
        {label}
      </Text>
      <Text
        variant="titleMedium"
        style={{ color: color ?? colors.text.primary, fontWeight: '700', marginTop: 2 }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}

/** A standalone tile (open orders, low stock, rentals...). */
export function StatTile({
  label,
  value,
  color,
  testID,
}: {
  label: string;
  value: string;
  color?: string;
  testID?: string;
}) {
  const { colors, borderRadius, swiftRadius } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.tile,
        { backgroundColor: colors.surface, ...swiftRadius.card, borderColor: colors.divider },
      ]}
    >
      <Text variant="labelMedium" style={{ color: colors.text.secondary }} numberOfLines={2}>
        {label}
      </Text>
      <Text
        variant="headlineSmall"
        style={{ color: color ?? colors.text.primary, fontWeight: '700' }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}

export function useChipColors() {
  const { colors } = useTheme();
  return (tone: LocationChipTone) => {
    if (tone === 'danger') return { bg: colors.errorTint, fg: colors.error.dark };
    if (tone === 'warning') return { bg: colors.warningTint, fg: colors.warning.dark };
    return { bg: colors.primaryTint, fg: colors.primary.main };
  };
}

/** Attention badges ("3 open orders", "2 low stock"). */
export function LocationChips({
  chips,
  label,
}: {
  chips: LocationChip[];
  label: (chip: LocationChip) => string;
}) {
  const pick = useChipColors();
  if (chips.length === 0) return null;
  return (
    <View style={styles.chips}>
      {chips.map((chip) => {
        const c = pick(chip.tone);
        return (
          <StatusPill
            key={chip.kind}
            compact
            label={label(chip)}
            backgroundColor={c.bg}
            textColor={c.fg}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { paddingHorizontal: spacing.xs, justifyContent: 'center' },
  tile: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xs + 4,
    gap: 0,
    minHeight: 64,
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
