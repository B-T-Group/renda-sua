import React, { useMemo } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { StatusPill } from '../common/StatusPill';
import { clientTableLabel, tableCore } from '../../utils/orderTable';
import type {
  ClientHomeOrderCardModel,
  ClientHomeOrderCardUrgency,
} from '../../utils/buildClientHomeOrderCardModel';

export interface ClientHomeOrderCardProps {
  model: ClientHomeOrderCardModel;
  width: number;
  onPressCard: () => void;
  onPressCta: () => void;
  ctaLoading?: boolean;
  /** Eat-in "I'm here" (or the checked-in state), shown above the main button. */
  arrival?: React.ReactNode;
  /** The order has no real action to take, so the arrival control stands in for the "View order" button. */
  arrivalReplacesCta?: boolean;
  /** Eat-in order, for the small table chip next to the status pill (only shown when the kitchen gave a table). */
  tableOrder?: {
    eat_in?: boolean | null;
    eat_in_unavailable?: boolean | null;
    table_label?: string | null;
  } | null;
  /** Compact Home card (redesign): status, item and store, a progress track and a slim button. */
  compact?: boolean;
  /** Compact only: journey progress, 0-based active step and step count. */
  progress?: { active: number; steps: number } | null;
  /** Compact only: small label next to the status, e.g. "In progress · 1". */
  compactLabel?: string | null;
}

const THUMB = 52;

function urgencyBorder(
  urgency: ClientHomeOrderCardUrgency,
  colors: ReturnType<typeof useTheme>['colors']
): string {
  if (urgency === 'warning') return colors.warning.main;
  if (urgency === 'primary') return colors.primary.main;
  if (urgency === 'info') return colors.info.main;
  return colors.divider;
}

export function ClientHomeOrderCard({
  model,
  width,
  onPressCard,
  onPressCta,
  ctaLoading = false,
  arrival,
  arrivalReplacesCta = false,
  tableOrder,
  compact = false,
  progress = null,
  compactLabel = null,
}: ClientHomeOrderCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const borderColor = urgencyBorder(model.urgency, colors);
  const title = t(model.titleKey, model.titleDefault, model.interpolation);
  const subtitle = t(model.subtitleKey, model.subtitleDefault, model.interpolation);
  const cta = t(model.ctaKey, model.ctaDefault, model.interpolation);
  const itemLine = model.itemLabel
    ? model.extraItemCount > 0
      ? `${model.itemLabel} · ${t('orders.itemSummaryMore', '+{{count}} more', {
          count: model.extraItemCount,
        })}`
      : model.itemLabel
    : '';
  const table = clientTableLabel(tableOrder);
  const tableChip = table
    ? t('orders.eatInTable.tableName', 'Table {{table}}', { table: tableCore(table) })
    : null;
  const cardWidth = useMemo(
    () => Math.max(0, width - spacing.md * 2),
    [width, spacing.md]
  );

  if (compact) {
    const sub = [itemLine, model.businessName].filter(Boolean).join(' · ');
    const showCta = !(arrival && arrivalReplacesCta);
    return (
      <View
        testID="client-home-order-card-compact"
        style={[
          styles.compactCard,
          shadows.sm,
          {
            width: cardWidth,
            marginHorizontal: spacing.md,
            backgroundColor: colors.background.paper,
          },
        ]}
      >
        <View style={[styles.compactAccent, { backgroundColor: colors.accent.main }]} />
        <Pressable
          onPress={onPressCard}
          accessibilityRole="button"
          accessibilityLabel={t(
            'client.home.liveOrders.cardA11y',
            'Order {{number}}, {{title}}',
            { number: model.orderNumber, title }
          )}
          style={({ pressed }) => [styles.compactTop, { opacity: pressed ? 0.9 : 1 }]}
        >
          <View style={[styles.compactThumb, { backgroundColor: colors.divider }]}>
            {model.heroImageUrl ? (
              <Image
                source={{ uri: model.heroImageUrl }}
                style={styles.compactThumbImg}
                resizeMode="cover"
              />
            ) : (
              <MaterialCommunityIcons
                name="package-variant"
                size={22}
                color={colors.text.secondary}
              />
            )}
          </View>
          <View style={styles.compactMid}>
            <View style={styles.compactStatusRow}>
              <Text
                numberOfLines={1}
                style={[styles.compactStatus, { color: colors.text.primary }]}
              >
                {title}
              </Text>
              {compactLabel ? (
                <View style={[styles.compactLabel, { backgroundColor: colors.accent.tint }]}>
                  <Text style={[styles.compactLabelText, { color: colors.accent.text }]}>
                    {compactLabel}
                  </Text>
                </View>
              ) : null}
              {tableChip ? (
                <StatusPill
                  label={tableChip}
                  icon="table-chair"
                  backgroundColor={colors.accent.tint}
                  textColor={colors.accent.text}
                  borderColor={colors.accent.main}
                  compact
                />
              ) : null}
            </View>
            {sub ? (
              <Text numberOfLines={1} style={[styles.compactSub, { color: colors.text.secondary }]}>
                {sub}
              </Text>
            ) : null}
            {progress && progress.steps > 1 ? (
              <View
                style={styles.track}
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 1, max: progress.steps, now: progress.active + 1 }}
              >
                {Array.from({ length: progress.steps }).map((_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.trackSeg,
                      {
                        backgroundColor:
                          i < progress.active
                            ? colors.primary.main
                            : i === progress.active
                              ? colors.accent.main
                              : colors.divider,
                      },
                    ]}
                  />
                ))}
              </View>
            ) : null}
          </View>
          <View style={[styles.compactChevron, { backgroundColor: colors.primaryTint }]}>
            <MaterialCommunityIcons name="chevron-right" size={20} color={colors.primary.main} />
          </View>
        </Pressable>
        {arrival ? <View>{arrival}</View> : null}
        {showCta ? (
          <Pressable
            onPress={onPressCta}
            disabled={ctaLoading}
            accessibilityRole="button"
            accessibilityLabel={cta}
            style={({ pressed }) => [
              styles.compactCta,
              { backgroundColor: colors.primary.main, opacity: pressed || ctaLoading ? 0.75 : 1 },
            ]}
          >
            <Text numberOfLines={1} style={[styles.compactCtaText, { color: colors.primary.contrast }]}>
              {cta}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        shadows.sm,
        {
          width: cardWidth,
          marginHorizontal: spacing.md,
          borderRadius: borderRadius.lg,
          borderColor,
          backgroundColor: colors.background.paper,
        },
      ]}
    >
      <Pressable
        onPress={onPressCard}
        accessibilityRole="button"
        accessibilityLabel={t(
          'client.home.liveOrders.cardA11y',
          'Order {{number}}, {{title}}',
          { number: model.orderNumber, title }
        )}
        style={({ pressed }) => [
          styles.body,
          { opacity: pressed ? 0.96 : 1, padding: spacing.md, paddingBottom: 0 },
        ]}
      >
        <View style={styles.identityRow}>
          <View
            style={[
              styles.thumb,
              {
                borderRadius: borderRadius.sm,
                backgroundColor: colors.divider,
              },
            ]}
          >
            {model.heroImageUrl ? (
              <Image
                source={{ uri: model.heroImageUrl }}
                style={styles.thumbImg}
                resizeMode="cover"
              />
            ) : (
              <MaterialCommunityIcons
                name="package-variant"
                size={26}
                color={colors.text.secondary}
              />
            )}
          </View>
          <View style={styles.identityText}>
            {model.businessName ? (
              <Text
                variant="titleSmall"
                numberOfLines={1}
                style={{ color: colors.text.primary, fontWeight: '700' }}
              >
                {model.businessName}
              </Text>
            ) : null}
            {itemLine ? (
              <Text
                variant="bodySmall"
                numberOfLines={2}
                style={{ color: colors.text.secondary, marginTop: 2 }}
              >
                {itemLine}
              </Text>
            ) : null}
            <Text
              variant="labelMedium"
              style={{ color: colors.text.secondary, marginTop: 2 }}
            >
              #{model.orderNumber}
            </Text>
          </View>
        </View>
        <View style={[styles.topRow, { marginTop: spacing.sm }]}>
          <StatusPill
            label={title}
            backgroundColor={`${colors.primary.main}18`}
            textColor={colors.primary.main}
            compact
            style={{ flexShrink: 1 }}
          />
          {tableChip ? (
            <StatusPill
              label={tableChip}
              icon="table-chair"
              backgroundColor={colors.accent.tint}
              textColor={colors.accent.text}
              borderColor={colors.accent.main}
              compact
            />
          ) : null}
        </View>
        <Text
          variant="bodySmall"
          numberOfLines={2}
          style={{ color: colors.text.secondary, marginTop: spacing.xs }}
        >
          {subtitle}
        </Text>
      </Pressable>
      <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
        {arrival ? <View style={{ marginTop: spacing.sm }}>{arrival}</View> : null}
        {arrival && arrivalReplacesCta ? null : (
          <Button
            mode="contained"
            onPress={onPressCta}
            loading={ctaLoading}
            disabled={ctaLoading}
            style={{ marginTop: spacing.sm }}
            contentStyle={{ height: 40 }}
          >
            {cta}
          </Button>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  compactCard: {
    borderTopLeftRadius: 20,
    borderBottomRightRadius: 20,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    borderWidth: 1,
    borderColor: '#EFE3BF',
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 12,
    paddingRight: 10,
    gap: 8,
    overflow: 'hidden',
  },
  compactAccent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  compactTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  compactThumb: {
    width: 44,
    height: 44,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactThumbImg: { width: 44, height: 44 },
  compactMid: { flex: 1, minWidth: 0, gap: 3 },
  compactStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  compactStatus: { fontSize: 14.5, fontWeight: '700', flexShrink: 1 },
  compactLabel: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderTopLeftRadius: 8,
    borderBottomRightRadius: 8,
    borderTopRightRadius: 3,
    borderBottomLeftRadius: 3,
  },
  compactLabelText: { fontSize: 11, fontWeight: '700' },
  compactSub: { fontSize: 12.5 },
  track: { flexDirection: 'row', gap: 4, marginTop: 4 },
  trackSeg: { flex: 1, height: 4, borderRadius: 2 },
  compactChevron: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactCta: {
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  compactCtaText: { fontSize: 13.5, fontWeight: '700' },
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  body: {
    minWidth: 0,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  thumbImg: {
    width: THUMB,
    height: THUMB,
  },
  identityText: {
    flex: 1,
    minWidth: 0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 8,
  },
});
