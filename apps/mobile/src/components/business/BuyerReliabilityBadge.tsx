import React from 'react';
import { StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { BuyerReliabilitySummary } from '../../types/agent';
import { resolveBuyerReliabilityBadge } from '../../utils/cashAtPickup';

export interface BuyerReliabilityBadgeProps {
  reliability: BuyerReliabilitySummary | null | undefined;
  compact?: boolean;
}

export function BuyerReliabilityBadge({ reliability, compact = false }: BuyerReliabilityBadgeProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const model = resolveBuyerReliabilityBadge(reliability);
  if (!model) return null;

  const toneColor =
    model.tone === 'caution'
      ? colors.warning.main
      : model.tone === 'verified'
        ? colors.success.main
        : colors.text.secondary;

  const iconName =
    model.tone === 'caution'
      ? 'alert-outline'
      : model.tone === 'verified'
        ? 'check-decagram-outline'
        : 'account-outline';

  const label = t(model.labelKey, model.defaultLabel, { count: model.count });

  return (
    <View
      testID={`buyer-reliability-badge-${model.tone}`}
      style={[
        styles.pill,
        compact ? styles.pillCompact : null,
        { backgroundColor: toneColor + '18', borderColor: toneColor + '44' },
      ]}
    >
      <MaterialCommunityIcons name={iconName} size={compact ? 12 : 14} color={toneColor} />
      <Text
        numberOfLines={1}
        variant="labelSmall"
        style={{ color: toneColor, fontWeight: '600', fontSize: compact ? 11 : 12 }}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillCompact: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
});
