import {
  Business,
  AssignmentOutlined,
  PanToolOutlined,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  ShoppingCart,
  Store,
  Verified,
  Visibility as VisibilityIcon,
} from '@mui/icons-material';
import {
  Box,
  Button,
  ButtonBase,
  Card,
  CardActions,
  CardContent,
  CardMedia,
  Chip,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { resolveProductCardHint } from '../../utils/resolveProductCardHint';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../../contexts/CartContext';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useAuthGate } from '../../contexts/AuthGateContext';
import { useAuthFunnelTracking } from '../../hooks/useAuthFunnelTracking';
import { InventoryItem } from '../../hooks/useInventoryItems';
import {
  catalogStorePath,
  isFoodCatalogItem,
  isFoodStockLabelItem,
} from '../../constants/food';
import { useExportOrderForInventory } from '../../hooks/useExportOrderForInventory';
import { ProductInterestDialog } from '../product-interest/ProductInterestDialog';
import type { ProductInterestSource } from '../../hooks/useProductInterest';
import { useExportViewer } from '../../hooks/useExportViewer';
import ExportOnlyBadge from '../exports/ExportOnlyBadge';
import {
  SITE_EVENT_INVENTORY_BUY_NOW_CLICK,
  SITE_EVENT_INVENTORY_CARD_VIEW_DETAILS_CLICK,
  SITE_EVENT_INVENTORY_ORDER_NOW_CLICK,
  SITE_EVENT_SUBJECT_INVENTORY_ITEM,
  useTrackSiteEvent,
} from '../../hooks/useTrackSiteEvent';
import {
  catalogGalleryForSelection,
  itemImageDisplayUrl,
} from '../../utils/orderedItemImages';
import {
  catalogUnitPriceForVariant,
  shopperVariantOptionCount,
  toCartVariantId,
} from '../../utils/catalogVariantCart';
import {
  isShopperBaseVariantId,
  SHOPPER_BASE_VARIANT_ID,
} from '../../utils/shopperVariantSelection';
import AnonymousBuyNowDialog from '../dialogs/AnonymousBuyNowDialog';
import ItemLikeButton from './ItemLikeButton';
import {
  listingHasSellableStock,
  selectedAvailableUnits,
  selectionHasPurchasableStock,
} from '../../types/itemVariant';
import { resolveFoodAvailabilityStatus } from '../../utils/foodAvailability';
import { Money } from './Money';

interface DashboardItemCardProps {
  item: InventoryItem;
  formatCurrency: (amount: number, currency?: string) => string;
  onOrderClick: (
    item: InventoryItem,
    selectionId?: string | null
  ) => void;
  onAddToCart?: (
    item: InventoryItem,
    selectionId?: string | null
  ) => void;
  estimatedDistance?: string | null;
  estimatedDuration?: string | null;
  distanceLoading?: boolean;
  distanceError?: string | null;
  isPublicView?: boolean;
  loginButtonText?: string;
  orderButtonText?: string;
  addToCartButtonText?: string;
  buyNowButtonText?: string;
  canOrder?: boolean;
  ordersPaused?: boolean;
  showCartButtons?: boolean;
  viewsCount?: number;
  onLikedChange?: (itemId: string, liked: boolean) => void;
  /**
   * Public /exports/{cc} page: partner inquiries are open to every market and are sent
   * with this source. Absent = in-app rule (destination markets only).
   */
  exportInterestSource?: ProductInterestSource;
}

const DashboardItemCardReady: React.FC<DashboardItemCardProps> = ({
  item: inventory,
  formatCurrency,
  onOrderClick,
  onAddToCart,
  estimatedDistance,
  estimatedDuration,
  distanceLoading,
  distanceError,
  isPublicView = false,
  loginButtonText,
  orderButtonText,
  addToCartButtonText,
  buyNowButtonText,
  canOrder = true,
  ordersPaused = false,
  showCartButtons = false,
  viewsCount,
  onLikedChange,
  exportInterestSource,
}) => {
  const navigate = useNavigate();
  const [anonBuyNowOpen, setAnonBuyNowOpen] = useState(false);
  const [interestOpen, setInterestOpen] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const { t } = useTranslation();
  const { flagOn, requireAuth } = useAuthGate();
  const { loginWithRedirectTracked } = useAuthFunnelTracking('dashboard_item');
  const { isAuthenticated } = useSessionAuth();
  const { trackSiteEvent } = useTrackSiteEvent();
  const { getListingQuantityInCart } = useCart();
  const exportAvailable = inventory.item?.export_available === true;
  const exportViewer = useExportViewer(inventory);
  const publicPartnerInterest = exportInterestSource === 'public_export_catalog';
  const canSendExportInterest =
    exportAvailable && (publicPartnerInterest || exportViewer.canSendInterest);
  const existingExportOrderId = useExportOrderForInventory(
    inventory.id,
    isAuthenticated && !publicPartnerInterest && exportViewer.canSendInterest
  );
  const inCartQuantity = getListingQuantityInCart(inventory.id);
  const inCart = inCartQuantity > 0;
  const inCartLabel =
    inCartQuantity > 1
      ? t('cart.inCartCount', 'In cart ({{count}})', { count: inCartQuantity })
      : t('cart.inCart', 'In cart');
  const business = inventory.business_location.business;
  const storeHref = catalogStorePath(
    inventory.business_location.id,
    isFoodCatalogItem(inventory)
  );
  const merchantCanAcceptOrders =
    business.can_accept_orders ?? business.is_verified ?? false;
  const paymentsEnabled = inventory.payments_enabled !== false;
  const isOpeningSoon =
    (business.is_storefront_visible ?? true) && !merchantCanAcceptOrders;
  const paymentsComingSoonLabel = t(
    'catalog.paymentsComingSoon',
    'Coming soon'
  );
  const merchantNotAcceptingLabel = t(
    'catalog.merchantNotAccepting',
    'Store not accepting orders'
  );
  const paymentSetupIncomplete = !paymentsEnabled || !merchantCanAcceptOrders;

  const variantOptionCount = useMemo(
    () => shopperVariantOptionCount(inventory),
    [inventory]
  );
  const hasVariantOptions = variantOptionCount > 1;

  const [selectionId, setSelectionId] = useState<string | null>(() =>
    hasVariantOptions ? SHOPPER_BASE_VARIANT_ID : null
  );

  useEffect(() => {
    setSelectionId(hasVariantOptions ? SHOPPER_BASE_VARIANT_ID : null);
    setActiveImageIndex(0);
  }, [inventory.id, hasVariantOptions]);

  const galleryImages = useMemo(
    () => catalogGalleryForSelection(inventory.item, selectionId),
    [inventory.item, selectionId]
  );

  useEffect(() => {
    setActiveImageIndex(0);
  }, [selectionId]);

  const pricing = useMemo(
    () => catalogUnitPriceForVariant(inventory, selectionId),
    [inventory, selectionId]
  );

  const hasDealPrices =
    pricing.hasDeal &&
    typeof pricing.strikeOriginal === 'number' &&
    pricing.strikeOriginal > pricing.unit;

  const cartVariantId = toCartVariantId(selectionId);

  const displayIdx =
    galleryImages.length === 0
      ? 0
      : Math.min(activeImageIndex, galleryImages.length - 1);
  const displayImage = galleryImages[displayIdx];
  const displayImageUrl = itemImageDisplayUrl(displayImage);
  const hasMultipleImages = galleryImages.length > 1;

  const goPrevImage = () => {
    if (!hasMultipleImages) return;
    setActiveImageIndex((i) =>
      i === 0 ? galleryImages.length - 1 : i - 1
    );
  };

  const goNextImage = () => {
    if (!hasMultipleImages) return;
    setActiveImageIndex((i) =>
      i === galleryImages.length - 1 ? 0 : i + 1
    );
  };

  const foodStatus = resolveFoodAvailabilityStatus(inventory.food_availability);
  const isFoodClosed = foodStatus != null && foodStatus !== 'available';
  const isBaseSelection = !selectionId || isShopperBaseVariantId(selectionId);
  const selectedVariant = inventory.item.item_variants?.find(
    (variant) => variant.id === selectionId
  );
  const selectedAvailable = selectedAvailableUnits(
    inventory.computed_available_quantity,
    selectedVariant,
    isBaseSelection
  );
  const isUnavailable =
    isFoodClosed ||
    !listingHasSellableStock(
      inventory.computed_available_quantity,
      inventory.item.item_variants
    );
  const selectedCanBuy = selectionHasPurchasableStock(
    inventory.computed_available_quantity,
    selectedVariant,
    isBaseSelection
  );
  const selectedSoldOut = !isFoodClosed && !selectedCanBuy;

  const viewDetailsLabel = t('items.itemCard.viewDetails', 'View details');
  const noImageLabel = t('items.itemCard.noImage', 'No image');
  const outOfStockLabel = t('items.itemCard.outOfStock', 'Out of stock');
  const notAvailableLabel = t('items.itemCard.notAvailable', 'Not available');
  const clientsOnlyLabel = t(
    'items.itemCard.clientsOnly',
    'Available to clients only'
  );
  const resolvedLoginButtonText = loginButtonText ?? t('auth.login', 'Sign in');
  const resolvedOrderButtonText = orderButtonText ?? t('common.orderNow', 'Order now');
  const resolvedAddToCartButtonText = addToCartButtonText ?? t('cart.addToCart', 'Add to cart');
  const resolvedBuyNowButtonText = buyNowButtonText ?? t('cart.buyNow', 'Buy now');
  const resolvedAddToCartLabel = inCart
    ? t('cart.addMore', 'Add more')
    : resolvedAddToCartButtonText;

  const checkoutPriceText = formatCurrency(
    pricing.unit,
    inventory.item.currency
  );

  const goToDetails = () => navigate(`/items/${inventory.id}`);

  return (
    <Card
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        border: '1px solid',
        borderColor: hasDealPrices ? 'secondary.main' : 'divider',
        borderWidth: hasDealPrices ? 2 : 1,
        boxShadow: 'none',
        ...(isUnavailable && {
          opacity: 0.88,
          bgcolor: 'action.hover',
        }),
        '&:hover': {
          transform: 'translateY(-4px)',
          boxShadow: hasDealPrices
            ? '0 14px 28px rgba(10, 79, 181, 0.28)'
            : '0 12px 24px rgba(0,0,0,0.12)',
          borderColor: hasDealPrices ? 'secondary.dark' : 'primary.main',
        },
      }}
    >
      {/* Image gallery — arrows, thumbnails when multiple; click main image for lightbox */}
      <Box
        sx={{
          width: '100%',
          height: '240px',
          flexShrink: 0,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          bgcolor: 'grey.300',
          position: 'relative',
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            top: 8,
            right: 8,
            zIndex: 3,
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <ItemLikeButton
            itemId={inventory.item_id || inventory.item?.id}
            initiallyLiked={inventory.liked === true}
            overlay
            onLikedChange={(liked) =>
              onLikedChange?.(inventory.item_id || inventory.item?.id, liked)
            }
          />
        </Box>
        <Tooltip
          title={t('items.itemCard.openDetails', {
            defaultValue: 'Open {{name}} details',
            name: inventory.item.name,
          })}
        >
          <Box
            onClick={() => {
              void trackSiteEvent({
                eventType: SITE_EVENT_INVENTORY_CARD_VIEW_DETAILS_CLICK,
                subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
                subjectId: inventory.id,
              });
              goToDetails();
            }}
            sx={{
              flex: hasMultipleImages ? '1 1 auto' : '1 1 100%',
              minHeight: 0,
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              overflow: 'hidden',
            }}
          >
            {exportAvailable ? <ExportOnlyBadge variant="overlay" /> : null}
            {displayImageUrl ? (
              <>
                {hasMultipleImages && (
                  <>
                    <IconButton
                      size="small"
                      aria-label={t(
                        'business.items.cardGalleryPrevious',
                        'Previous photo'
                      )}
                      onClick={(e) => {
                        e.stopPropagation();
                        goPrevImage();
                      }}
                      sx={{
                        position: 'absolute',
                        left: 4,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        zIndex: 1,
                        bgcolor: 'rgba(255, 255, 255, 0.85)',
                        '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.95)' },
                        p: 0.25,
                      }}
                    >
                      <ChevronLeft fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      aria-label={t(
                        'business.items.cardGalleryNext',
                        'Next photo'
                      )}
                      onClick={(e) => {
                        e.stopPropagation();
                        goNextImage();
                      }}
                      sx={{
                        position: 'absolute',
                        right: 4,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        zIndex: 1,
                        bgcolor: 'rgba(255, 255, 255, 0.85)',
                        '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.95)' },
                        p: 0.25,
                      }}
                    >
                      <ChevronRight fontSize="small" />
                    </IconButton>
                  </>
                )}
                <CardMedia
                  component="img"
                  image={displayImageUrl}
                  alt={inventory.item.name}
                  sx={{
                    objectFit: 'cover',
                    width: '100%',
                    height: '100%',
                    transition: 'transform 0.3s ease',
                    pointerEvents: 'none',
                    '.MuiCard-root:hover &': {
                      transform: 'scale(1.05)',
                    },
                  }}
                />
              </>
            ) : (
              <Box
                sx={{
                  width: '100%',
                  height: '100%',
                  bgcolor: 'grey.300',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  {noImageLabel}
                </Typography>
              </Box>
            )}
            {/* Price badge overlay (export items show the Export only badge here; price sits in the body) */}
            {!exportAvailable ? (
            <Box
              sx={{
                position: 'absolute',
                bottom: 12,
                left: 12,
                bgcolor: 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(8px)',
                px: 2,
                py: 1,
                borderRadius: 2,
                boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                pointerEvents: 'none',
              }}
            >
              {hasDealPrices ? (
                <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                  <Money amount={pricing.strikeOriginal!} currency={inventory.item.currency} size="sm" strike />
                  <Money
                    data-testid="dashboard-item-price"
                    amount={pricing.unit}
                    currency={inventory.item.currency}
                    size="lg"
                    color="primary.main"
                  />
                </Box>
              ) : (
                <Money
                  data-testid="dashboard-item-price"
                  amount={pricing.unit}
                  currency={inventory.item.currency}
                  size="lg"
                  color="primary.main"
                />
              )}
            </Box>
            ) : null}
          </Box>
        </Tooltip>
      </Box>

      {/* Content Section - Bottom */}
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <CardContent sx={{ flexGrow: 1, p: 1.5, pb: 1 }}>
          {exportAvailable ? (
            <Box sx={{ mb: 0.75 }}>
              <Typography
                variant="subtitle1"
                fontWeight={700}
                color="text.primary"
                data-testid="export-price-on-request"
              >
                {t('productInterest.priceNotApplicable', 'Price on request')}
              </Typography>
            </Box>
          ) : null}
          {inventory.business_location.logo_url ? (
            <ButtonBase
              component="div"
              onClick={(e: React.MouseEvent) => {
                e.stopPropagation();
                navigate(storeHref);
              }}
              aria-label={t('stores.openStoreA11y', 'Open store {{name}}', {
                name: inventory.business_location.business.name,
              })}
              sx={{ display: 'block', mb: 1, borderRadius: 1, '&:hover': { opacity: 0.8 } }}
            >
              <Box
                component="img"
                src={inventory.business_location.logo_url}
                alt={inventory.business_location.name || ''}
                sx={{
                  maxHeight: 40,
                  width: 'auto',
                  objectFit: 'contain',
                  display: 'block',
                  alignSelf: 'flex-start',
                }}
              />
            </ButtonBase>
          ) : null}
          {/* Header with Brand and Availability */}
          <Box sx={{ mb: 1 }}>
            {inventory.item.brand && (
              <Typography
                variant="caption"
                color="primary"
                fontWeight="bold"
                sx={{ mb: 0.25, fontSize: '0.7rem' }}
              >
                {inventory.item.brand.name}
              </Typography>
            )}
            <ButtonBase
              onClick={goToDetails}
              aria-label={t('items.itemCard.openDetails', {
                defaultValue: 'Open {{name}} details',
                name: inventory.item.name,
              })}
              sx={{
                width: '100%',
                display: 'block',
                textAlign: 'left',
                borderRadius: 1,
                '&:hover .rsItemTitle': { textDecoration: 'underline' },
              }}
            >
              <Typography
                className="rsItemTitle"
                variant="h6"
                sx={{
                  mb: 0.5,
                  lineHeight: 1.2,
                  fontSize: '1rem',
                  fontWeight: 700,
                }}
              >
                {inventory.item.name}
              </Typography>
            </ButtonBase>
            <ProductCardHintLine
              quantity={
                isFoodCatalogItem(inventory) ? null : selectedAvailable
              }
              isFood={isFoodStockLabelItem(inventory)}
              foodOpen={inventory.food_availability?.is_available_now}
              hasDeal={Boolean(hasDealPrices)}
              hasStrikethroughDeal={Boolean(hasDealPrices)}
              openingSoon={isOpeningSoon}
              used={inventory.item.is_used === true}
            />
          </Box>

          {/* Business + store location */}
          <Box sx={{ mb: 1 }}>
            <ButtonBase
              component="div"
              onClick={(e: React.MouseEvent) => {
                e.stopPropagation();
                navigate(storeHref);
              }}
              aria-label={t('stores.openStoreA11y', 'Open store {{name}}', {
                name: inventory.business_location.business.name,
              })}
              sx={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                borderRadius: 1,
                '&:hover': { opacity: 0.8 },
              }}
            >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                mb: 0.25,
                flexWrap: 'wrap',
              }}
            >
              <Business fontSize="small" color="primary" />
              <Typography
                variant="caption"
                fontWeight="medium"
                sx={{ fontSize: '0.7rem', color: 'primary.main' }}
              >
                {inventory.business_location.business.name}
              </Typography>
              {inventory.business_location.business.is_verified && (
                <Verified fontSize="small" color="success" />
              )}
              {!inventory.business_location.name?.trim() && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontSize: '0.7rem', ml: 0.5 }}
                >
                  • {inventory.business_location.address.city}
                </Typography>
              )}
            </Box>
            {inventory.business_location.name?.trim() && (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  flexWrap: 'wrap',
                }}
              >
                <Store fontSize="small" color="primary" />
                <Typography
                  variant="caption"
                  fontWeight={600}
                  color="primary"
                  sx={{ fontSize: '0.7rem' }}
                >
                  {inventory.business_location.name.trim()}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontSize: '0.7rem' }}
                >
                  • {inventory.business_location.address.city}
                </Typography>
              </Box>
            )}
            </ButtonBase>
          </Box>

        </CardContent>

        {/* Action Buttons */}
        <CardActions
          sx={{
            p: 1.5,
            pt: 0,
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: 0.5,
          }}
        >
          <Button
            variant="text"
            size="small"
            startIcon={<VisibilityIcon />}
            onClick={() => {
              void trackSiteEvent({
                eventType: SITE_EVENT_INVENTORY_CARD_VIEW_DETAILS_CLICK,
                subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
                subjectId: inventory.id,
              });
              goToDetails();
            }}
            sx={{ alignSelf: 'center' }}
          >
            {viewDetailsLabel}
          </Button>
          {exportAvailable && !canSendExportInterest ? null : exportAvailable && existingExportOrderId ? (
            <Button
              variant="contained"
              size="small"
              startIcon={<AssignmentOutlined />}
              data-testid="export-view-order-cta"
              sx={{
                width: '100%',
                alignSelf: 'stretch',
                bgcolor: '#0A4FB5',
                '&:hover': { bgcolor: '#083F91' },
                fontSize: '0.8125rem',
                lineHeight: 1.2,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                px: 1,
                py: 0.75,
                minHeight: 36,
                '& .MuiButton-startIcon': { mr: 0.5, marginLeft: 0 },
                '& .MuiButton-startIcon > :nth-of-type(1)': { fontSize: 16 },
              }}
              onClick={() => navigate(`/export-orders/${existingExportOrderId}`)}
            >
              {t('productInterest.viewOrder', 'View order details')}
            </Button>
          ) : exportAvailable ? (
            <Button
              variant="contained"
              size="small"
              startIcon={<PanToolOutlined />}
              data-testid="export-interest-cta"
              sx={{
                width: '100%',
                alignSelf: 'stretch',
                bgcolor: '#0A4FB5',
                '&:hover': { bgcolor: '#083F91' },
                fontSize: '0.8125rem',
                lineHeight: 1.2,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                px: 1,
                py: 0.75,
                minHeight: 36,
                '& .MuiButton-startIcon': { mr: 0.5, marginLeft: 0 },
                '& .MuiButton-startIcon > :nth-of-type(1)': { fontSize: 16 },
              }}
              onClick={() => {
                if (!isAuthenticated) {
                  if (flagOn) {
                    void requireAuth({
                      context: 'interest',
                      entry: 'interest_card',
                      run: () => setInterestOpen(true),
                    });
                    return;
                  }
                  void loginWithRedirectTracked('dashboard_export_interest', {
                    appState: { returnTo: window.location.pathname },
                  });
                  return;
                }
                setInterestOpen(true);
              }}
            >
              {t('productInterest.cta', 'I’m interested')}
            </Button>
          ) : isFoodClosed ? (
            <Button
              variant="outlined"
              disabled
              size="small"
              sx={{ width: '75%' }}
            >
              {foodStatus === 'sold_out'
                ? t('foods.status.soldOutToday', 'Sold out today')
                : t('foods.status.notServingNow', 'Not serving now')}
            </Button>
          ) : selectedSoldOut ? (
            <Button
              variant="outlined"
              disabled
              size="small"
              sx={{ width: '75%' }}
            >
              {outOfStockLabel}
            </Button>
          ) : !inventory.is_active ? (
            <Button
              variant="outlined"
              disabled
              size="small"
              sx={{ width: '75%' }}
            >
              {notAvailableLabel}
            </Button>
          ) : !canOrder ? (
            <Button
              variant="outlined"
              disabled
              size="small"
              sx={{ width: '75%' }}
            >
              {clientsOnlyLabel}
            </Button>
          ) : paymentSetupIncomplete ? (
            <Button variant="outlined" disabled size="small" sx={{ width: '75%' }}>
              {paymentsComingSoonLabel}
            </Button>
          ) : ordersPaused ? (
            <Button
              variant="outlined"
              disabled
              size="small"
              sx={{ width: '100%' }}
              data-testid="card-store-paused"
            >
              {t('checkoutBlockers.notAcceptingButton', 'Not accepting orders')}
            </Button>
          ) : isPublicView ? (
            <Button
              variant="contained"
              color="cta"
              startIcon={<ShoppingCart />}
              onClick={() => {
                void trackSiteEvent({
                  eventType: SITE_EVENT_INVENTORY_BUY_NOW_CLICK,
                  subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
                  subjectId: inventory.id,
                });
                setAnonBuyNowOpen(true);
              }}
              size="small"
              sx={{ width: '75%', alignSelf: 'center' }}
            >
              {resolvedBuyNowButtonText}
            </Button>
          ) : showCartButtons && onAddToCart ? (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                width: '100%',
              }}
            >
              {inCart ? (
                <Chip
                  icon={<CheckCircle sx={{ fontSize: '16px !important' }} />}
                  label={inCartLabel}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ alignSelf: 'flex-start', height: 24 }}
                />
              ) : null}
              <Button
                variant={inCart ? 'contained' : 'outlined'}
                color="primary"
                startIcon={<ShoppingCart />}
                onClick={() => onAddToCart(inventory, selectionId)}
                size="small"
                fullWidth
                disabled={!paymentsEnabled || !merchantCanAcceptOrders}
                aria-label={
                  inCart
                    ? t('cart.inCartA11y', 'In cart, quantity {{count}}. Add more', {
                        count: inCartQuantity,
                      })
                    : resolvedAddToCartButtonText
                }
                sx={{
                  minHeight: '36px',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                }}
              >
                {resolvedAddToCartLabel}
              </Button>
              {!merchantCanAcceptOrders ? (
                <Button variant="outlined" disabled size="small" fullWidth>
                  {merchantNotAcceptingLabel}
                </Button>
              ) : (
              <Button
                variant="contained"
                color="cta"
                onClick={() => {
                  void trackSiteEvent({
                    eventType: SITE_EVENT_INVENTORY_BUY_NOW_CLICK,
                    subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
                    subjectId: inventory.id,
                  });
                  onOrderClick(inventory, selectionId);
                }}
                size="small"
                fullWidth
                sx={{
                  minHeight: '36px',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                }}
              >
                {resolvedBuyNowButtonText}
              </Button>
              )}
            </Box>
          ) : (
            <Button
              variant="contained"
              color="cta"
              startIcon={<ShoppingCart />}
              onClick={() => {
                void trackSiteEvent({
                  eventType: SITE_EVENT_INVENTORY_ORDER_NOW_CLICK,
                  subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
                  subjectId: inventory.id,
                });
                onOrderClick(inventory, selectionId);
              }}
              size="small"
              sx={{ width: '75%' }}
            >
              {resolvedOrderButtonText}
            </Button>
          )}
        </CardActions>
      </Box>

      <ProductInterestDialog
        open={interestOpen}
        businessInventoryId={inventory.id}
        itemName={inventory.item.name}
        onClose={() => setInterestOpen(false)}
        source={exportInterestSource}
        fallbackCountryCode={exportViewer.originCode}
      />
      <AnonymousBuyNowDialog
        open={anonBuyNowOpen}
        inventoryItemId={inventory.id}
        variantId={cartVariantId}
        item={{
          title: inventory.item.name,
          imageUrl: displayImageUrl,
          priceText: checkoutPriceText,
          quantity: 1,
        }}
        onClose={() => setAnonBuyNowOpen(false)}
        primaryCtaLabel={resolvedBuyNowButtonText}
        secondaryCtaLabel={resolvedLoginButtonText}
        openLoginDialogOnSecondaryCta
      />
    </Card>
  );
};

function productCardHintLabel(
  hint: NonNullable<ReturnType<typeof resolveProductCardHint>>,
  t: (key: string, defaultValue: string, options?: Record<string, unknown>) => string
): string {
  if (hint.id === 'low_stock') {
    return t('client.card.onlyLeft', 'Only {{count}} left', { count: hint.count });
  }
  if (hint.id === 'check_availability') {
    return t('client.card.checkAvailability', 'Check availability');
  }
  if (hint.id === 'food_closed') {
    return t('client.card.kitchenClosed', 'Kitchen closed');
  }
  if (hint.id === 'opening_soon') {
    return t('business.lifecycle.openingSoonBadge', 'Opening Soon');
  }
  if (hint.id === 'used') {
    return t('items.usedBadge', 'Used');
  }
  if (hint.id === 'deal') {
    return t('client.card.deal', 'Deal');
  }
  if (hint.id === 'food_open') {
    return t('client.card.orderNow', 'Order now');
  }
  return hint.label;
}

function ProductCardHintLine({
  quantity,
  isFood,
  foodOpen,
  hasDeal,
  hasStrikethroughDeal,
  openingSoon,
  used,
}: {
  quantity: number | null;
  isFood: boolean;
  foodOpen?: boolean;
  hasDeal: boolean;
  hasStrikethroughDeal?: boolean;
  openingSoon?: boolean;
  used?: boolean;
}) {
  const { t } = useTranslation();
  const hint = resolveProductCardHint({
    quantity,
    isFood,
    foodOpen,
    hasDeal,
    hasStrikethroughDeal,
    openingSoon,
    used,
    includeFoodOpen: false,
  });
  if (!hint) return null;
  return (
    <Chip
      size="small"
      label={productCardHintLabel(hint, t)}
      sx={{ mt: 0.75, height: 22, fontSize: '0.7rem', fontWeight: 600 }}
    />
  );
}

const DashboardItemCard: React.FC<DashboardItemCardProps> = (props) => {
  if (!props.item?.item) {
    return null;
  }
  return <DashboardItemCardReady {...props} />;
};

export default DashboardItemCard;
