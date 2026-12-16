import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { PERSONA_ACCENT } from '../../constants/personaTheme';
import { ReelsTabIcon } from '../reels/ReelsTabIcon';

type Props = {
  visible: boolean;
  views: number;
  likes: number;
  onPress: () => void;
};

export function BusinessReelsPerformanceCta({
  visible,
  views,
  likes,
  onPress,
}: Props) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const accent = PERSONA_ACCENT.business;

  if (!visible) return null;

  return (
    <View
      style={[
        styles.container,
        {
          borderRadius: borderRadius.lg,
          borderColor: accent + '40',
          backgroundColor: accent + '12',
        },
      ]}
      accessibilityRole="summary"
    >
      <View style={styles.row}>
        <ReelsTabIcon color={accent} size={40} />
        <View style={styles.copy}>
          <Text
            variant="titleMedium"
            style={[styles.title, { color: colors.text.primary }]}
          >
            {t(
              'business.dashboard.reelsPerformance.title',
              'Your reels are being watched'
            )}
          </Text>
          <Text
            variant="bodyMedium"
            style={[styles.body, { color: colors.text.secondary }]}
          >
            {t(
              'business.dashboard.reelsPerformance.body',
              '{{views}} views · {{likes}} likes across your live reels',
              { views, likes }
            )}
          </Text>
        </View>
      </View>
      <Button
        mode="contained"
        icon="playlist-play"
        contentStyle={styles.ctaContent}
        buttonColor={accent}
        textColor={colors.onDark}
        style={styles.cta}
        onPress={onPress}
      >
        {t('business.dashboard.reelsPerformance.cta', 'My reels')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
    gap: 12,
  },
  copy: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    fontWeight: '600',
  },
  body: {
    marginTop: 6,
  },
  cta: {
    alignSelf: 'stretch',
  },
  ctaContent: {
    flexDirection: 'row-reverse',
  },
});
