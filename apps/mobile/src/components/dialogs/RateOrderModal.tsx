import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, IconButton, Text, TextInput } from 'react-native-paper';
import { AppModal } from '../common/AppModal';
import { StarRatingInput } from '../common/StarRatingInput';
import { QuickCommentChips } from '../rating/QuickCommentChips';
import { RatingAgentHeader } from '../rating/RatingAgentHeader';
import { useTheme } from '../../contexts/ThemeContext';
import { agentApi } from '../../services/agentApi';
import { spacing } from '../../theme/spacing';
import type {
  CreateRatingBody,
  OrderRatingEligibility,
} from '../../types/ratingsApi';
import {
  agentQuickCommentsForStars,
  buildComposedComment,
  itemQuickCommentsForStars,
  pruneQuickCommentIds,
  toggleQuickCommentId,
} from '../../utils/ratingQuickComments';

export type RateOrderMode = 'agent' | 'item';

export interface RateOrderModalProps {
  visible: boolean;
  mode: RateOrderMode;
  orderId: string;
  orderNumber: string;
  eligibility: OrderRatingEligibility | null;
  onClose: () => void;
  onSubmitted: () => void;
}

interface RatingEntry {
  rating: number;
  comment: string;
  chipIds: string[];
}

const EMPTY_ENTRY: RatingEntry = { rating: 0, comment: '', chipIds: [] };

type Translate = (key: string, fallback: string) => string;

function agentBodies(
  orderId: string,
  agentId: string | undefined,
  entry: RatingEntry,
  t: Translate
): CreateRatingBody[] {
  if (!agentId || entry.rating < 1) return [];
  const comment = buildComposedComment(
    entry.chipIds,
    agentQuickCommentsForStars(entry.rating),
    entry.comment,
    t
  );
  return [
    {
      orderId,
      ratingType: 'client_to_agent',
      ratedEntityType: 'agent',
      ratedEntityId: agentId,
      rating: entry.rating,
      comment: comment || undefined,
      isPublic: true,
    },
  ];
}

function itemBodies(
  orderId: string,
  items: Array<{ id: string }>,
  entries: Record<string, RatingEntry>,
  t: Translate
): CreateRatingBody[] {
  return items
    .map((item) => ({ item, entry: entries[item.id] ?? EMPTY_ENTRY }))
    .filter(({ entry }) => entry.rating > 0)
    .map(({ item, entry }) => {
      const comment = buildComposedComment(
        entry.chipIds,
        itemQuickCommentsForStars(entry.rating),
        entry.comment,
        t
      );
      return {
        orderId,
        ratingType: 'client_to_item' as const,
        ratedEntityType: 'item' as const,
        ratedEntityId: item.id,
        rating: entry.rating,
        comment: comment || undefined,
        isPublic: true,
      };
    });
}

/** Fullscreen flow: client rates the delivery agent (immediately) or the order items (after the unlock delay). */
export function RateOrderModal({
  visible,
  mode,
  orderId,
  orderNumber,
  eligibility,
  onClose,
  onSubmitted,
}: RateOrderModalProps) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [agentEntry, setAgentEntry] = useState<RatingEntry>(EMPTY_ENTRY);
  const [itemEntries, setItemEntries] = useState<Record<string, RatingEntry>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!visible) return;
    setAgentEntry(EMPTY_ENTRY);
    setItemEntries({});
    setSavedItemIds(new Set());
    setSubmitError(null);
  }, [visible, mode]);

  const unratedItems = (eligibility?.items ?? []).filter(
    (i) => !i.rated && !savedItemIds.has(i.id)
  );

  const agentChips = useMemo(
    () => agentQuickCommentsForStars(agentEntry.rating),
    [agentEntry.rating]
  );

  const setAgentRating = (rating: number) => {
    setAgentEntry((prev) => ({
      ...prev,
      rating,
      chipIds: pruneQuickCommentIds(prev.chipIds, agentQuickCommentsForStars(rating)),
    }));
  };

  const setItemEntry = (itemId: string, patch: Partial<RatingEntry>) => {
    setItemEntries((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? EMPTY_ENTRY), ...patch },
    }));
  };

  const setItemRating = (itemId: string, rating: number) => {
    setItemEntries((prev) => {
      const current = prev[itemId] ?? EMPTY_ENTRY;
      return {
        ...prev,
        [itemId]: {
          ...current,
          rating,
          chipIds: pruneQuickCommentIds(
            current.chipIds,
            itemQuickCommentsForStars(rating)
          ),
        },
      };
    });
  };

  const buildBodies = useCallback((): CreateRatingBody[] => {
    if (mode === 'agent') {
      return agentBodies(orderId, eligibility?.agentId, agentEntry, t);
    }
    return itemBodies(orderId, unratedItems, itemEntries, t);
  }, [agentEntry, eligibility?.agentId, itemEntries, mode, orderId, t, unratedItems]);

  const canSubmit = buildBodies().length > 0;

  const isDuplicateRatingError = (message: string): boolean =>
    /already (rated|exists)|duplicate/i.test(message);

  const submitOne = useCallback(
    async (body: CreateRatingBody): Promise<{ ok: boolean; message: string }> => {
      try {
        const res = await agentApi.ratings.create(body);
        if (res.success) return { ok: true, message: '' };
        const message = res.message ?? '';
        return { ok: isDuplicateRatingError(message), message };
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        return { ok: isDuplicateRatingError(message), message };
      }
    },
    []
  );

  const submit = useCallback(async () => {
    setSubmitting(true);
    setSubmitError(null);
    const failures: string[] = [];
    for (const body of buildBodies()) {
      const { ok, message } = await submitOne(body);
      if (ok && mode === 'item') {
        setSavedItemIds((prev) => new Set(prev).add(body.ratedEntityId));
      }
      if (!ok) failures.push(message);
    }
    setSubmitting(false);
    if (failures.length > 0) {
      setSubmitError(
        failures[0] || t('rating.submitFailed', 'Could not save rating.')
      );
      return;
    }
    onSubmitted();
    onClose();
  }, [buildBodies, mode, onClose, onSubmitted, submitOne, t]);

  const handleClose = useCallback(() => {
    if (submitting) return;
    const hadPartialSave = savedItemIds.size > 0;
    onClose();
    if (hadPartialSave) onSubmitted();
  }, [onClose, onSubmitted, savedItemIds, submitting]);

  const title =
    mode === 'agent'
      ? t('rating.rateAgentTitle', 'Rate your delivery agent')
      : t('rating.rateItemsTitle', 'Rate your items');

  return (
    <AppModal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={[
          styles.screen,
          { width, height, backgroundColor: colors.surface, paddingTop: insets.top },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.header, { borderBottomColor: colors.divider }]}>
          <IconButton
            icon="close"
            onPress={handleClose}
            disabled={submitting}
            accessibilityLabel={t('common.close', 'Close')}
          />
          <View style={styles.headerText}>
            <Text variant="titleMedium" style={{ color: colors.text.primary }} numberOfLines={1}>
              {title}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('rating.orderRef', 'Order #{{orderNumber}}', { orderNumber })}
            </Text>
          </View>
        </View>

        <ScrollView
          style={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {mode === 'agent' ? (
            <>
              <RatingAgentHeader agent={eligibility?.agent} />
              <Text variant="bodyMedium" style={[styles.hint, { color: colors.text.secondary }]}>
                {t('rating.rateAgentHint', 'How was your delivery experience?')}
              </Text>
              <StarRatingInput
                value={agentEntry.rating}
                onChange={setAgentRating}
                disabled={submitting}
              />
              {agentChips.length > 0 ? (
                <View style={styles.chipsBlock}>
                  <Text
                    variant="labelLarge"
                    style={{ color: colors.text.secondary, marginBottom: spacing.xs }}
                  >
                    {t('rating.quickComments.label', 'Quick comments')}
                  </Text>
                  <QuickCommentChips
                    comments={agentChips}
                    selectedIds={agentEntry.chipIds}
                    onToggle={(id) =>
                      setAgentEntry((prev) => ({
                        ...prev,
                        chipIds: toggleQuickCommentId(prev.chipIds, id),
                      }))
                    }
                    disabled={submitting}
                  />
                </View>
              ) : null}
              <TextInput
                mode="outlined"
                label={t('rating.commentLabel', 'Comment (optional)')}
                value={agentEntry.comment}
                onChangeText={(comment) => setAgentEntry((prev) => ({ ...prev, comment }))}
                multiline
                numberOfLines={3}
                disabled={submitting}
                style={styles.comment}
              />
            </>
          ) : unratedItems.length === 0 ? (
            <Text variant="bodyMedium" style={{ color: colors.text.secondary, textAlign: 'center' }}>
              {t('rating.allItemsRated', 'You have already rated all items in this order.')}
            </Text>
          ) : (
            unratedItems.map((item) => {
              const entry = itemEntries[item.id] ?? EMPTY_ENTRY;
              const chips = itemQuickCommentsForStars(entry.rating);
              return (
                <View
                  key={item.id}
                  style={[styles.block, { borderColor: colors.divider, borderRadius: borderRadius.md }]}
                >
                  <Text
                    variant="titleMedium"
                    style={{ color: colors.text.primary, marginBottom: 8 }}
                    numberOfLines={2}
                  >
                    {item.name}
                  </Text>
                  <StarRatingInput
                    value={entry.rating}
                    onChange={(rating) => setItemRating(item.id, rating)}
                    disabled={submitting}
                    size={30}
                  />
                  {chips.length > 0 ? (
                    <View style={styles.chipsBlock}>
                      <Text
                        variant="labelLarge"
                        style={{ color: colors.text.secondary, marginBottom: spacing.xs }}
                      >
                        {t('rating.quickComments.label', 'Quick comments')}
                      </Text>
                      <QuickCommentChips
                        comments={chips}
                        selectedIds={entry.chipIds}
                        onToggle={(id) =>
                          setItemEntry(item.id, {
                            chipIds: toggleQuickCommentId(entry.chipIds, id),
                          })
                        }
                        disabled={submitting}
                      />
                    </View>
                  ) : null}
                  <TextInput
                    mode="outlined"
                    label={t('rating.commentLabel', 'Comment (optional)')}
                    value={entry.comment}
                    onChangeText={(comment) => setItemEntry(item.id, { comment })}
                    multiline
                    numberOfLines={2}
                    disabled={submitting}
                    style={styles.comment}
                  />
                </View>
              );
            })
          )}

          {submitError ? (
            <Text variant="bodySmall" style={{ color: colors.error.main, marginTop: spacing.xs }}>
              {submitError}
            </Text>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.footer,
            { borderTopColor: colors.divider, paddingBottom: Math.max(insets.bottom, spacing.md) },
          ]}
        >
          <Button
            mode="contained"
            onPress={() => void submit()}
            loading={submitting}
            disabled={!canSubmit || submitting}
            contentStyle={styles.submitContent}
          >
            {t('rating.submit', 'Submit rating')}
          </Button>
        </View>
      </KeyboardAvoidingView>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { flex: 1, minWidth: 0 },
  body: { flex: 1 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xl },
  hint: { textAlign: 'center', marginBottom: spacing.sm },
  chipsBlock: { marginTop: spacing.md },
  comment: { marginTop: spacing.sm },
  block: { borderWidth: 1, padding: spacing.md, marginBottom: spacing.sm },
  footer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  submitContent: { paddingVertical: spacing.xxs },
});
