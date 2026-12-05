import SearchIcon from '@mui/icons-material/Search';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthGate } from '../../contexts/AuthGateContext';
import { useAuthFunnelTracking } from '../../hooks/useAuthFunnelTracking';
import SEOHead from '../seo/SEOHead';
import { useCart } from '../../contexts/CartContext';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useCatalogVariantFlow } from '../../hooks/useCatalogVariantFlow';
import { useFoodSubCategories } from '../../hooks/useFoodSubCategories';
import { useCatalogStores } from '../../hooks/useCatalogStores';
import { useOrders } from '../../hooks';
import { usePublicBrowserGeo } from '../../hooks/usePublicBrowserGeo';
import {
  InventoryItem,
  InventorySortMode,
  useInventoryItems,
} from '../../hooks/useInventoryItems';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import CatalogVariantPickerDialog from '../common/CatalogVariantPickerDialog';
import ClientHomeOrdersStrip from '../common/ClientHomeOrdersStrip';
import DashboardItemCard from '../common/DashboardItemCard';
import { RecentlyViewedRail } from '../catalog-experience/RecentlyViewedRail';
import FoodsMenuHero from '../foods/FoodsMenuHero';
import { RestaurantCarousel } from '../foods/RestaurantCarousel';
import RestaurantCard from '../foods/RestaurantCard';
import FoodsEmptyStateIllustration from '../illustrations/FoodsEmptyStateIllustration';
import { useMarket } from '../../hooks/useMarket';
import { selectClientHomeOrders } from '../../utils/selectClientHomeOrders';
import { formatMoney, isFcfaCurrency } from '../../utils/money';

const PAGE_SIZE = 24;

const FOOD_SORTS: Array<{ value: InventorySortMode; labelKey: string; fallback: string }> = [
  { value: 'relevance', labelKey: 'foods.sort.relevance', fallback: 'Best match' },
  { value: 'fastest', labelKey: 'foods.sort.nearMe', fallback: 'Near me' },
  { value: 'cheapest', labelKey: 'foods.sort.cheapest', fallback: 'Lowest price' },
  { value: 'top_rated', labelKey: 'foods.sort.topRated', fallback: 'Top rated' },
];

const FOODS_GRID_SX = {
  display: 'grid',
  gap: 2,
  gridTemplateColumns: {
    xs: 'repeat(2, minmax(0, 1fr))',
    sm: 'repeat(2, minmax(0, 1fr))',
    md: 'repeat(3, minmax(0, 1fr))',
    lg: 'repeat(4, minmax(0, 1fr))',
  },
} as const;

/**
 * Restaurant menu browsing. Dishes being served now come first, and each card
 * shows whether the kitchen is open, so a shopper can tell at a glance what
 * they can actually order.
 */
const FoodsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { loginWithRedirectTracked } = useAuthFunnelTracking('foods_page');
  const { flagOn, requireAuth } = useAuthGate();
  const { isAuthenticated } = useSessionAuth();
  const { selectedMarket } = useMarket();
  const { profile } = useUserProfileContext();
  const { addToCart } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchDraft, setSearchDraft] = useState(searchParams.get('q') ?? '');
  const [page, setPage] = useState(1);

  const search = searchParams.get('q')?.trim() || undefined;
  const subcategory = searchParams.get('subcategory')?.trim() || undefined;
  const sort = (searchParams.get('sort') as InventorySortMode) || 'relevance';
  const showingAllRestaurants = searchParams.get('view') === 'restaurants';

  const isClientUser =
    isAuthenticated && profile?.client !== null && profile?.client !== undefined;
  const { orders } = useOrders({ enabled: isAuthenticated && isClientUser });
  const homeOrdersSelection = useMemo(() => {
    if (!isClientUser || !orders?.length) {
      return { selected: [], totalActive: 0 };
    }
    return selectClientHomeOrders(orders, { lane: 'food' });
  }, [isClientUser, orders]);
  const browserGeo = usePublicBrowserGeo(true);
  const { subCategories } = useFoodSubCategories();

  const {
    stores: restaurantPreview,
    loading: restaurantPreviewLoading,
  } = useCatalogStores({
    limit: 12,
    anonymousOrigin: browserGeo,
    foodOnly: true,
    enabled: !showingAllRestaurants,
  });

  const {
    stores,
    loading: restaurantsLoading,
    error: restaurantsError,
  } = useCatalogStores({
    limit: 50,
    search,
    anonymousOrigin: browserGeo,
    foodOnly: true,
    enabled: showingAllRestaurants,
  });

  const {
    inventoryItems,
    loading,
    loadingMore,
    error,
    pagination,
  } = useInventoryItems({
    enabled: !showingAllRestaurants,
    food_only: true,
    page,
    limit: PAGE_SIZE,
    search,
    subcategory,
    sort,
    anonymousOrigin: browserGeo,
  });

  useEffect(() => {
    setPage(1);
  }, [search, subcategory, sort, selectedMarket?.id, showingAllRestaurants]);

  const updateParam = useCallback(
    (key: string, value?: string) => {
      const next = new URLSearchParams(searchParams);
      if (value) next.set(key, value);
      else next.delete(key);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const handleSearchSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      updateParam('q', searchDraft.trim() || undefined);
    },
    [searchDraft, updateParam]
  );

  const openAllRestaurants = useCallback(() => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams({ view: 'restaurants' }), { replace: true });
  }, [setSearchParams]);

  const backToDishes = useCallback(() => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const variantFlow = useCatalogVariantFlow({
    onCartBuilt: (cartItem) => addToCart(cartItem),
    requireAuth: (run) => {
      if (isAuthenticated) {
        return requireAuth({ context: 'foods_cart', entry: 'foods_order', run });
      }
      if (flagOn) {
        return requireAuth({ context: 'foods_cart', entry: 'foods_order', run });
      }
      void loginWithRedirectTracked('foods_order');
      return false;
    },
  });

  const handleOrderClick = useCallback(
    (item: InventoryItem, selectionId?: string | null) => {
      variantFlow.requestOrder(item, selectionId);
    },
    [variantFlow]
  );

  const handleAddToCart = useCallback(
    (item: InventoryItem, selectionId?: string | null) => {
      variantFlow.requestAddToCart(item, selectionId);
    },
    [variantFlow]
  );

  const formatCurrency = useCallback((amount: number, currency = 'XAF') => {
    if (isFcfaCurrency(currency)) return formatMoney(amount, currency);
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).format(amount);
  }, []);

  const totalPages = pagination?.totalPages ?? 1;
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || page >= totalPages || loading || loadingMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) setPage((prev) => prev + 1);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [page, totalPages, loading, loadingMore]);

  const hasFilters = Boolean(search || subcategory);
  const showEmptyState = !showingAllRestaurants && !loading && inventoryItems.length === 0;
  const showRestaurantEmpty =
    showingAllRestaurants && !restaurantsLoading && stores.length === 0;

  const sortChips = useMemo(
    () =>
      FOOD_SORTS.map((option) => (
        <Chip
          key={option.value}
          label={t(option.labelKey, option.fallback)}
          onClick={() =>
            updateParam(
              'sort',
              option.value === 'relevance' ? undefined : option.value
            )
          }
          color={sort === option.value ? 'primary' : 'default'}
          variant={sort === option.value ? 'filled' : 'outlined'}
          size="small"
        />
      )),
    [sort, t, updateParam]
  );

  return (
    <>
      <SEOHead
        title={t('foods.seo.title', 'Order food from local restaurants')}
        description={t(
          'foods.seo.description',
          'Browse cooked meals from restaurants near you and order while the kitchen is open.'
        )}
      />
      <Container maxWidth="lg" sx={{ py: { xs: 2, md: 4 } }}>
        {isClientUser && homeOrdersSelection.selected.length > 0 ? (
          <Box sx={{ mb: 2 }}>
            <ClientHomeOrdersStrip
              orders={homeOrdersSelection.selected}
              totalActive={homeOrdersSelection.totalActive}
              onTrackOrder={(order) => navigate(`/orders/${order.id}`)}
            />
          </Box>
        ) : null}
        <FoodsMenuHero />

        {!showingAllRestaurants && !hasFilters ? (
          <RecentlyViewedRail
            surface="food"
            actions={{
              formatCurrency,
              onOrderClick: handleOrderClick,
              onAddToCart: handleAddToCart,
              isPublicView: !isAuthenticated,
              canOrder: !isAuthenticated || isClientUser,
              showCartButtons: isAuthenticated && isClientUser,
              loginButtonText: t('public.items.login', 'Sign In to Order'),
              orderButtonText: t('common.orderNow', 'Order Now'),
              addToCartButtonText: t('cart.addToCart', 'Add to Cart'),
              buyNowButtonText: t('cart.buyNow', 'Buy Now'),
            }}
          />
        ) : null}

        <Stack spacing={2} sx={{ mb: 3 }}>
          <Box component="form" onSubmit={handleSearchSubmit}>
            <TextField
              fullWidth
              size="small"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder={
                showingAllRestaurants
                  ? t('foods.restaurants.searchPlaceholder', 'Search restaurants')
                  : t('foods.searchPlaceholder', 'Search dishes')
              }
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
          </Box>

          {showingAllRestaurants ? (
            <Chip
              label={t('foods.restaurants.backToDishes', 'Back to dishes')}
              onClick={backToDishes}
              variant="outlined"
              sx={{ alignSelf: 'flex-start' }}
            />
          ) : (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>{sortChips}</Box>
          )}

          {!showingAllRestaurants && subCategories.length > 0 && (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Chip
                label={t('foods.allDishes', 'All dishes')}
                onClick={() => updateParam('subcategory', undefined)}
                color={!subcategory ? 'primary' : 'default'}
                variant={!subcategory ? 'filled' : 'outlined'}
                size="small"
              />
              {subCategories.map((option) => (
                <Chip
                  key={option.id}
                  label={option.name}
                  onClick={() => updateParam('subcategory', option.name)}
                  color={subcategory === option.name ? 'primary' : 'default'}
                  variant={subcategory === option.name ? 'filled' : 'outlined'}
                  size="small"
                />
              ))}
            </Box>
          )}
        </Stack>

        {(showingAllRestaurants ? restaurantsError : error) && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {showingAllRestaurants ? restaurantsError : error}
          </Alert>
        )}

        {!showingAllRestaurants && !restaurantPreviewLoading ? (
          <RestaurantCarousel stores={restaurantPreview} onMore={openAllRestaurants} />
        ) : null}
        {!showingAllRestaurants && restaurantPreviewLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
            <CircularProgress size={28} />
          </Box>
        ) : null}

        {!showingAllRestaurants ? (
          <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1.5 }}>
            {t('foods.catalogTitle', 'Available dishes')}
          </Typography>
        ) : null}

        {showingAllRestaurants ? (
          restaurantsLoading && stores.length === 0 ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
              <CircularProgress />
            </Box>
          ) : showRestaurantEmpty ? (
            <Box sx={{ textAlign: 'center', py: 6 }}>
              <FoodsEmptyStateIllustration />
              <Typography variant="h6" sx={{ mt: 2 }}>
                {search
                  ? t('foods.restaurants.noMatches', 'No restaurants match your search')
                  : t('foods.empty.noDishes', 'No restaurants near you yet')}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {search
                  ? t('foods.restaurants.tryAgain', 'Try another restaurant name.')
                  : t(
                      'foods.empty.checkBack',
                      'Check back soon as restaurants join the platform.'
                    )}
              </Typography>
            </Box>
          ) : (
            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: '1fr 1fr 1fr' },
              }}
            >
              {stores.map((store) => (
                <RestaurantCard key={store.business_location_id} store={store} />
              ))}
            </Box>
          )
        ) : loading && inventoryItems.length === 0 ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress />
          </Box>
        ) : showEmptyState ? (
          <Box sx={{ textAlign: 'center', py: 6 }}>
            <FoodsEmptyStateIllustration />
            <Typography variant="h6" sx={{ mt: 2 }}>
              {hasFilters
                ? t('foods.empty.noMatches', 'No dishes match your search')
                : t('foods.empty.noDishes', 'No restaurants near you yet')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {hasFilters
                ? t(
                    'foods.empty.tryAgain',
                    'Try another dish name or clear the filters.'
                  )
                : t(
                    'foods.empty.checkBack',
                    'Check back soon as restaurants join the platform.'
                  )}
            </Typography>
          </Box>
        ) : (
          <>
            <Box sx={FOODS_GRID_SX}>
              {inventoryItems.map((inventoryItem) => (
                <DashboardItemCard
                  key={inventoryItem.id}
                  item={inventoryItem}
                  viewsCount={inventoryItem.viewsCount}
                  formatCurrency={formatCurrency}
                  onOrderClick={handleOrderClick}
                  onAddToCart={handleAddToCart}
                  estimatedDistance={inventoryItem.distance_text}
                  isPublicView={!isAuthenticated}
                  canOrder={!isAuthenticated || isClientUser}
                  showCartButtons={isAuthenticated && isClientUser}
                  loginButtonText={t('public.items.login', 'Sign In to Order')}
                  orderButtonText={t('common.orderNow', 'Order Now')}
                  addToCartButtonText={t('cart.addToCart', 'Add to Cart')}
                  buyNowButtonText={t('cart.buyNow', 'Buy Now')}
                />
              ))}
            </Box>

            {page < totalPages && (
              <Box ref={sentinelRef} sx={{ height: 1, width: '100%' }} />
            )}
            {loadingMore && (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
                <CircularProgress size={28} />
              </Box>
            )}
          </>
        )}
      </Container>

      <CatalogVariantPickerDialog
        open={variantFlow.pickerOpen}
        item={variantFlow.pickerItem}
        onClose={variantFlow.closePicker}
        onConfirm={variantFlow.onPickerConfirm}
        confirmLabel={variantFlow.confirmLabel}
        formatCurrency={formatCurrency}
      />
    </>
  );
};

export default FoodsPage;
