import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { DraftSuggestionsView } from '../../../utils/draftSuggestions';
import {
  PHOTO_QUALITY_COPY,
  derivePhotoQualityWarnings,
  type PhotoQualityWarning,
} from '../../../utils/photoQuality';

export interface PhotoQualityWarningCardProps {
  view: DraftSuggestionsView | null;
  /** Photos the seller chose to keep. */
  keptIds?: readonly string[];
  /** Photo currently being replaced. */
  replacingId?: string | null;
  disabled?: boolean;
  onRetake: (warning: PhotoQualityWarning) => void;
  onKeep?: (imageId: string) => void;
}

/** Inline, non-blocking warnings from the server's photo check. */
export function PhotoQualityWarningCard({
  view,
  keptIds,
  replacingId,
  disabled,
  onRetake,
  onKeep,
}: PhotoQualityWarningCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const [localKept, setLocalKept] = useState<string[]>([]);
  const warnings = useMemo(
    () => derivePhotoQualityWarnings(view, [...(keptIds ?? []), ...localKept]),
    [view, keptIds, localKept]
  );
  if (!warnings.length) return null;

  return (
    <View testID="photo-quality-warnings" style={{ marginTop: spacing.md, gap: spacing.sm }}>
      {warnings.map((w) => (
        <View
          key={w.imageId}
          testID={`photo-quality-${w.imageId}`}
          style={[
            styles.card,
            shadows.sm,
            {
              backgroundColor: colors.surface,
              borderRadius: borderRadius.md,
              borderLeftColor: colors.warning.main,
              padding: spacing.md,
              gap: spacing.sm,
            },
          ]}
        >
          <View style={[styles.row, { gap: spacing.md }]}>
            <Image source={{ uri: w.imageUrl }} style={styles.thumb} />
            <View style={styles.body}>
              <View style={styles.titleRow}>
                <MaterialCommunityIcons
                  name="alert-circle-outline"
                  size={18}
                  color={colors.warning.dark}
                />
                <Text
                  variant="titleSmall"
                  style={{
                    color: colors.text.primary,
                    fontFamily: fontFamily.semibold,
                    flex: 1,
                  }}
                >
                  {t('photoQuality.title', 'Check this photo')}
                </Text>
              </View>
              <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
                {t(`photoQuality.${w.issue}`, PHOTO_QUALITY_COPY[w.issue])}
              </Text>
            </View>
          </View>
          <View style={styles.actions}>
            <Button
              testID={`photo-quality-retake-${w.imageId}`}
              mode="outlined"
              compact
              disabled={disabled || !!replacingId}
              loading={replacingId === w.imageId}
              onPress={() => onRetake(w)}
            >
              {t('photoQuality.retake', 'Retake')}
            </Button>
            <Button
              testID={`photo-quality-keep-${w.imageId}`}
              mode="text"
              compact
              textColor={colors.text.primary}
              disabled={disabled || !!replacingId}
              onPress={() => {
                setLocalKept((prev) => [...prev, w.imageId]);
                onKeep?.(w.imageId);
              }}
            >
              {t('photoQuality.useAnyway', 'Use anyway')}
            </Button>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderLeftWidth: 4 },
  row: { flexDirection: 'row', alignItems: 'center' },
  thumb: { width: 72, height: 72, borderRadius: 8, resizeMode: 'cover' },
  body: { flex: 1, gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
