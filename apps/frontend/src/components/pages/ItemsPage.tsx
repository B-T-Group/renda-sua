import { useSessionAuth } from '../../contexts/SessionAuthContext';
import {
    Assignment,
    Inventory,
    LocalShipping,
    Search as SearchIcon,
} from '@mui/icons-material';
import {
    Alert,
    Box,
    Button,
    Chip,
    CircularProgress,
    Container,
    Paper,
    Typography,
    useMediaQuery,
    useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useCart } from '../../contexts/CartContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { useOrders } from '../../hooks';
import {
    InventoryItem,
    InventorySortMode,
    useInventoryItems,
} from '../../hooks/useInventoryItems';
import { useLoginMethodDialog } from '../../hooks/useLoginMethodDialog';
import { useNearbyAgents } from '../../hooks/useNearbyAgents';
import { usePublicBrowserGeoSettled } from '../../hooks/usePublicBrowserGeo';
import { useTrackItemView } from '../../hooks/useTrackItemView';
import { useMetaAddToCartTrack } from '../../hooks/useMetaAddToCartTrack';
import { CatalogShortcutButton } from '../catalog/CatalogShortcutButton';
import { useClientFlags } from '../../hooks/useClientFlags';
import {
  catalogGeoQueryParams,
  useCatalogGeoParams,
} from '../../hooks/useCatalogGeoParams';
import { useSearchRecovery } from '../../hooks/useSearchRecovery';
import { CatalogExperience } from '../catalog-experience/CatalogExperience';
import CatalogSortControl from '../common/CatalogSortControl';
import EmptySearchRecovery, { SearchCorrectionBanner } from '../common/EmptySearchRecovery';
import { requestAssistantAttention } from '../assistant/AssistantLauncher';
import {
  SITE_EVENT_INVENTORY_SORT_SELECT,
  SITE_EVENT_SEARCH_RESULTS_SHOWN,
  SITE_EVENT_SEARCH_SORT_CHANGED,
  SITE_EVENT_SEARCH_EMPTY_SHOWN,
  SITE_EVENT_SEARCH_EMPTY_RUNG_CLICKED,
  SITE_EVENT_SEARCH_FILTER_REMOVED_FROM_EMPTY,
  SITE_EVENT_CARD_RATING_SHOWN,
  useTrackSiteEvent,
} from '../../hooks/useTrackSiteEvent';
import {
  metaPixelContentCategoryFromItem,
  metaPixelGoogleProductCategoryFromItem,
} from '../../utils/metaPixelContentCategory';
import type { CartItem } from '../../contexts/CartContext';
import { useCatalogVariantFlow } from '../../hooks/useCatalogVariantFlow';
import CatalogVariantPickerDialog from '../common/CatalogVariantPickerDialog';
import {
  filterExcludedCatalogItems,
  pickUniqueCatalogItems,
} from '../../utils/catalogSectionDedup';
import AddressAlert from '../common/AddressAlert';
import AppDownloadBanner from '../common/AppDownloadBanner';
import InGridAppPromoTile from '../common/InGridAppPromoTile';
import DashboardItemCard from '../common/DashboardItemCard';
import ItemCardSkeleton from '../common/ItemCardSkeleton';
import { FeaturedCollectionsRow } from '../common/FeaturedCollectionsRow';
import { CategoryShelves } from '../catalog/CategoryShelves';
import { buildCategoryShelves } from '../../utils/categoryShelves';
import BrowseStoresStrip from '../common/BrowseStoresStrip';
import { useCollections } from '../../hooks/useCollections';
import { useCatalogStores } from '../../hooks/useCatalogStores';
import ItemsPageFilter, {
    ItemsPageFilterState,
} from '../common/ItemsPageFilter';
import ClientHomeOrdersStrip from '../common/ClientHomeOrdersStrip';
import AssistantHomeEntry from '../common/AssistantHomeEntry';
import OrderActionCard from '../common/OrderActionCard';
import StatusBadge from '../common/StatusBadge';
import { TrackOrderModal } from '../dialogs/TrackOrderModal';
import SEOHead from '../seo/SEOHead';
import { catalogSearchShouldFocus } from '../../utils/catalogSearchFocus';
import { selectClientHomeOrders } from '../../utils/selectClientHomeOrders';
import { CLIENT_SHOP_HOME_ORDERS_FILTER } from '../../utils/orderListGrouping';
import type { Order } from '../../hooks/useOrders';
import { useMarket } from '../../hooks/useMarket';
import { formatMoney } from '../../utils/money';

/** Same columns/gap as the main catalog grid below curated sections. */
const ITEMS_CATALOG_GRID_SX = {
  display: 'grid',
  gridTemplateColumns: {
    xs: '1fr',
    sm: 'repeat(2, 1fr)',
    md: 'repeat(3, 1fr)',
    lg: 'repeat(4, 1fr)',
  },
  gap: 3,
  width: '100%',
  minWidth: 0,
} as const;

/** Placeholder cards shown while the first catalog page loads. */
const ITEMS_CATALOG_SKELETON_COUNT = 8;

/** Server page size for the main catalog grid (reduces payload and DOM). */
const ITEMS_CATALOG_PAGE_SIZE = 25;
/** Sample used only for filter dropdown options and top category chips (not the grid). */
const INVENTORY_FACET_SAMPLE_LIMIT = 250;

function CatalogSection({
  title,
  subtitle,
  items,
  loading,
  formatCurrency,
  onOrderClick,
  onAddToCart,
  isPublicView,
  canOrder,
  showCartButtons,
  loginButtonText,
  orderButtonText,
  addToCartButtonText,
  buyNowButtonText,
  seeAllLabel,
  onSeeAll,
}: {
  title: string;
  subtitle?: string;
  items: InventoryItem[];
  loading: boolean;
  formatCurrency: (amount: number, currency?: string) => string;
  onOrderClick: (
    item: InventoryItem,
    selectionId?: string | null
  ) => void;
  onAddToCart: (
    item: InventoryItem,
    selectionId?: string | null
  ) => void;
  isPublicView: boolean;
  canOrder: boolean;
  showCartButtons: boolean;
  loginButtonText: string;
  orderButtonText: string;
  addToCartButtonText: string;
  buyNowButtonText: string;
  seeAllLabel?: string;
  onSeeAll?: () => void;
}) {
  if (!loading && items.length === 0) return null;

  return (
    <Box
      sx={{
        mb: 2.5,
        width: '100%',
        minWidth: 0,
      }}
    >
      <Box
        sx={{
          mb: 1.5,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Box>
          <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 0.25 }}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          ) : null}
        </Box>
        {onSeeAll && seeAllLabel ? (
          <Button size="small" onClick={onSeeAll} sx={{ flexShrink: 0 }}>
            {seeAllLabel}
          </Button>
        ) : null}
      </Box>
      <Box sx={ITEMS_CATALOG_GRID_SX}>
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <Box key={i} sx={{ minWidth: 0 }}>
                <ItemCardSkeleton />
              </Box>
            ))
          : items.slice(0, 8).map((inventoryItem) => (
              <Box key={inventoryItem.id} sx={{ minWidth: 0 }}>
                <DashboardItemCard
                  item={inventoryItem}
                  viewsCount={inventoryItem.viewsCount}
                  formatCurrency={formatCurrency}
                  onOrderClick={onOrderClick}
                  onAddToCart={onAddToCart}
                  estimatedDistance={inventoryItem.distance_text}
                  isPublicView={isPublicView}
                  canOrder={canOrder}
                  showCartButtons={showCartButtons}
                  loginButtonText={loginButtonText}
                  orderButtonText={orderButtonText}
                  addToCartButtonText={addToCartButtonText}
                  buyNowButtonText={buyNowButtonText}
                />
              </Box>
            ))}
      </Box>
    </Box>
  );
}

const DISCOVERY_SORTS = ['recommended', 'relevance', 'popular', 'rating', 'newest'] as const;
type DiscoverySort = (typeof DISCOVERY_SORTS)[number];

const ItemsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const searchTerm = useMemo(() => {
    return new URLSearchParams(location.search).get('search') ?? '';
  }, [location.search]);
  const setSearchTerm = useCallback(
    (value: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!value) next.delete('search');
          else next.set('search', value);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const { isAuthenticated, user } = useSessionAuth();
  const { selectedMarket } = useMarket();
  const { openLoginDialog, loginMethodDialog } = useLoginMethodDialog();
  const { profile } = useUserProfileContext();
  const { addToCart } = useCart();
  const collectionSlug = useMemo(() => {
    return new URLSearchParams(location.search).get('collection') ?? '';
  }, [location.search]);
  const categoryFromUrl = useMemo(() => {
    return new URLSearchParams(location.search).get('category') ?? '';
  }, [location.search]);

  const [filters, setFilters] = useState<ItemsPageFilterState>(() => ({
    category:
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('category') ?? ''
        : '',
    subcategory: '',
    brand: '',
    business: '',
    collection:
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('collection') ?? ''
        : '',
  }));

  useEffect(() => {
    if (collectionSlug !== filters.collection) {
      setFilters((f) => ({ ...f, collection: collectionSlug }));
    }
  }, [collectionSlug]);

  useEffect(() => {
    if (categoryFromUrl === filters.category) return;
    setFilters((current) => ({
      ...current,
      category: categoryFromUrl,
      subcategory: '',
    }));
  }, [categoryFromUrl]);

  useEffect(() => {
    const current = new URLSearchParams(location.search).get('category') ?? '';
    if (current === filters.category) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (filters.category) next.set('category', filters.category);
        else next.delete('category');
        return next;
      },
      { replace: true }
    );
  }, [filters.category, location.search, setSearchParams]);

  const handleFiltersChange = useCallback(
    (next: ItemsPageFilterState) => {
      setFilters(next);
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next.collection.trim()) {
            params.set('collection', next.collection.trim());
          } else {
            params.delete('collection');
          }
          return params;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );
  const [currentPage, setCurrentPage] = useState(1);
  // Legacy sort (flag off, unchanged). Also holds quick-pick modes such as 'deals'.
  const [sort, setSort] = useState<InventorySortMode>('relevance');
  const [businessLocationId, setBusinessLocationId] = useState<string | null>(
    null
  );
  const [trackOrderId, setTrackOrderId] = useState<string | null>(null);
  const { flags: clientFlags } = useClientFlags();
  const discoveryEnabled = clientFlags.discovery_sort_v1;
  const { recovery, fetchRecovery, reset: resetRecovery } = useSearchRecovery();
  // R1: corrected query auto-applied; forceOriginal = "Search instead for ..." (never re-corrects).
  const [correction, setCorrection] = useState<{ original: string; corrected: string } | null>(null);
  const [forceOriginal, setForceOriginal] = useState(false);

  const { coords: browserGeo, settled: browserGeoSettled } =
    usePublicBrowserGeoSettled(true);
  const { trackSiteEvent } = useTrackSiteEvent();
  const catalogGeo = useCatalogGeoParams();

  const inventorySearch =
    searchTerm.trim() !== '' ? searchTerm.trim() : undefined;

  // Discovery sort (#342, flag on only). URL `?sort=` holds the user's choice; omitted = default.
  const discoveryDefaultSort: DiscoverySort = inventorySearch ? 'relevance' : 'recommended';
  const urlDiscoverySort = useMemo(() => {
    const param = new URLSearchParams(location.search).get('sort');
    return param && (DISCOVERY_SORTS as readonly string[]).includes(param)
      ? (param as DiscoverySort)
      : null;
  }, [location.search]);
  const currentDiscoverySort: DiscoverySort = (() => {
    const chosen = urlDiscoverySort ?? discoveryDefaultSort;
    if (chosen === 'recommended' && inventorySearch) return 'relevance';
    if (chosen === 'relevance' && !inventorySearch) return 'recommended';
    return chosen;
  })();
  // Legacy quick picks (deals, nearest, ...) bypass discovery sorts, as in the API contract.
  const requestSort: InventorySortMode =
    discoveryEnabled && sort === 'relevance' ? currentDiscoverySort : sort;

  const handleDiscoverySortChange = useCallback(
    (newSort: InventorySortMode) => {
      const next = newSort as DiscoverySort;
      void trackSiteEvent({
        eventType: SITE_EVENT_SEARCH_SORT_CHANGED,
        metadata: {
          from: currentDiscoverySort,
          to: next,
          surface: inventorySearch ? 'search' : 'browse',
        },
      });
      setSort('relevance');
      setCurrentPage(1);
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === discoveryDefaultSort) params.delete('sort');
          else params.set('sort', next);
          return params;
        },
        { replace: true }
      );
    },
    [currentDiscoverySort, discoveryDefaultSort, inventorySearch, setSearchParams, trackSiteEvent]
  );

  // AC-1.4: a new search text resets the sort to the default; filters keep it.
  const prevSearchRef = useRef(inventorySearch);
  useEffect(() => {
    if (prevSearchRef.current === inventorySearch) return;
    prevSearchRef.current = inventorySearch;
    setCorrection(null);
    setForceOriginal(false);
    if (!discoveryEnabled) return;
    setSearchParams(
      (prev) => {
        if (!prev.has('sort')) return prev;
        const params = new URLSearchParams(prev);
        params.delete('sort');
        return params;
      },
      { replace: true }
    );
  }, [inventorySearch, discoveryEnabled, setSearchParams]);

  useEffect(() => {
    if (!discoveryEnabled || !inventorySearch) {
      resetRecovery();
    }
  }, [discoveryEnabled, inventorySearch, resetRecovery]);

  const [facetsRequested, setFacetsRequested] = useState(false);
  const shouldFetchFacets =
    facetsRequested ||
    Boolean(
      filters.category.trim() ||
        filters.subcategory.trim() ||
        filters.brand.trim() ||
        filters.business.trim() ||
        filters.collection.trim()
    );

  const {
    inventoryItems: facetInventoryItems,
    loading: facetLoading,
  } = useInventoryItems({
    page: 1,
    limit: INVENTORY_FACET_SAMPLE_LIMIT,
    is_active: true,
    sort: 'relevance',
    business_location_id: businessLocationId ?? undefined,
    anonymousOrigin: browserGeo,
    enabled: shouldFetchFacets && browserGeoSettled,
  });

  const {
    inventoryItems,
    matchedStores,
    loading,
    loadingMore,
    error,
    pagination,
  } = useInventoryItems({
    page: currentPage,
    limit: ITEMS_CATALOG_PAGE_SIZE,
    is_active: true,
    sort: requestSort,
    business_location_id: businessLocationId ?? undefined,
    anonymousOrigin: browserGeo,
    search: discoveryEnabled && correction ? correction.corrected : inventorySearch,
    category: filters.category.trim() || undefined,
    brand: filters.brand.trim() || undefined,
    subcategory: filters.subcategory.trim() || undefined,
    business_name: filters.business.trim() || undefined,
    collection:
      filters.collection.trim() || collectionSlug.trim() || undefined,
    include_unavailable: discoveryEnabled ? true : undefined,
    enabled: browserGeoSettled,
    pending: !browserGeoSettled,
  });

  const showDiscoverySort = Boolean(discoveryEnabled && pagination?.discovery);

  // Check if any filters are active
  const hasActiveFilters = Boolean(
    searchTerm ||
      filters.category ||
      filters.subcategory ||
      filters.brand ||
      filters.business ||
      filters.collection ||
      collectionSlug ||
      businessLocationId
  );
  
  const showAskRendaRecovery =
    discoveryEnabled &&
    !!recovery &&
    recovery.enabled &&
    recovery.ask_renda.enabled &&
    inventoryItems.length === 0 &&
    !loading;

  useEffect(() => {
    if (!showAskRendaRecovery) return;
    requestAssistantAttention('zero_results');
  }, [showAskRendaRecovery, recovery?.ask_renda.query]);

  // Empty-result recovery (#342 §2): call only when the list returned total = 0.
  const recoveryKeyRef = useRef('');
  useEffect(() => {
    if (!discoveryEnabled || loading || !pagination || pagination.total !== 0) return;
    if (correction || (!inventorySearch && !hasActiveFilters)) return;
    const key = JSON.stringify([inventorySearch, filters, collectionSlug, forceOriginal]);
    if (recoveryKeyRef.current === key) return;
    recoveryKeyRef.current = key;
    const geo = catalogGeoQueryParams(catalogGeo);
    void fetchRecovery({
      search: inventorySearch,
      category: filters.category || undefined,
      subcategory: filters.subcategory || undefined,
      brand: filters.brand || undefined,
      business_name: filters.business || undefined,
      collection: filters.collection || collectionSlug || undefined,
      country_code: geo.country_code,
      state: geo.state,
    }).then((data) => {
      if (!data || !data.enabled) return;
      if (data.corrected_query && data.corrected_total > 0 && !forceOriginal && inventorySearch) {
        setCorrection({ original: inventorySearch, corrected: data.corrected_query });
        return;
      }
      void trackSiteEvent({ eventType: SITE_EVENT_SEARCH_EMPTY_SHOWN });
    });
  }, [
    discoveryEnabled,
    loading,
    pagination,
    correction,
    forceOriginal,
    inventorySearch,
    hasActiveFilters,
    filters,
    collectionSlug,
    catalogGeo,
    fetchRecovery,
    trackSiteEvent,
  ]);

  // search.results_shown once per settled result set; card.rating_shown once per item.
  const resultsShownKeyRef = useRef('');
  const ratingShownRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!discoveryEnabled || !pagination || loading) return;
    if (inventorySearch) {
      const key = `${correction?.corrected ?? inventorySearch}|${currentDiscoverySort}|${pagination.total}`;
      if (resultsShownKeyRef.current !== key) {
        resultsShownKeyRef.current = key;
        void trackSiteEvent({
          eventType: SITE_EVENT_SEARCH_RESULTS_SHOWN,
          metadata: {
            query_len: (correction?.corrected ?? inventorySearch).length,
            count: pagination.total,
            mode: pagination.discovery?.sort ?? currentDiscoverySort,
          },
        });
      }
    }
    inventoryItems.forEach((item) => {
      if (item.rating_display && !item.is_new && !ratingShownRef.current.has(item.id)) {
        ratingShownRef.current.add(item.id);
        void trackSiteEvent({
          eventType: SITE_EVENT_CARD_RATING_SHOWN,
          subjectType: 'inventory_item',
          subjectId: item.id,
        });
      }
    });
  }, [
    discoveryEnabled,
    pagination,
    inventoryItems,
    loading,
    inventorySearch,
    correction,
    currentDiscoverySort,
    trackSiteEvent,
  ]);

  const { flags } = useClientFlags();
  const [experienceUnavailable, setExperienceUnavailable] = useState(false);
  const markExperienceUnavailable = useCallback(() => {
    setExperienceUnavailable(true);
  }, []);
  const showExperience =
    flags.catalog_experience_v1 && !hasActiveFilters && !experienceUnavailable;

  const theme = useTheme();
  const showCuratedSections = useMediaQuery(theme.breakpoints.up('md'));

  // Defer curated rail fetches until after main grid starts (reduces initial stampede)
  const [curatedEnabled, setCuratedEnabled] = useState(false);
  useEffect(() => {
    if (!loading && inventoryItems.length > 0) {
      // Safari (iOS and macOS) has no requestIdleCallback: referencing the bare
      // identifier throws a ReferenceError once items load and blanks the page.
      const w = window as Window & {
        requestIdleCallback?: (
          cb: () => void,
          opts?: { timeout?: number }
        ) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof w.requestIdleCallback === 'function') {
        const idleId = w.requestIdleCallback(() => setCuratedEnabled(true), {
          timeout: 100,
        });
        return () => {
          if (typeof w.cancelIdleCallback === 'function') {
            w.cancelIdleCallback(idleId);
          }
        };
      }
      const timeoutId = setTimeout(() => setCuratedEnabled(true), 0);
      return () => {
        clearTimeout(timeoutId);
      };
    }
    return undefined;
  }, [loading, inventoryItems.length]);

  // Only fetch curated sections when they will be shown
  const shouldFetchCurated = showCuratedSections && !hasActiveFilters && curatedEnabled;

  // Popular relevance duplicates main grid when sort=relevance and no filters
  const popularDuplicatesMain = sort === 'relevance' && !hasActiveFilters;

  const { inventoryItems: dealsItems, loading: dealsLoading } = useInventoryItems({
    page: 1,
    limit: 24,
    is_active: true,
    sort: 'deals',
    business_location_id: businessLocationId ?? undefined,
    anonymousOrigin: browserGeo,
    enabled: shouldFetchCurated && browserGeoSettled,
  });

  const { inventoryItems: topRatedItems, loading: topRatedLoading } = useInventoryItems({
    page: 1,
    limit: 24,
    is_active: true,
    sort: 'top_rated',
    business_location_id: businessLocationId ?? undefined,
    anonymousOrigin: browserGeo,
    enabled: shouldFetchCurated && browserGeoSettled,
  });

  const { inventoryItems: popularItems, loading: popularLoading } = useInventoryItems({
    page: 1,
    limit: 24,
    is_active: true,
    sort: 'relevance',
    business_location_id: businessLocationId ?? undefined,
    anonymousOrigin: browserGeo,
    enabled: shouldFetchCurated && !popularDuplicatesMain && browserGeoSettled,
  });

  const { collections: featuredCollections, loading: collectionsLoading } =
    useCollections({
      featured: true,
      anonymousOrigin: browserGeo,
      enabled: !collectionSlug && !searchTerm.trim(),
    });

  const { stores: featuredStores, loading: storesLoading } = useCatalogStores({
    limit: 8,
    anonymousOrigin: browserGeo,
    enabled: !collectionSlug && !searchTerm.trim(),
  });

  // Shop home renders live orders and delivered "action needed" cards.
  // Ask the server for those statuses with no newest-N cap: an older live
  // order must still show after the buyer has newer completed orders.
  const { orders, refreshOrders } = useOrders({
    enabled: isAuthenticated,
    filters: CLIENT_SHOP_HOME_ORDERS_FILTER,
  });

  const effectiveFacetItems =
    facetInventoryItems.length > 0 ? facetInventoryItems : inventoryItems;

  const topCategoryChips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const inv of effectiveFacetItems) {
      const name = inv.item.item_sub_category?.item_category?.name?.trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
  }, [effectiveFacetItems]);

  const resultsCountLabel = useMemo(() => {
    if (loading) {
      return t('public.items.results.loading', 'Loading items…');
    }
    const total = pagination?.total ?? inventoryItems.length;
    if (total === 0) {
      return t('public.items.results.none', 'No items to show');
    }
    return t('public.items.results.count', '{{count}} items', { count: total });
  }, [loading, pagination?.total, inventoryItems.length, t]);

  // Reset to first page when filters or sort change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    filters.category,
    filters.subcategory,
    filters.brand,
    filters.business,
    sort,
    businessLocationId,
    selectedMarket?.id,
  ]);

  const totalPages = pagination?.totalPages ?? 0;
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const pageAdvanceLockRef = useRef(false);

  useEffect(() => {
    if (!loadingMore) {
      pageAdvanceLockRef.current = false;
    }
  }, [loadingMore]);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (
          entry?.isIntersecting &&
          !loading &&
          !loadingMore &&
          !pageAdvanceLockRef.current &&
          currentPage < totalPages
        ) {
          pageAdvanceLockRef.current = true;
          setCurrentPage((p) => p + 1);
        }
      },
      { root: null, rootMargin: '200px', threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loading, loadingMore, currentPage, totalPages]);

  // Dashboard-specific logic for authenticated clients
  const isClient =
    isAuthenticated &&
    profile?.client !== null &&
    profile?.client !== undefined;

  const { count: nearbyAgentsCount } = useNearbyAgents(isClient);

  // Filter orders that require action based on user type and status
  const ordersRequiringAction = React.useMemo(() => {
    if (!orders || !profile?.user_type_id) return [];

    const userType = profile.user_type_id;

    return orders.filter((order) => {
      const status = order.current_status;

      switch (userType) {
        case 'business':
          return ['pending', 'preparing', 'delivered'].includes(status);
        case 'client':
          return ['delivered'].includes(status);
        case 'agent':
          return (
            (status === 'ready_for_pickup' && !order.assigned_agent_id) ||
            ['picked_up', 'in_transit'].includes(status)
          );
        default:
          return false;
      }
    });
  }, [orders, profile?.user_type_id]);

  const homeOrdersSelection = React.useMemo(() => {
    if (!isClient || !orders?.length) {
      return { selected: [] as Order[], totalActive: 0 };
    }
    return selectClientHomeOrders(orders, { lane: 'shop' });
  }, [isClient, orders]);

  /** Catalog list is server-paginated; filter panel only drives `filters` + API query. */
  const handleCatalogFilterPanelItems = useCallback(
    (_items: InventoryItem[]) => {
      void _items;
    },
    []
  );

  const handleLogin = () => {
    openLoginDialog();
  };

  // Check if user is a client (can place orders)
  const isClientUser =
    isAuthenticated &&
    profile?.client !== null &&
    profile?.client !== undefined;

  const { trackView } = useTrackItemView(null);
  const trackAddToCart = useMetaAddToCartTrack();

  const onCartBuilt = useCallback(
    (cartItem: CartItem, item: InventoryItem) => {
      const unitPrice = cartItem.itemData.price;
      const contentCategory = metaPixelContentCategoryFromItem(item.item);
      const googleCategory = metaPixelGoogleProductCategoryFromItem(item.item);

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

      addToCart({
        ...cartItem,
        itemData: {
          ...cartItem.itemData,
          ...(contentCategory && { contentCategory }),
          ...(googleCategory && { googleProductCategory: googleCategory }),
        },
      });
    },
    [addToCart, trackAddToCart]
  );

  const variantFlow = useCatalogVariantFlow({
    onCartBuilt,
    requireAuth: (run) => {
      if (!isAuthenticated) {
        handleLogin();
        return false;
      }
      void run();
      return true;
    },
  });

  const handleOrderClick = (
    item: InventoryItem,
    selectionId?: string | null
  ) => {
    trackView(item.id);
    variantFlow.requestOrder(item, selectionId);
  };

  const handleAddToCart = (
    item: InventoryItem,
    selectionId?: string | null
  ) => {
    trackView(item.id);
    variantFlow.requestAddToCart(item, selectionId);
  };

  // Format currency helper
  const formatCurrency = (amount: number, currency = 'USD') => {
    return formatMoney(amount, currency);
  };



  const {
    dealsDisplay,
    topRatedDisplay,
    popularDisplay,
    catalogDisplay,
  } = useMemo(() => {
    if (hasActiveFilters || !showCuratedSections) {
      return {
        dealsDisplay: dealsItems,
        topRatedDisplay: topRatedItems,
        popularDisplay: popularItems,
        catalogDisplay: inventoryItems,
      };
    }

    const seen = new Set<string>();
    const dealsDisplay = pickUniqueCatalogItems(dealsItems, seen, 8);
    const topRatedDisplay = pickUniqueCatalogItems(topRatedItems, seen, 8);

    // When popular would duplicate main grid, derive from inventoryItems instead
    const popularSource = popularDuplicatesMain ? inventoryItems : popularItems;
    const popularDisplay = pickUniqueCatalogItems(popularSource, seen, 8);
    const catalogDisplay = filterExcludedCatalogItems(inventoryItems, seen);

    return {
      dealsDisplay,
      topRatedDisplay,
      popularDisplay,
      catalogDisplay,
    };
  }, [
    hasActiveFilters,
    showCuratedSections,
    dealsItems,
    topRatedItems,
    popularItems,
    inventoryItems,
    popularDuplicatesMain,
  ]);

  // Category shelves (Option B): default unfiltered browse only, default sort only.
  const defaultSortActive = discoveryEnabled
    ? sort === 'relevance' &&
      (urlDiscoverySort === null || urlDiscoverySort === discoveryDefaultSort)
    : sort === 'relevance';
  const shelvesEligible = !hasActiveFilters && defaultSortActive;

  // Shelves are created from the first loaded page only. Later pages top up
  // those shelves horizontally up to 8 cards; the rest go to "More items".
  const shelfScopeKey = JSON.stringify([
    selectedMarket?.id ?? null,
    businessLocationId,
    requestSort,
  ]);
  const shelfSnapshotRef = useRef<{ scope: string; items: InventoryItem[] } | null>(null);
  if (!shelvesEligible) {
    shelfSnapshotRef.current = null;
  } else if (
    !loading &&
    currentPage === 1 &&
    inventoryItems.length > 0 &&
    (shelfSnapshotRef.current === null ||
      shelfSnapshotRef.current.scope !== shelfScopeKey ||
      shelfSnapshotRef.current.items !== inventoryItems)
  ) {
    shelfSnapshotRef.current = { scope: shelfScopeKey, items: inventoryItems };
  }
  const shelfLayout = useMemo(() => {
    if (!shelvesEligible) return null;
    const source =
      shelfSnapshotRef.current && shelfSnapshotRef.current.scope === shelfScopeKey
        ? shelfSnapshotRef.current.items
        : inventoryItems;
    return buildCategoryShelves(source, inventoryItems);
    // shelfSnapshotRef is read on purpose; inventoryItems/loading changes drive recomputation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shelvesEligible, shelfScopeKey, inventoryItems, loading, currentPage]);
  const showShelves = Boolean(shelfLayout && shelfLayout.shelves.length > 0 && !loading);

  const handleShelfSeeAll = useCallback((categoryName: string) => {
    setFilters((f) => ({ ...f, category: categoryName, subcategory: '' }));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleClearAllFilters = () => {
    setSearchTerm('');
    setBusinessLocationId(null);
    handleFiltersChange({
      category: '',
      subcategory: '',
      brand: '',
      business: '',
      collection: '',
    });
  };

  if (error) {
    return (
      <Container
        maxWidth="lg"
        sx={{ mt: 4, mb: 4, px: { xs: 0, sm: 2 } }}
      >
        <Alert severity="error">{t('common.errorLoadingData')}</Alert>
      </Container>
    );
  }

  return (
    <Container
      maxWidth={false}
      disableGutters
      sx={{ mt: 2, mb: 2, px: 0 }}
    >
      <SEOHead
        title={t('seo.public-items.title', 'Browse Local Products Near You — Rendasua')}
        description={t('seo.public-items.description', 'Shop live products from verified local businesses on Rendasua. Pay with Mobile Money, card, or Cash at Pickup and track delivery live.')}
        keywords={t('seo.public-items.keywords')}
        canonical="https://rendasua.com/items"
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: t('seo.public-items.title', 'Browse Local Products Near You — Rendasua'),
          url: 'https://rendasua.com/items',
        }}
      />

      {/* App download banner — dismissible, guests only */}
      {!isAuthenticated && (
        <Box sx={{ px: { xs: 1, sm: 2 }, pt: 1 }}>
          <AppDownloadBanner sourceSection="items_page_top" />
        </Box>
      )}

      {/* Header / Hero — live orders sit above the shop hero, not inside it */}
      <Box sx={{ mb: 2.5, px: { xs: 1, sm: 2 } }}>
        {isClient && homeOrdersSelection.selected.length > 0 ? (
          <ClientHomeOrdersStrip
            orders={homeOrdersSelection.selected}
            totalActive={homeOrdersSelection.totalActive}
            onTrackOrder={(order) => setTrackOrderId(order.id)}
          />
        ) : null}
        <Paper
          elevation={0}
          sx={(theme) => ({
            borderRadius: 2,
            p: { xs: 2, sm: 3 },
            border: '1px solid',
            borderColor: alpha(theme.palette.divider, 0.9),
            background:
              theme.palette.mode === 'dark'
                ? `linear-gradient(145deg, ${alpha(theme.palette.primary.main, 0.18)} 0%, ${alpha(theme.palette.background.paper, 0.9)} 60%)`
                : `linear-gradient(145deg, ${alpha(theme.palette.primary.main, 0.08)} 0%, ${alpha(theme.palette.secondary.main, 0.05)} 40%, ${alpha(theme.palette.background.paper, 0.95)} 100%)`,
          })}
        >
          <Box
            sx={{
              display: 'flex',
              gap: 2,
              mb: 1,
              flexDirection: { xs: 'column', sm: 'row' },
              alignItems: { xs: 'flex-start', sm: 'center' },
              justifyContent: 'space-between',
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="h4"
                component="h1"
                sx={{
                  mb: 0.25,
                  fontSize: { xs: '1.75rem', sm: '2.125rem' },
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                }}
              >
                {isClient
                  ? t('dashboard.client.title', 'Client Dashboard')
                  : t('public.items.heroTitle', 'Shop local products near you')}
              </Typography>
              <Typography
                variant="body1"
                color="text.secondary"
                sx={{ fontSize: { xs: '0.9rem', sm: '1rem' } }}
              >
                {isClient
                  ? t(
                      'dashboard.client.subtitle',
                      'Welcome back, {{name}}! Browse available items and manage your orders.',
                      {
                        name:
                          `${user?.first_name || ''} ${
                            user?.last_name || ''
                          }`.trim() || user?.email,
                      }
                    )
                  : t(
                      'public.items.subtitle',
                      'Discover amazing products from local businesses'
                    )}
              </Typography>
            </Box>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                flexWrap: 'wrap',
              }}
            >
              {isAuthenticated ? (
                <CatalogShortcutButton
                  label={t('catalogShortcut.myOrders', 'My orders')}
                  to="/orders"
                  icon={<Assignment sx={{ fontSize: 22, color: 'primary.main' }} />}
                  testId="catalog-my-orders"
                />
              ) : null}
              <AssistantHomeEntry compact />
              {isClient && nearbyAgentsCount > 0 && (
                <Chip
                  size="small"
                  icon={<LocalShipping />}
                  color="success"
                  variant="filled"
                  label={t(
                    'public.items.agentsNearby',
                    '{{count}} delivery agents near you',
                    { count: nearbyAgentsCount }
                  )}
                  sx={{ fontWeight: 700 }}
                />
              )}
              {isAuthenticated && user?.email_verified && (
                <StatusBadge type="verified" />
              )}
              <Chip
                size="small"
                label={resultsCountLabel}
                color={(pagination?.total ?? 0) > 0 ? 'primary' : 'default'}
                variant={(pagination?.total ?? 0) > 0 ? 'filled' : 'outlined'}
                sx={{ fontWeight: 700 }}
              />
            </Box>
          </Box>

          {/* Address Alert - Only for authenticated clients */}
          {isClient && <AddressAlert />}

          {/* Unified filter for all users (contains search bar) */}
          <ItemsPageFilter
            items={effectiveFacetItems}
            onOpenFilters={() => setFacetsRequested(true)}
            searchTerm={searchTerm}
            onSearchSubmit={setSearchTerm}
            suggestionsQuery={{
              is_active: true,
              business_location_id: businessLocationId ?? undefined,
              origin_lat: browserGeo?.lat ?? undefined,
              origin_lng: browserGeo?.lng ?? undefined,
            }}
            filters={filters}
            onFiltersChange={handleFiltersChange}
            onFilterChange={handleCatalogFilterPanelItems}
            loading={loading || (shouldFetchFacets && facetLoading)}
            onBusinessFilterChange={(name) => {
              if (!name) {
                setBusinessLocationId(null);
              }
            }}
            onClearFilters={() => setBusinessLocationId(null)}
            autoFocusSearch={catalogSearchShouldFocus(location.search)}
          />

          {/* Quick picks */}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
            {(showDiscoverySort
              ? (['deals', 'top_rated', 'fastest', 'cheapest', 'relevance'] as const)
              : []
            ).map((mode) => {
              const selected = sort === mode;
              const label = t(
                `public.items.quickPick.${mode}`,
                mode === 'top_rated'
                  ? 'Top rated'
                  : mode === 'fastest'
                    ? 'Closest'
                    : mode === 'cheapest'
                      ? 'Cheap'
                      : mode === 'deals'
                        ? 'Deals'
                        : 'Popular'
              );
              return (
                <Chip
                  key={mode}
                  label={label}
                  onClick={() => setSort(mode)}
                  color={selected ? 'primary' : 'default'}
                  variant={selected ? 'filled' : 'outlined'}
                  size="medium"
                  sx={
                    mode === 'deals'
                      ? {
                          borderWidth: 2,
                          borderStyle: 'solid',
                          borderColor: selected ? 'secondary.dark' : 'secondary.main',
                          ...(selected
                            ? { bgcolor: 'secondary.main', color: 'secondary.contrastText' }
                            : {}),
                        }
                      : undefined
                  }
                />
              );
            })}

            {topCategoryChips.length > 0 && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {topCategoryChips.map((cat) => {
                  const selected = filters.category === cat;
                  return (
                    <Chip
                      key={cat}
                      label={cat}
                      onClick={() =>
                        setFilters((f) => ({
                          ...f,
                          category: selected ? '' : cat,
                          subcategory: '',
                        }))
                      }
                      color={selected ? 'primary' : 'default'}
                      variant={selected ? 'filled' : 'outlined'}
                      size="medium"
                    />
                  );
                })}
              </Box>
            )}

            {hasActiveFilters && (
              <Chip
                label={t('public.items.clearAll', 'Clear all')}
                onClick={handleClearAllFilters}
                variant="outlined"
                size="medium"
              />
            )}
          </Box>
        </Paper>

        {/* Orders Requiring Action - Only for authenticated clients */}
        {isClient && ordersRequiringAction.length > 0 && (
          <Paper sx={{ p: { xs: 2, sm: 3 }, mb: 3 }}>
            <Typography
              variant="h6"
              gutterBottom
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                fontSize: { xs: '1.1rem', sm: '1.25rem' },
              }}
            >
              <Assignment color="primary" />
              {t(
                'dashboard.ordersRequiringAction',
                'Orders Requiring Action'
              )}{' '}
              ({ordersRequiringAction.length})
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr',
                  sm: 'repeat(2, 1fr)',
                  md: 'repeat(3, 1fr)',
                },
                gap: { xs: 2, sm: 3 },
              }}
            >
              {ordersRequiringAction.map((order) => (
                <OrderActionCard
                  key={order.id}
                  order={order}
                  userType={
                    profile?.user_type_id as 'client' | 'business' | 'agent'
                  }
                  formatCurrency={formatCurrency}
                  onActionComplete={refreshOrders}
                />
              ))}
            </Box>
          </Paper>
        )}
      </Box>

      {trackOrderId && (
        <TrackOrderModal
          open={Boolean(trackOrderId)}
          orderId={trackOrderId}
          onClose={() => setTrackOrderId(null)}
        />
      )}

      {/* Items Section */}
      <Paper sx={{ p: { xs: 1, sm: 2 } }}>
        <Typography
          variant="h6"
          gutterBottom
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            fontSize: { xs: '1.1rem', sm: '1.25rem' },
          }}
        >
          <Inventory color="primary" />
          {isClient
            ? t('dashboard.availableItems', 'Available Items')
            : t('public.items.availableItems', 'Available Items')}
        </Typography>

        {/* Sort / filter bar */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2, alignItems: 'center', justifyContent: 'space-between' }}>
          {showDiscoverySort && pagination?.discovery ? (
            <CatalogSortControl
              currentSort={currentDiscoverySort as InventorySortMode}
              defaultSort={discoveryDefaultSort}
              isSearchMode={Boolean(inventorySearch)}
              controlState={pagination.discovery.sort_control}
              onSortChange={handleDiscoverySortChange}
            />
          ) : (
            <>
              {(
                [
                  'relevance',
                  'fastest',
                  'cheapest',
                  'top_rated',
                  'deals',
                ] as const
              ).map((mode) => {
                const isDeals = mode === 'deals';
                const isSelected = sort === mode;
                const isDealsSelected = isDeals && isSelected;
                return (
                  <Chip
                    key={mode}
                    label={t(
                      `public.items.sort.${mode === 'top_rated' ? 'topRated' : mode}`,
                      mode === 'top_rated'
                        ? 'Top rated'
                        : mode === 'fastest'
                          ? 'Closest to you'
                          : mode
                    )}
                    onClick={() => {
                      void trackSiteEvent({
                        eventType: SITE_EVENT_INVENTORY_SORT_SELECT,
                        metadata: { sort: mode },
                      });
                      setSort(mode);
                    }}
                    color={isDealsSelected ? 'default' : isSelected ? 'primary' : 'default'}
                    variant={isSelected ? 'filled' : 'outlined'}
                    size="medium"
                    sx={
                      isDeals
                        ? {
                            ...(isDealsSelected
                              ? {
                                  backgroundColor: '#c9972a',
                                  color: '#1a1a1a',
                                  border: '2px solid #b8860b',
                                  fontWeight: 600,
                                  '&:hover': {
                                    backgroundColor: '#d4a84b',
                                  },
                                }
                              : {
                                  border: '2px solid #c9972a',
                                  color: '#b8860b',
                                  '&:hover': {
                                    borderColor: '#d4a84b',
                                    bgcolor: 'rgba(201, 151, 42, 0.08)',
                                  },
                                }),
                          }
                        : undefined
                    }
                  />
                );
              })}
            </>
          )}
          {discoveryEnabled && pagination && pagination.total > 0 && (
            <Typography variant="body2" color="text.secondary">
              {t('catalog.results', { n: pagination.total, defaultValue: '{{n}} results' })}
            </Typography>
          )}
        </Box>

        {discoveryEnabled && correction ? (
          <SearchCorrectionBanner
            corrected={correction.corrected}
            original={correction.original}
            onSearchOriginal={() => {
              void trackSiteEvent({
                eventType: SITE_EVENT_SEARCH_EMPTY_RUNG_CLICKED,
                metadata: { rung: 'R1' },
              });
              setForceOriginal(true);
              setCorrection(null);
            }}
          />
        ) : null}

        {showExperience ? (
          <CatalogExperience
            enabled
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
            onCategorySelect={(name) =>
              setFilters((current) => ({
                ...current,
                category: current.category === name ? '' : name,
                subcategory: '',
              }))
            }
            onSeeAllDeals={() => setSort('deals')}
            onUnavailable={markExperienceUnavailable}
          />
        ) : null}

        {/* Featured collections */}
        {!hasActiveFilters && !showExperience && (featuredCollections.length > 0 || collectionsLoading) ? (
          <Box sx={{ px: { xs: 1, sm: 2 } }}>
            <FeaturedCollectionsRow
              collections={featuredCollections}
              loading={collectionsLoading}
              onCollectionClick={(slug) => navigate(`/collections/${slug}`)}
              onSeeAllCollections={() => navigate('/collections')}
            />
          </Box>
        ) : null}

        {!hasActiveFilters && (featuredStores.length > 0 || storesLoading) ? (
          <Box sx={{ px: { xs: 1, sm: 2 } }}>
            <BrowseStoresStrip
              stores={featuredStores}
              loading={storesLoading}
              onStoreClick={(id) => navigate(`/store/${id}`)}
              onSeeAll={() => navigate('/stores')}
            />
          </Box>
        ) : null}

        {searchTerm.trim() && matchedStores.length > 0 ? (
          <Box sx={{ px: { xs: 1, sm: 2 } }}>
            <BrowseStoresStrip
              stores={matchedStores}
              loading={false}
              title={t('public.items.matchingStores', 'Matching stores')}
              onStoreClick={(id) => navigate(`/store/${id}`)}
              onSeeAll={() => navigate('/stores')}
            />
          </Box>
        ) : null}

        {/* Curated discovery sections (desktop only; hidden when filters/search active or shelves show) */}
        {!hasActiveFilters && !showShelves && (
          <Box sx={{ display: { xs: 'none', md: 'block' } }}>
          {!showExperience ? (
          <>
          <CatalogSection
            title={t('public.items.sections.dealsTitle', 'Deals near you')}
            subtitle={t(
              'public.items.sections.dealsSubtitle',
              'Limited-time discounts from verified sellers'
            )}
            items={dealsDisplay}
            loading={dealsLoading}
            formatCurrency={formatCurrency}
            onOrderClick={handleOrderClick}
            onAddToCart={handleAddToCart}
            isPublicView={!isAuthenticated}
            canOrder={!isAuthenticated || isClientUser}
            showCartButtons={isAuthenticated && isClientUser}
            loginButtonText={t('public.items.login', 'Sign In to Order')}
            orderButtonText={t('common.orderNow', 'Order Now')}
            addToCartButtonText={t('cart.addToCart', 'Add to Cart')}
            buyNowButtonText={t('cart.buyNow', 'Buy Now')}
          />

          <CatalogSection
            title={t('public.items.sections.topRatedTitle', 'Top rated')}
            subtitle={t(
              'public.items.sections.topRatedSubtitle',
              'Products customers love'
            )}
            items={topRatedDisplay}
            loading={topRatedLoading}
            formatCurrency={formatCurrency}
            onOrderClick={handleOrderClick}
            onAddToCart={handleAddToCart}
            isPublicView={!isAuthenticated}
            canOrder={!isAuthenticated || isClientUser}
            showCartButtons={isAuthenticated && isClientUser}
            loginButtonText={t('public.items.login', 'Sign In to Order')}
            orderButtonText={t('common.orderNow', 'Order Now')}
            addToCartButtonText={t('cart.addToCart', 'Add to Cart')}
            buyNowButtonText={t('cart.buyNow', 'Buy Now')}
          />

          <CatalogSection
            title={t('public.items.sections.popularTitle', 'Popular picks')}
            subtitle={t(
              'public.items.sections.popularSubtitle',
              'Recommended based on what people browse and buy'
            )}
            items={popularDisplay}
            loading={popularLoading}
            formatCurrency={formatCurrency}
            onOrderClick={handleOrderClick}
            onAddToCart={handleAddToCart}
            isPublicView={!isAuthenticated}
            canOrder={!isAuthenticated || isClientUser}
            showCartButtons={isAuthenticated && isClientUser}
            loginButtonText={t('public.items.login', 'Sign In to Order')}
            orderButtonText={t('common.orderNow', 'Order Now')}
            addToCartButtonText={t('cart.addToCart', 'Add to Cart')}
            buyNowButtonText={t('cart.buyNow', 'Buy Now')}
          />
          </>
          ) : null}

          </Box>
        )}

        {/* Full catalog grid (paginated) */}
        <Box
          component="section"
          aria-labelledby="items-catalog-grid-heading"
          sx={{ mt: 3 }}
        >
          <Box sx={{ mb: 1.5, display: showShelves ? 'none' : undefined }}>
            <Typography
              id="items-catalog-grid-heading"
              variant="subtitle1"
              fontWeight={800}
              sx={{ mb: 0.25 }}
            >
              {t(
                'public.items.sections.catalogGridTitle',
                'Full catalog'
              )}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t(
                'public.items.sections.catalogGridSubtitle',
                'All listings matching your filters and sort order.'
              )}
            </Typography>
          </Box>

        {/* Items Grid */}
        {loading ? (
          <Box
            sx={ITEMS_CATALOG_GRID_SX}
            aria-busy="true"
            aria-label={t('public.items.results.loading', 'Loading items…')}
          >
            {Array.from({ length: ITEMS_CATALOG_SKELETON_COUNT }).map((_, index) => (
              <Box key={index} sx={{ minWidth: 0 }}>
                <ItemCardSkeleton />
              </Box>
            ))}
          </Box>
        ) : inventoryItems.length === 0 ? (
          discoveryEnabled && recovery && recovery.enabled ? (
            <EmptySearchRecovery
              recovery={recovery}
              onRemoveFilter={(filter) => {
                void trackSiteEvent({
                  eventType: SITE_EVENT_SEARCH_FILTER_REMOVED_FROM_EMPTY,
                });
                if (filter === 'category') {
                  setFilters((f) => ({ ...f, category: '', subcategory: '' }));
                } else if (filter === 'subcategory') {
                  setFilters((f) => ({ ...f, subcategory: '' }));
                } else if (filter === 'brand') {
                  setFilters((f) => ({ ...f, brand: '' }));
                } else if (filter === 'business_name') {
                  setFilters((f) => ({ ...f, business: '' }));
                }
              }}
              onBrowseCategory={(_id, name) => {
                setFilters((f) => ({ ...f, category: name, subcategory: '' }));
                setSearchTerm('');
              }}
              onAskRenda={(query) => {
                navigate(`/assistant?prefill=${encodeURIComponent(query)}`);
              }}
              onRungClick={(rung) => {
                void trackSiteEvent({
                  eventType: SITE_EVENT_SEARCH_EMPTY_RUNG_CLICKED,
                  metadata: { rung },
                });
              }}
              formatCurrency={formatCurrency}
              onOrderClick={handleOrderClick}
              onAddToCart={handleAddToCart}
            />
          ) : (
            /* Enhanced Empty State */
            <Box
              sx={{
                textAlign: 'center',
                py: 8,
                px: 2,
              }}
            >
              <Box
                sx={{
                  width: 80,
                  height: 80,
                  borderRadius: '50%',
                  bgcolor: 'grey.100',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  mx: 'auto',
                  mb: 3,
                }}
              >
                <SearchIcon sx={{ fontSize: 40, color: 'text.secondary' }} />
              </Box>
              <Typography variant="h5" gutterBottom fontWeight={600}>
                {hasActiveFilters
                  ? t(
                      'public.items.noMatchingItems',
                      'No items match your filters'
                    )
                  : t('public.items.noItemsAvailable', 'No items available yet')}
              </Typography>
              <Typography
                variant="body1"
                color="text.secondary"
                sx={{ mb: 3, maxWidth: 500, mx: 'auto' }}
              >
                {hasActiveFilters
                  ? t(
                      'public.items.tryDifferentFilters',
                      "Try adjusting your filters or search terms to find what you're looking for."
                    )
                  : t(
                      'public.items.checkBackSoon',
                      'Check back soon for new items from our sellers.'
                    )}
              </Typography>
              {hasActiveFilters && (
                <Button
                  variant="outlined"
                  size="large"
                  onClick={handleClearAllFilters}
                >
                  {t('public.items.clearSearch', 'Clear filters')}
                </Button>
              )}
            </Box>
          )
        ) : (
          showShelves && shelfLayout ? (
            <>
              <CategoryShelves
                shelves={shelfLayout.shelves}
                moreItems={shelfLayout.moreItems}
                onSeeAll={handleShelfSeeAll}
                formatCurrency={formatCurrency}
                onOrderClick={handleOrderClick}
                onAddToCart={handleAddToCart}
                isPublicView={!isAuthenticated}
                canOrder={!isAuthenticated || isClientUser}
                showCartButtons={isAuthenticated && isClientUser}
                loginButtonText={t('public.items.login', 'Sign In to Order')}
                orderButtonText={t('common.orderNow', 'Order Now')}
                addToCartButtonText={t('cart.addToCart', 'Add to Cart')}
                buyNowButtonText={t('cart.buyNow', 'Buy Now')}
                renderMoreGrid={(moreItems) => (
                  <Box sx={ITEMS_CATALOG_GRID_SX}>
                    {moreItems.map((inventoryItem, index) => (
                      <React.Fragment key={inventoryItem.id}>
                        {!isAuthenticated && index === 12 && <InGridAppPromoTile />}
                        <DashboardItemCard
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
                      </React.Fragment>
                    ))}
                  </Box>
                )}
              />
              {currentPage < totalPages ? (
                <Box ref={loadMoreSentinelRef} sx={{ height: 1, width: '100%' }} />
              ) : null}
              {loadingMore ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
                  <CircularProgress size={28} />
                </Box>
              ) : null}
            </>
          ) : (
          <>
            {catalogDisplay.length > 0 ? (
              <Box sx={ITEMS_CATALOG_GRID_SX}>
                {catalogDisplay.map((inventoryItem, index) => (
                  <React.Fragment key={inventoryItem.id}>
                    {/* Inject in-grid app promo tile after 12th item (guests only) */}
                    {!isAuthenticated && index === 12 && (
                      <InGridAppPromoTile />
                    )}
                    <DashboardItemCard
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
                  </React.Fragment>
                ))}
              </Box>
            ) : null}

            {currentPage < totalPages ? (
              <Box ref={loadMoreSentinelRef} sx={{ height: 1, width: '100%' }} />
            ) : null}

            {loadingMore ? (
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'center',
                  py: 3,
                }}
              >
                <CircularProgress size={28} />
              </Box>
            ) : null}
          </>
          )
        )}
        </Box>
      </Paper>
      {loginMethodDialog}
      <CatalogVariantPickerDialog
        open={variantFlow.pickerOpen}
        item={variantFlow.pickerItem}
        onClose={variantFlow.closePicker}
        onConfirm={variantFlow.onPickerConfirm}
        confirmLabel={variantFlow.confirmLabel}
        formatCurrency={formatCurrency}
      />
    </Container>
  );
};

export default ItemsPage;
