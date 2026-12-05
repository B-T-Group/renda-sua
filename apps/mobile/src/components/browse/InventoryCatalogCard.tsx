import { NavigationContext } from '@react-navigation/native';
import { memo, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Card, Divider, IconButton, Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { useImageFallback } from '../../hooks/useImageFallback';
import { StatusPill } from '../common/StatusPill';
import type { CatalogInventoryItem } from '../../types/inventoryCatalog';
import {
  catalogGalleryForSelection,
  catalogImageDisplayUrl,
} from '../../utils/catalogInventoryDisplay';
import {
  catalogFromPrice,
  catalogUnitPriceForSelection,
  shopperVariantOptionCount,
} from '../../utils/buildCartLineFromCatalog';
import {
  isOpeningSoonMerchant,
  merchantCanAcceptOrders,
} from '../../utils/merchantLifecycle';
import {
  isShopperBaseVariantId,
  SHOPPER_BASE_VARIANT_ID,
} from '../../utils/shopperVariantSelection';
import { ItemLikeButton } from './ItemLikeButton';
import {
  selectedAvailableUnits,
  selectionHasPurchasableStock,
} from '../../types/business/itemVariant';
import { isFoodOrderBlocked, isFoodCatalogItem } from '../../utils/foodAvailability';
import { useExportViewer } from '../../hooks/useExportViewer';
import { useExportOrderForInventory } from '../../hooks/useExportOrderForInventory';
import { ExportOnlyBadge } from '../exports/ExportOnlyBadge';
import {
  resolveProductCardHint,
  type ProductCardHint,
} from '../../utils/resolveProductCardHint';

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'XAF',
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

export interface InventoryCatalogCardProps {
  item: CatalogInventoryItem;
  /** Called with the card's current shopper selection (`__base__` / variant id / null). */
  onPrimaryPress: (selectionId: string | null) => void;
  primaryLabel: string;
  onItemPress?: (inventoryItemId: string) => void;
  onAddToCart?: (selectionId: string | null) => void;
  /** Total quantity already in cart for this listing (any variant). */
  inCartQuantity?: number;
  /** When provided, logo and business line become tappable and navigate to the store. */
  onStorePress?: (businessLocationId: string) => void;
  /** Kept for callers; stock check lives on item detail (#946). */
  onCheckAvailability?: () => void;
  availabilityPending?: boolean;
  availabilitySending?: boolean;
  onLikedChange?: (itemId: string, liked: boolean) => void;
}

function CatalogCardBadge({ hint }: { hint: ProductCardHint }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  if (hint.id === 'food_closed') {
    return (
      <StatusPill
        label={t('client.card.kitchenClosed', 'Kitchen closed')}
        backgroundColor={colors.error.light + '30'}
        textColor={colors.error.dark}
        icon="store-off-outline"
        compact
        style={{ marginTop: spacing.xs }}
      />
    );
  }
  if (hint.id === 'opening_soon') {
    return (
      <StatusPill
        label={t('business.lifecycle.openingSoonBadge', 'Opening Soon')}
        backgroundColor={colors.info.light + '30'}
        textColor={colors.info.dark}
        icon="storefront-outline"
        compact
        style={{ marginTop: spacing.xs }}
      />
    );
  }
  if (hint.id === 'low_stock') {
    return (
      <StatusPill
        label={t('public.items.card.lowStock', 'Only {{count}} left', {
          count: hint.count,
        })}
        backgroundColor={colors.warning.light + '30'}
        textColor={colors.warning.dark}
        icon="alert-outline"
        compact
        style={{ marginTop: spacing.xs }}
      />
    );
  }
  if (hint.id === 'check_availability') {
    return (
      <StatusPill
        label={t('client.card.checkAvailability', 'Check availability')}
        backgroundColor={colors.warning.light + '30'}
        textColor={colors.warning.dark}
        icon="store-search-outline"
        compact
        style={{ marginTop: spacing.xs }}
      />
    );
  }
  if (hint.id === 'used') {
    return (
      <StatusPill
        label={t('items.usedBadge', 'Used')}
        backgroundColor={colors.warning.light + '30'}
        textColor={colors.warning.dark}
        compact
        style={{ marginTop: spacing.xs }}
      />
    );
  }
  if (hint.id === 'deal') {
    return (
      <StatusPill
        label={t('public.items.card.dealBadge', 'Deal')}
        backgroundColor={colors.secondary.light + '40'}
        textColor={colors.secondary.dark}
        icon="tag"
        compact
        style={{ marginTop: spacing.xs }}
      />
    );
  }
  return (
    <StatusPill
      label={hint.label}
      backgroundColor={colors.info.light + '30'}
      textColor={colors.info.dark}
      compact
      style={{ marginTop: spacing.xs }}
    />
  );
}

function InventoryCatalogCardInner({
  item,
  onPrimaryPress,
  primaryLabel,
  onItemPress,
  onAddToCart,
  inCartQuantity = 0,
  onStorePress,
  onLikedChange,
}: InventoryCatalogCardProps) {
  const { t } = useTranslation();
  const { colors, typography, borderRadius, spacing, swiftRadius} = useTheme();
  const exportAvailable = item.item.export_available === true;
  const exportViewer = useExportViewer(item);
  const navigation = useContext(NavigationContext);
  const existingExportOrderId = useExportOrderForInventory(
    item.id,
    exportViewer.canSendInterest
  );
  const variantOptionCount = useMemo(() => shopperVariantOptionCount(item), [item]);
  const hasVariantOptions = variantOptionCount > 1;

  const [selectionId, setSelectionId] = useState<string | null>(() =>
    hasVariantOptions ? SHOPPER_BASE_VARIANT_ID : null
  );

  useEffect(() => {
    setSelectionId(hasVariantOptions ? SHOPPER_BASE_VARIANT_ID : null);
  }, [item.id, hasVariantOptions]);

  const gallery = useMemo(
    () => catalogGalleryForSelection(item, selectionId),
    [item, selectionId]
  );
  const mainUri = catalogImageDisplayUrl(gallery[0]);
  const logoUri = item.business_location.logo_url?.trim() || undefined;
  const mainImage = useImageFallback(mainUri);
  const logoImage = useImageFallback(logoUri);
  const brandName = item.item.brand?.name?.trim();

  const hasDeal =
    item.hasActiveDeal &&
    typeof item.original_price === 'number' &&
    typeof item.discounted_price === 'number' &&
    item.original_price > item.discounted_price;
  const unitPrice = catalogUnitPriceForSelection(item, selectionId);
  const fromPrice = useMemo(
    () => (hasVariantOptions ? catalogFromPrice(item) : unitPrice),
    [hasVariantOptions, item, unitPrice]
  );
  const currency = item.item.currency || 'XAF';
  const isBaseSelection = !selectionId || isShopperBaseVariantId(selectionId);
  const selectedVariant = item.item.item_variants?.find(
    (variant) => variant.id === selectionId
  );
  const selectedAvailable = selectedAvailableUnits(
    item.computed_available_quantity,
    selectedVariant,
    isBaseSelection
  );
  const selectedCanBuy = selectionHasPurchasableStock(
    item.computed_available_quantity,
    selectedVariant,
    isBaseSelection
  );
  const loc = item.business_location;
  const acceptsOrders = merchantCanAcceptOrders(loc.business);
  const openingSoon = isOpeningSoonMerchant(loc.business);
  const paymentsEnabled = item.payments_enabled !== false;
  const outOfStock = !isFoodCatalogItem(item) && !selectedCanBuy;
  const foodBlocked = isFoodOrderBlocked(item.food_availability);
  const buyDisabled =
    outOfStock || foodBlocked || !acceptsOrders || !paymentsEnabled;
  const cityLine = [loc.address?.city, loc.address?.state]
    .filter(Boolean)
    .join(' • ');
  const businessLine =
    `${loc.business?.name ?? ''}${cityLine ? ` • ${cityLine}` : ''}`.trim();
  const buyA11y = t('public.items.card.buyNowA11y', 'Buy {{name}}', {
    name: item.item.name,
  });
  const inCart = inCartQuantity > 0;

  const cardHint = useMemo(
    () =>
      resolveProductCardHint({
        quantity: isFoodCatalogItem(item) ? null : selectedAvailable,
        isFood: Boolean(item.food_availability) || isFoodCatalogItem(item),
        foodOpen: item.food_availability?.is_available_now,
        hasDeal: Boolean(hasDeal),
        hasStrikethroughDeal: Boolean(hasDeal),
        openingSoon,
        used: item.item.is_used === true,
        includeFoodOpen: false,
      }),
    [hasDeal, item, openingSoon, selectedAvailable]
  );

  const openDetails = useCallback(() => {
    onItemPress?.(item.id);
  }, [item.id, onItemPress]);

  return (
    <Card
      mode="elevated"
      elevation={2}
      style={[
        styles.card,
        {
          ...swiftRadius.card,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <Pressable
        onPress={openDetails}
        disabled={!onItemPress}
        style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
        accessibilityRole="button"
        accessibilityLabel={t(
          'public.items.card.openDetails',
          'Open {{name}} details',
          { name: item.item.name }
        )}
      >
        <View style={[styles.hero, { backgroundColor: colors.pageBackground }]}>
          <View style={styles.likeOverlay} pointerEvents="box-none">
            <ItemLikeButton
              itemId={item.item_id || item.item?.id}
              initiallyLiked={item.liked === true}
              onLikedChange={(liked) =>
                onLikedChange?.(item.item_id || item.item?.id, liked)
              }
            />
          </View>
          {mainImage.hasImage && mainImage.sourceUri ? (
            <Image
              source={{ uri: mainImage.sourceUri }}
              style={styles.heroImage}
              resizeMode="cover"
              onError={mainImage.onImageError}
            />
          ) : (
            <View style={[styles.heroImage, styles.thumbPlaceholder]}>
              <Text style={[typography.caption, { color: colors.text.disabled }]}>
                {t('public.items.noImage', 'Photo')}
              </Text>
            </View>
          )}
          {exportAvailable ? <ExportOnlyBadge variant="overlay" /> : null}
        </View>
      </Pressable>

      <View style={[styles.body, { padding: spacing.sm }]}>
        <View style={styles.brandRow}>
          {logoUri ? (
            <Pressable
              onPress={() => (onStorePress && loc.id ? onStorePress(loc.id) : undefined)}
              disabled={!onStorePress || !loc.id}
              style={[
                styles.logoBox,
                { borderColor: colors.divider, backgroundColor: colors.pageBackground },
              ]}
            >
              {logoImage.hasImage && logoImage.sourceUri ? (
                <Image
                  source={{ uri: logoImage.sourceUri }}
                  style={styles.logoImg}
                  resizeMode="contain"
                  onError={logoImage.onImageError}
                />
              ) : null}
            </Pressable>
          ) : null}
          <Pressable
            onPress={openDetails}
            disabled={!onItemPress}
            style={[styles.brandTextCol, { opacity: onItemPress ? 1 : 1 }]}
          >
            {brandName ? (
              <Text
                style={[typography.caption, { color: colors.text.secondary }]}
                numberOfLines={1}
              >
                {brandName}
              </Text>
            ) : null}
            <Text
              style={[typography.subtitle1, { color: colors.text.primary, fontWeight: '700' }]}
              numberOfLines={2}
            >
              {item.item.name}
            </Text>
            <View style={styles.priceRow}>
              {exportAvailable ? (
                <Text
                  testID="export-price-on-request"
                  style={[
                    typography.subtitle2,
                    { color: colors.text.primary, fontWeight: '700' },
                  ]}
                >
                  {t('productInterest.priceNotApplicable', 'Price on request')}
                </Text>
              ) : (
                <>
                  <Text
                    style={[
                      typography.h5,
                      { color: colors.primary.main, fontWeight: '700' },
                    ]}
                  >
                    {hasVariantOptions
                      ? t('public.items.card.fromPrice', 'From {{price}}', {
                          price: formatMoney(fromPrice, currency),
                        })
                      : formatMoney(unitPrice, currency)}
                  </Text>
                  {hasDeal ? (
                    <Text
                      style={[
                        typography.body2,
                        {
                          color: colors.text.disabled,
                          textDecorationLine: 'line-through',
                        },
                      ]}
                    >
                      {formatMoney(item.original_price!, currency)}
                    </Text>
                  ) : null}
                </>
              )}
            </View>
          </Pressable>
        </View>

        {cardHint ? <CatalogCardBadge hint={cardHint} /> : null}

        <Pressable
          onPress={() =>
            onStorePress && loc.id ? onStorePress(loc.id) : undefined
          }
          disabled={!onStorePress || !loc.id}
          accessibilityRole="button"
          accessibilityLabel={t('stores.openStoreA11y', 'Open store {{name}}', {
            name: loc.business?.name ?? '',
          })}
          style={({ pressed }) => [
            { opacity: pressed && !!onStorePress ? 0.75 : 1 },
          ]}
        >
          <Text
            style={[
              typography.caption,
              {
                color:
                  onStorePress && loc.id
                    ? colors.primary.main
                    : colors.text.secondary,
                marginTop: spacing.xs,
              },
            ]}
            numberOfLines={2}
          >
            {businessLine}
          </Text>
        </Pressable>

        {exportViewer.canSendInterest || (!exportAvailable && !buyDisabled) ? (
          <>
            <Divider style={{ marginTop: spacing.sm }} />
            <View style={[styles.ctaRow, { marginTop: spacing.xs }]}>
              {exportAvailable && existingExportOrderId ? (
                <Button
                  testID="export-view-order-cta"
                  mode="contained"
                  icon="clipboard-text-outline"
                  onPress={() =>
                    (
                      navigation as
                        | { navigate: (name: string, params?: object) => void }
                        | undefined
                    )?.navigate('ClientExportOrderDetail', {
                      orderId: existingExportOrderId,
                    })
                  }
                  buttonColor={colors.primary.main}
                  textColor={colors.primary.contrast}
                  style={{ flex: 1, minWidth: 0 }}
                  contentStyle={styles.ctaContent}
                  labelStyle={styles.ctaLabel}
                >
                  {t('productInterest.viewOrder', 'View order details')}
                </Button>
              ) : exportAvailable ? (
                <Button
                  testID="export-interest-cta"
                  mode="contained"
                  icon="hand-back-right-outline"
                  onPress={() => {
                    if (onItemPress) {
                      onItemPress(item.id);
                      return;
                    }
                    onPrimaryPress(selectionId);
                  }}
                  accessibilityLabel={t('productInterest.cta', 'I’m interested')}
                  buttonColor={colors.primary.main}
                  textColor={colors.primary.contrast}
                  style={{ flex: 1, minWidth: 0 }}
                  contentStyle={styles.ctaContent}
                  labelStyle={styles.ctaLabel}
                >
                  {t('productInterest.cta', 'I’m interested')}
                </Button>
              ) : (
                <>
                  {onAddToCart ? (
                    <IconButton
                      icon={inCart ? 'cart-check' : 'cart-plus'}
                      mode={inCart ? 'contained' : 'outlined'}
                      size={20}
                      onPress={() => onAddToCart(selectionId)}
                      accessibilityLabel={
                        inCart
                          ? t(
                              'cart.inCartA11y',
                              'In cart, quantity {{count}}. Add more',
                              { count: inCartQuantity }
                            )
                          : t('cart.addToCart', 'Add to cart')
                      }
                      containerColor={inCart ? colors.primary.main : undefined}
                      iconColor={inCart ? colors.primary.contrast : undefined}
                      style={[
                        styles.cartIconBtn,
                        { borderColor: colors.primary.main },
                      ]}
                    />
                  ) : null}
                  <Button
                    mode="contained"
                    icon="cart-outline"
                    onPress={() => onPrimaryPress(selectionId)}
                    accessibilityLabel={buyA11y}
                    buttonColor={colors.cta.main}
                    textColor={colors.cta.contrast}
                    style={{ flex: 1, minWidth: 0 }}
                    contentStyle={styles.ctaContent}
                    labelStyle={styles.ctaLabel}
                  >
                    {primaryLabel}
                  </Button>
                </>
              )}
            </View>
          </>
        ) : null}
      </View>
    </Card>
  );
}

export const InventoryCatalogCard = memo(InventoryCatalogCardInner);

const styles = StyleSheet.create({
  card: { marginBottom: 12, overflow: 'hidden' },
  hero: {
    width: '100%',
    aspectRatio: 4 / 3,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  likeOverlay: {
    position: 'absolute',
    top: 8,
    left: 8,
    zIndex: 3,
  },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  body: { minWidth: 0 },
  brandRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  logoBox: {
    width: 56,
    height: 36,
    borderRadius: 6,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: { width: 52, height: 32 },
  brandTextCol: { flex: 1, minWidth: 0 },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'stretch',
  },
  ctaContent: {
    height: 40,
    paddingHorizontal: 8,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  ctaLabel: { fontSize: 14, fontWeight: '700', letterSpacing: 0.15 },
  cartIconBtn: { margin: 0, width: 40, height: 40 },
});
