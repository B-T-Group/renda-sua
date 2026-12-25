import React, { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { UseDraftSuggestionsResult } from '../../../hooks/business/useDraftSuggestions';
import { deriveDraftSuggestionItems } from '../../../utils/draftSuggestions';

export interface AddItemDraftSuggestionsCardProps {
  draftSuggestions: UseDraftSuggestionsResult;
  /** Current draft title; a suggested title identical to it is hidden. */
  currentTitle?: string | null;
  /** Current draft description; a suggested description identical to it is hidden. */
  currentDescription?: string | null;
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
}: AddItemDraftSuggestionsCardProps) {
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

  if (!derived.hasAnyContent) {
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

      {derived.replaceRequiredActions.map((act) => (
        <View
          key={`replace-${act.imageId}`}
          testID={`draft-suggestion-replace-${act.imageId}`}
          style={[
            styles.block,
            {
              backgroundColor: colors.warning.light,
              borderColor: colors.warning.main,
            },
          ]}
        >
          <View style={styles.rowHeader}>
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={18}
              color={colors.warning.dark}
            />
            <Text
              variant="labelLarge"
              style={{ color: colors.warning.dark, flex: 1 }}
            >
              {t(
                'business.addItem.draftSuggestions.replacePhotoTitle',
                'Replace photo for instant approval'
              )}
            </Text>
          </View>
          <Text variant="bodySmall" style={{ color: colors.text.primary }}>
            {act.note?.trim() ||
              t(
                'business.addItem.draftSuggestions.replacePhotoBody',
                'This photo needs to be replaced before the listing can be approved automatically.'
              )}
          </Text>
        </View>
      ))}

      {derived.pendingTitle ? (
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

      {derived.pendingDescription ? (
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

      {derived.pendingCleanupActions.map((act) => (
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
          <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
            {t(
              'business.addItem.draftSuggestions.cleanupPhotoTitle',
              'Optional photo cleanup'
            )}
          </Text>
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
              {t(
                'business.addItem.draftSuggestions.useCleanedPhoto',
                'Use cleaned photo'
              )}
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

      {derived.openCleanupJobStatus ? (
        <View
          testID="draft-cleanup-running-status"
          style={[
            styles.statusRow,
            { backgroundColor: colors.primaryTint },
          ]}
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
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 10,
    padding: 10,
  },
});
