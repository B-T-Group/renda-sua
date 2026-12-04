import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { SkeletonBone } from '../../common/SkeletonBone';
import { formatCurrency } from '../../../utils/formatters';

type Props = {
  earned: number | null;
  deliveries: number | null;
  active: number | null;
  currency: string;
  onPress: () => void;
};

/** Today's earnings, deliveries and active count in one row (tap → Earnings). */
export function AgentTodayStrip({
  earned,
  deliveries,
  active,
  currency,
  onPress,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, spacing } = useTheme();
  const loading = earned == null;
  const cell = (
    label: string,
    value: string,
    color: string,
    flex = 1,
    last = false
  ) => (
    <View
      style={[
        styles.cell,
        {
          flex,
          borderRightWidth: last ? 0 : StyleSheet.hairlineWidth,
          borderRightColor: colors.divider,
        },
      ]}
    >
      <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
        {label}
      </Text>
      {loading ? (
        <SkeletonBone height={18} width={56} style={{ marginTop: 4 }} />
      ) : (
        <Text
          variant="titleMedium"
          style={{ color, fontWeight: '700', marginTop: 2 }}
        >
          {value}
        </Text>
      )}
    </View>
  );
  return (
    <Pressable
      testID="home-today-strip"
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          opacity: pressed ? 0.85 : 1,
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderRadius: borderRadius.card,
          marginBottom: spacing.sm,
        },
      ]}
    >
      {cell(
        t('agent.earnHome.home.todayEarned', 'Today · Earned'),
        formatCurrency(earned ?? 0, currency, i18n.language),
        colors.cta.main,
        1.5
      )}
      {cell(
        t('agent.earnHome.home.deliveries', 'Deliveries'),
        String(deliveries ?? 0),
        colors.text.primary
      )}
      {cell(
        t('agent.earnHome.home.active', 'Active'),
        String(active ?? 0),
        colors.text.primary,
        1,
        true
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  cell: { alignItems: 'center', paddingHorizontal: 4 },
});
