import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Portal, Snackbar, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import type { BusinessRootStackParamList } from '../../../navigation/types';
import { businessApi } from '../../../services/businessApi';
import type { useAiReadyCards } from '../../../hooks/business/useAiReadyCards';
import { useAiSuggestionCards } from '../../../hooks/business/useAiSuggestionCards';
import type { CleanupReadyCard } from '../../../utils/aiReady/aiReadyCards';
import type { ReviewQueueEntry } from '../../../types/reviewQueue';
import { runOptimistic, type AcceptEdits } from '../../../utils/aiReview/aiReviewCards';
import { AiReviewCarousel } from './AiReviewCarousel';
import { AiPhotoReviewCard } from './AiPhotoReviewCard';
import { AiSuggestionCard } from './AiSuggestionCard';
import { SkeletonBone } from '../../common/SkeletonBone';

type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

export interface BusinessAiReviewSectionProps {
  aiReady: Pick<ReturnType<typeof useAiReadyCards>, 'cleanupCards' | 'dropCleanup'>;
  /** Items with a pending AI proposal (dashboard actions-needed count). */
  pendingSuggestionCount: number;
  /** Re-count the to-do list once the last suggestion is done. */
  onSuggestionsEmptied?: () => void;
}

const photoKey = (c: CleanupReadyCard) => c.id;
const entryKey = (e: ReviewQueueEntry) => e.item_id;

/**
 * Cleaned photos and AI listing suggestions on Home, decided right on the
 * card: the photo carousel reuses the before/after slider, the suggestion
 * carousel shows only the fields the AI wants to change. Cards leave at once
 * and come back with a message when the save fails.
 */
export function BusinessAiReviewSection({
  aiReady,
  pendingSuggestionCount,
  onSuggestionsEmptied,
}: BusinessAiReviewSectionProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const navigation = useNavigation<Nav>();
  const [hiddenPhotos, setHiddenPhotos] = useState<Set<string>>(new Set());
  const [snack, setSnack] = useState<string | null>(null);
  const [photoFocus, setPhotoFocus] = useState<{ key: string; nonce: number } | null>(null);
  const [suggestionFocus, setSuggestionFocus] = useState<{ key: string; nonce: number } | null>(null);
  const suggestions = useAiSuggestionCards({
    pendingCount: pendingSuggestionCount,
    onEmptied: onSuggestionsEmptied,
  });

  const photos = useMemo(
    () => aiReady.cleanupCards.filter((c) => !hiddenPhotos.has(c.id)),
    [aiReady.cleanupCards, hiddenPhotos]
  );

  const failedCopy = t(
    'business.dashboard.aiReview.saveFailed',
    'Couldn’t save that. The card is back so you can try again.'
  );

  const decidePhoto = useCallback(
    (card: CleanupReadyCard, accept: boolean) => {
      void runOptimistic({
        hide: () => setHiddenPhotos((prev) => new Set(prev).add(card.id)),
        request: () =>
          accept
            ? businessApi.aiImageCleanup.accept(card.id)
            : businessApi.aiImageCleanup.reject(card.id),
        restore: () =>
          setHiddenPhotos((prev) => {
            const next = new Set(prev);
            next.delete(card.id);
            return next;
          }),
        onError: () => {
          setSnack(failedCopy);
          setPhotoFocus((prev) => ({ key: card.id, nonce: (prev?.nonce ?? 0) + 1 }));
        },
        onSuccess: () => {
          aiReady.dropCleanup(card.id);
          setSnack(
            accept
              ? t('business.dashboard.aiReady.done.accepted', 'Photo updated')
              : t('business.dashboard.aiReady.done.rejected', 'Kept your original photo')
          );
        },
      });
    },
    [aiReady, failedCopy, t]
  );

  const onSuggestionError = useCallback(
    (e: unknown, entry: ReviewQueueEntry) => {
      const message = e instanceof Error && e.message && e.message !== 'Request failed' ? e.message : null;
      setSnack(message ? failedCopy + ' ' + message : failedCopy);
      setSuggestionFocus((prev) => ({ key: entry.item_id, nonce: (prev?.nonce ?? 0) + 1 }));
    },
    [failedCopy]
  );

  const acceptSuggestion = useCallback(
    (itemId: string, edits: AcceptEdits) => {
      void suggestions.accept(itemId, edits, onSuggestionError).then((ok) => {
        if (ok) setSnack(t('business.dashboard.aiReview.acceptedToast', 'Changes saved. Your item is live.'));
      });
    },
    [onSuggestionError, suggestions, t]
  );
  const ignoreSuggestion = useCallback(
    (itemId: string) => {
      void suggestions.ignore(itemId, onSuggestionError).then((ok) => {
        if (ok) setSnack(t('business.dashboard.aiReview.ignoredToast', 'Kept your details. Your item is live.'));
      });
    },
    [onSuggestionError, suggestions, t]
  );

  const { ensureDetail } = suggestions;
  const onActiveSuggestion = useCallback(
    (entry: ReviewQueueEntry | undefined) => {
      if (entry) ensureDetail(entry.item_id);
    },
    [ensureDetail]
  );

  const suggestionsLoading = pendingSuggestionCount > 0 && !suggestions.loaded;
  // The list could not load: keep a way in rather than hiding the suggestions.
  const suggestionsFallback =
    pendingSuggestionCount > 0 && suggestions.failed && suggestions.entries.length === 0;
  const hasAnything =
    photos.length > 0 || suggestions.entries.length > 0 || suggestionsLoading || suggestionsFallback;

  const snackbar = (
    <Portal>
      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={3500} testID="ai-review-snack">
        {snack}
      </Snackbar>
    </Portal>
  );

  if (!hasAnything) return snackbar;

  return (
    <View testID="home-ai-review" style={{ marginBottom: spacing.md }}>
      <View style={styles.head}>
        <Text variant="labelLarge" style={{ color: colors.text.secondary, letterSpacing: 0.6, fontWeight: '700' }}>
          {t('business.dashboard.aiReview.sectionTitle', 'Ready for you')}
        </Text>
        <Pressable
          onPress={() => navigation.navigate('BusinessReviewQueue')}
          hitSlop={8}
          accessibilityRole="button"
          testID="home-ai-review-see-all"
        >
          <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
            {t('business.dashboard.aiReview.seeAll', 'See all')}
          </Text>
        </Pressable>
      </View>

      {photos.length > 0 ? (
        <AiReviewCarousel
          testID="home-ai-photos"
          label={t('business.dashboard.aiReview.photosTitle', 'Cleaned photos to check')}
          data={photos}
          keyOf={photoKey}
          focus={photoFocus}
          renderItem={(card, ctx) => (
            <AiPhotoReviewCard
              card={card}
              width={ctx.width}
              setSwipeLocked={ctx.setSwipeLocked}
              onAccept={() => decidePhoto(card, true)}
              onReject={() => decidePhoto(card, false)}
            />
          )}
        />
      ) : null}

      {suggestions.entries.length > 0 ? (
        <AiReviewCarousel
          testID="home-ai-suggestions"
          label={t('business.dashboard.aiReview.suggestionsTitle', 'AI suggestions for your items')}
          data={suggestions.entries}
          keyOf={entryKey}
          focus={suggestionFocus}
          onActiveChange={onActiveSuggestion}
          renderItem={(entry) => (
            <AiSuggestionCard
              entry={entry}
              detail={suggestions.details[entry.item_id]}
              onAccept={(edits) => acceptSuggestion(entry.item_id, edits)}
              onIgnore={() => ignoreSuggestion(entry.item_id)}
              onRetry={() => ensureDetail(entry.item_id, true)}
              onEdit={() => navigation.navigate('BusinessItemAiProposal', { itemId: entry.item_id })}
            />
          )}
        />
      ) : suggestionsLoading ? (
        <View
          testID="home-ai-suggestions-loading"
          style={[styles.loading, { borderColor: colors.divider, borderRadius: borderRadius.lg, backgroundColor: colors.surface }]}
        >
          <SkeletonBone height={16} width="55%" />
          <SkeletonBone height={52} width="100%" borderRadius={12} />
          <SkeletonBone height={44} width="100%" borderRadius={12} />
        </View>
      ) : suggestionsFallback ? (
        <Pressable
          onPress={() => navigation.navigate('BusinessReviewQueue')}
          accessibilityRole="button"
          testID="home-ai-suggestions-fallback"
          style={[styles.fallback, { borderColor: colors.divider, borderRadius: borderRadius.lg, backgroundColor: colors.surface }]}
        >
          <MaterialCommunityIcons name="creation" size={22} color={colors.primary.main} />
          <Text variant="bodyMedium" style={{ color: colors.text.primary, flex: 1, fontWeight: '600' }}>
            {t('business.dashboard.aiReview.fallback', 'AI suggestions are ready to review')}
          </Text>
          <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
            {t('business.dashboard.aiReview.review', 'Review')}
          </Text>
        </Pressable>
      ) : null}
      {snackbar}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  loading: { borderWidth: 1, padding: 12, gap: 10, marginBottom: 16 },
  fallback: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, padding: 14, marginBottom: 16 },
});
