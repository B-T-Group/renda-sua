import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { BeforeAfterSlider } from '../review/BeforeAfterSlider';
import type { CleanupReadyCard } from '../../../utils/aiReady/aiReadyCards';

export interface AiPhotoReviewCardProps {
  card: CleanupReadyCard;
  width: number;
  onAccept: () => void;
  onReject: () => void;
  setSwipeLocked?: (locked: boolean) => void;
  /** Divider start, 0..1 (captures only). */
  initialPosition?: number;
}

/** A cleaned photo on Home: drag to compare, then Accept or Keep original. */
export function AiPhotoReviewCard({
  card,
  width,
  onAccept,
  onReject,
  setSwipeLocked,
  initialPosition,
}: AiPhotoReviewCardProps) {
  const { t } = useTranslation();
  const { colors, borderRadius, shadows } = useTheme();
  const inner = Math.max(0, width - 2);
  const sliderHeight = Math.round(Math.min(Math.max(inner * 0.78, 220), 320));

  return (
    <View
      testID={'ai-photo-card-' + card.id}
      style={[
        styles.card,
        shadows.sm,
        { borderRadius: borderRadius.lg, borderColor: colors.divider, backgroundColor: colors.surface },
      ]}
    >
      <View style={styles.head}>
        <View style={[styles.chip, { backgroundColor: colors.primary.main }]}>
          <MaterialCommunityIcons name="creation" size={14} color={colors.onDark} />
          <Text style={[styles.chipText, { color: colors.onDark }]}>
            {t('business.dashboard.aiReady.cleanup.chip', 'AI photo')}
          </Text>
        </View>
        {card.itemName ? (
          <Text
            variant="titleSmall"
            numberOfLines={1}
            style={{ color: colors.text.primary, fontWeight: '700', flex: 1 }}
          >
            {card.itemName}
          </Text>
        ) : null}
      </View>
      <View style={styles.slider}>
        <BeforeAfterSlider
          beforeUri={card.originalUrl || card.cleanedUrl}
          afterUri={card.cleanedUrl}
          height={sliderHeight}
          initialPosition={initialPosition}
          onInteractionChange={setSwipeLocked}
        />
      </View>
      <Text variant="bodySmall" style={[styles.hint, { color: colors.text.secondary }]}>
        {t('business.reviewQueue.photo.dragHint', 'Drag the line to compare. Same product, cleaner background.')}
      </Text>
      <View style={styles.buttons}>
        <Button
          mode="outlined"
          onPress={onReject}
          style={[styles.button, { borderRadius: borderRadius.md }]}
          contentStyle={styles.buttonContent}
          labelStyle={styles.buttonLabel}
          testID={'ai-photo-reject-' + card.id}
        >
          {t('business.dashboard.aiReady.cleanup.reject', 'Keep original')}
        </Button>
        <Button
          mode="contained"
          onPress={onAccept}
          style={[styles.button, { borderRadius: borderRadius.md }]}
          contentStyle={styles.buttonContent}
          labelStyle={styles.buttonLabel}
          testID={'ai-photo-accept-' + card.id}
        >
          {t('business.dashboard.aiReady.cleanup.accept', 'Accept')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, overflow: 'hidden', padding: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  slider: { width: '100%' },
  hint: { marginTop: 8 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  button: { flex: 1 },
  buttonContent: { minHeight: 44 },
  // Paper's default 24px side margin cuts longer French labels in a half-width button.
  buttonLabel: { marginHorizontal: 8 },
});
