import { memo, useCallback, useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { usePressScale } from '@/theme/motionHooks';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { AppImage } from '../common/AppImage';
import { StatusPill } from '../common/StatusPill';
import { StarRatingDisplay } from '../rating/StarRatingDisplay';
import type { CatalogInventoryItem } from '../../types/inventoryCatalog';
import { catalogImageDisplayUrl } from '../../utils/catalogInventoryDisplay';
import {
  catalogFromPrice,
  catalogUnitPriceForSelection,
  shopperVariantOptionCount,
} from '../../utils/buildCartLineFromCatalog';
import { bestPackSavings } from '../../types/business/itemVariant';
import { ItemLikeButton } from './ItemLikeButton';
import { formatDistanceKm } from '../../utils/formatDistanceKm';
import { trackDiscoveryEvent } from '../../utils/discoveryAnalytics';
import { resolveProductCardHint } from '../../utils/resolveProductCardHint';
import { isFoodStockLabelItem } from '../../utils/foodAvailability';
import { exportDestinationCodes } from '../../utils/exportItemRules';
import { ExportOnlyBadge } from '../exports/ExportOnlyBadge';
import { ExportDestinationsLine } from '../exports/ExportViewerNote';
import { MONEY_SLOT } from '../../utils/money';
import {
  catalogPickupFromPrice,
  catalogPickupUnitPrice,
  itemOffersPickup,
  pickupPriceToShow,
} from '../../utils/pickupPrices';
import { Money } from '../common/Money';

export interface InventoryCatalogGridTileProps {
  item: CatalogInventoryItem;
  onPress: (inventoryItemId: string) => void;
  onLikedChange?: (itemId: string, liked: boolean) => void;
  /**
   * Store page only: add the lower store pickup / eat-in buyer price under the price.
   * Browse lanes leave this off and keep the delivery price alone.
   */
  showPickupPrice?: boolean;
}

function InventoryCatalogGridTileInner({
  item,
  onPress,
  onLikedChange,
  showPickupPrice = false,
}: InventoryCatalogGridTileProps) {
  const { t } = useTranslation();
  const { colors, typography, borderRadius, swiftRadius, spacing, shadows } = useTheme();
  const exportAvailable = item.item.export_available === true;
  const exportDestinations = useMemo(
    () => (exportAvailable ? exportDestinationCodes(item) : []),
    [exportAvailable, item]
  );

  // Discovery: rating display (≥3 reviews) or "New" chip (replaces rating)
  const ratingDisplay = item.rating_display;
  const isNew = item.is_new === true;
  const showsRating = !!ratingDisplay && !isNew;
  useEffect(() => {
    if (showsRating) trackDiscoveryEvent('card_rating_shown');
  }, [showsRating, item.id]);

  const variantOptionCount = useMemo(
    () => shopperVariantOptionCount(item),
    [item]
  );
  const hasVariantOptions = variantOptionCount > 1;

  const parentImageUrl = useMemo(() => {
    const imgs = item.item.item_images ?? [];
    const sorted = [...imgs].sort(
      (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
    );
    return catalogImageDisplayUrl(sorted[0]) ?? null;
  }, [item]);


  const hasDeal =
    item.hasActiveDeal &&
    typeof item.original_price === 'number' &&
    typeof item.discounted_price === 'number' &&
    item.original_price > item.discounted_price;

  const unitPrice = catalogUnitPriceForSelection(item, null);
  const fromPrice = useMemo(
    () => (hasVariantOptions ? catalogFromPrice(item) : unitPrice),
    [hasVariantOptions, item, unitPrice]
  );
  const pickupPrice = useMemo(() => {
    if (!showPickupPrice) return null;
    const pickup = hasVariantOptions
      ? catalogPickupFromPrice(item, (item.item.item_variants ?? []).map((v) => v.id))
      : catalogPickupUnitPrice(item, null);
    return pickupPriceToShow(hasVariantOptions ? fromPrice : unitPrice, pickup, itemOffersPickup(item));
  }, [showPickupPrice, hasVariantOptions, item, fromPrice, unitPrice]);
  const currency = item.item.currency || 'XAF';
  const distanceKm = exportAvailable ? null : formatDistanceKm(item.distance_value);
  const packSavings = useMemo(
    () =>
      bestPackSavings({
        variants: item.item.item_variants,
        listingSellingPrice: item.selling_price,
        overrides: item.variant_price_overrides,
        hasActiveDeal: item.hasActiveDeal,
        originalPrice: item.original_price,
        discountedPrice: item.discounted_price,
      }),
    [item]
  );

  const dealPercent = useMemo(() => {
    if (!hasDeal || !item.original_price) return 0;
    const disc = item.discounted_price ?? 0;
    if (item.original_price <= 0) return 0;
    return Math.max(0, Math.round((1 - disc / item.original_price) * 100));
  }, [hasDeal, item.discounted_price, item.original_price]);

  const handlePress = useCallback(() => {
    onPress(item.id);
  }, [item.id, onPress]);
  const press = usePressScale();

  return (
    <Animated.View style={press.animatedStyle}>
    <Pressable
      onPress={handlePress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={t(
        'public.items.card.openDetails',
        'Open {{name}} details',
        { name: item.item.name }
      )}
      style={[
        styles.tile,
        shadows.sm,
        swiftRadius.card,
        {
          backgroundColor: colors.surface,
        },
      ]}
    >
      <View
        style={[
          styles.imageContainer,
          { backgroundColor: colors.pageBackground, borderRadius: borderRadius.md },
        ]}
      >
        <View style={styles.likeOverlay} pointerEvents="box-none">
          <ItemLikeButton
            itemId={item.item_id || item.item?.id}
            initiallyLiked={item.liked === true}
            onLikedChange={(liked) =>
              onLikedChange?.(item.item_id || item.item?.id, liked)
            }
          />
        </View>
        <AppImage
          uri={parentImageUrl}
          recyclingKey={item.id}
          style={styles.image}
          accessibilityLabel={item.item.name}
        />
        {exportAvailable ? <ExportOnlyBadge variant="overlay" compact /> : null}
        {/* Discovery: "New" chip overlaid on image (top-right, below like button) */}
        {isNew && !hasDeal && !exportAvailable ? (
          <View style={styles.newChipOverlay}>
            <StatusPill
              label={t('public.items.new', 'New')}
              backgroundColor={colors.primary.main}
              textColor={colors.primary.contrast}
            />
          </View>
        ) : null}
      </View>

      <View style={[styles.content, { padding: spacing.xs }]}>
        <Text
          style={[typography.body2, { color: colors.text.primary }]}
          numberOfLines={2}
        >
          {item.item.name}
        </Text>

        {/* Discovery: rating display (never shown with "New" chip) */}
        {showsRating && ratingDisplay ? (
          <Text
            variant="bodySmall"
            style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]}
            accessibilityLabel={t(
              'public.items.ratedA11y',
              'Rated {{rating}} out of 5, {{count}} reviews',
              { rating: ratingDisplay.rating, count: ratingDisplay.count }
            )}
          >
            {t('public.items.ratedStars', '★ {{rating}} ({{count}})', {
              rating: ratingDisplay.rating,
              count: ratingDisplay.count,
            })}
          </Text>
        ) : null}

        {exportAvailable ? (
          <Text
            testID="export-price-on-request"
            style={[
              typography.body2,
              { color: colors.text.primary, fontWeight: '700', marginTop: 2 },
            ]}
          >
            {t('productInterest.priceNotApplicable', 'Price on request')}
          </Text>
        ) : (
          <Money
            testID="catalog-tile-price"
            amount={hasVariantOptions ? fromPrice : unitPrice}
            currency={currency}
            size="md"
            color={colors.primary.main}
            style={{ marginTop: 2 }}
            template={
              hasVariantOptions
                ? t('public.items.card.fromPrice', 'From {{price}}', { price: MONEY_SLOT })
                : undefined
            }
          />
        )}

        {!exportAvailable && pickupPrice != null ? (
          <Money
            testID="catalog-tile-pickup-price"
            amount={pickupPrice}
            currency={currency}
            size="sm"
            color={colors.text.secondary}
            template={
              hasVariantOptions
                ? t('public.items.detail.pickupFromPrice', 'From {{price}} with pickup', { price: MONEY_SLOT })
                : t('public.items.detail.pickupPrice', '{{price}} with pickup', { price: MONEY_SLOT })
            }
          />
        ) : null}

        {distanceKm ? (
          <Text
            style={[
              typography.caption,
              { color: colors.text.secondary, marginTop: 2, fontWeight: '600' },
            ]}
            numberOfLines={1}
          >
            {t('foods.distanceFromYou', '{{km}} km from you', { km: distanceKm })}
          </Text>
        ) : null}

        {exportAvailable ? (
          <ExportDestinationsLine destinations={exportDestinations} />
        ) : (
          <ProductHint item={item} hasDeal={Boolean(hasDeal)} />
        )}

        {packSavings && !exportAvailable ? (
          <Text
            style={[
              typography.caption,
              { color: colors.success.dark, fontWeight: '700', marginTop: 2 },
            ]}
            numberOfLines={2}
          >
            {t('client.placeOrder.saveOnPack', 'Save {{pct}}% by buying a pack of {{count}} units', {
              pct: packSavings.pct,
              count: packSavings.count,
            })}
          </Text>
        ) : null}

        {!exportAvailable && hasDeal && dealPercent > 0 ? (
          <StatusPill
            label={`-${dealPercent}%`}
            backgroundColor={colors.error.light + '30'}
            textColor={colors.error.main}
            icon="tag"
            compact
            style={{ marginTop: spacing.xs }}
          />
        ) : null}

        {typeof item.avg_rating === 'number' && (item.rating_count ?? 0) > 0 ? (
          <StarRatingDisplay
            average={item.avg_rating}
            count={item.rating_count}
            size={12}
            style={{ marginTop: spacing.xs }}
          />
        ) : null}
      </View>
    </Pressable>
    </Animated.View>
  );
}

function ProductHint({ item, hasDeal }: { item: CatalogInventoryItem; hasDeal: boolean }) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const hint = resolveProductCardHint({
    quantity: item.computed_available_quantity,
    isFood: isFoodStockLabelItem(item),
    foodOpen: item.food_availability?.is_available_now,
    hasDeal,
  });
  if (!hint) return null;
  const label =
    hint.id === 'low_stock'
      ? t('client.card.onlyLeft', 'Only {{count}} left', { count: hint.count })
      : hint.id === 'check_availability'
        ? t('client.card.checkAvailability', 'Check availability')
        : hint.id === 'food_closed'
          ? t('client.card.kitchenClosed', 'Kitchen closed')
          : hint.id === 'food_open'
            ? t('client.card.orderNow', 'Order now')
            : hint.id === 'deal'
              ? t('client.card.deal', 'Deal')
              : hint.label;
  return (
    <Text style={[typography.caption, { color: colors.text.secondary, marginTop: 2 }]} numberOfLines={1}>
      {label}
    </Text>
  );
}

export const InventoryCatalogGridTile = memo(InventoryCatalogGridTileInner);

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    overflow: 'hidden',
    marginBottom: 8,
  },
  imageContainer: {
    width: '100%',
    aspectRatio: 4 / 5,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  likeOverlay: {
    position: 'absolute',
    top: 6,
    right: 6,
    zIndex: 3,
  },
  newChipOverlay: {
    position: 'absolute',
    top: 40,
    right: 6,
    zIndex: 2,
  },
  imagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    minWidth: 0,
  },
});
