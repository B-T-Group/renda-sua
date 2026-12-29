import { useMemo } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Switch, Text } from 'react-native-paper';
import { StatusPill } from '../common/StatusPill';
import { useTheme } from '../../contexts/ThemeContext';
import type { BusinessCatalogItem } from '../../types/business/items';
import { earnMoney } from '../../utils/agentHomeMode';
import { resolveFoodToggleTarget } from '../../utils/businessFood';
import { itemThumbUrl } from '../../utils/businessItemUtils';
import {
  itemListPrice,
  itemListStatus,
  itemListStock,
  type ItemListStatus,
} from '../../utils/items/itemListRow';
import { FoodSoldOutToggle } from './food/FoodSoldOutToggle';
import { ItemEngagementLine } from './ItemEngagementLine';

const THUMB = 60;

export interface BusinessItemListRowProps {
  item: BusinessCatalogItem;
  /** Opens the item page, where every change is made. */
  onPress: () => void;
  /** Live items only: show or hide without opening the item. */
  onToggleVisible: (next: boolean) => void;
  toggling?: boolean;
  onItemMutated?: () => void;
}

/** One calm row per item: photo, name, price, stock, status. Everything else is on the item page. */
export function BusinessItemListRow({
  item,
  onPress,
  onToggleVisible,
  toggling = false,
  onItemMutated,
}: BusinessItemListRowProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language ?? 'en';
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const thumbUri = useMemo(() => itemThumbUrl(item), [item]);
  const status = itemListStatus(item);
  const stock = useMemo(() => itemListStock(item), [item]);
  const price = useMemo(() => itemListPrice(item), [item]);
  const foodToggle = useMemo(() => resolveFoodToggleTarget(item), [item]);
  const canToggle = status === 'live' || status === 'hidden';
  // Why a declined item was turned down, so the seller knows what to change before opening it.
  const declinedReason =
    status === 'needsChanges' ? item.rejection_reason?.trim() || null : null;

  const priceText =
    price.amount == null
      ? t('business.itemList.noPrice', 'No price yet')
      : price.from
      ? t('business.itemList.priceFrom', {
          price: earnMoney(price.amount, item.currency, language),
          defaultValue: 'From {{price}}',
        })
      : earnMoney(price.amount, item.currency, language);

  const statusPill = (s: ItemListStatus) => {
    const tone = (main: string) => ({
      backgroundColor: `${main}1A`,
      textColor: main,
    });
    switch (s) {
      case 'hidden':
        return {
          label: t('business.itemList.status.hidden', 'Hidden'),
          backgroundColor: colors.divider,
          textColor: colors.text.secondary,
        };
      case 'draft':
        return {
          label: t('business.itemList.status.draft', 'Draft'),
          backgroundColor: colors.divider,
          textColor: colors.text.secondary,
        };
      case 'review':
        return {
          label: t('business.itemList.status.review', 'In review'),
          ...tone(colors.warning.dark),
        };
      case 'needsChanges':
        return {
          label: t('business.itemList.status.needsChanges', 'Needs changes'),
          ...tone(colors.error.main),
        };
      case 'suggestions':
        return {
          label: t('business.itemList.status.suggestions', 'AI suggestions'),
          ...tone(colors.primary.main),
        };
      default:
        return null;
    }
  };
  const pill = statusPill(status);
  const stockPill =
    stock.kind === 'none'
      ? null
      : stock.kind === 'out'
      ? {
          label: t('business.itemList.stock.out', 'Out of stock'),
          color: colors.error.main,
        }
      : stock.kind === 'low'
      ? {
          label: t('business.itemList.stock.low', {
            count: stock.count,
            defaultValue: '{{count}} left',
          }),
          color: colors.error.main,
        }
      : {
          label: t('business.itemList.stock.in', {
            count: stock.count,
            defaultValue: '{{count}} in stock',
          }),
          color: colors.primary.main,
        };

  return (
    <View
      style={[
        styles.card,
        {
          ...swiftRadius.card,
          borderColor: colors.divider,
          backgroundColor: colors.surface,
          marginBottom: spacing.sm,
        },
      ]}
      testID={`item-list-row-${item.id}`}
    >
      {/* The switch sits outside the pressable area so flipping it never opens the item. */}
      <View style={[styles.row, { padding: spacing.sm, gap: spacing.sm }]}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={item.name}
          style={({ pressed }) => [
            styles.row,
            styles.press,
            { gap: spacing.sm, opacity: pressed ? 0.9 : 1 },
          ]}
        >
          <View
            style={[
              styles.thumb,
              {
                borderRadius: borderRadius.md,
                backgroundColor: colors.surfaceInput,
              },
            ]}
          >
            {thumbUri ? (
              <Image
                source={{ uri: thumbUri }}
                style={styles.thumbImg}
                resizeMode="cover"
              />
            ) : (
              <MaterialCommunityIcons
                name="image-off-outline"
                size={24}
                color={colors.text.secondary}
              />
            )}
          </View>
          <View style={styles.body}>
            <Text
              variant="titleSmall"
              style={{ fontWeight: '700', color: colors.text.primary }}
              numberOfLines={2}
            >
              {item.name}
            </Text>
            <Text
              variant="bodyMedium"
              style={{
                fontWeight: '600',
                color:
                  price.amount == null
                    ? colors.text.secondary
                    : colors.text.primary,
                marginTop: 2,
              }}
            >
              {priceText}
            </Text>
            {stockPill || pill ? (
              <View style={[styles.pills, { marginTop: spacing.xs }]}>
                {stockPill ? (
                  <StatusPill
                    compact
                    icon="package-variant-closed"
                    label={stockPill.label}
                    backgroundColor="transparent"
                    borderColor={stockPill.color}
                    textColor={stockPill.color}
                  />
                ) : null}
                {pill ? (
                  <StatusPill
                    compact
                    label={pill.label}
                    backgroundColor={pill.backgroundColor}
                    textColor={pill.textColor}
                  />
                ) : null}
              </View>
            ) : null}
            <ItemEngagementLine
              likesCount={item.likes_count}
              avgRating={item.avg_rating}
              ratingCount={item.rating_count}
              style={{ marginTop: spacing.xs }}
              testID={`item-list-engagement-${item.id}`}
            />
            {declinedReason ? (
              <Text
                variant="bodySmall"
                numberOfLines={2}
                testID={`item-list-reason-${item.id}`}
                style={{ color: colors.text.secondary, marginTop: spacing.xs }}
              >
                {t('business.itemList.rejectedReason', {
                  reason: declinedReason,
                  defaultValue: 'Reason: {{reason}}',
                })}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <View style={styles.side}>
          {canToggle ? (
            <Switch
              value={status === 'live'}
              onValueChange={onToggleVisible}
              disabled={toggling}
              accessibilityLabel={t(
                'business.itemList.visible',
                'Visible to customers'
              )}
              testID={`item-list-visible-${item.id}`}
            />
          ) : null}
          <Pressable
            onPress={onPress}
            hitSlop={8}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <MaterialCommunityIcons
              name="chevron-right"
              size={22}
              color={colors.text.secondary}
            />
          </Pressable>
        </View>
      </View>
      {foodToggle ? (
        <View
          style={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.sm }}
        >
          <FoodSoldOutToggle
            itemId={item.id}
            businessLocationId={foodToggle.businessLocationId}
            initialSoldOut={foodToggle.soldOut}
            onChanged={onItemMutated}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  press: { flex: 1, minWidth: 0 },
  thumb: {
    width: THUMB,
    height: THUMB,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: { width: THUMB, height: THUMB },
  body: { flex: 1, minWidth: 0 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  side: { alignItems: 'flex-end', justifyContent: 'center', gap: 6 },
});
