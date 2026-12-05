import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { brandFaceStyle } from '../../theme/fonts';
import type { PersonaIntent } from '../../constants/onboarding';

type Props = {
  intent: PersonaIntent;
  title: string;
  subtitle: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  onPress: () => void;
};

/** One big, leaning card per goal: blue icon tile, one-word title, one line of help. */
export function PersonaIntentCard({ intent, title, subtitle, icon, onPress }: Props) {
  const { colors, spacing, shadows, swiftRadius, typography } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      testID={`intent-card-${intent}`}
      style={({ pressed }) => [
        styles.card,
        shadows.sm,
        swiftRadius.card,
        {
          borderColor: pressed ? colors.accent.main : colors.divider,
          backgroundColor: pressed ? colors.accent.tint : colors.surface,
          paddingVertical: spacing.md,
          paddingHorizontal: spacing.md,
        },
      ]}
    >
      <View style={[styles.iconTile, swiftRadius.button, { backgroundColor: colors.primary.main }]}>
        <MaterialCommunityIcons name={icon} size={28} color={colors.primary.contrast} />
      </View>
      <View style={styles.textCol}>
        <Text style={[typography.heading, brandFaceStyle(700), { color: colors.text.primary }]}>
          {title}
        </Text>
        <Text style={[typography.body, styles.subtitle, { color: colors.text.secondary }]}>
          {subtitle}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color={colors.primary.main} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    gap: 16,
    minHeight: 80,
  },
  iconTile: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1, minWidth: 0 },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 2 },
});
