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
