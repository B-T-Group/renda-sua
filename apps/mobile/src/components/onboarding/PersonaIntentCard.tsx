import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { brandFaceStyle } from '../../theme/fonts';
import type { PersonaIntent } from '../../constants/onboarding';
import { intentCardLayout } from './chooserLayout';

type Props = {
  intent: PersonaIntent;
  title: string;
  subtitle: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  onPress: () => void;
  compact?: boolean;
};

/** One big, leaning card per goal: blue icon tile, one-word title, one line of help. */
export function PersonaIntentCard({ intent, title, subtitle, icon, onPress, compact = false }: Props) {
  const { colors, shadows, swiftRadius, typography } = useTheme();
  const layout = intentCardLayout(compact);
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
          minHeight: layout.minHeight,
          gap: layout.gap,
          borderColor: pressed ? colors.accent.main : colors.divider,
          backgroundColor: pressed ? colors.accent.tint : colors.surface,
          paddingVertical: layout.paddingVertical,
          paddingHorizontal: layout.paddingHorizontal,
        },
      ]}
    >
      <View
        style={[
          styles.iconTile,
          swiftRadius.button,
          { width: layout.icon, height: layout.icon, backgroundColor: colors.primary.main },
        ]}
      >
        <MaterialCommunityIcons name={icon} size={layout.iconGlyph} color={colors.primary.contrast} />
      </View>
      <View style={styles.textCol}>
        <Text
          style={[
            compact ? typography.h3 : typography.heading,
            brandFaceStyle(700),
            { color: colors.text.primary },
          ]}
        >
          {title}
        </Text>
        <Text
          numberOfLines={2}
          style={[
            typography.body,
            {
              color: colors.text.secondary,
              fontSize: layout.subtitleFontSize,
              lineHeight: layout.subtitleLineHeight,
              marginTop: compact ? 0 : 2,
            },
          ]}
        >
          {subtitle}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={layout.chevron} color={colors.primary.main} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
  },
  iconTile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1, minWidth: 0 },
});
