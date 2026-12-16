import React from 'react';
import { Pressable, StyleSheet, ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import {
  getAssistantLinkA11yLabel,
  getAssistantLinkLabel,
  isExternalAssistantUrl,
} from '@/utils/assistantChatLinks';

type Props = {
  url: string;
  text: string;
  onPress: (url: string) => void;
  style?: ViewStyle;
};

/**
 * Compact clickable chip for URLs inside assistant chat bubbles.
 */
export function AssistantChatLink({ url, text, onPress, style }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const translate = (
    key: string,
    fallback: string,
    options?: Record<string, string>
  ) => t(key, { defaultValue: fallback, ...options });
  const label = getAssistantLinkLabel(url, text, translate);
  const a11y = getAssistantLinkA11yLabel(url, label, translate);
  const external = isExternalAssistantUrl(url);

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={a11y}
      accessibilityHint={url}
      onPress={() => onPress(url)}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: colors.divider,
          backgroundColor: pressed
            ? `${colors.primary.main}1F`
            : `${colors.primary.main}0F`,
        },
        style,
      ]}
    >
      <Text
        style={[styles.label, { color: colors.primary.main }]}
        numberOfLines={1}
      >
        {external ? `${label} ↗` : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginVertical: 2,
    marginHorizontal: 2,
    alignSelf: 'flex-start',
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
});
