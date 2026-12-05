import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import type { AgentHomeMode } from '../../../utils/agentHomeMode';

const LABEL: Record<AgentHomeMode, [string, string]> = {
  delivery: ['agent.earnHome.home.switchToCommercial', 'Switch to prospecting'],
  commercial: ['agent.earnHome.home.switchToDelivery', 'Switch to deliveries'],
  both: ['agent.earnHome.home.switchChange', 'Change what I do'],
};

export function AgentHomeSwitchLink({
  mode,
  onPress,
}: {
  mode: AgentHomeMode;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [key, fallback] = LABEL[mode];
  return (
    <Pressable
      testID="home-focus-switch"
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <MaterialCommunityIcons
        name="swap-horizontal"
        size={18}
        color={colors.primary.main}
      />
      <Text
        variant="labelLarge"
        style={{ color: colors.primary.main, fontWeight: '700' }}
      >
        {t(key, fallback)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
  },
});
