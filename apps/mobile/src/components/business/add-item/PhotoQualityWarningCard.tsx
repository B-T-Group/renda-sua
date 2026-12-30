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
  deriveUnifiedPhotoWarnings,
  type PhotoQualityWarning,
} from '../../../utils/photoQuality';

export interface PhotoQualityWarningCardProps {
  view: DraftSuggestionsView | null;
  /** Photos the seller chose to keep. */
  keptIds?: readonly string[];
  /** Photos currently being cleaned up; their cleanup card replaces the warning. */
  cleaningIds?: readonly string[];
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
  cleaningIds,
  replacingId,
  disabled,
  onRetake,
  onKeep,
}: PhotoQualityWarningCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const [localKept, setLocalKept] = useState<string[]>([]);
  const warnings = useMemo(
    () =>
      deriveUnifiedPhotoWarnings(view, [
        ...(keptIds ?? []),
        ...(cleaningIds ?? []),
        ...localKept,
      ]),
    [view, keptIds, cleaningIds, localKept]
  );
  if (!warnings.length) return null;

  return (
    <View testID="photo-quality-warnings" style={{ marginTop: spacing.md, gap: spacing.sm }}>
      {warnings.map((w) => {
        const isReplace = w.kind === 'replace_required';
        const title = isReplace
          ? t(
              'business.addItem.draftSuggestions.replacePhotoTitle',
              'Use a clearer photo to get approved faster'
            )
          : t('photoQuality.title', 'Check this photo');
        const body = isReplace
          ? t(
              'business.addItem.draftSuggestions.replacePhotoBody',
              'Show the whole product, well lit, on a plain background.'
            )
          : t(`photoQuality.${w.issue}`, PHOTO_QUALITY_COPY[w.issue]);
        const target = {
          imageId: w.imageId,
          imageUrl: w.imageUrl,
          isMain: w.isMain,
          issue: isReplace ? ('blurry' as const) : w.issue,
        };
        return (
          <View
            key={w.imageId}
            testID={`photo-quality-${w.imageId}`}
            style={[
              styles.card,
              shadows.sm,
              {
                backgroundColor: colors.warningTint,
                borderRadius: borderRadius.md,
                borderLeftColor: colors.warning.main,
                padding: spacing.md,
                gap: spacing.sm,
              },
            ]}
          >
            <View style={[styles.row, { gap: spacing.md }]}>
              {w.imageUrl ? (
                <Image source={{ uri: w.imageUrl }} style={styles.thumb} />
              ) : (
                <MaterialCommunityIcons
                  name="image-outline"
                  size={28}
                  color={colors.warning.dark}
                />
              )}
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
                    {title}
                  </Text>
                </View>
                <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
                  {body}
                </Text>
              </View>
            </View>
            <View style={styles.actions}>
              <Button
                testID={`photo-quality-retake-${w.imageId}`}
                mode="contained"
                compact
                buttonColor={colors.primary.main}
                textColor={colors.primary.contrast}
                icon="camera-retake-outline"
                disabled={disabled || !!replacingId}
                loading={replacingId === w.imageId}
                onPress={() => onRetake(target)}
              >
                {t(
                  'business.addItem.draftSuggestions.replacePhoto',
                  'Replace photo'
                )}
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
        );
      })}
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
