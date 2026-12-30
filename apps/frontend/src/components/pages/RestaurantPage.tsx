import { MerchantDelayNote, MerchantPresenceLine } from '../store/MerchantPresenceLine';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { useCart } from '../../contexts/CartContext';
import type { CartItem } from '../../contexts/CartContext';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useLoginMethodDialog } from '../../hooks/useLoginMethodDialog';
import { usePublicBrowserGeo } from '../../hooks/usePublicBrowserGeo';
import { useApiClient } from '../../hooks/useApiClient';
import {
  clearRestaurantMenuCache,
  fetchRestaurantMenu,
  useRestaurantMenu,
} from '../../hooks/useRestaurants';
import { useTrackStorePageView } from '../../hooks/useTrackStorePageView';
import {
  dishBuyerPrice,
  offeredModes,
  type RestaurantDish,
  type RestaurantMenu,
  type RestaurantOrderMode,
} from '../../types/restaurants';
import { formatDistanceKm } from '../../utils/formatDistanceKm';
import { restaurantOpenLabel } from '../../utils/restaurantLabels';
import { msUntilRestaurantRefresh } from '../../utils/restaurantAvailabilityRefresh';
import { menuSectionTitle } from '../../utils/restaurantMenuSections';
import SEOHead from '../seo/SEOHead';
import MenuDishRow from '../restaurants/MenuDishRow';
import { RestaurantLogo, RestaurantOpenBadge } from '../restaurants/RestaurantListCard';
import { RestaurantAboutCard, RestaurantOrderCard } from '../restaurants/RestaurantSideCards';
import coverKitchen from '../../assets/restaurants/cover-kitchen.jpg';

export function sectionDomId(index: number): string {
  return 'menu-section-' + index;
}

export function sectionLabel(
  section: { name: string | null; name_en?: string | null; name_fr?: string | null },
  sectionCount: number,
  t: (k: string, f: string) => string,
  language?: string | null
): string {
  const fallback =
    sectionCount === 1 ? t('restaurants.menu', 'Menu') : t('restaurants.otherSection', 'Other');
  return menuSectionTitle(section, language, fallback);
}

type Props = {
  /** Menu already loaded by the store route, so the page does not request it again. */
  initialMenu?: RestaurantMenu | null;
};

const RestaurantPage: React.FC<Props> = ({ initialMenu }) => {
  const { businessId: locationId } = useParams<{ businessId: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const browserGeo = usePublicBrowserGeo(true);
  const fetched = useRestaurantMenu(locationId, {
    anonymousOrigin: browserGeo,
    enabled: !initialMenu,
  });
  const api = useApiClient();
  const [liveMenu, setLiveMenu] = useState<RestaurantMenu | null>(initialMenu ?? null);
  const menu = liveMenu ?? initialMenu ?? fetched.menu;
  const status = menu ? 'found' : initialMenu ? 'found' : fetched.status;

  useEffect(() => {
    setLiveMenu(initialMenu ?? fetched.menu);
  }, [fetched.menu, initialMenu]);

  useEffect(() => {
    const wait = msUntilRestaurantRefresh(menu);
    if (wait == null || !locationId) return;
    const timer = window.setTimeout(() => {
      clearRestaurantMenuCache();
      void fetchRestaurantMenu(api, locationId, browserGeo, true).then((data) => {
        if (data) setLiveMenu(data);
      });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [api, browserGeo, locationId, menu]);

  const { isAuthenticated } = useSessionAuth();
  const { openLoginDialog, loginMethodDialog } = useLoginMethodDialog();
  const { cartItems, addToCart, updateQuantity, removeFromCart } = useCart();

  const restaurant = menu?.restaurant;
  // Boost stats: count this restaurant page open (fire-and-forget, once per mount, not for owner/staff).
  useTrackStorePageView({
    locationId: restaurant?.business_location_id ?? null,
    businessId: restaurant?.business_id ?? null,
    ready: Boolean(restaurant?.business_location_id),
  });
  const modes = useMemo(() => offeredModes(restaurant?.order_modes), [restaurant?.order_modes]);
  const [modeChoice, setModeChoice] = useState<RestaurantOrderMode | null>(null);
  const mode: RestaurantOrderMode = modeChoice && modes.includes(modeChoice) ? modeChoice : modes[0] ?? 'delivery';

  const [activeSection, setActiveSection] = useState(0);
  const sectionRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [locationId]);

  const locationLines = useMemo(
    () =>
      restaurant
        ? cartItems.filter((line) => line.businessLocationId === restaurant.business_location_id)
        : [],
    [cartItems, restaurant]
  );
  const quantityOf = useCallback(
    (dish: RestaurantDish) =>
      locationLines
        .filter((line) => line.inventoryItemId === dish.inventory_item_id)
        .reduce((sum, line) => sum + line.quantity, 0),
    [locationLines]
  );

  const requireSignIn = useCallback(() => {
    if (isAuthenticated) return true;
    openLoginDialog();
    return false;
  }, [isAuthenticated, openLoginDialog]);

  const addDish = useCallback(
    (dish: RestaurantDish) => {
      if (restaurant?.orders_paused === true) return;
      if (!restaurant || !requireSignIn()) return;
      if (dish.food_availability?.is_available_now === false) return;
      const existing = locationLines.find(
        (line) => line.inventoryItemId === dish.inventory_item_id && !line.variantId
      );
      if (existing) {
        updateQuantity(existing.inventoryItemId, existing.quantity + 1, existing.variantId);
        return;
      }
      const { price, original } = dishBuyerPrice(dish, mode);
      const cartItem: CartItem = {
        inventoryItemId: dish.inventory_item_id,
        quantity: 1,
        businessId: restaurant.business_id,
        businessLocationId: restaurant.business_location_id,
        itemData: {
          name: dish.name,
          price: price ?? 0,
          currency: dish.currency || 'XAF',
          ...(dish.image_url ? { imageUrl: dish.image_url } : {}),
          ...(original != null ? { originalPrice: original } : {}),
          ...(dish.has_active_deal && price != null
            ? { discountedPrice: price, hasActiveDeal: true, ...(dish.deal_end_at ? { dealEndAt: dish.deal_end_at } : {}) }
            : {}),
          merchantCanAcceptOrders: restaurant.can_accept_orders,
        },
      };
      addToCart(cartItem);
    },
    [restaurant, requireSignIn, locationLines, updateQuantity, mode, addToCart]
  );

  const removeDish = useCallback(
    (dish: RestaurantDish) => {
      const line = locationLines.find((l) => l.inventoryItemId === dish.inventory_item_id);
      if (!line) return;
      if (line.quantity <= 1) removeFromCart(line.inventoryItemId, line.variantId);
      else updateQuantity(line.inventoryItemId, line.quantity - 1, line.variantId);
    },
    [locationLines, removeFromCart, updateQuantity]
  );

  const scrollToSection = (index: number) => {
    setActiveSection(index);
    sectionRefs.current[index]?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  if (status === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!menu || !restaurant) {
    return (
      <Container maxWidth="sm" sx={{ py: 6, textAlign: 'center' }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          {status === 'error'
            ? t('restaurants.loadError', 'We couldn’t load this restaurant. Please try again.')
            : t('restaurants.notFound', 'This restaurant isn’t available right now.')}
        </Typography>
        <Button component={RouterLink} to="/foods" variant="outlined">
          {t('restaurants.backToFood', 'Back to Food')}
        </Button>
      </Container>
    );
  }

  const name = restaurant.name?.trim() || restaurant.business_name?.trim() || t('stores.unnamed', 'Store');
  const km = formatDistanceKm(restaurant.distance_meters);
  const meta = [
    restaurant.cuisine_label?.trim() || null,
    restaurant.city?.trim() || null,
    km ? t('foods.distanceFromYou', '{{km}} km from you', { km }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const openLabel = restaurantOpenLabel(restaurant, t, i18n.language);
  const cover = menu.sections.flatMap((s) => s.dishes).find((d) => d.image_url)?.image_url ?? coverKitchen;
  const sections = menu.sections.filter((s) => s.dishes.length > 0);
  const currency =
    locationLines[0]?.itemData.currency || sections[0]?.dishes[0]?.currency || 'XAF';
  const canOrder =
    restaurant.can_accept_orders !== false && restaurant.orders_paused !== true;

  const modeText = (m: RestaurantOrderMode) =>
    m === 'pickup'
      ? t('restaurants.mode.pickup', 'Pickup')
      : m === 'eat_in'
        ? t('restaurants.mode.eatIn', 'Eat in')
        : t('restaurants.mode.delivery', 'Delivery');
  const modeHint = (m: RestaurantOrderMode) => {
    const mins = sections[0]?.dishes[0]?.preparation_minutes;
    if (m === 'delivery') return null;
    if (m === 'eat_in') return t('restaurants.eatInHint', 'Eat at the restaurant');
    return mins ? t('restaurants.readyIn', 'Ready in ~{{min}} min', { min: mins }) : null;
  };

  return (
    <>
      <SEOHead title={name} description={meta || name} />
      <Container maxWidth="lg" sx={{ py: { xs: 1.5, md: 3 } }}>
        <Button
          component={RouterLink}
          to="/foods"
          startIcon={<ArrowBackIcon />}
          size="small"
          sx={{ mb: 1.5, fontWeight: 700 }}
        >
          {t('restaurants.backToRestaurants', 'Food / Restaurants')}
        </Button>

        <Box sx={{ position: 'relative', mb: { xs: 5, md: 6 } }}>
          <Box sx={{ borderRadius: 3, overflow: 'hidden', aspectRatio: { xs: '2.4 / 1', md: '4.6 / 1' }, bgcolor: '#1c1410' }}>
            <Box component="img" src={cover} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </Box>
          <Box sx={{ position: 'absolute', left: { xs: 16, md: 24 }, bottom: { xs: -36, md: -40 } }}>
            <RestaurantLogo name={name} logoUrl={restaurant.logo_url} size={80} />
          </Box>
        </Box>

        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 2, justifyContent: 'space-between', mb: 2 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h4" component="h1" fontWeight={800} sx={{ overflowWrap: 'anywhere' }}>
              {name}
            </Typography>
            {meta ? (
              <Typography color="text.secondary" sx={{ mt: 0.5 }}>{meta}</Typography>
            ) : null}
            {openLabel ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75, flexWrap: 'wrap' }}>
                <RestaurantOpenBadge restaurant={restaurant} />
              </Box>
            ) : null}
            <MerchantPresenceLine presence={restaurant.presence} sx={{ mt: 0.75 }} />
            <MerchantDelayNote source={restaurant} sx={{ mt: 0.75, maxWidth: 560 }} />
          </Box>
          {modes.length > 1 ? (
            <ToggleButtonGroup
              exclusive
              value={mode}
              onChange={(_, next: RestaurantOrderMode | null) => next && setModeChoice(next)}
              aria-label={t('restaurants.howToGetOrder', 'How you’ll get your order')}
              sx={{ alignSelf: { xs: 'stretch', md: 'flex-start' }, bgcolor: '#F3F4F6', borderRadius: 2, p: 0.5 }}
            >
              {modes.map((m) => (
                <ToggleButton
                  key={m}
                  value={m}
                  sx={{
                    flex: 1,
                    flexDirection: 'column',
                    whiteSpace: 'nowrap',
                    minWidth: { xs: 0, sm: 104 },
                    border: 0,
                    borderRadius: 1.5,
                    px: { xs: 1, sm: 2 },
                    py: 0.75,
                    textTransform: 'none',
                    '&.Mui-selected': { bgcolor: '#fff', color: '#0A4FB5', boxShadow: 1 },
                  }}
                >
                  <Typography component="span" fontWeight={800} variant="body2" sx={{ whiteSpace: "nowrap" }}>{modeText(m)}</Typography>
                  {modeHint(m) ? (
                    <Typography component="span" variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{modeHint(m)}</Typography>
                  ) : null}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          ) : modes.length === 1 ? (
            <Chip label={modeText(modes[0])} sx={{ alignSelf: 'flex-start', bgcolor: '#E8F0FC', color: '#0A4FB5', fontWeight: 700 }} />
          ) : null}
        </Box>

        {restaurant.orders_paused ? (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t(
              'restaurants.pausedNow',
              'Temporarily not accepting orders. You can still browse the menu.'
            )}
          </Alert>
        ) : restaurant.is_open_now === false ? (
          <Alert severity="info" sx={{ mb: 2 }}>
            {openLabel?.detail
              ? t('restaurants.closedNowDetail', 'Closed now. {{detail}}. You can still browse the menu.', { detail: openLabel.detail })
              : t('restaurants.closedNow', 'Closed now. You can still browse the menu.')}
          </Alert>
        ) : null}

        {sections.length > 1 ? (
          <Box
            sx={{
              display: 'flex',
              gap: 1,
              overflowX: 'auto',
              py: 1,
              mb: 1,
              position: 'sticky',
              top: 0,
              bgcolor: 'background.default',
              zIndex: 2,
            }}
            role="tablist"
            aria-label={t('restaurants.menuSections', 'Menu sections')}
          >
            {sections.map((section, index) => (
              <Chip
                key={section.id ?? 'other'}
                role="tab"
                aria-selected={activeSection === index}
                label={sectionLabel(section, sections.length, t, i18n.language)}
                onClick={() => scrollToSection(index)}
                color={activeSection === index ? 'primary' : 'default'}
                variant={activeSection === index ? 'filled' : 'outlined'}
              />
            ))}
          </Box>
        ) : null}

        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 320px' }, alignItems: 'start' }}>
          <Box>
            {sections.map((section, index) => (
              <Box
                key={section.id ?? 'other'}
                component="section"
                id={sectionDomId(index)}
                ref={(el: HTMLElement | null) => {
                  sectionRefs.current[index] = el;
                }}
                sx={{ mb: 3, scrollMarginTop: 64 }}
              >
                <Typography variant="h6" component="h2" fontWeight={800} sx={{ mb: 0.5 }}>
                  {sectionLabel(section, sections.length, t, i18n.language)}
                </Typography>
                <Box sx={{ display: 'grid', columnGap: 4, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' } }}>
                  {section.dishes.map((dish) => (
                    <MenuDishRow
                      key={dish.inventory_item_id}
                      dish={dish}
                      mode={mode}
                      quantity={quantityOf(dish)}
                      canOrder={canOrder}
                      onAdd={addDish}
                      onRemove={removeDish}
                    />
                  ))}
                </Box>
              </Box>
            ))}
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, position: { md: 'sticky' }, top: { md: 64 } }}>
            <RestaurantOrderCard
              lines={locationLines}
              mode={mode}
              currency={currency}
              signedIn={isAuthenticated}
              onSignIn={openLoginDialog}
              onAdd={(line) => {
                if (restaurant.orders_paused === true) return;
                updateQuantity(line.inventoryItemId, line.quantity + 1, line.variantId);
              }}
              onRemove={(line) =>
                line.quantity <= 1
                  ? removeFromCart(line.inventoryItemId, line.variantId)
                  : updateQuantity(line.inventoryItemId, line.quantity - 1, line.variantId)
              }
            />
            <RestaurantAboutCard restaurant={restaurant} />
          </Box>
        </Box>
        {/* Phone: keep the order one tap away. */}
        {locationLines.length > 0 ? (
          <Box sx={{ display: { xs: 'block', md: 'none' }, position: 'sticky', bottom: 12, mt: 2 }}>
            <Button
              fullWidth
              variant="contained"
              size="large"
              onClick={() => (isAuthenticated ? navigate('/cart') : openLoginDialog())}
              sx={{ bgcolor: '#0A4FB5', fontWeight: 800, borderRadius: 2, boxShadow: 4 }}
            >
              {t('restaurants.viewOrder', 'View your order')} · {locationLines.reduce((s, l) => s + l.quantity, 0)}
            </Button>
          </Box>
        ) : null}
      </Container>
      {loginMethodDialog}
    </>
  );
};

export default RestaurantPage;
