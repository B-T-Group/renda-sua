import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import { SkeletonBone } from '../../common/SkeletonBone';
import { BuyerPriceLine } from '../BuyerPriceHint';
import { earnMoney } from '../../../utils/agentHomeMode';
import type { ReviewQueueEntry } from '../../../types/reviewQueue';
import type { SuggestionDetail } from '../../../hooks/business/useAiSuggestionCards';
import {
  acceptButtonMode,
  acceptEditsFor,
  expectedFieldKeys,
  suggestionFields,
  type AcceptEdits,
  type SuggestionField,
  type SuggestionFieldKey,
} from '../../../utils/aiReview/aiReviewCards';

export interface AiSuggestionCardProps {
  entry: ReviewQueueEntry;
  detail: SuggestionDetail | undefined;
  onAccept: (edits: AcceptEdits) => void;
  onIgnore: () => void;
  onRetry: () => void;
  /** Open the full suggestion screen to edit the text first. */
  onEdit: () => void;
  /** Start with these fields checked (captures only); default all. */
  initialChecked?: SuggestionFieldKey[];
}

/**
 * One item's AI suggestions on Home: only the fields the AI wants to change,
 * now vs suggested, each with a checkbox (all checked to start). Accept
 * applies the checked ones; Ignore keeps everything as it is. Either way the
 * item goes live, as on the full suggestion screen.
 */
export function AiSuggestionCard({
  entry,
  detail,
  onAccept,
  onIgnore,
  onRetry,
  onEdit,
  initialChecked,
}: AiSuggestionCardProps) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, shadows } = useTheme();
  const payload = detail?.state === 'ready' ? detail.payload : null;
  const isApproved =
    (payload?.item?.moderation_status ?? entry.moderation_status) === 'approved';
  const fields = useMemo(() => suggestionFields(payload), [payload]);
  const fieldsKey = fields.map((f) => f.key).join('|');
  const [checked, setChecked] = useState<Set<SuggestionFieldKey>>(new Set());
  useEffect(() => {
    setChecked(
      new Set(initialChecked ?? (fieldsKey ? (fieldsKey.split('|') as SuggestionFieldKey[]) : []))
    );
  }, [fieldsKey, initialChecked]);
  const mode = acceptButtonMode(fields, checked);
  const currency = payload?.item?.currency || 'XAF';
  const money = (n: number | null) => (n == null ? '—' : earnMoney(n, currency, i18n.language || 'en'));

  const toggle = (key: SuggestionFieldKey) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const label = (key: SuggestionFieldKey) =>
    key === 'title'
      ? t('business.dashboard.aiReview.field.title', 'Title')
      : key === 'price'
        ? t('business.dashboard.aiReview.field.price', 'Your price')
        : t('business.dashboard.aiReview.field.description', 'Description');

  const renderField = (field: SuggestionField) => {
    const on = checked.has(field.key);
    const long = field.key === 'description';
    const current = field.key === 'price' ? money(field.current) : field.current || '—';
    const suggested = field.key === 'price' ? money(field.suggested) : field.suggested;
    return (
      <Pressable
        key={field.key}
        onPress={() => toggle(field.key)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={label(field.key) + ': ' + suggested}
        testID={'ai-suggestion-field-' + field.key}
        style={[
          styles.field,
          {
            borderColor: on ? colors.primary.main : colors.divider,
            backgroundColor: on ? colors.primaryHover : colors.surface,
            borderRadius: borderRadius.md,
          },
        ]}
      >
        <View pointerEvents="none">
          <Checkbox.Android status={on ? 'checked' : 'unchecked'} color={colors.primary.main} />
        </View>
        <View style={styles.fieldBody}>
          <Text variant="labelLarge" style={{ color: colors.text.primary, fontWeight: '700' }}>
            {label(field.key)}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }} numberOfLines={long ? 2 : 1}>
            {t('business.dashboard.aiReview.now', 'Now: {{value}}', { value: current })}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: on ? colors.primary.main : colors.text.primary, fontWeight: '600', marginTop: 2 }}
            numberOfLines={long ? 4 : 2}
          >
            {t('business.dashboard.aiReview.suggested', 'Suggested: {{value}}', { value: suggested })}
          </Text>
          {field.key === 'price' ? (
            <BuyerPriceLine
              price={on ? field.suggested : field.current}
              currency={currency}
              testID="ai-suggestion-buyer-price"
            />
          ) : null}
        </View>
      </Pressable>
    );
  };

  const skeleton = (
    <View testID="ai-suggestion-loading" style={{ gap: 8 }}>
      {(expectedFieldKeys(entry).length ? expectedFieldKeys(entry) : (['title'] as SuggestionFieldKey[])).map(
        (key) => (
          <View key={key} style={[styles.field, { borderColor: colors.divider, borderRadius: borderRadius.md }]}>
            <SkeletonBone height={20} width={20} borderRadius={4} />
            <View style={[styles.fieldBody, { gap: 6 }]}>
              <SkeletonBone height={12} width="30%" />
              <SkeletonBone height={10} width="70%" />
              <SkeletonBone height={12} width="85%" />
            </View>
          </View>
        )
      )}
    </View>
  );

  return (
    <View
      testID={'ai-suggestion-card-' + entry.item_id}
      style={[
        styles.card,
        shadows.sm,
        { borderRadius: borderRadius.lg, borderColor: colors.divider, backgroundColor: colors.surface },
      ]}
    >
      <View style={styles.head}>
        {entry.thumbnail_url ? (
          <Image source={{ uri: entry.thumbnail_url }} style={[styles.thumb, { backgroundColor: colors.surfaceInput }]} />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty, { backgroundColor: colors.primaryTint }]}>
            <MaterialCommunityIcons name="package-variant" size={22} color={colors.primary.main} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <View style={[styles.chip, { backgroundColor: colors.accent.tint }]}>
              <MaterialCommunityIcons name="creation" size={12} color={colors.accent.text} />
              <Text style={[styles.chipText, { color: colors.accent.text }]}>
                {t('business.dashboard.aiReview.suggestionChip', 'AI suggestions')}
              </Text>
            </View>
            {isApproved ? (
              <View
                testID="ai-suggestion-approved-chip"
                style={[styles.chip, { backgroundColor: '#E6F4EA' }]}
              >
                <MaterialCommunityIcons name="check-circle-outline" size={12} color="#137333" />
                <Text style={[styles.chipText, { color: '#137333' }]}>
                  {t('business.dashboard.aiReview.approvedLiveChip', 'Approved & live')}
                </Text>
              </View>
            ) : null}
          </View>
          <Text variant="titleSmall" numberOfLines={2} style={{ color: colors.text.primary, fontWeight: '700', marginTop: 4 }}>
            {entry.name}
          </Text>
        </View>
      </View>

      {detail?.state === 'error' ? (
        <View style={styles.errorBox} testID="ai-suggestion-error">
          <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
            {t('business.dashboard.aiReview.loadFailed', 'Couldn’t load these suggestions.')}
          </Text>
          <Button mode="text" onPress={onRetry} compact>
            {t('business.dashboard.aiReview.retry', 'Try again')}
          </Button>
        </View>
      ) : !payload ? (
        skeleton
      ) : (
        <>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginBottom: 8 }}>
            {t('business.dashboard.aiReview.pickHint', 'Tick the changes you want, then accept.')}
          </Text>
          <View style={{ gap: 8 }}>{fields.map(renderField)}</View>
          {fields.length === 0 ? (
            <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
              {t('business.dashboard.aiReview.nothingToChange', 'Nothing to change here.')}
            </Text>
          ) : null}
        </>
      )}

      <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 10 }}>
        {isApproved
          ? t(
              'business.dashboard.aiReview.alreadyLive',
              'Your item is already approved and live. Accept to apply changes, or reject to dismiss.'
            )
          : t('business.dashboard.aiReview.goesLive', 'Your item goes live when you accept or ignore.')}
      </Text>
      <View style={styles.buttons}>
        <Button
          mode="outlined"
          onPress={onIgnore}
          disabled={!payload}
          style={[styles.button, { borderRadius: borderRadius.md }]}
          contentStyle={styles.buttonContent}
          labelStyle={styles.buttonLabel}
          testID={'ai-suggestion-ignore-' + entry.item_id}
        >
          {isApproved
            ? t('business.dashboard.aiReview.reject', 'Reject')
            : t('business.dashboard.aiReview.ignore', 'Ignore')}
        </Button>
        <Button
          mode="contained"
          onPress={() => onAccept(acceptEditsFor(fields, checked))}
          disabled={!payload || mode === 'none'}
          style={[styles.button, { borderRadius: borderRadius.md }]}
          contentStyle={styles.buttonContent}
          labelStyle={styles.buttonLabel}
          testID={'ai-suggestion-accept-' + entry.item_id}
        >
          {mode === 'selected'
            ? t('business.dashboard.aiReview.acceptSelected', 'Accept selected')
            : t('business.dashboard.aiReview.acceptAll', 'Accept all')}
        </Button>
      </View>
      <Button mode="text" onPress={onEdit} compact style={{ marginTop: 4, alignSelf: 'center' }} testID={'ai-suggestion-edit-' + entry.item_id}>
        {t('business.dashboard.aiReview.editFirst', 'Edit before accepting')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  thumb: { width: 52, height: 52, borderRadius: 12 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  chip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  chipText: { fontSize: 11, fontWeight: '700' },
  field: { flexDirection: 'row', alignItems: 'flex-start', borderWidth: 1, padding: 6, paddingRight: 10 },
  fieldBody: { flex: 1, minWidth: 0, paddingTop: 6 },
  errorBox: { alignItems: 'flex-start', paddingVertical: 8 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 10 },
  button: { flex: 1 },
  buttonContent: { minHeight: 44 },
  buttonLabel: { marginHorizontal: 8 },
});
