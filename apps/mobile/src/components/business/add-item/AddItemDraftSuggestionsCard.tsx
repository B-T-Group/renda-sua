import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { UseDraftSuggestionsResult } from '../../../hooks/business/useDraftSuggestions';
import type { PhotoQualityWarning } from '../../../utils/photoQuality';

/** The photo a replace suggestion points at; the retake flow only needs these. */
export type ReplacePhotoTarget = Pick<
  PhotoQualityWarning,
  'imageId' | 'imageUrl' | 'isMain'
>;
import {
  deriveDraftSuggestionItems,
  isDraftCleanupRunning,
} from '../../../utils/draftSuggestions';

export interface AddItemDraftSuggestionsCardProps {
  draftSuggestions: UseDraftSuggestionsResult;
  /** Current draft title; a suggested title identical to it is hidden. */
  currentTitle?: string | null;
  /** Current draft description; a suggested description identical to it is hidden. */
  currentDescription?: string | null;
  /**
   * Opens the existing retake flow (camera or library) for a photo the AI asks
   * to replace. Without it the suggestion is shown without a Replace button.
   */
  onReplacePhoto?: (photo: ReplacePhotoTarget) => void;
  /** Photo currently being replaced by the retake flow. */
  replacingPhotoId?: string | null;
  /** Hide replace-photo alerts when rendered by the unified photo warning card. */
  hideReplaceActions?: boolean;
  /** Hide title/description suggestions when rendered inline under their fields. */
  hideFieldSuggestions?: boolean;
  disabled?: boolean;
}

/**
 * Shows actionable pre-publish AI suggestions, ready cleaned photos, and
 * open photo cleanup status on the Check & Publish step. Renders nothing
 * when there is nothing to act on so the screen stays uncluttered.
 */
export function AddItemDraftSuggestionsCard({
  draftSuggestions,
  currentTitle,
  currentDescription,
  onReplacePhoto,
  replacingPhotoId,
  hideReplaceActions = false,
  hideFieldSuggestions = false,
  disabled,
}: AddItemDraftSuggestionsCardProps) {
  const [keptPhotoIds, setKeptPhotoIds] = useState<string[]>([]);
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius, shadows } = useTheme();
  const {
    view,
    busyKey,
    error,
    applyField,
    dismissSuggestion,
    startCleanup,
    acceptCleanedPhoto,
    rejectCleanedPhoto,
  } = draftSuggestions;
  const derived = useMemo(
    () =>
      deriveDraftSuggestionItems(view, {
        title: currentTitle,
        description: currentDescription,
      }),
    [view, currentTitle, currentDescription]
  );

  const visibleReplaceActions = hideReplaceActions
    ? []
    : derived.replaceRequiredActions.filter(
        (act) => !keptPhotoIds.includes(act.imageId)
      );
  const showTitle = !hideFieldSuggestions && Boolean(derived.pendingTitle);
  const showDescription =
    !hideFieldSuggestions && Boolean(derived.pendingDescription);

  const cleanup = draftSuggestions.cleanup ?? null;
  const runningCleanup = Boolean(cleanup && !cleanup.timedOut);
  const serverCleanupRunning = isDraftCleanupRunning(view);
  const readyIds = new Set(
    derived.readyCleanedPhotos.map((p) => p.itemImageId)
  );
  const cleanupPhotoIds = runningCleanup ? (cleanup?.imageIds ?? []) : [];
  const visibleCleanup = cleanupPhotoIds.filter((id) => !readyIds.has(id));
  const pendingCleanupActions = cleanup ? [] : derived.pendingCleanupActions;
  const photoUri = (id: string) =>
    draftSuggestions.photoUris?.[id] ||
    view?.photoQuality?.find((p) => p.imageId === id)?.imageUrl ||
    '';

  if (
    (!derived.hasAnyContent && !cleanup) ||
    (visibleReplaceActions.length === 0 &&
      !showTitle &&
      !showDescription &&
      pendingCleanupActions.length === 0 &&
      derived.readyCleanedPhotos.length === 0 &&
      !cleanup &&
      !serverCleanupRunning)
  ) {
    return null;
  }

  const isBusy = Boolean(busyKey);

  return (
    <View
      testID="draft-suggestions-card"
      style={[
        styles.card,
        shadows.sm,
        swiftRadius.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          padding: spacing.md,
          marginTop: spacing.md,
          gap: spacing.sm,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <MaterialCommunityIcons
          name="auto-fix"
          size={18}
          color={colors.primary.main}
        />
        <Text
          variant="titleSmall"
          style={{
            color: colors.text.primary,
            fontFamily: fontFamily.semibold,
            flex: 1,
          }}
        >
          {t(
            'business.addItem.draftSuggestions.title',
            'Suggestions before you publish'
          )}
        </Text>
      </View>

      {error ? (
        <Text
          testID="draft-suggestions-error"
          variant="bodySmall"
          style={{ color: colors.error.main }}
        >
          {error}
        </Text>
      ) : null}

      {visibleReplaceActions.map((act) => {
          const photo = view?.photoQuality?.find(
            (p) => p.imageId === act.imageId
          );
          const replacing = replacingPhotoId === act.imageId;
          const locked = Boolean(disabled) || Boolean(replacingPhotoId);
          return (
            <View
              key={`replace-${act.imageId}`}
              testID={`draft-suggestion-replace-${act.imageId}`}
              style={[
                styles.replaceBlock,
                {
                  backgroundColor: colors.warningTint,
                  borderLeftColor: colors.warning.main,
                  padding: spacing.sm,
                  gap: spacing.sm,
                },
              ]}
            >
              <View style={[styles.replaceRow, { gap: spacing.sm }]}>
                {photo?.imageUrl ? (
                  <Image
                    source={{ uri: photo.imageUrl }}
                    style={styles.replaceThumb}
                    testID={`draft-suggestion-replace-thumb-${act.imageId}`}
                  />
                ) : (
                  <MaterialCommunityIcons
                    name="image-outline"
                    size={22}
                    color={colors.warning.dark}
                  />
                )}
                <View style={styles.replaceCopy}>
                  <Text
                    variant="titleSmall"
                    style={{
                      color: colors.text.primary,
                      fontFamily: fontFamily.semibold,
                    }}
                  >
                    {t(
                      'business.addItem.draftSuggestions.replacePhotoTitle',
                      'Use a clearer photo to get approved faster'
                    )}
                  </Text>
                  <Text
                    variant="bodyMedium"
                    style={{ color: colors.text.primary }}
                  >
                    {t(
                      'business.addItem.draftSuggestions.replacePhotoBody',
                      'Show the whole product, well lit, on a plain background.'
                    )}
                  </Text>
                </View>
              </View>
              <View style={styles.actionsRow}>
                {onReplacePhoto ? (
                  <Button
                    testID={`draft-suggestion-replace-photo-${act.imageId}`}
                    mode="outlined"
                    compact
                    textColor={colors.text.primary}
                    style={{ borderColor: colors.borderStrong }}
                    disabled={locked}
                    loading={replacing}
                    onPress={() =>
                      onReplacePhoto({
                        imageId: act.imageId,
                        imageUrl: photo?.imageUrl ?? '',
                        isMain: photo?.isMain ?? false,
                      })
                    }
                  >
                    {t(
                      'business.addItem.draftSuggestions.replacePhoto',
                      'Replace photo'
                    )}
                  </Button>
                ) : null}
                <Button
                  testID={`draft-suggestion-keep-photo-${act.imageId}`}
                  mode="text"
                  compact
                  textColor={colors.text.primary}
                  disabled={locked}
                  onPress={() =>
                    setKeptPhotoIds((prev) => [...prev, act.imageId])
                  }
                >
                  {t('photoQuality.useAnyway', 'Use anyway')}
                </Button>
              </View>
            </View>
          );
        })}

      {showTitle ? (
        <View
          testID="draft-suggestion-title"
          style={[
            styles.block,
            {
              backgroundColor: colors.background,
              borderColor: colors.divider,
            },
          ]}
        >
          <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
            {t(
              'business.addItem.draftSuggestions.proposedTitle',
              'Suggested title'
            )}
          </Text>
          <Text
            variant="bodyMedium"
            style={{
              color: colors.text.primary,
              fontFamily: fontFamily.semibold,
            }}
          >
            {derived.pendingTitle}
          </Text>
          <View style={styles.actionsRow}>
            <Button
              testID="draft-suggestion-apply-title"
              mode="contained-tonal"
              compact
              disabled={isBusy}
              loading={busyKey === 'apply:title'}
              onPress={() => void applyField('title')}
            >
              {t('business.addItem.draftSuggestions.apply', 'Apply')}
            </Button>
            <Button
              testID="draft-suggestion-dismiss-title"
              mode="text"
              compact
              disabled={isBusy}
              loading={busyKey === 'dismiss:title'}
              onPress={() => void dismissSuggestion('title')}
            >
              {t('business.addItem.draftSuggestions.dismiss', 'Dismiss')}
            </Button>
          </View>
        </View>
      ) : null}

      {showDescription ? (
        <View
          testID="draft-suggestion-description"
          style={[
            styles.block,
            {
              backgroundColor: colors.background,
              borderColor: colors.divider,
            },
          ]}
        >
          <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
            {t(
              'business.addItem.draftSuggestions.proposedDescription',
              'Suggested description'
            )}
          </Text>
          <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
            {derived.pendingDescription}
          </Text>
          <View style={styles.actionsRow}>
            <Button
              testID="draft-suggestion-apply-description"
              mode="contained-tonal"
              compact
              disabled={isBusy}
              loading={busyKey === 'apply:description'}
              onPress={() => void applyField('description')}
            >
              {t('business.addItem.draftSuggestions.apply', 'Apply')}
            </Button>
            <Button
              testID="draft-suggestion-dismiss-description"
              mode="text"
              compact
              disabled={isBusy}
              loading={busyKey === 'dismiss:description'}
              onPress={() => void dismissSuggestion('description')}
            >
              {t('business.addItem.draftSuggestions.dismiss', 'Dismiss')}
            </Button>
          </View>
        </View>
      ) : null}

      {pendingCleanupActions.map((act) => (
        <View
          key={`cleanup-${act.imageId}`}
          testID={`draft-suggestion-cleanup-${act.imageId}`}
          style={[
            styles.block,
            {
              backgroundColor: colors.background,
              borderColor: colors.divider,
            },
          ]}
        >
          <View style={styles.rowHeader}>
            {photoUri(act.imageId) ? (
              <Image
                source={{ uri: photoUri(act.imageId) }}
                style={styles.offerThumb}
                testID={'draft-suggestion-cleanup-thumb-' + act.imageId}
              />
            ) : null}
            <Text
              variant="labelMedium"
              style={{ color: colors.text.secondary, flex: 1 }}
            >
              {t(
                'business.addItem.draftSuggestions.cleanupPhotoTitle',
                'Optional photo cleanup'
              )}
            </Text>
          </View>
          <Text variant="bodySmall" style={{ color: colors.text.primary }}>
            {act.note?.trim() ||
              t(
                'business.addItem.draftSuggestions.cleanupPhotoBody',
                'Clean up the background and lighting on this photo (optional, uses an AI token).'
              )}
          </Text>
          <View style={styles.actionsRow}>
            <Button
              testID={`draft-suggestion-start-cleanup-${act.imageId}`}
              mode="contained-tonal"
              compact
              disabled={isBusy}
              loading={busyKey === `cleanup:${act.imageId}`}
              onPress={() => void startCleanup(act.imageId)}
            >
              {t(
                'business.addItem.draftSuggestions.cleanPhotoOptional',
                'Clean photo (optional)'
              )}
            </Button>
            <Button
              testID={`draft-suggestion-dismiss-cleanup-${act.imageId}`}
              mode="text"
              compact
              disabled={isBusy}
              loading={busyKey === `dismiss:image:${act.imageId}`}
              onPress={() => void dismissSuggestion('image', act.imageId)}
            >
              {t('business.addItem.draftSuggestions.dismiss', 'Dismiss')}
            </Button>
          </View>
        </View>
      ))}

      {visibleCleanup.map((imageId) => {
        const uri = photoUri(imageId);
        return (
          <View
            key={'cleaning-' + imageId}
            testID={'draft-cleaning-' + imageId}
            accessibilityLiveRegion="polite"
            style={[
              styles.block,
              styles.cleaningBlock,
              {
                backgroundColor: colors.primaryTint,
                borderColor: colors.divider,
              },
            ]}
          >
            <View
              style={[
                styles.cleaningPhoto,
                { backgroundColor: colors.surface },
              ]}
            >
              {uri ? (
                <Image source={{ uri }} style={styles.cleaningImage} />
              ) : null}
              <View
                testID={'draft-cleaning-overlay-' + imageId}
                style={[StyleSheet.absoluteFill, styles.cleaningOverlay]}
              >
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            </View>
            <View style={styles.replaceCopy}>
              <Text
                variant="titleSmall"
                style={{
                  color: colors.text.primary,
                  fontFamily: fontFamily.semibold,
                }}
              >
                {t(
                  'business.addItem.draftSuggestions.cleaningUp',
                  'Cleaning up…'
                )}
              </Text>
              <Text variant="bodySmall" style={{ color: colors.text.primary }}>
                {t(
                  'business.addItem.draftSuggestions.cleaningUpBody',
                  'The cleaned photo will appear here when it’s ready.'
                )}
              </Text>
            </View>
          </View>
        );
      })}

      {runningCleanup && cleanupPhotoIds.length === 0 ? (
        <View
          testID="draft-cleaning-unknown"
          accessibilityLiveRegion="polite"
          style={[styles.statusRow, { backgroundColor: colors.primaryTint }]}
        >
          <ActivityIndicator size="small" color={colors.primary.main} />
          <Text
            variant="titleSmall"
            style={{
              color: colors.text.primary,
              fontFamily: fontFamily.semibold,
              flex: 1,
            }}
          >
            {t('business.addItem.draftSuggestions.cleaningUp', 'Cleaning up…')}
          </Text>
        </View>
      ) : null}

      {derived.readyCleanedPhotos.map((photo) => (
        <View
          key={photo.resultId}
          testID={`draft-ready-cleaned-${photo.resultId}`}
          style={[
            styles.block,
            {
              backgroundColor: colors.background,
              borderColor: colors.divider,
            },
          ]}
        >
          <Text variant="labelMedium" style={{ color: colors.text.primary }}>
            {t(
              'business.addItem.draftSuggestions.cleanedPhotoReady',
              'Cleaned photo ready'
            )}
          </Text>
          <View style={styles.photoCompareRow}>
            {photo.originalImageUrl ? (
              <View style={styles.photoThumbWrap}>
                <Image
                  source={{ uri: photo.originalImageUrl }}
                  style={styles.photoThumb}
                />
                <Text
                  variant="labelSmall"
                  style={{ color: colors.text.secondary, marginTop: 4 }}
                >
                  {t('business.addItem.draftSuggestions.originalLabel', 'Original')}
                </Text>
              </View>
            ) : null}
            {photo.cleanedImageUrl ? (
              <View style={styles.photoThumbWrap}>
                <Image
                  source={{ uri: photo.cleanedImageUrl }}
                  style={styles.photoThumb}
                />
                <Text
                  variant="labelSmall"
                  style={{ color: colors.primary.main, marginTop: 4 }}
                >
                  {t('business.addItem.draftSuggestions.cleanedLabel', 'Cleaned')}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.actionsRow}>
            <Button
              testID={`draft-ready-accept-${photo.resultId}`}
              mode="contained"
              compact
              disabled={isBusy}
              loading={busyKey === `accept:${photo.resultId}`}
              onPress={() => void acceptCleanedPhoto(photo)}
            >
              {t('business.addItem.draftSuggestions.useThis', 'Use this')}
            </Button>
            <Button
              testID={`draft-ready-reject-${photo.resultId}`}
              mode="outlined"
              compact
              disabled={isBusy}
              loading={busyKey === `reject:${photo.resultId}`}
              onPress={() => void rejectCleanedPhoto(photo)}
            >
              {t(
                'business.addItem.draftSuggestions.keepOriginal',
                'Keep original'
              )}
            </Button>
          </View>
        </View>
      ))}

      {!runningCleanup &&
      (cleanup?.timedOut ||
        (serverCleanupRunning && derived.readyCleanedPhotos.length === 0)) ? (
        <View
          testID="draft-cleanup-running-status"
          style={[styles.statusRow, { backgroundColor: colors.primaryTint }]}
        >
          <ActivityIndicator size="small" color={colors.primary.main} />
          <Text
            variant="bodySmall"
            style={{ color: colors.text.secondary, flex: 1 }}
          >
            {t(
              'business.addItem.draftSuggestions.cleanupRunning',
              'Photo cleanup is still running. You can publish now and your listing will finish automatically once it’s done.'
            )}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  block: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    gap: 6,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  photoCompareRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  photoThumbWrap: {
    flex: 1,
    alignItems: 'center',
  },
  photoThumb: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 8,
    resizeMode: 'cover',
  },
  replaceBlock: {
    borderRadius: 10,
    borderLeftWidth: 4,
  },
  replaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  replaceCopy: {
    flex: 1,
    gap: 2,
  },
  replaceThumb: {
    width: 56,
    height: 56,
    borderRadius: 8,
    resizeMode: 'cover',
  },
  offerThumb: { width: 40, height: 40, borderRadius: 6, resizeMode: 'cover' },
  cleaningBlock: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cleaningPhoto: { width: 88, height: 88, borderRadius: 8, overflow: 'hidden' },
  cleaningImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  cleaningOverlay: {
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 10,
    padding: 10,
  },
});
