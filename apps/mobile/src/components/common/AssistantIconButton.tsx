import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { RendaCharacter } from '@/components/assistant/renda/RendaCharacter';

export interface AssistantIconButtonProps {
  onPress: () => void;
  style?: object;
  /**
   * Render the shared 36 px Renda blob (expressive eyes + Idle life cycle)
   * instead of the line-art robot. Prefer this for every persona's entry point.
   */
  character?: boolean;
  /** Override the default "Ask Rendasua assistant" accessibility label. */
  accessibilityLabel?: string;
}

/** Compact header control that opens the AI assistant chat. */
export function AssistantIconButton({
  onPress,
  style,
  character = true,
  accessibilityLabel,
}: AssistantIconButtonProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? t('assistant.openA11y', 'Ask Rendasua assistant')
      }
      style={[styles.btn, style]}
    >
      {character ? (
        <RendaCharacter size={36} state="idle" />
      ) : (
        <MaterialCommunityIcons name="robot-outline" size={24} color={colors.primary.main} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    minHeight: 44,
  },
});
