import SearchIcon from '@mui/icons-material/Search';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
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
import SEOHead from '../seo/SEOHead';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useOrders } from '../../hooks';
import { usePublicBrowserGeo } from '../../hooks/usePublicBrowserGeo';
import { useRestaurants } from '../../hooks/useRestaurants';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import ClientHomeOrdersStrip from '../common/ClientHomeOrdersStrip';
import FoodsMenuHero from '../foods/FoodsMenuHero';
import RestaurantListCard from '../restaurants/RestaurantListCard';
import FoodsEmptyStateIllustration from '../illustrations/FoodsEmptyStateIllustration';
import { useMarket } from '../../hooks/useMarket';
import { selectClientHomeOrders } from '../../utils/selectClientHomeOrders';
import type { RestaurantOrderMode } from '../../types/restaurants';
import { matchesRestaurantFilter } from '../../utils/restaurantFilters';

type ModeFilter = 'all' | 'open' | RestaurantOrderMode;

const FILTERS: Array<{ value: ModeFilter; key: string; fallback: string }> = [
  { value: 'all', key: 'restaurants.filter.all', fallback: 'All' },
  { value: 'open', key: 'restaurants.filter.openNow', fallback: 'Open now' },
  { value: 'delivery', key: 'restaurants.mode.delivery', fallback: 'Delivery' },
  { value: 'pickup', key: 'restaurants.mode.pickup', fallback: 'Pickup' },
  { value: 'eat_in', key: 'restaurants.mode.eatIn', fallback: 'Eat in' },
];


/**
 * Food section as restaurants (2026-12-16): one card per restaurant with preview
 * dishes and a link to its menu. Dish search (q) returns the restaurants that serve it.
 */
const FoodsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isAuthenticated } = useSessionAuth();
  const { selectedMarket } = useMarket();
  const { profile } = useUserProfileContext();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchDraft, setSearchDraft] = useState(searchParams.get('q') ?? '');
  const [filter, setFilter] = useState<ModeFilter>('all');
  const search = searchParams.get('q')?.trim() || undefined;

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

  const { restaurants, total, loading, loadingMore, error, hasMore, loadMore } = useRestaurants({
    search,
    anonymousOrigin: browserGeo,
  });

  useEffect(() => {
    setSearchDraft(searchParams.get('q') ?? '');
  }, [searchParams]);

  useEffect(() => {
    setFilter('all');
  }, [search, selectedMarket?.id]);

  const handleSearchSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      const next = new URLSearchParams();
      if (searchDraft.trim()) next.set('q', searchDraft.trim());
      setSearchParams(next, { replace: true });
    },
    [searchDraft, setSearchParams]
  );

  const clearSearch = useCallback(() => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const visible = useMemo(
    () => restaurants.filter((r) => matchesRestaurantFilter(r, filter)),
    [restaurants, filter]
  );

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loading || loadingMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) loadMore();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, loadMore]);

  const showEmpty = !loading && !error && visible.length === 0 && !hasMore;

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
              onTrackOrder={(order) => navigate('/orders/' + order.id)}
            />
          </Box>
        ) : null}
        <FoodsMenuHero />

        <Stack spacing={2} sx={{ mb: 3 }}>
          <Box component="form" onSubmit={handleSearchSubmit} role="search">
            <TextField
              fullWidth
              size="small"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder={t('restaurants.searchPlaceholder', 'Search a dish or a restaurant')}
              inputProps={{ 'aria-label': t('restaurants.searchPlaceholder', 'Search a dish or a restaurant') }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
          </Box>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }} role="group" aria-label={t('restaurants.filter.label', 'Filter restaurants')}>
            {FILTERS.map((option) => (
              <Chip
                key={option.value}
                label={t(option.key, option.fallback)}
                onClick={() => setFilter(option.value)}
                color={filter === option.value ? 'primary' : 'default'}
                variant={filter === option.value ? 'filled' : 'outlined'}
                aria-pressed={filter === option.value}
              />
            ))}
          </Box>
        </Stack>

        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}

        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', mb: 1.5, gap: 1 }}>
          <Typography variant="h5" component="h1" fontWeight={800}>
            {search
              ? t('restaurants.resultsFor', 'Restaurants for “{{q}}”', { q: search })
              : t('restaurants.nearYou', 'Restaurants near you')}
          </Typography>
          {!loading && total > 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
              {t('restaurants.count', '{{count}} restaurants', { count: total })}
            </Typography>
          ) : null}
        </Box>
        {search ? (
          <Button size="small" onClick={clearSearch} sx={{ mb: 1.5, px: 0 }}>
            {t('restaurants.clearSearch', 'Show all restaurants')}
          </Button>
        ) : null}

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress />
          </Box>
        ) : showEmpty ? (
          <Box sx={{ textAlign: 'center', py: 6 }}>
            <FoodsEmptyStateIllustration />
            <Typography variant="h6" sx={{ mt: 2 }}>
              {search
                ? t('restaurants.noMatches', 'No restaurants match your search')
                : filter !== 'all' && restaurants.length > 0
                  ? t('restaurants.noFilterMatches', 'No restaurants match this filter')
                  : t('foods.empty.noDishes', 'No restaurants near you yet')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {search
                ? t('restaurants.tryAgain', 'Try another dish or restaurant name.')
                : t('foods.empty.checkBack', 'Check back soon as restaurants join the platform.')}
            </Typography>
          </Box>
        ) : (
          <>
            <Box
              sx={{
                display: 'grid',
                gap: 2.5,
                gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
              }}
            >
              {visible.map((restaurant) => (
                <RestaurantListCard key={restaurant.business_location_id} restaurant={restaurant} />
              ))}
            </Box>
            {hasMore ? <Box ref={sentinelRef} sx={{ height: 1, width: '100%' }} /> : null}
            {hasMore && !loadingMore ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                <Button onClick={loadMore} variant="outlined">
                  {t('restaurants.showMore', 'Show more restaurants')}
                </Button>
              </Box>
            ) : null}
            {loadingMore ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
                <CircularProgress size={28} />
              </Box>
            ) : null}
          </>
        )}
      </Container>
    </>
  );
};

export default FoodsPage;
