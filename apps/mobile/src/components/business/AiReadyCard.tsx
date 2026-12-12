import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../contexts/ThemeContext';
import type { AiReadyCard as AiReadyCardModel } from '../../utils/aiReady/aiReadyCards';
import type { AiReadyOutcome } from '../../hooks/business/useAiReadyCards';
import {
  AI_READY_PHOTO_ASPECT,
  AI_READY_REEL_ASPECT,
  aiReadyBeforeInsetSize,
  aiReadyImageAreaHeight,
  containedImageRect,
} from '../../utils/aiReady/aiReadyImageLayout';


/** Uniform highlight border on every side of the card. */
const CARD_BORDER_WIDTH = 1;

function aspectFromLoadEvent(event: {
  nativeEvent?: { source?: { width?: number; height?: number }; target?: { naturalWidth?: number; naturalHeight?: number } };
  target?: { naturalWidth?: number; naturalHeight?: number };
}): number | null {
  const native = event.nativeEvent as
    | {
        source?: { width?: number; height?: number };
        target?: { naturalWidth?: number; naturalHeight?: number };
        currentTarget?: { naturalWidth?: number; naturalHeight?: number };
        naturalWidth?: number;
        naturalHeight?: number;
        width?: number;
        height?: number;
      }
    | undefined;
  const candidates: Array<{ width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | undefined> = [
    native?.source,
    native?.target,
    native?.currentTarget,
    native,
    event.target,
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const width = Number(candidate.width ?? candidate.naturalWidth ?? 0);
    const height = Number(candidate.height ?? candidate.naturalHeight ?? 0);
    if (width > 0 && height > 0) return width / height;
  }
  return null;
}

export interface AiReadyCardProps {
  card: AiReadyCardModel;
  width: number;
  busy: boolean;
  failed: boolean;
  outcome?: AiReadyOutcome;
  onOpen: () => void;
  onPrimary: () => void;
  onSecondary: () => void;
  /** When set (carousel), every card uses the same image-area height so pages do not jump. */
  imageAreaHeight?: number;
  onImageAspect?: (aspect: number) => void;
}

function doneCopy(
  outcome: AiReadyOutcome,
  t: (key: string, def: string) => string
): string {
  if (outcome === 'accepted') {
    return t('business.dashboard.aiReady.done.accepted', 'Photo updated');
  }
  if (outcome === 'rejected') {
    return t('business.dashboard.aiReady.done.rejected', 'Kept your original photo');
  }
  if (outcome === 'kept') {
    return t('business.dashboard.aiReady.done.kept', 'Your reel stays live');
  }
  return t('business.dashboard.aiReady.done.hidden', 'Reel hidden from the feed');
}

export function AiReadyCard({
  card,
  width,
  busy,
  failed,
  outcome,
  onOpen,
  onPrimary,
  onSecondary,
  imageAreaHeight,
  onImageAspect,
}: AiReadyCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const { height: viewportHeight } = useWindowDimensions();
  const isReel = card.type === 'reel';
  const cardWidth = Number.isFinite(width)
    ? Math.max(0, width - spacing.md * 2)
    : 0;
  // The photo is laid out inside the card's border, so size the image area from
  // the inner width; otherwise a hairline of the image-area background shows
  // between the photo and the text below.
  const innerWidth = Math.max(0, cardWidth - CARD_BORDER_WIDTH * 2);
  const name = card.type === 'cleanup' ? card.itemName : card.title;
  const imageUri = card.type === 'cleanup' ? card.cleanedUrl : card.thumbnailUrl;
  const fallbackAspect = isReel ? AI_READY_REEL_ASPECT : AI_READY_PHOTO_ASPECT;
  const [aspect, setAspect] = useState<number | null>(null);
  const onImageAspectRef = React.useRef(onImageAspect);
  onImageAspectRef.current = onImageAspect;

  React.useEffect(() => {
    if (!imageUri) {
      setAspect(null);
      return undefined;
    }
    let cancelled = false;
    const apply = (width: number, height: number) => {
      if (cancelled || !(width > 0) || !(height > 0)) return;
      const next = width / height;
      setAspect(next);
      onImageAspectRef.current?.(next);
    };
    try {
      Image.getSize(imageUri, apply, () => undefined);
    } catch {
      // Jest's Image.getSize mock is not compatible with current RN; onLoad still applies.
    }
    return () => {
      cancelled = true;
    };
  }, [imageUri]); // onImageAspect is read when the size arrives; do not retrigger on each parent render

  const areaHeight =
    imageAreaHeight ??
    aiReadyImageAreaHeight({
      cardWidth: innerWidth,
      aspect: aspect ?? fallbackAspect,
      viewportHeight,
    });
  const beforeSize = aiReadyBeforeInsetSize(areaHeight);
  const photoRect = containedImageRect({
    wrapWidth: innerWidth,
    wrapHeight: areaHeight,
    aspect: aspect ?? fallbackAspect,
  });

  const title = isReel
    ? t('business.dashboard.aiReady.reel.title', 'Your reel is live')
    : t('business.dashboard.aiReady.cleanup.title', 'Your photo just got a glow-up');
  const subtitle = isReel
    ? name
      ? t(
          'business.dashboard.aiReady.reel.subtitleNamed',
          'Your new reel for “{{name}}” is in the feed. Tap to watch it.',
          { name }
        )
      : t(
          'business.dashboard.aiReady.reel.subtitle',
          'Your new reel is in the feed. Tap to watch it.'
        )
    : name
      ? t(
          'business.dashboard.aiReady.cleanup.subtitleNamed',
          'Tap to compare “{{name}}” before and after.',
          { name }
        )
      : t(
          'business.dashboard.aiReady.cleanup.subtitle',
          'Tap to compare before and after.'
        );

  return (
    <View
      testID={`ai-ready-card-${card.id}`}
      style={[
        styles.card,
        shadows.sm,
        {
          width: cardWidth,
          alignSelf: 'center',
          marginHorizontal: spacing.md,
          borderRadius: borderRadius.lg,
          borderColor: colors.primary.main,
          backgroundColor: colors.background.paper,
        },
      ]}
    >
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${subtitle}`}
        style={({ pressed }) => ({ opacity: pressed ? 0.96 : 1 })}
      >
        <View
          testID={`ai-ready-photo-${card.id}`}
          style={[styles.imageWrap, { height: areaHeight, backgroundColor: colors.primaryTint }]}
        >
          {imageUri ? (
            <Image
              source={{ uri: imageUri }}
              style={styles.image}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              onLoad={(event) => {
                const next = aspectFromLoadEvent(event);
                if (next == null) return;
                setAspect(next);
                onImageAspectRef.current?.(next);
              }}
            />
          ) : (
            <MaterialCommunityIcons
              name="movie-open-outline"
              size={48}
              color={colors.primary.main}
            />
          )}
          <View style={[styles.chip, { backgroundColor: colors.primary.main, top: photoRect.y + 10, left: photoRect.x + 10 }]}>
            <MaterialCommunityIcons
              name={isReel ? 'movie-open-outline' : 'creation'}
              size={14}
              color={colors.onDark}
            />
            <Text style={[styles.chipText, { color: colors.onDark }]}>
              {isReel
                ? t('business.dashboard.aiReady.reel.chip', 'Reel')
                : t('business.dashboard.aiReady.cleanup.chip', 'AI photo')}
            </Text>
          </View>
          {isReel ? (
            <View style={styles.playWrap} pointerEvents="none">
              <View style={[styles.play, { backgroundColor: colors.primary.main }]}>
                <MaterialCommunityIcons name="play" size={30} color={colors.onDark} />
              </View>
            </View>
          ) : card.originalUrl ? (
            <View
              style={[
                styles.before,
                {
                  borderColor: colors.background.paper,
                  width: beforeSize,
                  height: beforeSize,
                  left: photoRect.x + 10,
                  bottom: areaHeight - (photoRect.y + photoRect.height) + 10,
                },
              ]}
            >
              <Image
                source={{ uri: card.originalUrl }}
                style={styles.beforeImage}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
              <View style={styles.beforeLabel}>
                <Text style={styles.beforeLabelText}>
                  {t('business.dashboard.aiReady.cleanup.before', 'Before')}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
        <View style={styles.copy}>
          <Text
            variant="titleMedium"
            style={{ color: colors.text.primary, fontWeight: '700' }}
            numberOfLines={2}
          >
            {title}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: colors.text.secondary, marginTop: spacing.xxs }}
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        </View>
      </Pressable>

      {outcome ? (
        <View style={[styles.doneRow, { backgroundColor: colors.successTint }]}>
          <MaterialCommunityIcons name="check-circle" size={20} color={colors.success.dark} />
          <Text
            variant="labelLarge"
            style={{ color: colors.success.dark, fontWeight: '700', flex: 1 }}
          >
            {doneCopy(outcome, t)}
          </Text>
        </View>
      ) : (
        <View style={styles.actions}>
          {failed ? (
            <Text
              variant="bodySmall"
              style={{ color: colors.error.main, marginBottom: spacing.xs }}
            >
              {t('business.dashboard.aiReady.error', 'Something went wrong. Try again.')}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            <Button
              mode="outlined"
              onPress={onSecondary}
              disabled={busy}
              style={[styles.button, { borderRadius: borderRadius.md }]}
              contentStyle={styles.buttonContent}
              labelStyle={styles.buttonLabel}
              testID={`ai-ready-secondary-${card.id}`}
            >
              {isReel
                ? t('business.dashboard.aiReady.reel.hide', 'Hide')
                : t('business.dashboard.aiReady.cleanup.reject', 'Keep original')}
            </Button>
            <Button
              mode="contained"
              onPress={onPrimary}
              loading={busy}
              disabled={busy}
              style={[styles.button, { borderRadius: borderRadius.md }]}
              contentStyle={styles.buttonContent}
              labelStyle={styles.buttonLabel}
              testID={`ai-ready-primary-${card.id}`}
            >
              {isReel
                ? t('business.dashboard.aiReady.reel.keep', 'Keep live')
                : t('business.dashboard.aiReady.cleanup.accept', 'Accept')}
            </Button>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: CARD_BORDER_WIDTH,
    overflow: 'hidden',
  },
  imageWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  chip: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  playWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.92,
  },
  before: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    borderRadius: 10,
    borderWidth: 2,
    overflow: 'hidden',
  },
  beforeImage: { width: '100%', height: '100%' },
  beforeLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingVertical: 1,
    alignItems: 'center',
  },
  beforeLabelText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  copy: { paddingHorizontal: 16, paddingTop: 12 },
  actions: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { flex: 1 },
  buttonContent: { minHeight: 44 },
  // Paper's default 24px side margin cuts longer French labels in a half-width button.
  buttonLabel: { marginHorizontal: 8 },
  doneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 16,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 10,
  },
});
