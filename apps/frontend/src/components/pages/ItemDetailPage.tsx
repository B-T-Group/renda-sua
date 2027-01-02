import { MerchantPresenceLine } from '../store/MerchantPresenceLine';
import {
  ArrowBack as ArrowBackIcon,
  Business as BusinessIcon,
  CheckCircle as CheckCircleIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Close as CloseIcon,
  Inventory2 as SpecsIcon,
  AssignmentOutlined,
  PanToolOutlined,
  ShoppingCart,
  Verified,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  ButtonBase,
  Button,
  Card,
  CardContent,
  CardMedia,
  Chip,
  Container,
  Dialog,
  DialogContent,
  Divider,
  Grid,
  IconButton,
  Link,
  Paper,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useAuthGate } from '../../contexts/AuthGateContext';
import { useAuthFunnelTracking } from '../../hooks/useAuthFunnelTracking';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Link as RouterLink,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import NoImage from '../../assets/no-image.svg';
import { useCart } from '../../contexts/CartContext';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useInventoryItem } from '../../hooks/useInventoryItem';
import { useExportViewer } from '../../hooks/useExportViewer';
import ExportOnlyBadge from '../exports/ExportOnlyBadge';
import ExportedToBox from '../exports/ExportedToBox';
import ExportViewerNote from '../exports/ExportViewerNote';
import { catalogStorePath, isFoodStockLabelItem } from '../../constants/food';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import { useExportOrderForInventory } from '../../hooks/useExportOrderForInventory';
import { ProductInterestDialog } from '../product-interest/ProductInterestDialog';
import { useListingVariantSelection } from '../../hooks/useListingVariantSelection';
import { toCartVariantId } from '../../utils/shopperVariantSelection';
import { useMetaPixel } from '../../hooks/useMetaPixel';
import { useMetaAddToCartTrack } from '../../hooks/useMetaAddToCartTrack';
import {
  metaPixelContentCategoryFromItem,
  metaPixelGoogleProductCategoryFromItem,
} from '../../utils/metaPixelContentCategory';
import { metaFunnelEventId } from '../../utils/metaEventIds';
import { useSwipeImageNavigation } from '../../hooks/useSwipeImageNavigation';
import type { InventoryItem } from '../../hooks/useInventoryItem';
import { useItemRatings } from '../../hooks/useItemRatings';
import { useSimilarItems } from '../../hooks/useSimilarItems';
import {
  SITE_EVENT_INVENTORY_BROWSE_MORE_CLICK,
  SITE_EVENT_INVENTORY_CONTACT_BEFORE_BUY_CLICK,
  SITE_EVENT_INVENTORY_FAQ_TOGGLE,
  SITE_EVENT_INVENTORY_ORDER_NOW_CLICK,
  SITE_EVENT_INVENTORY_RATING_SUMMARY_CLICK,
  SITE_EVENT_RESTOCK_ADD_TO_CART_FROM_ALERT,
  SITE_EVENT_RESTOCK_ALERT_OPENED,
  SITE_EVENT_SUBJECT_INVENTORY_ITEM,
  useTrackSiteEvent,
} from '../../hooks/useTrackSiteEvent';
import { useTrackItemView } from '../../hooks/useTrackItemView';
import { useItemOrderStats } from '../../hooks/useItemOrderStats';
import { CmAcceptedPaymentLogos } from '../common/CmAcceptedPaymentLogos';
import { ItemDetailDealCountdown } from '../common/ItemDetailDealCountdown';
import { ItemDetailFaqAccordion } from '../common/ItemDetailFaqAccordion';
import { ItemDetailHowItWorks } from '../common/ItemDetailHowItWorks';
import { ItemDetailRatingSummary } from '../common/ItemDetailRatingSummary';
import { ItemDetailAvailabilityConversation } from '../item-conversations/ItemDetailAvailabilityConversation';
import { ItemDetailScarcityBadge } from '../common/ItemDetailScarcityBadge';
import { ItemDetailSocialProof } from '../common/ItemDetailSocialProof';
import { ItemDetailTrustStrip } from '../common/ItemDetailTrustStrip';
import { ImageLightboxTapZones } from '../common/ImageLightboxTapZones';
import { ProductReelEntry } from '../common/ProductReelEntry';
import { MobileMoneyOrderIcon } from '../common/MobileMoneyOrderIcon';
import OrderRatingsDisplay from '../common/OrderRatingsDisplay';
import PageShareMenu from '../common/PageShareMenu';
import ItemLikeButton from '../common/ItemLikeButton';
import AnonymousBuyNowDialog from '../dialogs/AnonymousBuyNowDialog';
import VariantSelector from '../common/VariantSelector';
import { RestockAlertPdpSection } from '../common/RestockAlertPdpSection';
import { useRestockAlertsEnabled } from '../../hooks/useRestockAlerts';
import { canonicalAppOrigin } from '../../utils/siteHosts';
import SEOHead from '../seo/SEOHead';
import { buildInventoryItemSeoShareUrl } from '../../utils/buildInventoryItemSeoShareUrl';
import {
  detailGalleryImageUrls,
  orderedItemImages,
} from '../../utils/orderedItemImages';
import {
  clearAssistantPageContext,
  setAssistantPageContext,
} from '../../utils/assistantPageContext';
import {
  availableBaseUnitsForSelection,
  listingHasSellableStock,
  orderedVariantImages,
  packQuantityOf,
  selectedAvailableUnits,
  selectionHasPurchasableStock,
} from '../../types/itemVariant';
import FoodAvailabilityChip from '../common/FoodAvailabilityChip';
import FoodScheduleList from '../common/FoodScheduleList';
import { resolveFoodAvailabilityStatus } from '../../utils/foodAvailability';
import { DeliveryExpectationsCard } from '../common/DeliveryExpectationsCard';
import { useDeliveryEstimate } from '../../hooks/useDeliveryEstimate';
import { useMarket } from '../../contexts/MarketContext';
import { MarketPickerDialog } from '../market/MarketPickerDialog';
import { formatMoney } from '../../utils/money';

const formatCurrency = (amount: number, currency = 'USD') => {
  return formatMoney(amount, currency);
};

const SEO_DESC_MAX = 160;

function toAbsoluteUrl(origin: string, url: string | null | undefined): string | null {
  const u = url?.trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  return `${origin}${u.startsWith('/') ? '' : '/'}${u}`;
}

function plainDescription(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function truncateSeoText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 3))}...`;
}

function salePriceForInventory(inv: InventoryItem): number {
  const hasDeal =
    inv.hasActiveDeal &&
    typeof inv.original_price === 'number' &&
    typeof inv.discounted_price === 'number' &&
    inv.original_price > 0;
  return hasDeal ? inv.discounted_price! : inv.selling_price;
}

function availabilitySchemaUrl(inv: InventoryItem): string {
  const inStock =
    inv.is_active &&
    listingHasSellableStock(
      inv.computed_available_quantity,
      inv.item.item_variants
    );
  return inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
}

function collectProductImageUrls(origin: string, inv: InventoryItem): string[] | undefined {
  const urls = orderedItemImages(inv.item.item_images ?? [])
    .map((img) => toAbsoluteUrl(origin, img.image_url))
    .filter((u): u is string => Boolean(u));
  return urls.length > 0 ? urls : undefined;
}

function buildOfferLd(inv: InventoryItem, pageUrl: string): object {
  const sellerName = inv.business_location?.business?.name;
  return {
    '@type': 'Offer',
    url: pageUrl,
    priceCurrency: inv.item.currency,
    price: String(salePriceForInventory(inv)),
    availability: availabilitySchemaUrl(inv),
    ...(sellerName
      ? { seller: { '@type': 'Organization', name: sellerName } }
      : {}),
  };
}

function buildProductLdNode(
  origin: string,
  id: string,
  inv: InventoryItem,
  descriptionFallback: string
): Record<string, unknown> {
  const item = inv.item;
  const pageUrl = `${origin}/items/${id}`;
  const shortDesc = truncateSeoText(
    plainDescription(item.description) || descriptionFallback,
    SEO_DESC_MAX
  );
  const product: Record<string, unknown> = {
    '@type': 'Product',
    name: item.name,
    description: shortDesc,
    url: pageUrl,
    sku: item.sku?.trim() || undefined,
    image: collectProductImageUrls(origin, inv),
  };
  if (item.brand?.name) {
    product.brand = { '@type': 'Brand', name: item.brand.name };
  }
  product.offers = buildOfferLd(inv, pageUrl);
  return product;
}

function buildBreadcrumbLdNode(
  origin: string,
  id: string,
  itemName: string,
  catalogLabel: string
): object {
  const pageUrl = `${origin}/items/${id}`;
  const catalogUrl = `${origin}/items`;
  const elements = [
    { '@type': 'ListItem', position: 1, name: catalogLabel, item: catalogUrl },
    { '@type': 'ListItem', position: 2, name: itemName, item: pageUrl },
  ];
  return { '@type': 'BreadcrumbList', itemListElement: elements };
}

function buildItemJsonLd(
  origin: string,
  id: string,
  inv: InventoryItem,
  catalogLabel: string,
  descriptionFallback: string
): object {
  const product = buildProductLdNode(origin, id, inv, descriptionFallback);
  const breadcrumb = buildBreadcrumbLdNode(
    origin,
    id,
    inv.item.name,
    catalogLabel
  );
  return { '@context': 'https://schema.org', '@graph': [product, breadcrumb] };
}

type ItemDetailMobileOrderBarProps = {
  visible: boolean;
  priceText: string;
  orderLabel: string;
  topRow?: React.ReactNode;
  questionSlot?: React.ReactNode;
  onOrder: () => void;
  orderDisabled?: boolean;
  /** Lift the bar above the mobile tab bar so Browse stays tappable. */
  aboveBottomNav?: boolean;
  onHeight?: (height: number) => void;
};

function ItemDetailMobileOrderBar({
  visible,
  priceText,
  orderLabel,
  topRow,
  questionSlot,
  onOrder,
  orderDisabled = false,
  aboveBottomNav = false,
  onHeight,
}: ItemDetailMobileOrderBarProps) {
  const navRef = React.useRef<HTMLDivElement | null>(null);
  const [shouldPulse, setShouldPulse] = React.useState(false);

  React.useEffect(() => {
    if (!visible) return;
    const el = navRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let didPulse = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (didPulse) return;
        if (entries.some((e) => e.isIntersecting)) {
          didPulse = true;
          setShouldPulse(true);
          window.setTimeout(() => setShouldPulse(false), 750);
          obs.disconnect();
        }
      },
      { threshold: 0.6 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  React.useEffect(() => {
    if (!visible) {
      onHeight?.(0);
      return;
    }
    const el = navRef.current;
    if (!el || !onHeight) return;
    const report = () => onHeight(el.getBoundingClientRect().height);
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, aboveBottomNav, onHeight]);
  if (!visible) return null;
  return (
    <Paper
      component="nav"
      aria-label={orderLabel}
      elevation={12}
      ref={navRef}
      sx={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: aboveBottomNav
          ? 'calc(64px + env(safe-area-inset-bottom, 0px))'
          : 0,
        zIndex: (theme) => theme.zIndex.appBar,
        px: 2,
        py: 1,
        pt: 0.75,
        borderRadius: 0,
        borderTop: 1,
        borderColor: 'divider',
        backgroundImage: (theme) =>
          `linear-gradient(180deg, ${alpha(
            theme.palette.background.paper,
            0.98
          )} 0%, ${theme.palette.background.paper} 100%)`,
        backdropFilter: 'saturate(1.1)',
        boxShadow: (theme) =>
          `0 -8px 32px ${alpha(theme.palette.common.black, 0.12)}`,
        pb: aboveBottomNav ? 1 : 'calc(8px + env(safe-area-inset-bottom, 0px))',
        '@keyframes rendaCtaPulse': {
          '0%': { transform: 'scale(1)', filter: 'brightness(1)' },
          '40%': { transform: 'scale(1.03)', filter: 'brightness(1.06)' },
          '100%': { transform: 'scale(1)', filter: 'brightness(1)' },
        },
      }}
    >
      <Stack direction="column" spacing={0.5} sx={{ width: '100%' }}>
        {topRow ? (
          <Box
            sx={{
              width: '100%',
              overflowX: 'auto',
              WebkitOverflowScrolling: 'touch',
              pb: 0.25,
              '&::-webkit-scrollbar': { display: 'none' },
            }}
          >
            {topRow}
          </Box>
        ) : null}
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          justifyContent="space-between"
        >
          <Box sx={{ flex: 1, minWidth: 0, pr: 0.5 }}>
            <Typography
              variant="h6"
              component="p"
              fontWeight={800}
              color="primary"
              noWrap
              sx={{ lineHeight: 1.15, fontSize: { xs: '1.05rem', sm: '1.1rem' } }}
            >
              {priceText}
            </Typography>
          </Box>
          <Button
            variant="contained"
            color="cta"
            size="medium"
            startIcon={<MobileMoneyOrderIcon />}
            onClick={onOrder}
            disabled={orderDisabled}
            sx={(theme) => ({
              minWidth: { xs: 160, sm: 172 },
              minHeight: 48,
              flexShrink: 0,
              px: 2.25,
              py: 0.75,
              fontSize: '0.95rem',
              fontWeight: 800,
              textTransform: 'none',
              letterSpacing: 0.02,
              borderRadius: 2.5,
              boxShadow: `0 4px 18px ${alpha(theme.palette.cta.main, 0.45)}`,
              background: `linear-gradient(160deg, ${theme.palette.cta.light} 0%, ${theme.palette.cta.main} 45%, ${theme.palette.cta.dark} 100%)`,
              transition: theme.transitions.create(
                ['box-shadow', 'transform', 'background-color'],
                { duration: 200 }
              ),
              '&:hover': {
                boxShadow: `0 6px 24px ${alpha(theme.palette.cta.main, 0.55)}`,
                background: `linear-gradient(160deg, ${theme.palette.cta.main} 0%, ${theme.palette.cta.dark} 100%)`,
                transform: 'translateY(-2px)',
              },
              '&:active': {
                transform: 'translateY(0)',
                boxShadow: `0 2px 12px ${alpha(theme.palette.cta.main, 0.4)}`,
              },
              ...(shouldPulse
                ? { animation: 'rendaCtaPulse 700ms cubic-bezier(0.2, 0.8, 0.2, 1) 1' }
                : {}),
            })}
          >
            {orderLabel}
          </Button>
        </Stack>
        {questionSlot ? (
          <Box sx={{ display: 'flex', justifyContent: 'center' }}>{questionSlot}</Box>
        ) : null}
      </Stack>
    </Paper>
  );
}

function ProductSpecRow({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === '') return null;
  const content =
    typeof value === 'string' || typeof value === 'number' ? (
      <Typography variant="body2" component="span" sx={{ lineHeight: 1.35 }}>
        {value}
      </Typography>
    ) : (
      value
    );
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(88px, 36%) 1fr', sm: 'minmax(100px, 30%) 1fr' },
        columnGap: 1.5,
        alignItems: 'start',
        py: 0.15,
        gap: 0.25,
      }}
    >
      <Typography
        variant="caption"
        color="text.secondary"
        component="div"
        sx={{ fontWeight: 600, lineHeight: 1.3 }}
      >
        {label}
      </Typography>
      <Box sx={{ minWidth: 0 }}>{content}</Box>
    </Box>
  );
}

export default function ItemDetailPage() {
  const { t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { flagOn, requireAuth } = useAuthGate();
  const { loginWithRedirectTracked } = useAuthFunnelTracking('item_detail');
  const { isAuthenticated } = useSessionAuth();
  const { profile } = useUserProfileContext();
  const { addToCart, getLineQuantityInCart, getListingQuantityInCart } = useCart();
  const { trackViewContent } = useMetaPixel();
  const trackAddToCart = useMetaAddToCartTrack();
  const [anonBuyNowOpen, setAnonBuyNowOpen] = React.useState(false);
  const [interestOpen, setInterestOpen] = React.useState(false);
  const [imageLightboxOpen, setImageLightboxOpen] = React.useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = React.useState(0);
  const [marketPickerOpen, setMarketPickerOpen] = React.useState(false);
  const [orderBarHeight, setOrderBarHeight] = React.useState(0);
  const { selectedMarket, markets, setMarket } = useMarket();

  const { inventoryItem, loading, error, refetch } = useInventoryItem(id || null);
  React.useEffect(() => {
    const at =
      inventoryItem?.food_availability?.refresh_at ??
      inventoryItem?.food_availability?.next_opening_at;
    if (!at) return;
    const wait = Date.parse(at) - Date.now();
    if (!Number.isFinite(wait)) return;
    const timer = window.setTimeout(() => {
      void refetch();
    }, Math.max(1000, wait));
    return () => window.clearTimeout(timer);
  }, [
    inventoryItem?.food_availability?.next_opening_at,
    inventoryItem?.food_availability?.refresh_at,
    refetch,
  ]);
  const exportViewer = useExportViewer(inventoryItem);
  const existingExportOrderId = useExportOrderForInventory(
    inventoryItem?.id,
    isAuthenticated && exportViewer.canSendInterest
  );
  const { isStripeRail } = useIsStripeRail();
  const defaultVariantLabel = t('orders.variant.defaultOption', 'Default');
  const variantSel = useListingVariantSelection(
    inventoryItem,
    defaultVariantLabel
  );
  const { stats: orderStats, loading: orderStatsLoading } = useItemOrderStats(
    inventoryItem?.id ?? null
  );
  const parentGalleryImages = React.useMemo(
    () =>
      orderedItemImages(inventoryItem?.item?.item_images ?? []).map((img) => ({
        ...img,
        ...detailGalleryImageUrls(img),
      })),
    [inventoryItem?.item?.item_images]
  );
  const galleryImages = React.useMemo(() => {
    const selected = variantSel.selectedVariant;
    if (!selected) return parentGalleryImages;
    const variantOnly = orderedVariantImages(selected)
      .map((img) => {
        const { image_url, thumbnail_url } = detailGalleryImageUrls(img);
        return {
          id: img.id,
          image_url,
          thumbnail_url,
          image_type: 'gallery' as const,
          alt_text: img.alt_text ?? undefined,
          caption: img.caption ?? undefined,
          display_order: img.display_order,
        };
      })
      .filter((img) => img.image_url.length > 0);
    return variantOnly.length > 0 ? variantOnly : parentGalleryImages;
  }, [parentGalleryImages, variantSel.selectedVariant]);
  const galleryImageCount = galleryImages.length;
  const { items: similarItems, loading: similarLoading } = useSimilarItems(
    id || null
  );
  const { ratings, loading: ratingsLoading } = useItemRatings(
    inventoryItem?.item?.id ?? null
  );

  const { trackView } = useTrackItemView(id || null);
  const { trackSiteEvent } = useTrackSiteEvent();

  // Restock alerts v1 (#343): everything below is inert unless the flag is on.
  const [pdpSearchParams] = useSearchParams();
  const fromRestockAlert = pdpSearchParams.get('src') === 'restock_alert';
  const { enabled: restockEnabled, flagOn: restockFlagOn } =
    useRestockAlertsEnabled();
  const [pdpLiked, setPdpLiked] = React.useState<boolean | null>(null);
  const [likeButtonKey, setLikeButtonKey] = React.useState(0);
  const restockOpenedRef = React.useRef<string | null>(null);
  const restockItemId = inventoryItem?.id ?? null;
  React.useEffect(() => {
    setPdpLiked(null);
  }, [id]);
  React.useEffect(() => {
    if (!restockFlagOn || !fromRestockAlert || !restockItemId) return;
    if (restockOpenedRef.current === restockItemId) return;
    restockOpenedRef.current = restockItemId;
    void trackSiteEvent({
      eventType: SITE_EVENT_RESTOCK_ALERT_OPENED,
      subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
      subjectId: restockItemId,
      metadata: { surface: 'pdp' },
    });
  }, [restockFlagOn, fromRestockAlert, restockItemId, trackSiteEvent]);

  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  React.useEffect(() => {
    if (!inventoryItem?.id) return;
    setSelectedImageIndex(0);
    setImageLightboxOpen(false);
  }, [inventoryItem?.id]);

  React.useEffect(() => {
    if (!inventoryItem?.id) {
      clearAssistantPageContext();
      return;
    }
    setAssistantPageContext({
      type: 'item_detail',
      inventoryId: inventoryItem.id,
      itemName: inventoryItem.item?.name?.trim() || undefined,
    });
    return () => clearAssistantPageContext();
  }, [inventoryItem?.id, inventoryItem?.item?.name]);

  React.useEffect(() => {
    setSelectedImageIndex(0);
  }, [variantSel.selectedVariantId]);

  const lastPixelViewContentIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!inventoryItem?.id) return;
    if (lastPixelViewContentIdRef.current === inventoryItem.id) return;
    lastPixelViewContentIdRef.current = inventoryItem.id;

    const unitPrice = variantSel.listingUnitPricing.unit;
    const eventId = metaFunnelEventId();

    const contentCategory = metaPixelContentCategoryFromItem(
      inventoryItem.item
    );
    const googleCategory = metaPixelGoogleProductCategoryFromItem(
      inventoryItem.item
    );
    trackViewContent(
      {
        content_type: 'product',
        content_ids: [inventoryItem.id],
        contents: [{ id: inventoryItem.id, quantity: 1, item_price: unitPrice }],
        value: unitPrice,
        currency: inventoryItem.item.currency || 'USD',
        content_name: inventoryItem.item.name,
        ...(contentCategory && { content_category: contentCategory }),
        ...(googleCategory && { google_product_category: googleCategory }),
      },
      { eventID: eventId }
    );
    void trackView(inventoryItem.id, {
      eventId,
      value: unitPrice,
      currency: inventoryItem.item.currency || 'USD',
      contentName: inventoryItem.item.name,
    });
  }, [inventoryItem, trackViewContent, trackView, variantSel.listingUnitPricing.unit]);

  const goPrevGalleryImage = React.useCallback(() => {
    if (galleryImageCount <= 1) return;
    setSelectedImageIndex((i) => (i === 0 ? galleryImageCount - 1 : i - 1));
  }, [galleryImageCount]);

  const goNextGalleryImage = React.useCallback(() => {
    if (galleryImageCount <= 1) return;
    setSelectedImageIndex((i) =>
      i >= galleryImageCount - 1 ? 0 : i + 1
    );
  }, [galleryImageCount]);

  const itemDetailLightboxSwipe = useSwipeImageNavigation(
    goNextGalleryImage,
    goPrevGalleryImage,
    imageLightboxOpen && galleryImageCount > 1
  );

  const mainGallerySwipe = useSwipeImageNavigation(
    goNextGalleryImage,
    goPrevGalleryImage,
    isMobile && galleryImageCount > 1 && !imageLightboxOpen
  );

  React.useEffect(() => {
    if (!imageLightboxOpen || galleryImageCount <= 1) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevGalleryImage();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNextGalleryImage();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    imageLightboxOpen,
    galleryImageCount,
    goPrevGalleryImage,
    goNextGalleryImage,
  ]);

  const placeOrderPath = React.useMemo(() => {
    if (!id) return '';
    const variantId = variantSel.selectedVariantId;
    const params = new URLSearchParams();
    if (variantId) params.set('variantId', toCartVariantId(variantId) as string);
    const qs = params.toString();
    return `/items/${id}/place_order${qs ? `?${qs}` : ''}`;
  }, [id, variantSel.selectedVariantId]);

  const handleOrderClick = () => {
    if (!variantSel.selectionComplete || inventoryItem?.orders_paused === true) {
      return;
    }
    if (id) {
      void trackSiteEvent({
        eventType: SITE_EVENT_INVENTORY_ORDER_NOW_CLICK,
        subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
        subjectId: id,
        metadata: {
          hadEstimate: deliveryEstimate != null,
        },
      });
      trackView(id);
      if (!isAuthenticated) {
        setAnonBuyNowOpen(true);
        return;
      }
      navigate(placeOrderPath);
    }
  };

  const handleAddToCart = (item: InventoryItem) => {
    if (!variantSel.selectionComplete || item.orders_paused === true) {
      return;
    }
    trackView(item.id);
    if (restockFlagOn && fromRestockAlert) {
      void trackSiteEvent({
        eventType: SITE_EVENT_RESTOCK_ADD_TO_CART_FROM_ALERT,
        subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
        subjectId: item.id,
        metadata: { surface: 'pdp' },
      });
    }
    const lp = variantSel.listingUnitPricing;
    const unitPrice = lp.unit;
    const contentCategory = metaPixelContentCategoryFromItem(item.item);
    const googleCategory = metaPixelGoogleProductCategoryFromItem(item.item);
    const hasMetaDeal = lp.hasDeal;

    trackAddToCart({
      content_type: 'product',
      content_ids: [item.id],
      contents: [{ id: item.id, quantity: 1, item_price: unitPrice }],
      value: unitPrice,
      currency: item.item.currency || 'USD',
      content_name: item.item.name,
      ...(contentCategory && { content_category: contentCategory }),
      ...(googleCategory && { google_product_category: googleCategory }),
    });

    const cartVariantId = toCartVariantId(variantSel.selectedVariantId);
    const isBase = variantSel.isBaseSelected;
    addToCart({
      inventoryItemId: item.id,
      quantity: 1,
      ...(cartVariantId
        ? {
            variantId: cartVariantId,
            variantName: isBase
              ? defaultVariantLabel
              : variantSel.selectedVariant?.name,
          }
        : {}),
      businessId: item.business_location.business_id,
      businessLocationId: item.business_location_id,
      itemData: {
        name: item.item.name,
        price: unitPrice,
        currency: item.item.currency,
        ...(contentCategory && { contentCategory }),
        ...(googleCategory && { googleProductCategory: googleCategory }),
        imageUrl: orderedItemImages(item.item.item_images)[0]?.image_url,
        variantImageUrl: variantSel.variantImageUrl || undefined,
        weight: item.item.weight,
        maxOrderQuantity: item.item.max_order_quantity || undefined,
        merchantCanAcceptOrders:
          item.business_location.business.can_accept_orders ??
          item.business_location.business.is_verified ??
          false,
        minOrderQuantity: item.item.min_order_quantity || undefined,
        packQuantity: isBase ? 1 : packQuantityOf(variantSel.selectedVariant),
        ...(item.item.is_cooked_food
          ? {}
          : {
              availableQuantity: availableBaseUnitsForSelection(
                item.computed_available_quantity,
                variantSel.selectedVariant,
                isBase
              ) as number | undefined,
            }),
        originalPrice: hasMetaDeal ? lp.strikeOriginal : undefined,
        discountedPrice: hasMetaDeal ? lp.unit : undefined,
        hasActiveDeal: hasMetaDeal,
        dealEndAt: hasMetaDeal ? item.deal_end_at : undefined,
      },
    });
  };

  const isClientUser = profile?.user_type_id === 'client';

  const itemDetailSeo = React.useMemo(() => {
    if (!id) return null;
    const canonical = `${canonicalAppOrigin()}/items/${id}`;
    const defaultOg = 'https://rendasua.com/og-image.jpg';

    if (loading) {
      return {
        title: t('items.seo.loadingTitle', 'Product | Rendasua'),
        description: t('items.seo.loadingDescription', 'Loading product details.'),
        keywords: t('items.seo.loadingKeywords', 'Rendasua, marketplace, product'),
        image: defaultOg,
        canonical,
        url: origin,
        type: 'website' as const,
        structuredData: {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: t('items.seo.loadingWebPageName', 'Product'),
          url: canonical,
        },
        noindex: false,
      };
    }

    if (error || !inventoryItem) {
      return {
        title: t('items.seo.errorTitle', 'Product not found | Rendasua'),
        description: t(
          'items.seo.errorDescription',
          'This product is unavailable or the link may be incorrect.'
        ),
        keywords: 'Rendasua, marketplace',
        image: defaultOg,
        canonical,
        url: origin,
        type: 'website' as const,
        structuredData: {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: t('items.seo.errorWebPageName', 'Product not found'),
          url: canonical,
        },
        noindex: true,
      };
    }

    const item = inventoryItem.item;
    const catalogLabel = t('items.seo.breadcrumbCatalog', 'Items');
    const fallbackDesc = t(
      'items.seo.fallbackDescription',
      '{{name}} — Browse and order on Rendasua.',
      { name: item.name }
    );
    const metaDesc = truncateSeoText(
      plainDescription(item.description) || fallbackDesc,
      SEO_DESC_MAX
    );
    const title = t('items.seo.detailTitle', '{{name}} | Rendasua', { name: item.name });
    const imgs = orderedItemImages(item.item_images);
    const ogImage = toAbsoluteUrl(origin, imgs[0]?.image_url) || defaultOg;
    const kwParts = [
      item.name,
      item.brand?.name,
      item.item_sub_category?.item_category?.name,
      item.item_sub_category?.name,
      inventoryItem.business_location?.business?.name,
    ];
    const keywords = [...new Set(kwParts.flatMap((p) => (p?.trim() ? [p.trim()] : [])))].join(
      ', '
    );

    return {
      title,
      description: metaDesc,
      keywords,
      image: ogImage,
      canonical,
      url: origin,
      type: 'product' as const,
      structuredData: buildItemJsonLd(
        origin,
        id,
        inventoryItem,
        catalogLabel,
        fallbackDesc
      ),
      noindex: false,
    };
  }, [id, loading, error, inventoryItem, t]);

  // Must stay above loading/error early returns — same hook order every render.
  const foodAvailability = inventoryItem?.food_availability;
  const deliveryEstimateParams = React.useMemo(() => {
    if (!selectedMarket || !inventoryItem) return null;
    return {
      marketId: selectedMarket.countryCode,
      areaId: selectedMarket.stateCode || undefined,
      category: (foodAvailability ? 'food' : 'store') as 'store' | 'food' | 'rental',
      sellerId: inventoryItem.business_location?.business_id,
      skuId: inventoryItem.item_id,
    };
  }, [selectedMarket, inventoryItem, foodAvailability]);

  const { estimate: deliveryEstimate, loading: deliveryEstimateLoading } =
    useDeliveryEstimate(deliveryEstimateParams);

  const deliveryBlocked = React.useMemo(() => {
    if (!deliveryEstimate) return { blocked: false, reason: null };

    if (deliveryEstimate.coverage === 'out') {
      return {
        blocked: true,
        reason: t('delivery.outOfCoverage', 'Delivery not available in this area'),
      };
    }

    if (
      deliveryEstimate.servingStatus &&
      deliveryEstimate.servingStatus !== 'available'
    ) {
      const reason =
        deliveryEstimate.servingStatus === 'sold_out'
          ? t('foods.status.soldOutToday', 'Sold out today')
          : t('foods.status.notServingNow', 'Not serving now');
      return { blocked: true, reason };
    }

    return { blocked: false, reason: null };
  }, [deliveryEstimate, t]);

  if (loading) {
    return (
      <>
        {itemDetailSeo && <SEOHead {...itemDetailSeo} />}
        <Container maxWidth="lg" component="main" sx={{ py: { xs: 2, md: 4 } }}>
          <Skeleton variant="text" width={120} height={40} sx={{ mb: 2 }} />
          <Grid container spacing={3} sx={{ width: '100%' }}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Skeleton
                variant="rectangular"
                height={isMobile ? 280 : 400}
                sx={{ borderRadius: 2, mb: 2 }}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <Skeleton variant="text" width="80%" height={40} sx={{ mb: 1 }} />
              <Skeleton variant="text" width="40%" height={28} sx={{ mb: 2 }} />
              <Skeleton variant="rectangular" height={120} sx={{ borderRadius: 1 }} />
            </Grid>
          </Grid>
        </Container>
      </>
    );
  }

  if (error || !inventoryItem) {
    return (
      <>
        {itemDetailSeo && <SEOHead {...itemDetailSeo} />}
        <Container maxWidth="lg" component="main" sx={{ py: { xs: 2, md: 4 } }}>
          <Alert severity="error" sx={{ mb: 2 }}>
            {error || t('items.notFound', 'Item not found')}
          </Alert>
          <Button
            component={RouterLink}
            to="/items"
            startIcon={<ArrowBackIcon />}
            variant="outlined"
          >
            {t('common.back', 'Back')}
          </Button>
        </Container>
      </>
    );
  }

  const item = inventoryItem.item;
  const images = galleryImages;
  const lp = variantSel.listingUnitPricing;
  const primaryImage =
    images.length > 0 ? images[0].image_url : variantSel.variantImageUrl;
  const selectedImageUrl =
    images[selectedImageIndex]?.image_url ?? primaryImage ?? null;
  const business = inventoryItem.business_location?.business;
  const location = inventoryItem.business_location;
  const businessCountry = inventoryItem.business_location?.address?.country;
  const isCameroonBusiness = businessCountry?.trim().toUpperCase() === 'CM';
  const foodStatus = resolveFoodAvailabilityStatus(foodAvailability);
  const isFoodClosed = foodStatus != null && foodStatus !== 'available';

  const variantSelectionReady = variantSel.selectionComplete;
  const selectedAvailable = selectedAvailableUnits(
    inventoryItem.computed_available_quantity,
    variantSel.selectedVariant,
    variantSel.isBaseSelected || !variantSel.selectedVariant
  );
  const optionHasStock = variantSelectionReady
    ? selectionHasPurchasableStock(
        inventoryItem.computed_available_quantity,
        variantSel.selectedVariant,
        variantSel.isBaseSelected || !variantSel.selectedVariant
      )
    : listingHasSellableStock(
        inventoryItem.computed_available_quantity,
        item.item_variants
      );
  const hasStock =
    optionHasStock &&
    inventoryItem.is_active &&
    !isFoodClosed &&
    !deliveryBlocked.blocked;
  const cartLineVariantId = toCartVariantId(variantSel.selectedVariantId);
  const inCartQuantity = cartLineVariantId
    ? getLineQuantityInCart(inventoryItem.id, cartLineVariantId)
    : getListingQuantityInCart(inventoryItem.id);
  const inCart = inCartQuantity > 0;
  const inCartLabel =
    inCartQuantity > 1
      ? t('cart.inCartCount', 'In cart ({{count}})', { count: inCartQuantity })
      : t('cart.inCart', 'In cart');
  const addToCartLabel = inCart
    ? t('cart.addMore', 'Add more')
    : t('cart.addToCart', 'Add to Cart');
  const merchantCanAcceptOrders =
    business?.can_accept_orders ?? business?.is_verified ?? false;
  const paymentsEnabled = inventoryItem?.payments_enabled !== false;
  const hasDeal = lp.hasDeal;
  const checkoutUnitPrice = lp.unit;
  const checkoutPriceText = formatCurrency(checkoutUnitPrice, item.currency);
  const exportAvailable = item.export_available === true;
  const displayPriceText = exportAvailable
    ? t('productInterest.priceNotApplicable', 'Price on request')
    : checkoutPriceText;
  const canPurchase =
    !exportAvailable &&
    hasStock &&
    paymentsEnabled &&
    merchantCanAcceptOrders &&
    variantSelectionReady &&
    inventoryItem.orders_paused !== true;
  const userType = profile?.user_type_id;
  const hasMobileBottomNav =
    isMobile &&
    (!isAuthenticated || userType === 'client' || userType === 'agent');
  const showMobileStickyOrderBar = isMobile && canPurchase;
  const showInlineOrderNow = canPurchase && !showMobileStickyOrderBar;
  const showAddToCart = isClientUser && canPurchase;
  const showCartChip = isClientUser && inCart && !exportAvailable;
  const showOrderCtaStack =
    exportAvailable || showAddToCart || showInlineOrderNow || showCartChip;
  const restockSoldOut =
    inventoryItem.is_active &&
    !exportAvailable &&
    !listingHasSellableStock(
      inventoryItem.computed_available_quantity,
      item.item_variants
    );
  const showRestockAlerts =
    restockEnabled === true && isClientUser && restockSoldOut;
  const pdpLikedValue = pdpLiked ?? inventoryItem.liked === true;
  const similarInStock = similarItems.filter((sim) =>
    listingHasSellableStock(
      sim.computed_available_quantity,
      sim.item?.item_variants
    )
  );

  const ratingCount = ratings.length;
  const ratingAvg =
    ratingCount > 0
      ? ratings.reduce((sum, r) => sum + (typeof r.rating === 'number' ? r.rating : 0), 0) /
        ratingCount
      : null;
  const stickyRatingLabel =
    ratingAvg != null
      ? `★ ${ratingAvg.toFixed(1)} · ${ratingCount}`
      : null;

  const stickyCheckoutHint = isStripeRail
    ? t('items.detail.checkoutHintCard', 'Card at checkout')
    : t('items.detail.checkoutHint', 'MoMo at checkout');

  const dealDiscountPct =
    lp.hasDeal && lp.strikeOriginal != null && lp.strikeOriginal > 0
      ? Math.round((1 - lp.unit / lp.strikeOriginal) * 100)
      : null;

  const scrollToReviews = () => {
    document
      .getElementById('item-detail-reviews')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleFaqToggle = (questionId: string, isExpanded: boolean) => {
    if (!id) return;
    void trackSiteEvent({
      eventType: SITE_EVENT_INVENTORY_FAQ_TOGGLE,
      subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
      subjectId: id,
      metadata: { questionId, expanded: isExpanded },
    });
  };

  const handleRatingSummaryTrack = () => {
    if (!id) return;
    void trackSiteEvent({
      eventType: SITE_EVENT_INVENTORY_RATING_SUMMARY_CLICK,
      subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
      subjectId: id,
    });
  };

  const handleContactBeforeBuyTrack = () => {
    if (!id) return;
    void trackSiteEvent({
      eventType: SITE_EVENT_INVENTORY_CONTACT_BEFORE_BUY_CLICK,
      subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
      subjectId: id,
    });
  };

  return (
    <>
      {itemDetailSeo && <SEOHead {...itemDetailSeo} />}
      <Container
        maxWidth="lg"
        component="main"
        sx={{
          pt: { xs: 1, md: 4 },
          pb: {
            xs:
              isMobile && showMobileStickyOrderBar
                ? hasMobileBottomNav
                  ? `calc(${Math.max(orderBarHeight, 168)}px + env(safe-area-inset-bottom, 0px))`
                  : `${Math.max(orderBarHeight, 168)}px`
                : 2,
            md: 4,
          },
        }}
      >
        <Stack spacing={isMobile ? 0 : 1.5} sx={{ mb: isMobile ? 1 : 2 }}>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            spacing={1}
          >
            {isMobile ? (
              <IconButton
                component={RouterLink}
                to="/items"
                aria-label={t('common.back', 'Back')}
                size="medium"
                sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}
              >
                <ArrowBackIcon />
              </IconButton>
            ) : (
              <Button
                component={RouterLink}
                to="/items"
                startIcon={<ArrowBackIcon />}
                variant="outlined"
                size="medium"
              >
                {t('common.back', 'Back')}
              </Button>
            )}
            {id ? (
              <Stack direction="row" spacing={0.5} alignItems="center">
                <ItemLikeButton
                  itemId={inventoryItem.item_id || item.id}
                  key={likeButtonKey}
                  initiallyLiked={pdpLikedValue}
                  onLikedChange={setPdpLiked}
                  size="medium"
                />
                <PageShareMenu
                  shareUrl={buildInventoryItemSeoShareUrl(id)}
                  shareTitle={item.name}
                  shareDescription={checkoutPriceText}
                />
              </Stack>
            ) : null}
          </Stack>
          {!isMobile ? (
            <Button
              component={RouterLink}
              to="/items"
              variant="outlined"
              size="medium"
              onClick={() => {
                if (!id) return;
                void trackSiteEvent({
                  eventType: SITE_EVENT_INVENTORY_BROWSE_MORE_CLICK,
                  subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
                  subjectId: id,
                });
              }}
            >
              {t('items.detail.browseMoreItems', 'Browse more items')}
            </Button>
          ) : null}
        </Stack>

        <Box component="article" aria-labelledby="item-detail-heading">
          {/* Main content: image + details */}
          <Grid container spacing={3} sx={{ width: '100%' }}>
        {/* Image */}
        <Grid size={{ xs: 12, md: 6 }}>
          <Card
            sx={{
              position: 'relative',
              overflow: 'hidden',
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <ProductReelEntry inventoryItemId={id} productName={item.name} />
            {selectedImageUrl ? (
              <ButtonBase
                onClick={() => setImageLightboxOpen(true)}
                onTouchStart={mainGallerySwipe.onTouchStart}
                onTouchEnd={mainGallerySwipe.onTouchEnd}
                sx={{ width: '100%', display: 'block' }}
                aria-label={t('items.viewImage', 'View image')}
              >
                <CardMedia
                  component="img"
                  image={selectedImageUrl}
                  alt={item.name}
                  sx={{
                    width: '100%',
                    height: 'auto',
                    display: 'block',
                    objectFit: 'contain',
                    bgcolor: 'grey.50',
                  }}
                />
              </ButtonBase>
            ) : (
              <Box
                sx={{
                  minHeight: isMobile ? 200 : 280,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: 'grey.200',
                }}
              >
                <img
                  src={NoImage}
                  alt=""
                  style={{ width: 120, height: 120, opacity: 0.6 }}
                />
              </Box>
            )}
          </Card>

          {isMobile && images.length > 1 ? (
            <Stack direction="row" justifyContent="center" alignItems="center" spacing={0.5} sx={{ mt: 1 }}>
              {images.map((_, idx) => {
                const selected = idx === selectedImageIndex;
                return (
                  <ButtonBase
                    key={`dot-${idx}`}
                    onClick={() => {
                      setSelectedImageIndex(idx);
                    }}
                    aria-label={t('items.imageThumbnail', 'View image {{index}}', {
                      index: idx + 1,
                    })}
                    sx={{
                      minWidth: 44,
                      minHeight: 44,
                      borderRadius: 1,
                      p: 0.5,
                    }}
                  >
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: selected ? 'primary.main' : 'action.disabled',
                      }}
                    />
                  </ButtonBase>
                );
              })}
            </Stack>
          ) : null}

          {!isMobile && images.length > 1 ? (
            <Stack
              direction="row"
              spacing={1}
              sx={{
                mt: 1.5,
                flexWrap: 'wrap',
                justifyContent: 'flex-start',
                rowGap: 1,
              }}
            >
              {images.map((img, idx) => {
                const isSelected = idx === selectedImageIndex;
                return (
                  <ButtonBase
                    key={img.id ?? `${img.image_url}-${idx}`}
                    onClick={() => {
                      setSelectedImageIndex(idx);
                    }}
                    sx={{
                      borderRadius: 1,
                      overflow: 'hidden',
                      border: '2px solid',
                      borderColor: isSelected ? 'primary.main' : 'divider',
                      width: 64,
                      height: 64,
                      flexShrink: 0,
                    }}
                    aria-label={t(
                      'items.imageThumbnail',
                      'View image {{index}}',
                      { index: idx + 1 }
                    )}
                  >
                    <Box
                      component="img"
                      src={img.thumbnail_url || img.image_url}
                      alt={img.alt_text || item.name}
                      sx={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  </ButtonBase>
                );
              })}
            </Stack>
          ) : null}
        </Grid>

        {/* Details */}
        <Grid size={{ xs: 12, md: 6 }}>
          <Stack spacing={isMobile ? 1.25 : 2}>
            <Typography
              id="item-detail-heading"
              variant="h4"
              component="h1"
              sx={{
                fontSize: { xs: '1.5rem', md: '1.75rem' },
                ...(isMobile
                  ? {
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical' as const,
                      overflow: 'hidden',
                    }
                  : {}),
              }}
            >
              {item.name}
            </Typography>
            {exportAvailable ? (
              <Box sx={{ alignSelf: 'flex-start', mb: 1 }}>
                <ExportOnlyBadge />
              </Box>
            ) : null}
            {!exportAvailable && inventoryItem.orders_paused === true ? (
              <Alert severity="warning" data-testid="item-store-paused">
                {business?.name?.trim()
                  ? t(
                      'checkoutBlockers.storePausedBrowseNamed',
                      '{{name}} is temporarily not accepting orders. You can still browse.',
                      { name: business.name.trim() }
                    )
                  : t(
                      'stores.pausedNow',
                      'This store is temporarily not accepting orders. You can still browse.'
                    )}
              </Alert>
            ) : null}

            <ItemDetailRatingSummary
              ratings={ratings}
              loading={ratingsLoading}
              onOpenReviews={scrollToReviews}
              onTrackOpen={handleRatingSummaryTrack}
            />

            {item.brand && (
              <Typography
                variant="body2"
                color="text.secondary"
                noWrap={isMobile}
                sx={
                  isMobile
                    ? { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
                    : undefined
                }
              >
                {item.brand.name}
                {item.item_sub_category?.item_category?.name && (
                  <> · {item.item_sub_category.item_category.name}</>
                )}
                {item.item_sub_category?.name && <> · {item.item_sub_category.name}</>}
              </Typography>
            )}

            {isMobile ? (
              <Paper
                variant="outlined"
                elevation={0}
                sx={(theme) => ({
                  p: 1.5,
                  borderRadius: 2,
                  borderColor: hasDeal ? 'secondary.main' : 'divider',
                  borderWidth: hasDeal ? 2 : 1,
                  bgcolor: alpha(theme.palette.background.paper, 0.98),
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  flexWrap: 'wrap',
                })}
              >
                <Box sx={{ minWidth: 0, flex: '1 1 auto' }}>
                  {exportAvailable ? (
                    <Typography variant="h6" color="primary.main" fontWeight={700}>
                      {t('productInterest.priceNotApplicable', 'Price on request')}
                    </Typography>
                  ) : hasDeal ? (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
                      <Typography
                        component="span"
                        variant="body2"
                        sx={{ textDecoration: 'line-through' }}
                        color="text.secondary"
                      >
                        {formatCurrency(lp.strikeOriginal ?? inventoryItem.original_price!, item.currency)}
                      </Typography>
                      <Typography variant="h6" color="primary.main" fontWeight={700} sx={{ lineHeight: 1.2 }}>
                        {formatCurrency(checkoutUnitPrice, item.currency)}
                      </Typography>
                    </Box>
                  ) : (
                    <Typography variant="h6" color="primary.main" fontWeight={700}>
                      {formatCurrency(checkoutUnitPrice, item.currency)}
                    </Typography>
                  )}
                </Box>
                {dealDiscountPct != null && dealDiscountPct > 0 ? (
                  <Chip
                    size="small"
                    color="secondary"
                    label={`-${dealDiscountPct}%`}
                    sx={{ fontWeight: 700, flexShrink: 0 }}
                  />
                ) : null}
              </Paper>
            ) : exportAvailable ? (
              <Typography
                variant="h5"
                color="primary.main"
                fontWeight={700}
                data-testid="export-price-on-request"
              >
                {t('productInterest.priceNotApplicable', 'Price on request')}
              </Typography>
            ) : (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                {hasDeal && (
                  <Typography
                    component="span"
                    variant="body1"
                    sx={{ textDecoration: 'line-through' }}
                    color="text.secondary"
                  >
                    {formatCurrency(lp.strikeOriginal ?? inventoryItem.original_price!, item.currency)}
                  </Typography>
                )}
                <Typography variant="h5" color="primary.main" fontWeight={600}>
                  {formatCurrency(checkoutUnitPrice, item.currency)}
                </Typography>
                {dealDiscountPct != null && dealDiscountPct > 0 ? (
                  <Chip
                    size="small"
                    color="success"
                    label={t('items.detail.savePct', '-{{pct}}%', { pct: dealDiscountPct })}
                  />
                ) : null}
              </Box>
            )}

            {hasDeal && inventoryItem.deal_end_at ? (
              <ItemDetailDealCountdown
                dealEndAt={inventoryItem.deal_end_at}
                discountPercent={dealDiscountPct}
              />
            ) : null}

            <VariantSelector
              variants={variantSel.activeVariants}
              value={variantSel.selectedVariantId}
              onChange={variantSel.setSelectedVariantId}
              listingSellingPrice={inventoryItem.selling_price}
              priceOverrides={inventoryItem.variant_price_overrides}
              hasActiveDeal={inventoryItem.hasActiveDeal}
              originalPrice={inventoryItem.original_price}
              discountedPrice={inventoryItem.discounted_price}
              discountType={inventoryItem.deal_discount_type}
              discountValue={inventoryItem.deal_discount_value}
              currency={item.currency}
              disabled={false}
              formatCurrency={formatCurrency}
            />

            {!foodAvailability &&
            !isFoodStockLabelItem(inventoryItem) &&
            !exportAvailable ? (
              <>
                {optionHasStock && selectedAvailable > 0 && selectedAvailable <= 5 ? (
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 0.5,
                    }}
                  >
                    <ItemDetailScarcityBadge quantity={selectedAvailable} />
                  </Box>
                ) : null}
                <ItemDetailAvailabilityConversation
                  businessInventoryId={inventoryItem.id}
                  itemName={item.name}
                  itemImageUrl={item.item_images?.[0]?.image_url || null}
                  priceFormatted={checkoutPriceText}
                  listedBuyerPrice={Number((inventoryItem as { client_price?: number | null; buyer_price?: number | null; selling_price?: number | null }).client_price ?? (inventoryItem as { buyer_price?: number | null }).buyer_price ?? inventoryItem.selling_price ?? 0)}
                  currency={item.currency || 'XAF'}
                  businessName={business?.name || t('itemConversations.shopLabel', 'Shop')}
                  initialConfirmedAt={(inventoryItem as { availability_confirmed_at?: string | null }).availability_confirmed_at ?? null}
                  onOrderNow={canPurchase && isAuthenticated ? handleOrderClick : undefined}
                  autoOrder={pdpSearchParams.get('order') === '1'}
                  onAutoOrder={() => {
                    const next = new URLSearchParams(pdpSearchParams);
                    next.delete('order');
                    const remaining = next.toString();
                    if (canPurchase && isAuthenticated && placeOrderPath) {
                      navigate(placeOrderPath, { replace: true });
                    } else {
                      // Keep the item page open when the shopper must choose a variant
                      // or the item cannot currently be ordered.
                      navigate(
                        window.location.pathname + (remaining ? '?' + remaining : ''),
                        { replace: true }
                      );
                    }
                  }}
                />
              </>
            ) : null}

            {/* Checkout trust copy (MoMo, buyer help) does not apply to export-only items. */}
            {!exportAvailable ? (
              <ItemDetailTrustStrip
                isVerifiedSeller={Boolean(business?.is_verified)}
                isStripeRail={isStripeRail}
              />
            ) : null}

            {location && business && (
              <Box>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5 }}>
                  {t('items.detail.fulfilledBy', 'Fulfilled by')}
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                  <BusinessIcon fontSize="small" color="action" />
                  <Typography
                    variant="body2"
                    fontWeight={500}
                    component={location.id ? RouterLink : 'span'}
                    to={
                      location.id
                        ? catalogStorePath(location.id, Boolean(foodAvailability))
                        : undefined
                    }
                    aria-label={t('stores.openStoreA11y', 'Open store {{name}}', { name: business.name })}
                    sx={location.id ? {
                      color: 'primary.main',
                      textDecoration: 'none',
                      '&:hover': { textDecoration: 'underline' },
                    } : { color: 'text.primary' }}
                  >
                    {business.name}
                    {business.is_verified ? (
                      <Tooltip title={t('items.detail.verifiedSellerTooltip', 'Verified seller')}>
                        <Verified
                          fontSize="medium"
                          color="primary"
                          sx={{ ml: 0.5, verticalAlign: 'middle' }}
                        />
                      </Tooltip>
                    ) : null}
                    {location.name && ` · ${location.name}`}
                  </Typography>
                  {location.id ? (
                    <Button
                      size="small"
                      component={RouterLink}
                      to={catalogStorePath(location.id, Boolean(foodAvailability))}
                      sx={{ ml: 0.5 }}
                    >
                      {t('stores.viewStore', 'View store')}
                    </Button>
                  ) : null}
                </Box>
                {exportAvailable ? null : (
                  <MerchantPresenceLine presence={inventoryItem.presence} surface="item" sx={{ mt: 0.5 }} />
                )}
              </Box>
            )}

            <ItemDetailSocialProof
              viewsCount={inventoryItem.viewsCount}
              recentOrders30d={orderStats?.recentOrders30d ?? null}
              statsLoading={orderStatsLoading}
            />

            {!exportAvailable ? <ItemDetailHowItWorks /> : null}

            {/* Delivery Expectations Card (pre-checkout) */}
            {!exportAvailable ? (
            <DeliveryExpectationsCard
              estimate={deliveryEstimate}
              loading={deliveryEstimateLoading}
              itemId={id}
              category={foodAvailability ? 'food' : 'store'}
              marketId={selectedMarket?.countryCode}
              areaId={selectedMarket?.stateCode || undefined}
              onAreaChange={() => setMarketPickerOpen(true)}
            />
            ) : null}

            {showMobileStickyOrderBar ? (
              <Typography
                variant="body2"
                component="p"
                sx={(theme) => ({
                  m: 0,
                  width: '100%',
                  textAlign: 'center',
                  lineHeight: 1.45,
                  fontWeight: 600,
                  letterSpacing: 0.01,
                  fontSize: { xs: '0.8rem', sm: '0.825rem' },
                  color: alpha(theme.palette.text.primary, 0.8),
                  fontStyle: 'italic',
                })}
              >
                {stickyCheckoutHint}
              </Typography>
            ) : null}

            {isCameroonBusiness ? <CmAcceptedPaymentLogos compact={isMobile} /> : null}

            {/* Quick specs chips */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
              {item.is_used && (
                <Chip label={t('items.usedBadge', 'Used')} size="small" color="default" />
              )}
              {item.is_fragile && (
                <Chip label={t('items.fragile', 'Fragile')} size="small" color="warning" />
              )}
              {item.is_perishable && (
                <Chip label={t('items.perishable', 'Perishable')} size="small" color="error" />
              )}
              {item.requires_special_handling && (
                <Chip label={t('items.specialHandling', 'Special')} size="small" color="info" />
              )}
              {item.tags && item.tags.length > 0 && item.tags.map((tag) => (
                <Chip key={tag.id} label={tag.name} size="small" variant="outlined" />
              ))}
            </Box>

            {foodAvailability && (
              <Box
                sx={{
                  mt: 1.5,
                  p: 1.5,
                  borderRadius: 2,
                  bgcolor: 'action.hover',
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    flexWrap: 'wrap',
                    mb: foodAvailability.has_schedule ? 1 : 0,
                  }}
                >
                  <FoodAvailabilityChip availability={foodAvailability} />
                  {item.preparation_minutes ? (
                    <Typography variant="body2" color="text.secondary">
                      {t('foods.prepMinutes', '~{{count}} min prep', {
                        count: item.preparation_minutes,
                      })}
                    </Typography>
                  ) : null}
                </Box>
                {foodAvailability.has_schedule && (
                  <FoodScheduleList
                    slots={foodAvailability.slots}
                    timezone={foodAvailability.timezone}
                  />
                )}
              </Box>
            )}

            {exportAvailable ? (
              <ExportedToBox
                destinations={exportViewer.destinations}
                marketCode={exportViewer.marketCode}
              />
            ) : null}

            {showOrderCtaStack ? (
              <Stack direction="column" spacing={1} sx={{ pt: 1, width: '100%', minWidth: 0 }}>
                {exportAvailable && !exportViewer.canSendInterest ? (
                  <ExportViewerNote
                    variant="pdp"
                    role={exportViewer.role}
                    marketCode={exportViewer.marketCode}
                    destinations={exportViewer.destinations}
                  />
                ) : exportAvailable && existingExportOrderId ? (
                  <Button
                    variant="contained"
                    size="medium"
                    fullWidth
                    startIcon={<AssignmentOutlined />}
                    data-testid="export-view-order-cta"
                    sx={{ bgcolor: '#0A4FB5', '&:hover': { bgcolor: '#083F91' } }}
                    onClick={() => navigate(`/export-orders/${existingExportOrderId}`)}
                  >
                    {t('productInterest.viewOrder', 'View order details')}
                  </Button>
                ) : exportAvailable ? (
                  <Button
                    variant="contained"
                    size="medium"
                    fullWidth
                    startIcon={<PanToolOutlined />}
                    data-testid="export-interest-cta"
                    sx={{ bgcolor: '#0A4FB5', '&:hover': { bgcolor: '#083F91' } }}
                    onClick={() => {
                      if (!isAuthenticated) {
                        if (flagOn) {
                          void requireAuth({
                            context: 'interest',
                            entry: 'interest_pdp',
                            run: () => setInterestOpen(true),
                          });
                          return;
                        }
                        void loginWithRedirectTracked('item_detail_export_interest', {
                          appState: { returnTo: window.location.pathname },
                        });
                        return;
                      }
                      setInterestOpen(true);
                    }}
                  >
                    {t('productInterest.cta', 'I’m interested')}
                  </Button>
                ) : null}
                {showAddToCart ? (
                  <Button
                    variant={inCart ? 'contained' : 'outlined'}
                    color="primary"
                    startIcon={<ShoppingCart />}
                    onClick={() => handleAddToCart(inventoryItem)}
                    size="medium"
                    fullWidth
                    aria-label={
                      inCart
                        ? t(
                            'cart.inCartA11y',
                            'In cart, quantity {{count}}. Add more',
                            { count: inCartQuantity }
                          )
                        : t('cart.addToCart', 'Add to cart')
                    }
                    sx={{
                      maxWidth: '100%',
                      height: 'auto',
                      minHeight: 48,
                      whiteSpace: 'normal',
                      lineHeight: 1.25,
                      textAlign: 'center',
                      px: { xs: 1.5, sm: 2 },
                      py: 1.25,
                      '& .MuiButton-startIcon': { marginLeft: 0, marginRight: 0.75 },
                    }}
                  >
                    {addToCartLabel}
                  </Button>
                ) : null}
                {showCartChip ? (
                  <Chip
                    icon={<CheckCircleIcon sx={{ fontSize: '16px !important' }} />}
                    label={inCartLabel}
                    size="small"
                    color="primary"
                    variant="outlined"
                    sx={{ alignSelf: 'flex-start', height: 24, maxWidth: '100%' }}
                  />
                ) : null}
                {showInlineOrderNow ? (
                  <Button
                    variant="contained"
                    color="cta"
                    startIcon={<MobileMoneyOrderIcon />}
                    onClick={handleOrderClick}
                    size="medium"
                    fullWidth
                    sx={(btnTheme) => ({
                      maxWidth: '100%',
                      height: 'auto',
                      minHeight: 48,
                      whiteSpace: 'normal',
                      lineHeight: 1.25,
                      fontWeight: 800,
                      textTransform: 'none',
                      borderRadius: 2.5,
                      px: { xs: 1.5, sm: 2 },
                      py: 1.25,
                      boxShadow: `0 4px 18px ${alpha(btnTheme.palette.cta.main, 0.45)}`,
                      background: `linear-gradient(160deg, ${btnTheme.palette.cta.light} 0%, ${btnTheme.palette.cta.main} 45%, ${btnTheme.palette.cta.dark} 100%)`,
                      '&:hover': {
                        boxShadow: `0 6px 24px ${alpha(btnTheme.palette.cta.main, 0.55)}`,
                        background: `linear-gradient(160deg, ${btnTheme.palette.cta.main} 0%, ${btnTheme.palette.cta.dark} 100%)`,
                      },
                    })}
                  >
                    {t('common.orderNow', 'Order Now')}
                  </Button>
                ) : null}
              </Stack>
            ) : null}
            {showRestockAlerts ? (
              <RestockAlertPdpSection
                inventoryItem={inventoryItem}
                liked={pdpLikedValue}
                onLiked={() => {
                  setPdpLiked(true);
                  setLikeButtonKey((k) => k + 1);
                }}
                fromAlert={fromRestockAlert}
                similarInStock={similarInStock}
                formatCurrency={formatCurrency}
              />
            ) : null}
          </Stack>
        </Grid>
      </Grid>

      {/* Product information - full width, dense layout */}
      <Card variant="outlined" sx={{ mt: 3, borderColor: 'divider' }}>
        <CardContent
          sx={{
            p: 1.5,
            pt: 1.5,
            '&:last-child': { pb: 1.5 },
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              mb: item.description ? 1.25 : 1,
            }}
          >
            <SpecsIcon color="primary" fontSize="small" />
            <Typography variant="subtitle1" fontWeight={600} component="h2" sx={{ lineHeight: 1.3 }}>
              {t('items.productInformation', 'Product Information')}
            </Typography>
          </Box>

          {item.description && (
            <Box sx={{ mb: 1.25 }}>
              <Typography
                variant="caption"
                color="text.secondary"
                display="block"
                fontWeight={600}
                sx={{ mb: 0.25 }}
              >
                {t('items.description', 'Description')}
              </Typography>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                {item.description}
              </Typography>
            </Box>
          )}

          <Stack
            spacing={0}
            divider={
              <Divider flexItem variant="fullWidth" sx={{ borderColor: 'divider' }} />
            }
          >
            {item.item_sub_category?.item_category?.name && (
              <ProductSpecRow
                label={t('items.category', 'Category')}
                value={item.item_sub_category.item_category.name}
              />
            )}
            {item.item_sub_category?.name && (
              <ProductSpecRow
                label={t('items.subcategory', 'Subcategory')}
                value={item.item_sub_category.name}
              />
            )}
            {item.brand?.name && (
              <ProductSpecRow label={t('items.brand', 'Brand')} value={item.brand.name} />
            )}
            {item.model?.trim() && (
              <ProductSpecRow label={t('items.model', 'Model')} value={item.model} />
            )}
            {item.color?.trim() && (
              <ProductSpecRow label={t('items.color', 'Color')} value={item.color} />
            )}
            {item.sku?.trim() && (
              <ProductSpecRow
                label={t('items.sku', 'SKU')}
                value={
                  <Typography variant="body2" component="span" fontFamily="monospace">
                    {item.sku}
                  </Typography>
                }
              />
            )}
            {item.weight != null && item.weight > 0 && (
              <ProductSpecRow
                label={t('items.weight', 'Weight')}
                value={`${item.weight} ${item.weight_unit || 'g'}`}
              />
            )}
            {item.dimensions?.trim() && (
              <ProductSpecRow
                label={t('items.dimensions', 'Dimensions')}
                value={item.dimensions}
              />
            )}
            {item.min_order_quantity != null && item.min_order_quantity > 0 && (
              <ProductSpecRow
                label={t('items.minOrderQuantity', 'Min. order quantity')}
                value={item.min_order_quantity}
              />
            )}
            {item.max_order_quantity != null && item.max_order_quantity > 0 && (
              <ProductSpecRow
                label={t('items.maxOrderQuantity', 'Max. order quantity')}
                value={item.max_order_quantity}
              />
            )}
            {item.max_delivery_distance != null &&
              item.max_delivery_distance > 0 &&
              !exportAvailable && (
              <ProductSpecRow
                label={t('items.maxDeliveryDistance', 'Max. delivery distance')}
                value={`${item.max_delivery_distance} km`}
              />
            )}
            {item.estimated_delivery_time != null && item.estimated_delivery_time > 0 && (
              <ProductSpecRow
                label={t('items.estimatedDeliveryTime', 'Est. delivery time')}
                value={`~${item.estimated_delivery_time} min`}
              />
            )}
          </Stack>

          {(item.is_used ||
            item.is_fragile ||
            item.is_perishable ||
            item.requires_special_handling) && (
            <>
              <Divider sx={{ my: 1.25 }} />
              <Typography
                variant="caption"
                color="text.secondary"
                display="block"
                fontWeight={600}
                sx={{ mb: 0.5 }}
              >
                {t('items.specialProperties', 'Special properties')}
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                {item.is_used && (
                  <Chip label={t('items.usedBadge', 'Used')} size="small" color="default" />
                )}
                {item.is_fragile && (
                  <Chip label={t('items.fragile', 'Fragile')} size="small" color="warning" />
                )}
                {item.is_perishable && (
                  <Chip label={t('items.perishable', 'Perishable')} size="small" color="error" />
                )}
                {item.requires_special_handling && (
                  <Chip
                    label={t('items.specialHandling', 'Special handling')}
                    size="small"
                    color="info"
                  />
                )}
              </Box>
            </>
          )}
        </CardContent>
      </Card>

        <ItemDetailFaqAccordion onToggle={handleFaqToggle} />

        {(ratingsLoading || ratings.length > 0) && (
          <Box id="item-detail-reviews" sx={{ mt: 3 }}>
            <Typography variant="h6" gutterBottom>
              {t('items.reviews', 'Reviews')}
            </Typography>
            {ratingsLoading ? (
              <Skeleton variant="rectangular" height={120} sx={{ borderRadius: 1 }} />
            ) : (
              <OrderRatingsDisplay
                ratings={ratings}
                userType="client"
                title={t('items.reviews', 'Reviews')}
              />
            )}
          </Box>
        )}

        {/* Similar items */}
        {similarItems.length > 0 && (
          <Box sx={{ mt: 4 }}>
            <Typography variant="h6" gutterBottom>
              {t('items.similarItems', 'Similar Items')}
            </Typography>
            {similarLoading ? (
              <Grid container spacing={2}>
                {[1, 2, 3].map((i) => (
                  <Grid size={{ xs: 6, sm: 4 }} key={i}>
                    <Skeleton variant="rectangular" height={180} sx={{ borderRadius: 1 }} />
                  </Grid>
                ))}
              </Grid>
            ) : (
              <Grid container spacing={2}>
                {similarItems.slice(0, 6).map((sim) => (
                  <Grid size={{ xs: 6, sm: 4 }} key={sim.id}>
                    <Card
                      component={RouterLink}
                      to={`/items/${sim.id}`}
                      sx={{
                        textDecoration: 'none',
                        color: 'inherit',
                        display: 'block',
                        height: '100%',
                        '&:hover': { boxShadow: theme.shadows[4] },
                      }}
                    >
                      <CardMedia
                        component="img"
                        height="120"
                        image={
                          orderedItemImages(sim.item?.item_images)[0]?.image_url ||
                          NoImage
                        }
                        alt={sim.item?.name}
                        sx={{ objectFit: 'cover' }}
                      />
                      <CardContent sx={{ py: 1 }}>
                        <Typography variant="subtitle2" noWrap>
                          {sim.item?.name}
                        </Typography>
                        <Typography variant="body2" color="primary" fontWeight={600}>
                          {formatCurrency(
                            sim.hasActiveDeal && typeof sim.discounted_price === 'number'
                              ? sim.discounted_price
                              : sim.selling_price,
                            sim.item?.currency
                          )}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                ))}
              </Grid>
            )}
          </Box>
        )}

        <Box sx={{ mt: 3, mb: 1, textAlign: 'center' }}>
          <Link
            component={RouterLink}
            to="/items"
            underline="hover"
            variant="body2"
            color="text.secondary"
            onClick={() => {
              if (!id) return;
              void trackSiteEvent({
                eventType: SITE_EVENT_INVENTORY_BROWSE_MORE_CLICK,
                subjectType: SITE_EVENT_SUBJECT_INVENTORY_ITEM,
                subjectId: id,
              });
            }}
          >
            {t('items.detail.browseMoreItems', 'Browse more items')} →
          </Link>
        </Box>
        </Box>
      </Container>
      <ItemDetailMobileOrderBar
        visible={showMobileStickyOrderBar}
        priceText={checkoutPriceText}
        orderLabel={t('common.orderNow', 'Order Now')}
        topRow={
          stickyRatingLabel ? (
            <Stack direction="row" spacing={1} alignItems="center" sx={{ width: 'max-content', pr: 1 }}>
              <Chip
                label={stickyRatingLabel}
                sx={{ minHeight: 32, fontWeight: 700 }}
                variant="outlined"
              />
            </Stack>
          ) : undefined
        }
        questionSlot={
          id ? (
            <PageShareMenu
              shareUrl={buildInventoryItemSeoShareUrl(id)}
              shareTitle={item.name}
              shareDescription={checkoutPriceText}
              renderTrigger={({ onOpen }) => (
                <ButtonBase
                  onClick={(e) => {
                    handleContactBeforeBuyTrack();
                    onOpen(e);
                  }}
                  sx={(theme) => ({
                    minHeight: 44,
                    px: 1,
                    borderRadius: 2,
                    color: alpha(theme.palette.text.primary, 0.75),
                    '&:hover': { color: theme.palette.text.primary },
                  })}
                >
                  <Typography
                    variant="caption"
                    component="span"
                    sx={{ textDecoration: 'underline', textUnderlineOffset: '3px' }}
                  >
                    {t('items.detail.stickyBar.question', 'A question before you buy?')}
                  </Typography>
                </ButtonBase>
              )}
            />
          ) : null
        }
        onOrder={handleOrderClick}
        aboveBottomNav={hasMobileBottomNav}
        onHeight={setOrderBarHeight}
      />
      <ProductInterestDialog
        open={interestOpen}
        businessInventoryId={inventoryItem.id}
        itemName={item.name}
        onClose={() => setInterestOpen(false)}
      />
      <AnonymousBuyNowDialog
        open={anonBuyNowOpen}
        inventoryItemId={inventoryItem.id}
        variantId={toCartVariantId(variantSel.selectedVariantId)}
        item={{
          title: item.name,
          imageUrl: primaryImage,
          priceText: displayPriceText,
          quantity: 1,
        }}
        variantSlot={
          <VariantSelector
            variants={variantSel.activeVariants}
            value={variantSel.selectedVariantId}
            onChange={variantSel.setSelectedVariantId}
            listingSellingPrice={inventoryItem.selling_price}
            priceOverrides={inventoryItem.variant_price_overrides}
            hasActiveDeal={inventoryItem.hasActiveDeal}
            originalPrice={inventoryItem.original_price}
            discountedPrice={inventoryItem.discounted_price}
            discountType={inventoryItem.deal_discount_type}
            discountValue={inventoryItem.deal_discount_value}
            currency={item.currency}
            disabled={false}
            formatCurrency={formatCurrency}
          />
        }
        onClose={() => setAnonBuyNowOpen(false)}
      />
      <Dialog
        open={imageLightboxOpen}
        onClose={() => setImageLightboxOpen(false)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { bgcolor: 'common.black' } }}
      >
        <IconButton
          aria-label={t('common.close', 'Close')}
          onClick={() => setImageLightboxOpen(false)}
          sx={{
            position: 'absolute',
            right: 8,
            top: 8,
            zIndex: 1,
            color: 'common.white',
          }}
        >
          <CloseIcon />
        </IconButton>
        <DialogContent sx={{ p: 0, pt: 5, bgcolor: 'common.black' }}>
          {selectedImageUrl ? (
            <>
              <ImageLightboxTapZones
                showTapZones={images.length > 1}
                onPrevious={goPrevGalleryImage}
                onNext={goNextGalleryImage}
                previousLabel={t('common.previous', 'Previous')}
                nextLabel={t('common.next', 'Next')}
                onTouchStart={itemDetailLightboxSwipe.onTouchStart}
                onTouchEnd={itemDetailLightboxSwipe.onTouchEnd}
              >
                <Box
                  component="img"
                  src={selectedImageUrl}
                  alt={item.name}
                  sx={{
                    width: '100%',
                    height: 'auto',
                    maxHeight: '70vh',
                    objectFit: 'contain',
                    display: 'block',
                    bgcolor: 'common.black',
                    touchAction: 'pan-y',
                  }}
                />
              </ImageLightboxTapZones>
              {images.length > 1 ? (
                <Stack
                  direction="row"
                  alignItems="center"
                  justifyContent="center"
                  spacing={2}
                  sx={{ py: 2, px: 2 }}
                >
                  <IconButton
                    onClick={goPrevGalleryImage}
                    sx={{ color: 'common.white' }}
                    aria-label={t('common.previous', 'Previous')}
                  >
                    <ChevronLeftIcon />
                  </IconButton>
                  <Typography variant="body2" sx={{ color: 'grey.300' }}>
                    {t(
                      'business.items.imageLightboxCounter',
                      '{{current}} of {{total}}',
                      {
                        current: selectedImageIndex + 1,
                        total: images.length,
                      }
                    )}
                  </Typography>
                  <IconButton
                    onClick={goNextGalleryImage}
                    sx={{ color: 'common.white' }}
                    aria-label={t('common.next', 'Next')}
                  >
                    <ChevronRightIcon />
                  </IconButton>
                </Stack>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <MarketPickerDialog
        open={marketPickerOpen}
        markets={markets}
        selectedCode={selectedMarket?.countryCode || 'CM'}
        selectedStateCode={selectedMarket?.stateCode || null}
        catalogContext="inventory"
        onSelect={(countryCode, stateCode) => {
          setMarket(countryCode, stateCode);
          setMarketPickerOpen(false);
        }}
        onClose={() => setMarketPickerOpen(false)}
      />
    </>
  );
}
