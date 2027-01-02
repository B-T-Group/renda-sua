import { NoticeBanner } from '../../components/common/NoticeBanner';
import { preflightBlockerText } from '../../utils/checkoutBlockerText';
import { MerchantPresenceLine, useMerchantPresence } from '../../components/store/MerchantPresenceLine';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Snackbar, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PublicItemCheckoutSheet } from '../../components/dialogs/PublicItemCheckoutSheet';
import { InventoryItemShareButton } from '../../components/browse/InventoryItemShareButton';
import { ItemLikeButton } from '../../components/browse/ItemLikeButton';
import { AssistantIconButton } from '../../components/common/AssistantIconButton';
import { useAssistantEntryTap } from '../../components/assistant/launcher/useAssistantEntryTap';
import {
  assistantViewer,
  canSeeRendaCharacter,
} from '../../utils/assistantLauncher';
import { RestockGoneAgainBanner } from '../../components/browse/RestockGoneAgainBanner';
import { RestockSoldOutBar } from '../../components/browse/RestockSoldOutBar';
import { RestockToast } from '../../components/browse/RestockToast';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import { useRestockBellToggle } from '../../hooks/useRestockBellToggle';
import { useRestockItemAlert } from '../../hooks/useRestockItemAlert';
import { useSimilarInStockItems } from '../../hooks/useSimilarInStockItems';
import { trackRestockEvent } from '../../utils/restockAnalytics';
import { ProductReelBadge } from '../../components/reels/ProductReelBadge';
import { ProductReelPlayerModal } from '../../components/reels/ProductReelPlayerModal';
import { useProductReel } from '../../hooks/useProductReel';
import { isExpoVideoAvailable } from '../../utils/expoVideoAvailability';
import { InventoryItemDetailImageGallery } from '../../components/browse/InventoryItemDetailImageGallery';
import { DetailVariantCarousel } from '../../components/browse/DetailVariantCarousel';
import { InventoryItemDetailProductInfo } from '../../components/browse/InventoryItemDetailProductInfo';
import { ItemAvailabilitySection } from '../../components/item-conversations/ItemAvailabilitySection';
import { ItemDetailFtueNudge } from '../../components/browse/ItemDetailFtueNudge';
import { InventoryItemDetailViewsRow } from '../../components/browse/InventoryItemDetailViewsRow';
import { StatusPill } from '../../components/common/StatusPill';
import { FoodAvailabilityChip } from '../../components/food/FoodAvailabilityChip';
import { FoodScheduleList } from '../../components/food/FoodScheduleList';
import type { CatalogInventoryItem } from '../../types/inventoryCatalog';
import { isFoodOrderBlocked, isFoodCatalogItem, isFoodStockLabelItem } from '../../utils/foodAvailability';
import { storeDetailParams } from '../../utils/storeDetailParams';
import { TrustBadge } from '../../components/common/TrustBadge';
import { EntityRatingsSection } from '../../components/rating/EntityRatingsSection';
import { StarRatingDisplay } from '../../components/rating/StarRatingDisplay';
import { useTheme } from '../../contexts/ThemeContext';
import { useInventoryItemDetail } from '../../hooks/useInventoryItemDetail';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useResolvedCheckout } from '../../hooks/useResolvedCheckout';
import { useTrackItemView } from '../../hooks/useTrackItemView';
import type { InventoryItemDetailParams, PlaceOrderParams } from '../../navigation/types';
import { useStore } from '../../stores/RootStore';
import { trackBrowseProductViewed } from '../../utils/ftueAnalytics';
import { stripHtml } from '../../utils/stripHtml';
import {
  catalogItemToCheckoutSummary,
  catalogOrderedImages,
  toDetailGalleryImage,
  catalogSalePrice,
  formatCatalogMoney,
} from '../../utils/catalogInventoryDisplay';
import { catalogUnitPriceForSelection } from '../../utils/buildCartLineFromCatalog';
import {
  catalogPickupFromPrice,
  catalogPickupUnitPrice,
  itemForPickupOnlyStore,
  itemOffersPickup,
  pickupPriceToShow,
} from '../../utils/pickupPrices';
import {
  isOpeningSoonMerchant,
  merchantCanAcceptOrders,
} from '../../utils/merchantLifecycle';
import { buildInventoryItemSeoShareUrl } from '../../utils/buildInventoryItemSeoShareUrl';
import {
  effectiveVariantUnitPrice,
  listingHasSellableStock,
  orderedVariantImages,
  selectedAvailableUnits,
  selectionHasPurchasableStock,
  unitPriceWithListingDeal,
} from '../../types/business/itemVariant';
import {
  isShopperBaseVariantId,
  SHOPPER_BASE_VARIANT_ID,
  shopperVariantOptions,
  toCartVariantId,
  toOrderItemVariantId,
} from '../../utils/shopperVariantSelection';
import { LOW_STOCK_THRESHOLD } from '../../constants/stock';
import { requestStockAvailabilityCheck } from '../../services/inventoryItemsApi';
import { scheduleMetaAddToCart } from '../../services/metaConversionsApi';
import { ProductInterestSheet } from '../../components/product-interest/ProductInterestSheet';
import { ExportOnlyBadge, EXPORT_BRAND_BLUE } from '../../components/exports/ExportOnlyBadge';
import { ExportedToBox } from '../../components/exports/ExportedToBox';
import { ExportViewerNote } from '../../components/exports/ExportViewerNote';
import { resolveExportViewer } from '../../utils/exportViewer';
import { useProductInterest } from '../../hooks/useProductInterest';
import {
  invalidateExportOrderLookup,
  useExportOrderForInventory,
} from '../../hooks/useExportOrderForInventory';
import { useExportOrderMode } from '../../hooks/useExportOrderMode';
import { useMarket } from '../../hooks/useMarket';

function selectionHasStock(
  item: CatalogInventoryItem,
  variantId: string | null | undefined
): boolean {
  if (isFoodCatalogItem(item)) return true;
  const variants = item.item.item_variants;
  const isBase = !variantId || isShopperBaseVariantId(variantId);
  const needsPick = (variants?.filter((v) => v.is_active !== false).length ?? 0) > 0;
  if (needsPick && !variantId) {
    return listingHasSellableStock(item.computed_available_quantity, variants);
  }
  const selected = variants?.find((variant) => variant.id === variantId);
  return selectionHasPurchasableStock(
    item.computed_available_quantity,
    selected,
    isBase
  );
}

function InventoryItemDetailScreen() {
  const { t } = useTranslation();
  const { colors, typography, borderRadius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<{ InventoryItemDetail: InventoryItemDetailParams }, 'InventoryItemDetail'>>();
  const { inventoryItemId, availabilityResult, availabilityQuantity, src } = route.params;
  const fromRestockAlert = src === 'restock_alert';
  const { flags } = useClientFlags();
  const restockOn = flags.restock_alerts_v1 === true;
  const { auth, cart, ftue, persona } = useStore();
  const trackEntryTap = useAssistantEntryTap();
  const viewer = assistantViewer(auth.isAuthenticated, persona.activePersona);
  const { selectedMarket } = useMarket();
  const {
    item: fetchedItem,
    loading,
    error,
    refetch,
  } = useInventoryItemDetail(inventoryItemId, {
    withAuth: auth.isAuthenticated,
  });
  // A pickup-only store shows the pickup buyer price as the main price (no "with pickup" line).
  const item = useMemo(() => itemForPickupOnlyStore(fetchedItem), [fetchedItem]);
  const reelsOn = flags.reels_enabled === true && isExpoVideoAvailable();
  const productReel = useProductReel(inventoryItemId, reelsOn);
  const [reelOpen, setReelOpen] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);
  const [likedOverride, setLikedOverride] = useState<boolean | null>(null);
  const [interestOpen, setInterestOpen] = useState(false);
  const [interestSubmitting, setInterestSubmitting] = useState(false);
  const { submitInterest } = useProductInterest();
  const interestCountry = selectedMarket?.countryCode;
  const interestOrderMode = useExportOrderMode(interestOpen, interestCountry);
  const handleInterestSubmit = async (note: string) => {
    setInterestSubmitting(true);
    try {
      const result = await submitInterest(inventoryItemId, note, interestCountry);
      invalidateExportOrderLookup();
      setInterestOpen(false);
      const nav = navigation as { navigate: (name: string, params?: object) => void };
      if (result?.export_order) {
        nav.navigate('ExportOrderSubmitted', {
          orderId: result.id,
          bcNumber: result.bc_number ?? undefined,
        });
      } else {
        nav.navigate('ProductInterestSuccess');
      }
    } catch (e: any) {
      setSnack(
        e?.code === 'NOT_EXPORTED_TO_MARKET'
          ? t('exportItem.notExportedError', 'This item isn’t exported to your market.')
          : e?.message || t('productInterest.error', 'Could not send interest')
      );
    } finally {
      setInterestSubmitting(false);
    }
  };
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [stickyBarHeight, setStickyBarHeight] = useState(0);
  const [availabilityPending, setAvailabilityPending] = useState(false);
  const [availabilitySending, setAvailabilitySending] = useState(false);
  const { trackView } = useTrackItemView();
  const { isStripeRail } = useIsStripeRail(auth.isAuthenticated);

  // Restock alerts (#343): all of this is inert unless `restock_alerts_v1` is on.
  const catalogItemId = item ? item.item_id || item.item.id : undefined;
  const restockSoldOut =
    restockOn &&
    item != null &&
    !isFoodCatalogItem(item) &&
    !listingHasSellableStock(item.computed_available_quantity, item.item.item_variants);
  const restockLiked = likedOverride ?? item?.liked === true;
  const restockBellActive = restockSoldOut && restockLiked && auth.isAuthenticated;
  const restockAlert = useRestockItemAlert({
    active: restockBellActive,
    catalogItemId,
  });
  const restockToggle = useRestockBellToggle(restockAlert.applied);
  const similarInStock = useSimilarInStockItems(
    item?.id,
    restockOn && fromRestockAlert && restockSoldOut
  );

  useEffect(() => {
    if (!restockOn || !fromRestockAlert) return;
    trackRestockEvent('restock.alert_opened', { inventoryItemId });
  }, [restockOn, fromRestockAlert, inventoryItemId]);

  useEffect(() => {
    const at =
      item?.food_availability?.refresh_at ?? item?.food_availability?.next_opening_at;
    if (!at) return;
    const wait = Date.parse(at) - Date.now();
    if (!Number.isFinite(wait)) return;
    const timer = setTimeout(() => {
      void refetch();
    }, Math.max(1000, wait));
    return () => clearTimeout(timer);
  }, [
    item?.food_availability?.next_opening_at,
    item?.food_availability?.refresh_at,
    refetch,
  ]);

  useEffect(() => {
    if (!item) return;
    void ftue.recordProductView();
    trackBrowseProductViewed(inventoryItemId);
  }, [ftue, inventoryItemId, item?.id]);

  const itemCountryCode = item?.business_location?.address?.country?.trim().toUpperCase() ?? undefined;

  const preflightRequest = useMemo(
    () =>
      checkoutOpen && item
        ? {
            items: [
              {
                business_inventory_id: item.id,
                quantity: 1,
                ...(toOrderItemVariantId(variantId)
                  ? { item_variant_id: toOrderItemVariantId(variantId) }
                  : {}),
              },
            ],
            provisional_country: itemCountryCode,
          }
        : null,
    [checkoutOpen, item, itemCountryCode, variantId]
  );

  const { config: preflightConfig, loading: preflightLoading } = useResolvedCheckout({
    request: preflightRequest,
    enabled: checkoutOpen && !!item,
  });

  const firstBlocker = preflightBlockerText(
    preflightConfig?.blocking_errors?.[0],
    t,
    item?.business_location?.business?.name
  );
  const sellerPresence = item?.item?.export_available === true ? null : item?.presence;
  const sellerPresenceNow = useMerchantPresence(sellerPresence, 'item');

  const isGuest = !auth.isAuthenticated;
  const defaultVariantLabel = t('orders.variant.defaultOption', 'Default');
  const dbVariants = useMemo(
    () =>
      [...(item?.item.item_variants ?? [])]
        .filter((variant) => variant.is_active !== false)
        .sort((left, right) => (left.sort_order ?? 0) - (right.sort_order ?? 0)),
    [item]
  );

  const parentImageUrl = useMemo(() => {
    if (!item) return null;
    return catalogOrderedImages(item)[0]?.image_url ?? null;
  }, [item]);

  const variants = useMemo(
    () =>
      shopperVariantOptions({
        defaultLabel: defaultVariantLabel,
        variants: dbVariants,
        parentImageUrl,
      }),
    [defaultVariantLabel, dbVariants, parentImageUrl]
  );

  useEffect(() => {
    if (!dbVariants.length) {
      setVariantId(null);
      return;
    }
    setVariantId((current) =>
      current && variants.some((variant) => variant.id === current)
        ? current
        : SHOPPER_BASE_VARIANT_ID
    );
  }, [dbVariants.length, variants]);

  const effectiveVariantId = variantId;

  const selectedDbVariant = useMemo(() => {
    if (!variantId || isShopperBaseVariantId(variantId)) return null;
    return dbVariants.find((variant) => variant.id === variantId) ?? null;
  }, [dbVariants, variantId]);

  const cartVariantKey = toCartVariantId(variantId) ?? null;

  const sharePriceLine = useMemo(() => {
    if (!item) return undefined;
    return formatCatalogMoney(catalogSalePrice(item), item.item.currency || 'XAF');
  }, [item]);

  const openAssistant = useCallback(() => {
    trackEntryTap('header_icon', 'header_icon');
    const itemName = item?.item.name?.trim() || undefined;
    navigation.navigate('AssistantChat' as never, {
      context: {
        type: 'item_detail',
        inventoryId: inventoryItemId,
        itemName,
      },
    } as never);
  }, [inventoryItemId, item?.item.name, navigation, trackEntryTap]);

  useLayoutEffect(() => {
    const title = item?.item.name?.trim() || t('public.items.detail.navTitle', 'Item');
    navigation.setOptions({
      title,
      headerRight:
        item != null
          ? () => (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <AssistantIconButton
                  onPress={openAssistant}
                  character={canSeeRendaCharacter(viewer)}
                />
                <ItemLikeButton
                  itemId={item.item_id || item.item.id}
                  initiallyLiked={item.liked === true}
                  onLikedChange={setLikedOverride}
                />
                <InventoryItemShareButton
                  shareUrl={buildInventoryItemSeoShareUrl(inventoryItemId)}
                  shareTitle={item.item.name}
                  shareDescription={sharePriceLine}
                />
              </View>
            )
          : undefined,
    });
  }, [
    inventoryItemId,
    item,
    navigation,
    openAssistant,
    sharePriceLine,
    t,
    setLikedOverride,
    viewer,
  ]);

  const onAddToCart = useCallback(() => {
    if (!item || item.item.export_available === true || item.orders_paused === true) return;
    if (!selectionHasStock(item, effectiveVariantId)) return;
    if (isFoodOrderBlocked(item.food_availability)) return;
    if (dbVariants.length >= 1 && !effectiveVariantId) return;
    trackView(inventoryItemId);
    const before = cart.quantityForLine(item.id, effectiveVariantId);
    cart.addFromCatalog(item, 1, effectiveVariantId, defaultVariantLabel);
    const after = cart.quantityForLine(item.id, effectiveVariantId);
    const added = after - before;
    if (added > 0) {
      const unit = catalogUnitPriceForSelection(item, effectiveVariantId);
      scheduleMetaAddToCart(
        {
          inventoryItemId: item.id,
          quantity: added,
          value: unit * added,
          currency: item.item.currency,
          contentName: item.item.name,
        },
        auth.isAuthenticated
      );
      setSnack(t('cart.itemAdded', 'Added to cart'));
      if (restockOn && fromRestockAlert) {
        trackRestockEvent('restock.add_to_cart_from_alert', {
          itemId: item.item_id || item.item.id,
          inventoryItemId: item.id,
        });
      }
    }
  }, [
    restockOn,
    fromRestockAlert,
    auth.isAuthenticated,
    cart,
    defaultVariantLabel,
    dbVariants.length,
    effectiveVariantId,
    inventoryItemId,
    item,
    t,
    trackView,
  ]);

  const onBuy = useCallback(() => {
    if (!item || item.item.export_available === true || item.orders_paused === true) return;
    if (!selectionHasStock(item, effectiveVariantId)) return;
    if (isFoodOrderBlocked(item.food_availability)) return;
    if (dbVariants.length >= 1 && !effectiveVariantId) return;
    trackView(inventoryItemId);
    if (isGuest) {
      setCheckoutOpen(true);
      return;
    }
    const orderVariantId = toCartVariantId(effectiveVariantId);
    (navigation as { navigate: (name: 'PlaceOrder', params: PlaceOrderParams) => void }).navigate('PlaceOrder', {
      inventoryItemId,
      ...(orderVariantId ? { variantId: orderVariantId } : {}),
    });
  }, [
    dbVariants.length,
    effectiveVariantId,
    isGuest,
    inventoryItemId,
    item,
    navigation,
    trackView,
  ]);

  const onCheckAvailability = useCallback(async () => {
    if (!item || availabilityPending || availabilitySending) return;
    if (isGuest) {
      setCheckoutOpen(true);
      return;
    }
    setAvailabilitySending(true);
    try {
      await requestStockAvailabilityCheck(inventoryItemId);
      setAvailabilityPending(true);
      setSnack(
        t(
          'items.availability.requestSent',
          'We’ve asked the store to confirm availability. You’ll be notified when they reply.'
        )
      );
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setSnack(
        msg ||
          t('items.availability.requestFailed', 'Could not send the availability check. Try again shortly.')
      );
    } finally {
      setAvailabilitySending(false);
    }
  }, [
    availabilityPending,
    availabilitySending,
    inventoryItemId,
    isGuest,
    item,
    t,
  ]);

  useEffect(() => {
    if (!availabilityResult) return;
    void refetch();
    if (availabilityResult === 'unavailable') {
      setSnack(
        t('items.availability.resultUnavailable', 'The store said this item is no longer available.')
      );
    } else if (availabilityResult === 'adjusted' && availabilityQuantity != null) {
      setSnack(
        t('items.availability.resultAdjusted', 'The store updated stock — {{count}} available.', {
          count: availabilityQuantity,
        })
      );
    } else {
      setSnack(
        t('items.availability.resultConfirmed', 'The store confirmed this item is still available.')
      );
    }
  }, [availabilityQuantity, availabilityResult, refetch, t]);

  const onBrowseMore = useCallback(() => {
    const nav = navigation as { navigate: (name: string, params?: object) => void };
    const foodTab = Boolean(item?.food_availability);
    if (isGuest) {
      nav.navigate('GuestTabs', {
        screen: 'GuestHome',
        params: { segment: foodTab ? 'food' : 'all' },
      });
      return;
    }
    nav.navigate('ClientMainTabs', {
      screen: 'ClientBrowse',
      params: { segment: foodTab ? 'food' : 'all' },
    });
  }, [isGuest, item?.food_availability, navigation]);

  const inCartQuantity = cartVariantKey
    ? cart.quantityForLine(inventoryItemId, cartVariantKey)
    : cart.quantityForListing(inventoryItemId);
  const inCart = inCartQuantity > 0;
  const inCartLabel =
    inCartQuantity > 1
      ? t('cart.inCartCount', 'In cart ({{count}})', { count: inCartQuantity })
      : t('cart.inCart', 'In cart');
  const addToCartLabel = inCart
    ? t('cart.addMore', 'Add more')
    : t('cart.addToCart', 'Add to cart');
  const exportAvailable = item?.item?.export_available === true;
  // Export-only items are never bought in the app, in any market (origin included).
  // I’m interested only when the browsing market is one of the item's destinations.
  const isExportInterestOnly = exportAvailable;
  const exportViewer = useMemo(
    () => resolveExportViewer(item, selectedMarket?.countryCode ?? null),
    [item, selectedMarket?.countryCode]
  );
  const existingExportOrderId = useExportOrderForInventory(
    inventoryItemId,
    exportViewer.canSendInterest
  );

  const breadcrumb = useMemo(() => {
    if (!item) return '';
    const parts = [
      item.item.brand?.name?.trim(),
      item.item.item_sub_category?.item_category?.name?.trim(),
      item.item.item_sub_category?.name?.trim(),
    ].filter(Boolean);
    return parts.join(' · ');
  }, [item]);

  const dealPercent = useMemo(() => {
    if (!item) return 0;
    if (
      !item.hasActiveDeal ||
      typeof item.original_price !== 'number' ||
      typeof item.discounted_price !== 'number' ||
      item.original_price <= item.discounted_price
    ) {
      return 0;
    }
    return Math.max(0, Math.round((1 - item.discounted_price / item.original_price) * 100));
  }, [item]);

  useEffect(() => {
    if (!item?.id) return;
    if (dbVariants.length >= 1 && !effectiveVariantId) return;
    trackView(item.id, {
      forMetaViewContent: true,
      value: catalogUnitPriceForSelection(item, effectiveVariantId),
      currency: item.item.currency,
      contentName: item.item.name,
    });
  }, [dbVariants.length, effectiveVariantId, item, trackView]);

  if (loading && !item) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        <ActivityIndicator size="large" color={colors.primary.main} />
      </View>
    );
  }

  if (error || !item) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground, padding: spacing.lg }]}>
        <Text style={[typography.body1, { color: colors.error.main, textAlign: 'center' }]}>
          {error || t('public.items.detail.notFound', 'Item not found')}
        </Text>
        <Button mode="contained-tonal" onPress={() => navigation.goBack()} style={{ marginTop: spacing.md }}>
          {t('public.items.detail.goBack', 'Back')}
        </Button>
        <Button mode="text" onPress={refetch} style={{ marginTop: spacing.sm }}>
          {t('common.retry', 'Retry')}
        </Button>
      </View>
    );
  }

  const currency = item.item.currency || 'XAF';
  const selectedVariant = selectedDbVariant;
  const parentImgs = catalogOrderedImages(item)
    .map(toDetailGalleryImage)
    .filter((img) => img.image_url.length > 0);
  const variantImgs = orderedVariantImages(selectedVariant)
    .map(toDetailGalleryImage)
    .filter((img) => img.image_url.length > 0);
  // Selected option: show only that variant's photos (fallback to parent if none).
  const imgs =
    selectedVariant && variantImgs.length > 0 ? variantImgs : parentImgs;
  const orderVariantUuid = toOrderItemVariantId(effectiveVariantId);
  const selectedOverride = item.variant_price_overrides?.find(
    (override) => override.item_variant_id === orderVariantUuid
  );
  const effectiveBase = effectiveVariantUnitPrice(
    selectedVariant,
    item.selling_price,
    selectedOverride
  );
  const variantPricing = unitPriceWithListingDeal(
    effectiveBase,
    item.selling_price,
    item.hasActiveDeal,
    item.original_price,
    item.discounted_price
  );
  const price = variantPricing.unit;
  const needsVariantPick = dbVariants.length >= 1 && !variantId;
  const fromPrice = needsVariantPick
    ? Math.min(
        item.selling_price,
        ...dbVariants.map((variant) => {
          const override = item.variant_price_overrides?.find(
            (row) => row.item_variant_id === variant.id
          );
          const optionBase = effectiveVariantUnitPrice(
            variant,
            item.selling_price,
            override
          );
          return unitPriceWithListingDeal(
            optionBase,
            item.selling_price,
            item.hasActiveDeal,
            item.original_price,
            item.discounted_price
          ).unit;
        })
      )
    : price;
  const hasDeal =
    !needsVariantPick &&
    item.hasActiveDeal &&
    typeof item.original_price === 'number' &&
    typeof item.discounted_price === 'number' &&
    item.original_price > item.discounted_price;
  // Order-type commissions: pickup / eat-in pays a lower commission, shown as a second line.
  const pickupPrice = pickupPriceToShow(
    needsVariantPick ? fromPrice : price,
    needsVariantPick
      ? catalogPickupFromPrice(
          item,
          dbVariants.map((variant) => variant.id)
        )
      : catalogPickupUnitPrice(item, orderVariantUuid ?? null),
    itemOffersPickup(item)
  );
  const loc = item.business_location;
  const shipLine = [loc.business?.name, loc.address?.city].filter(Boolean).join(' · ');
  const desc = stripHtml(item.item.description);
  const checkoutBase = catalogItemToCheckoutSummary(
    item,
    t('public.items.detail.navTitle', 'Item')
  );
  const checkoutSheetItem = {
    ...checkoutBase,
    priceText: formatCatalogMoney(price, currency),
    imageUrl: imgs[0]?.thumbnail_url ?? checkoutBase.imageUrl,
  };

  const isFood = isFoodCatalogItem(item);
  // Food never shows "Only N left"; sold-out / kitchen states are unchanged.
  const hideStockLabelsForFood = isFoodStockLabelItem(item);
  const isBase = !variantId || isShopperBaseVariantId(variantId);
  const stockVariant = item.item.item_variants?.find(
    (variant) => variant.id === variantId
  );
  const qty = selectedAvailableUnits(
    item.computed_available_quantity,
    stockVariant,
    isBase
  );
  const variantSelectionReady = dbVariants.length === 0 || !!variantId;
  const optionHasStock = variantSelectionReady
    ? selectionHasPurchasableStock(
        item.computed_available_quantity,
        stockVariant,
        isBase
      )
    : listingHasSellableStock(
        item.computed_available_quantity,
        item.item.item_variants
      );
  const outOfStock = isFood ? false : !optionHasStock;
  const foodBlocked = isFoodOrderBlocked(item.food_availability);
  const orderBlocked = outOfStock || foodBlocked;
  const acceptsOrders = merchantCanAcceptOrders(loc.business);
  const openingSoon = isOpeningSoonMerchant(loc.business);
  const paymentsEnabled = item.payments_enabled !== false;
  // Export-only items never show Buy / Add to cart, in any market (origin included).
  const canPurchase =
    !exportAvailable && !orderBlocked && paymentsEnabled && acceptsOrders && variantSelectionReady &&
    item.orders_paused !== true;
  const showRestockBar = restockSoldOut && outOfStock && !isExportInterestOnly;
  const showStickyBar = isExportInterestOnly || !orderBlocked || showRestockBar;
  const showLowStock = !hideStockLabelsForFood && qty > 0 && qty <= LOW_STOCK_THRESHOLD;
  const showInStock = !hideStockLabelsForFood && qty > LOW_STOCK_THRESHOLD;

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <ScrollView
        contentContainerStyle={{
          paddingBottom: showStickyBar
            ? (stickyBarHeight || 240) + spacing.md
            : insets.bottom + spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
      >
        {restockSoldOut && fromRestockAlert ? (
          <View style={{ paddingTop: spacing.md }}>
            <RestockGoneAgainBanner
              similar={similarInStock}
              onOpenSimilar={(id) =>
                (navigation as unknown as { push: (name: string, params: object) => void }).push(
                  'InventoryItemDetail',
                  { inventoryItemId: id }
                )
              }
            />
          </View>
        ) : null}
        {/* Amazon-style: brand / title / rating above the gallery */}
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm }}>
          <View style={styles.brandRatingRow}>
            {item.item.brand?.name?.trim() ? (
              <Text
                style={[
                  typography.body2,
                  { color: colors.primary.main, fontWeight: '600', flexShrink: 1 },
                ]}
                numberOfLines={1}
              >
                {t('public.items.detail.brandLabel', 'Brand')}: {item.item.brand.name.trim()}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            {typeof item.avg_rating === 'number' && (item.rating_count ?? 0) > 0 ? (
              <StarRatingDisplay
                average={item.avg_rating}
                count={item.rating_count}
                size={14}
              />
            ) : null}
          </View>
          <Text
            style={[
              typography.h5,
              {
                color: colors.text.primary,
                marginTop: spacing.xs,
                fontWeight: '600',
                lineHeight: 24,
              },
            ]}
          >
            {item.item.name}
          </Text>
          {exportAvailable ? (
            <ExportOnlyBadge variant="inline" style={{ marginTop: spacing.xs }} />
          ) : null}
          {!exportAvailable && item.orders_paused === true ? (
            <NoticeBanner
              tone="warning"
              icon="pause-circle-outline"
              testID="item-store-paused"
              message={
                loc.business?.name?.trim()
                  ? t(
                      'checkoutBlockers.storePausedBrowseNamed',
                      '{{name}} is temporarily not accepting orders. You can still browse.',
                      { name: loc.business.name.trim() }
                    )
                  : t(
                      'stores.pausedNow',
                      'This store is temporarily not accepting orders. You can still browse.'
                    )
              }
              style={{ marginTop: spacing.sm }}
            />
          ) : null}
          {item.food_availability ? (
            <View style={{ marginTop: spacing.sm, gap: spacing.xs }}>
              <FoodAvailabilityChip availability={item.food_availability} />
              {item.item.preparation_minutes ? (
                <Text style={[typography.body2, { color: colors.text.secondary }]}>
                  {t('foods.prepMinutes', '~{{count}} min prep', {
                    count: item.item.preparation_minutes,
                  })}
                </Text>
              ) : null}
              {item.food_availability.has_schedule ? (
                <View style={{ marginTop: spacing.xs }}>
                  <FoodScheduleList
                    slots={item.food_availability.slots}
                    timezone={item.food_availability.timezone}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
          {item.item.is_used ? (
            <StatusPill
              label={t('items.usedBadge', 'Used')}
              backgroundColor={colors.warning.light + '30'}
              textColor={colors.warning.dark}
              compact
              style={{ marginTop: spacing.xs, alignSelf: 'flex-start' }}
            />
          ) : null}
          {breadcrumb && !item.item.brand?.name?.trim() ? (
            <Text
              style={[
                typography.caption,
                { color: colors.text.secondary, marginTop: 4 },
              ]}
              numberOfLines={1}
            >
              {breadcrumb}
            </Text>
          ) : null}
        </View>

        <InventoryItemDetailImageGallery
          key={effectiveVariantId ?? 'no-variant'}
          images={imgs}
          emptyLabel={t('public.items.noImage', 'Photo')}
          itemName={item.item.name}
          heroOverlay={
            productReel ? (
              <ProductReelBadge onPress={() => setReelOpen(true)} />
            ) : undefined
          }
        />
        {productReel ? (
          <ProductReelPlayerModal
            reel={productReel}
            productName={item.item.name}
            visible={reelOpen}
            onClose={() => setReelOpen(false)}
          />
        ) : null}

        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          {variants.length > 1 ? (
            <DetailVariantCarousel
              variants={variants}
              value={variantId}
              onChange={setVariantId}
              listingSellingPrice={item.selling_price}
              priceOverrides={item.variant_price_overrides}
              hasActiveDeal={item.hasActiveDeal}
              originalPrice={item.original_price}
              discountedPrice={item.discounted_price}
              currency={currency}
              hidePrices={isExportInterestOnly}
            />
          ) : null}

          {/* Amazon-style price block under variants */}
          <View style={{ marginTop: spacing.md }}>
            {isExportInterestOnly ? (
              <Text
                style={[
                  typography.h3,
                  { color: colors.text.primary, fontWeight: '700' },
                ]}
              >
                {t('productInterest.priceNotApplicable', 'Price on request')}
              </Text>
            ) : (
              <>
            {hasDeal && dealPercent > 0 ? (
              <Text
                style={[
                  typography.h5,
                  { color: colors.error.main, fontWeight: '700' },
                ]}
              >
                -{dealPercent}%
              </Text>
            ) : null}
            <View style={styles.priceRow}>
              <Text
                style={[
                  typography.h3,
                  { color: colors.text.primary, fontWeight: '700' },
                ]}
              >
                {needsVariantPick
                  ? t('public.items.card.fromPrice', 'From {{price}}', {
                      price: formatCatalogMoney(fromPrice, currency),
                    })
                  : formatCatalogMoney(price, currency)}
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
                  {formatCatalogMoney(
                    variantPricing.strikeOriginal ?? item.original_price!,
                    currency
                  )}
                </Text>
              ) : null}
            </View>
            {hasDeal ? (
              <Text
                style={[
                  typography.caption,
                  { color: colors.text.secondary, marginTop: 2 },
                ]}
              >
                {t('public.items.detail.listPrice', 'List price')}:{' '}
                {formatCatalogMoney(
                  variantPricing.strikeOriginal ?? item.original_price!,
                  currency
                )}
              </Text>
            ) : null}
            {pickupPrice != null ? (
              <Text
                testID="item-detail-pickup-price"
                style={[typography.body2, { color: colors.text.secondary, marginTop: 2 }]}
              >
                {needsVariantPick
                  ? t('public.items.detail.pickupFromPrice', 'From {{price}} with pickup', {
                      price: formatCatalogMoney(pickupPrice, currency),
                    })
                  : t('public.items.detail.pickupPrice', '{{price}} with pickup', {
                      price: formatCatalogMoney(pickupPrice, currency),
                    })}
              </Text>
            ) : null}
              </>
            )}
          </View>

          {exportAvailable ? (
            <View style={{ marginTop: spacing.md }}>
              <ExportedToBox
                destinations={exportViewer.destinations}
                marketCode={exportViewer.marketCode}
              />
            </View>
          ) : null}

          {showInStock && !exportAvailable ? (
            <Text
              style={[
                typography.body2,
                {
                  color: colors.success.dark,
                  fontWeight: '600',
                  marginTop: spacing.sm,
                },
              ]}
            >
              {t('public.items.inStock', 'In stock ({{count}})', {
                count: qty,
              })}
            </Text>
          ) : null}
          {showLowStock && !exportAvailable ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                flexWrap: 'wrap',
                marginTop: spacing.sm,
                columnGap: spacing.xs,
              }}
            >
              <Text
                style={[
                  typography.body2,
                  {
                    color: colors.warning.dark,
                    fontWeight: '600',
                  },
                ]}
              >
                {t('public.items.card.lowStock', 'Only {{count}} left', {
                  count: qty,
                })}
              </Text>
              {item.food_availability || loc.location_type === 'restaurant' ? (
              <Button
                mode="text"
                compact
                icon="store-check-outline"
                loading={availabilitySending}
                disabled={availabilityPending || availabilitySending}
                onPress={() => void onCheckAvailability()}
                labelStyle={{ fontSize: 13 }}
              >
                {availabilityPending
                  ? t('items.availability.pending', 'Waiting for the store…')
                  : t('items.availability.checkCta', 'Check availability with store')}
              </Button>
              ) : null}
            </View>
          ) : null}
          {outOfStock && !exportAvailable ? (
            <Text
              style={[
                typography.body2,
                {
                  color: colors.error.dark,
                  fontWeight: '600',
                  marginTop: spacing.sm,
                },
              ]}
            >
              {t('items.detail.outOfStock', 'Out of stock')}
            </Text>
          ) : null}
          {openingSoon ? (
            <StatusPill
              label={t(
                'business.lifecycle.openingSoonBadge',
                'Opening Soon'
              )}
              backgroundColor={colors.info.light + '30'}
              textColor={colors.info.dark}
              icon="storefront-outline"
              compact
              style={{ marginTop: spacing.sm }}
            />
          ) : null}

          <InventoryItemDetailViewsRow
            viewsCount={item.viewsCount}
            style={{ marginTop: spacing.sm }}
          />

          {!orderBlocked && !exportAvailable ? (
            <Text
              style={[
                typography.body2,
                { color: colors.text.secondary, marginTop: spacing.md },
              ]}
            >
              {isStripeRail
                ? t('items.detail.valueLineCard', 'Pay securely by card at checkout.')
                : t('items.detail.valueLine', 'Pay with mobile money at checkout.')}
            </Text>
          ) : null}

          {!exportAvailable ? (
          <>
          <Text
            style={[
              typography.overline,
              { color: colors.text.secondary, marginTop: spacing.md },
            ]}
          >
            {t(
              'items.detail.trustHeading',
              'Why you can order with confidence'
            )}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: spacing.sm }}
          >
            <View style={styles.trustRow}>
              <TrustBadge
                variant="encrypted_payments"
                label={
                  isStripeRail
                    ? t('items.detail.trustStrip.cardSecure', 'Card secure')
                    : t('items.detail.trustStrip.mobileMoney', 'MoMo secure')
                }
                inline
              />
              {loc.business?.is_verified && acceptsOrders ? (
                <TrustBadge
                  variant="verified_seller"
                  label={t(
                    'items.detail.trustStrip.verified',
                    'Verified seller'
                  )}
                  inline
                />
              ) : null}
              <TrustBadge
                variant="secure_checkout"
                label={t(
                  'items.detail.trustStrip.support',
                  'Help if something goes wrong'
                )}
                inline
              />
            </View>
          </ScrollView>
          </>
          ) : null}

          <View
            style={[
              styles.shipCard,
              {
                borderRadius: borderRadius.md,
                backgroundColor: colors.surface,
                borderColor: colors.divider,
              },
            ]}
          >
            <Pressable
              style={({ pressed }) => [
                { flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed && !!loc.id ? 0.75 : 1 },
              ]}
              disabled={!loc.id}
              onPress={() => {
                if (!loc.id) return;
                (
                  navigation as {
                    navigate: (name: string, params: object) => void;
                  }
                ).navigate('StoreDetail', storeDetailParams(loc.id, isFood));
              }}
              accessibilityRole="button"
              accessibilityLabel={[
                t('stores.openStoreA11y', 'Open store {{name}}', { name: shipLine }),
                sellerPresenceNow?.label,
              ]
                .filter(Boolean)
                .join('. ')}
            >
              <MaterialCommunityIcons
                name="storefront-outline"
                size={20}
                color={loc.id ? colors.primary.main : colors.text.secondary}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[
                    typography.caption,
                    { color: colors.text.secondary },
                  ]}
                >
                  {t('public.items.detail.shippedBy', 'Shipped by')}
                </Text>
                <Text
                  style={[
                    typography.body1,
                    { color: loc.id ? colors.primary.main : colors.text.primary, marginTop: 4 },
                  ]}
                >
                  {shipLine}
                </Text>
                <MerchantPresenceLine presence={sellerPresence} surface="item" style={{ marginTop: 4 }} />
              </View>
            </Pressable>
            {loc.id ? (
              <Button
                mode="text"
                compact
                style={{
                  alignSelf: 'flex-start',
                  marginLeft: -8,
                  marginTop: 2,
                }}
                onPress={() => {
                  (
                    navigation as {
                      navigate: (name: string, params: object) => void;
                    }
                  ).navigate('StoreDetail', storeDetailParams(loc.id, isFood));
                }}
              >
                {t('stores.viewStore', 'View store')}
              </Button>
            ) : null}
          </View>

          <ItemDetailFtueNudge />

          {!exportAvailable && !item.food_availability ? (
            <ItemAvailabilitySection
              businessInventoryId={item.id}
              itemName={item.item.name}
              itemImageUrl={imgs[0]?.image_url ?? null}
              priceFormatted={formatCatalogMoney(price, currency)}
              listedBuyerPrice={price}
              currency={currency}
              businessName={loc.business?.name?.trim() || t('itemConversations.shopLabel', 'Shop')}
              isAuthenticated={auth.isAuthenticated}
              isRestaurant={loc.location_type === 'restaurant'}
              initialConfirmedAt={(item as { availability_confirmed_at?: string | null }).availability_confirmed_at ?? null}
              onOpenConversation={(conversationId, opts) =>
                (navigation as unknown as { navigate: (name: string, params: object) => void }).navigate(
                  'ItemConversation',
                  { conversationId, justSent: opts?.justSent }
                )
              }
              onRequireSignIn={() => {
                void auth.setPostAuthResumeForInventoryDetail(inventoryItemId);
                (navigation as unknown as { navigate: (name: string, params?: object) => void }).navigate(
                  'GuestTabs',
                  { screen: 'GuestAuth', params: { screen: 'Login' } }
                );
              }}
              onOrderNow={canPurchase ? onBuy : undefined}
              autoOrder={route.params.autoOpenCheckout === true}
              onAutoOrderHandled={() =>
                (navigation as unknown as { setParams: (params: object) => void }).setParams({
                  autoOpenCheckout: undefined,
                })
              }
            />
          ) : null}

          <InventoryItemDetailProductInfo
            description={desc}
            category={item.item.item_sub_category?.item_category?.name}
            subcategory={item.item.item_sub_category?.name}
            brand={item.item.brand?.name}
            // Export-only: price on request, not buyable, so no stock line.
            availableQuantity={exportAvailable ? null : qty}
          />

          <EntityRatingsSection
            entityType="item"
            entityId={item.item.id}
            style={{ marginTop: spacing.md }}
          />

          <Button
            mode="text"
            onPress={onBrowseMore}
            style={{
              marginTop: spacing.lg,
              marginBottom: spacing.sm,
              alignSelf: 'center',
            }}
            contentStyle={{ flexDirection: 'row-reverse' }}
            icon={() => (
              <MaterialCommunityIcons
                name="arrow-right"
                size={18}
                color={colors.primary.main}
              />
            )}
          >
            {t('items.detail.browseMoreItems', 'Browse more items')}
          </Button>
        </View>
      </ScrollView>

        {showStickyBar ? (
        <View
          onLayout={(event) => setStickyBarHeight(event.nativeEvent.layout.height)}
          style={[
            styles.bottomBarWrap,
            {
              paddingBottom: insets.bottom + spacing.sm,
              backgroundColor: colors.surface,
              borderTopColor: colors.divider,
            },
          ]}
        >
          {isExportInterestOnly ? (
            <View style={{ gap: spacing.sm }}>
              <Text
                style={[
                  typography.subtitle1,
                  { color: colors.text.primary, fontWeight: '700', textAlign: 'center' },
                ]}
              >
                {t('productInterest.priceNotApplicable', 'Price on request')}
              </Text>
              {existingExportOrderId ? (
                <Button
                  testID="export-view-order-cta"
                  mode="contained"
                  icon="clipboard-text-outline"
                  buttonColor={EXPORT_BRAND_BLUE}
                  textColor="#ffffff"
                  onPress={() =>
                    (navigation as { navigate: (name: string, params?: object) => void }).navigate(
                      'ClientExportOrderDetail',
                      { orderId: existingExportOrderId }
                    )
                  }
                  style={{ borderRadius: borderRadius.button }}
                  contentStyle={styles.ctaBtnContent}
                  labelStyle={styles.ctaBtnLabel}
                >
                  {t('productInterest.viewOrder', 'View order details')}
                </Button>
              ) : exportViewer.canSendInterest ? (
              <Button
                testID="export-interest-cta"
                mode="contained"
                icon="hand-back-right-outline"
                buttonColor={EXPORT_BRAND_BLUE}
                textColor="#ffffff"
                onPress={() => {
                  if (!auth.isAuthenticated) {
                    void auth.setPostAuthResumeForInventoryDetail(inventoryItemId);
                    navigation.navigate('GuestTabs' as never, {
                      screen: 'GuestAuth',
                      params: { screen: 'Login' },
                    } as never);
                    return;
                  }
                  setInterestOpen(true);
                }}
                style={{ borderRadius: borderRadius.button }}
                contentStyle={styles.ctaBtnContent}
                labelStyle={styles.ctaBtnLabel}
              >
                {t('productInterest.cta', 'I’m interested')}
              </Button>
              ) : (
                <ExportViewerNote role={exportViewer.role} marketCode={exportViewer.marketCode} />
              )}
            </View>
          ) : (
            <View style={{ alignItems: 'center', marginBottom: canPurchase ? spacing.sm : 0 }}>
              <Text style={[typography.subtitle1, { color: colors.text.primary, fontWeight: '700' }]}>
                {needsVariantPick
                  ? t('public.items.card.fromPrice', 'From {{price}}', {
                      price: formatCatalogMoney(fromPrice, currency),
                    })
                  : formatCatalogMoney(price, currency)}
              </Text>
              <Text style={[typography.caption, { color: colors.text.secondary, marginTop: 2, textAlign: 'center' }]}>
                {item.orders_paused === true
                  ? t(
                      'client.placeOrder.merchantPaused',
                      'This merchant is temporarily not accepting orders. Please try again later.'
                    )
                  : !paymentsEnabled
                  ? t(
                      'catalog.paymentsComingSoonDetail',
                      'Payments at this location are coming soon.'
                    )
                  : openingSoon
                  ? t(
                      'checkout.merchantNotAcceptingOrders',
                      'This merchant is currently completing account setup and is not yet accepting orders.'
                    )
                  : isStripeRail
                    ? t('items.detail.checkoutHintCard', 'Card at checkout')
                    : t('items.detail.checkoutHint', 'MoMo at checkout')}
              </Text>
            </View>
          )}
          {canPurchase ? (
          <View style={styles.bottomBarRow}>
            <Button
              mode={inCart ? 'contained-tonal' : 'outlined'}
              icon={inCart ? 'cart-check' : 'cart-plus'}
              onPress={onAddToCart}
              style={{ width: '100%', borderRadius: borderRadius.button }}
              contentStyle={styles.ctaBtnContent}
              labelStyle={styles.ctaBtnLabel}
              accessibilityLabel={
                inCart
                  ? t('cart.inCartA11y', 'In cart, quantity {{count}}. Add more', {
                      count: inCartQuantity,
                    })
                  : t('cart.addToCart', 'Add to cart')
              }
            >
              {addToCartLabel}
            </Button>
            <Button
              mode="contained"
              buttonColor={colors.cta.main}
              textColor={colors.cta.contrast}
              onPress={onBuy}
              style={{ width: '100%', borderRadius: borderRadius.button }}
              contentStyle={styles.ctaBtnContent}
              labelStyle={styles.ctaBtnLabel}
              accessibilityLabel={t('public.items.card.buyNowA11y', 'Buy {{name}}', {
                name: item.item.name,
              })}
            >
              {t('public.items.buyNow', 'Buy')}
            </Button>
          </View>
          ) : null}
          {showRestockBar ? (
            <RestockSoldOutBar
              itemId={catalogItemId ?? ''}
              itemName={item.item.name}
              bellOn={restockAlert.enabled}
              busy={restockToggle.pendingId === catalogItemId}
              showBell={restockBellActive}
              onToggle={(id, next) => void restockToggle.toggle(id, next)}
            />
          ) : null}
          {!isExportInterestOnly && inCart ? (
            <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
              <StatusPill
                label={inCartLabel}
                backgroundColor={colors.primaryTint}
                textColor={colors.primary.main}
                icon="cart-check"
                compact
              />
            </View>
          ) : null}
        </View>
        ) : null}

      <ProductInterestSheet
        visible={interestOpen}
        itemName={item.item.name}
        submitting={interestSubmitting}
        orderMode={interestOrderMode}
        onDismiss={() => setInterestOpen(false)}
        onSubmit={handleInterestSubmit}
      />

      <RestockToast
        toast={restockToggle.toast}
        onUndo={restockToggle.undo}
        onDismiss={restockToggle.dismissToast}
      />

      <Snackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={4000}>
        {snack}
      </Snackbar>

      <PublicItemCheckoutSheet
        visible={checkoutOpen}
        inventoryItemId={inventoryItemId}
        item={checkoutSheetItem}
        onDismiss={() => setCheckoutOpen(false)}
        resolvedVerificationMethod={preflightConfig?.verification_method ?? null}
        resolvingCheckout={preflightLoading}
        preflightBlocker={firstBlocker}
        mayDelayConfirmation={preflightConfig?.groups?.[0]?.may_delay_confirmation === true}
      />
    </View>
  );
}

export default observer(InventoryItemDetailScreen);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  brandRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  trustRow: { flexDirection: 'row', gap: 8, paddingRight: 16 },
  shipCard: { marginTop: 16, padding: 12, borderWidth: 1 },
  bottomBarWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  bottomBarRow: {
    flexDirection: 'column',
    gap: 10,
  },
  /** 52dp height for CTA buttons (design spec: preferred 52dp) */
  ctaBtnContent: { height: 52 },
  ctaBtnLabel: { fontSize: 15, fontWeight: '700' },
});