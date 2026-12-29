import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import Reanimated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import { CatalogCategoryRail } from '../../components/browse/CatalogCategoryRail';
import { useCatalogCategoryRail } from '../../hooks/useCatalogCategoryRail';
import { observer } from 'mobx-react-lite';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { Chip, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { TabAwareSnackbar } from '../../components/feedback/TabAwareSnackbar';
import { useInventoryCatalog } from '../../hooks/useInventoryCatalog';
import { useInventoryCatalogFacets } from '../../hooks/useInventoryCatalogFacets';
import { useTrackItemView } from '../../hooks/useTrackItemView';
import { useStockAvailabilityChecks } from '../../hooks/useStockAvailabilityChecks';
import { useCatalogFeedComposition } from '../../hooks/useCatalogFeedComposition';
import { useCatalogStopDeals } from '../../hooks/useCatalogStopDeals';
import { useCatalogStopEssentials } from '../../hooks/useCatalogStopEssentials';
import { useCatalogStopFeaturedStore } from '../../hooks/useCatalogStopFeaturedStore';
import { useCatalogStopTopInCategory } from '../../hooks/useCatalogStopTopInCategory';
import { useCatalogStopBagComplements } from '../../hooks/useCatalogStopBagComplements';
import { useStore } from '../../stores/RootStore';
import { useMarket } from '../../hooks/useMarket';
import { MarketSwitchBanner } from '../../components/market/MarketSwitchBanner';
import type {
  CatalogInventoryItem,
  DiscoveryRecovery,
  DiscoverySortMode,
  InventorySortMode,
  RecoveryFilterName,
} from '../../types/inventoryCatalog';
import type { CatalogFilterState } from '../../types/catalogFilter';
import type { Order } from '../../types/agent';
import type { OrderPrimaryActionId } from '../../utils/orderPhase';
import type { CatalogFeedRow } from '../../hooks/useCatalogFeedComposition';

import { buildCatalogFilterOptions } from '../../utils/catalogFilterOptions';
import { InventoryCatalogCard } from '../../components/browse/InventoryCatalogCard';
import { InventoryCatalogGridTile } from '../../components/browse/InventoryCatalogGridTile';
import { BrowseCatalogListHeader } from '../../components/browse/BrowseCatalogListHeader';
import { FoodRestaurantsFeed } from '../../components/food/FoodRestaurantsFeed';
import { CatalogBrowseSearchBar } from '../../components/browse/CatalogBrowseSearchBar';
import { CatalogBrowseFilterSheet } from '../../components/browse/CatalogBrowseFilterSheet';
import { CatalogItemSkeleton } from '../../components/browse/CatalogItemSkeleton';
import { CatalogGridSkeleton } from '../../components/browse/CatalogGridSkeleton';
import { DiscoverySortSheet } from '../../components/browse/DiscoverySortSheet';
import {
  DiscoveryCorrectionBanner,
  DiscoveryRecoveryLadder,
} from '../../components/browse/DiscoveryRecoveryLadder';
import { requestAssistantAttention } from '../../components/assistant/launcher/AssistantLauncherHost';
import { fetchSearchRecovery } from '../../services/inventoryItemsApi';
import { hasRecoveryContent } from '../../utils/discoveryRecovery';
import { trackDiscoveryEvent } from '../../utils/discoveryAnalytics';
import { CatalogEmptyIllustration } from '../../components/illustrations/CatalogEmptyIllustration';
import { ExportsFromEmptyState } from '../../components/exports/ExportsFromEmptyState';
import {
  ExportsDirectionSwitch,
  type ExportsDirection,
} from '../../components/exports/ExportsDirectionSwitch';
import { useExportOrigins } from '../../hooks/useExportOrigins';
import { useExportSellers } from '../../hooks/useExportSellers';
import { ExportSellersCarousel } from '../../components/exports/ExportSellersCarousel';
import { EXPORT_SELLERS_CAROUSEL_MAX, type ExportSellersContext } from '../../utils/exportSellers';
import { trackExportSellerEvent } from '../../utils/exportSellersAnalytics';
import { CatalogFeedStop } from '../../components/browse/CatalogFeedStop';
import { CategoryShelfRail } from '../../components/browse/CategoryShelfRail';
import { buildCategoryShelves } from '../../utils/categoryShelves';
import { CatalogPromoBanner } from '../../components/browse/CatalogPromoBanner';
type HomeFeedRow =
  | CatalogFeedRow
  | { type: 'category-shelf'; id: string; categoryName: string; items: CatalogInventoryItem[] }
  | { type: 'more-heading'; id: string }
  | { type: 'promo'; id: string }
  | { type: 'extra'; id: string };

import { CATALOG_SORT_OPTIONS } from '../../constants/catalogSortOptions';
import { FOOD_CATEGORY_NAME } from '../../utils/foodAvailability';
import { useCatalogOrigin } from '../../hooks/useCatalogOrigin';
import {
  CATALOG_ORIGIN_WAIT_TIMEOUT_MS,
  isCatalogOriginWaitOver,
} from '../../hooks/catalogOriginWait';
import { useRestaurants } from '../../hooks/useRestaurants';
import { useHeroCarouselActions } from '../../hooks/useHeroCarouselActions';
import { BrowseFtueNudge } from '../../hooks/useBrowseFtueNudge';
import { useReportTabBarScroll } from '../../navigation/floatingTabBarVisibility';

const CatalogCardRow = memo(function CatalogCardRow({
  item,
  buyLabel,
  paddingH,
  inCartQuantity,
  onPrimaryPress,
  onItemPress,
  onAddToCart,
  onStorePress,
  onCheckAvailability,
  availabilityPending,
  availabilitySending,
}: {
  item: CatalogInventoryItem;
  buyLabel: string;
  paddingH: number;
  inCartQuantity: number;
  onPrimaryPress: (
    i: CatalogInventoryItem,
    selectionId?: string | null
  ) => void;
  onItemPress?: (id: string) => void;
  onAddToCart?: (
    i: CatalogInventoryItem,
    selectionId?: string | null
  ) => void;
  onStorePress?: (inventoryItemId: string, businessLocationId: string) => void;
  onCheckAvailability?: (inventoryItemId: string) => void;
  availabilityPending?: boolean;
  availabilitySending?: boolean;
}) {
  const handlePrimary = useCallback(
    (selectionId: string | null) => onPrimaryPress(item, selectionId),
    [item, onPrimaryPress]
  );
  const handleAdd = useCallback(
    (selectionId: string | null) => onAddToCart?.(item, selectionId),
    [item, onAddToCart]
  );
  const handleCheckAvailability = useCallback(() => {
    onCheckAvailability?.(item.id);
  }, [item.id, onCheckAvailability]);
  const handleStorePress = useCallback(
    (businessLocationId: string) => {
      onStorePress?.(item.id, businessLocationId);
    },
    [item.id, onStorePress]
  );
  return (
    <View style={{ paddingHorizontal: paddingH }}>
      <InventoryCatalogCard
        item={item}
        onPrimaryPress={handlePrimary}
        primaryLabel={buyLabel}
        onItemPress={onItemPress}
        onAddToCart={onAddToCart ? handleAdd : undefined}
        inCartQuantity={inCartQuantity}
        onStorePress={onStorePress ? handleStorePress : undefined}
        onCheckAvailability={
          onCheckAvailability ? handleCheckAvailability : undefined
        }
        availabilityPending={availabilityPending}
        availabilitySending={availabilitySending}
      />
    </View>
  );
});

const CatalogGridTile = memo(function CatalogGridTile({
  item,
  onItemPress,
}: {
  item: CatalogInventoryItem;
  onItemPress?: (id: string) => void;
}) {
  const handlePress = useCallback(
    (id: string) => {
      onItemPress?.(id);
    },
    [onItemPress]
  );

  return (
    <InventoryCatalogGridTile
      item={item}
      onPress={handlePress}
    />
  );
});

export interface BrowseCatalogScreenProps {
  onLoginRequired?: () => void;
  onGuestBuyNow?: (
    item: CatalogInventoryItem,
    selectionId?: string | null
  ) => void;
  onClientPlaceOrder?: (
    item: CatalogInventoryItem,
    selectionId?: string | null
  ) => void;
  onAddToCart?: (
    item: CatalogInventoryItem,
    selectionId?: string | null
  ) => void;
  onItemPress?: (inventoryItemId: string) => void;
  onCollectionPress?: (slug: string) => void;
  onStorePress?: (
    businessLocationId: string,
    options?: { foodOnly?: boolean }
  ) => void;
  onSeeAllStores?: () => void;
  /** Food tab: open a restaurant page (location id). */
  onOpenRestaurant?: (businessLocationId: string) => void;
  homeOrders?: Order[];
  homeOrdersTotalActive?: number;
  onOpenHomeOrder?: (order: Order) => void;
  onHomeOrderCta?: (order: Order, primaryActionId: OrderPrimaryActionId) => void;
  homeOrderCtaBusyId?: string | null;
  onSeeAllHomeOrders?: () => void;
  /** Available delivery agents near the client; hidden when 0. */
  nearbyAgentsCount?: number;
  /** When true, catalog list + facets use authenticated GET /inventory-items (Bearer + persona). */
  inventoryRequestsWithAuth?: boolean;
  /**
   * When false, skip top safe-area inset (parent already applied it — e.g. client home
   * with Actions needed above the catalog). Defaults to true.
   */
  applyTopSafeArea?: boolean;
  /** Restrict the list to cooked food and use Food-tab copy and filters. */
  foodOnly?: boolean;
  /** Force export-only catalog (home Exports lane). Hides the export chip. */
  exportOnly?: boolean;
  /** Initial merged-catalog segment, including alias-route navigation. */
  initialSegment?: 'all' | 'food';
  /** Opens the full category browser from the carousel More card. */
  onBrowseCategories?: () => void;
  /** Category chosen on the categories screen. */
  requestedCategory?: string;
  categoryRequestId?: number;
  /** Extra discovery content above the product grid (rails, buy again). */
  discoveryExtra?:
    | React.ReactNode
    | ((ctx: { foodOnly: boolean; exportOnly: boolean }) => React.ReactNode);
  /** Shop and Food open the full search screen. Omitted on the in-place catalog search. */
  onSearchBarPress?: () => void;
  /** Exports lane: open the all-sellers list in the current Into / From context. */
  onOpenExportSellers?: (ctx: ExportSellersContext) => void;
  /** Exports lane: open the export-only seller page. */
  /**
   * Home redesign (client and guest Shop lane): compact top with category chips, trust line,
   * Filters inside the search field, sort beside "Available items", and the promo slides as a
   * slim banner after the first product row. Food and Exports lanes keep their layout.
   */
  compactHome?: boolean;
  /** Controls shown to the right of the search field (My orders shortcut, cart). */
  searchRowTrailing?: React.ReactNode;
  onOpenExportSeller?: (
    ctx: ExportSellersContext & { businessLocationId: string; name: string }
  ) => void;
}

function BrowseCatalogScreenInner({
  onLoginRequired,
  onGuestBuyNow,
  onClientPlaceOrder,
  onAddToCart,
  onItemPress,
  onCollectionPress,
  onStorePress,
  onSeeAllStores,
  onOpenRestaurant,
  homeOrders,
  homeOrdersTotalActive = 0,
  onOpenHomeOrder,
  onHomeOrderCta,
  homeOrderCtaBusyId = null,
  onSeeAllHomeOrders,
  nearbyAgentsCount = 0,
  inventoryRequestsWithAuth = false,
  applyTopSafeArea = true,
  foodOnly: legacyFoodOnly = false,
  exportOnly: forcedExportOnly = false,
  initialSegment = 'all',
  onBrowseCategories,
  requestedCategory,
  categoryRequestId,
  discoveryExtra,
  onSearchBarPress,
  compactHome = false,
  searchRowTrailing,
  onOpenExportSellers,
  onOpenExportSeller,
}: BrowseCatalogScreenProps) {
  const { t, i18n } = useTranslation();
  const { flags } = useClientFlags();
  const { cart, auth, persona } = useStore();
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const { colors, typography, spacing } = theme;
  const { onScroll: reportTabBarScroll } = useReportTabBarScroll();
  const [catalogSegment, setCatalogSegment] = useState<'all' | 'food'>(
    legacyFoodOnly ? 'food' : initialSegment
  );
  useEffect(() => {
    setCatalogSegment(legacyFoodOnly ? 'food' : initialSegment);
  }, [initialSegment, legacyFoodOnly]);
  const foodOnly = legacyFoodOnly || catalogSegment === 'food';
  // Food lists restaurants only (Samuel 2026-12-16): no dish grid on the Food tab.
  const showAllRestaurants = foodOnly;
  const tabBarHeight = useBottomTabBarHeight();
  const bottomPad = tabBarHeight + spacing.lg;
  const isWideHero = width >= 640;
  const listRef = useRef<FlashListRef<HomeFeedRow>>(null);
  const headerScroll = useSharedValue(0);
  /** Header grows after mount (orders/discovery); FlashList can jump down — pin top until user scrolls. */
  const userDraggedListRef = useRef(false);
  const bootstrapUntilRef = useRef(Date.now() + 2500);
  const { onHeroSlidePress } = useHeroCarouselActions(() => {
    userDraggedListRef.current = true;
    listRef.current?.scrollToOffset({ offset: 280, animated: true });
  });

  const scrollY = useRef(new Animated.Value(0)).current;
  const resetListScrollMetrics = useCallback(() => {
    scrollY.setValue(0);
    headerScroll.value = 0;
  }, [headerScroll, scrollY]);
  const pinListToTopIfBootstrapping = useCallback(() => {
    if (userDraggedListRef.current) return;
    if (Date.now() > bootstrapUntilRef.current) return;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    resetListScrollMetrics();
  }, [resetListScrollMetrics]);
  const onFeedScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      scrollY.setValue(y);
      headerScroll.value = y;
      reportTabBarScroll(event);
    },
    [headerScroll, reportTabBarScroll, scrollY]
  );
  const onFeedScrollBeginDrag = useCallback(() => {
    userDraggedListRef.current = true;
  }, []);
  const stickyHeaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(headerScroll.value, [0, 48], [1, 0], Extrapolation.CLAMP),
    maxHeight: interpolate(headerScroll.value, [0, 72], [140, 0], Extrapolation.CLAMP),
    overflow: 'hidden',
  }));

  // Legacy sort (flag off, byte-identical to before). Also holds 'deals' from the home stop.
  const defaultSort: InventorySortMode = inventoryRequestsWithAuth ? 'relevance' : 'fastest';
  const [sort, setSort] = useState<InventorySortMode>(defaultSort);
  // Discovery sort (#342, flag on only). null = default for the surface.
  const [discoverySort, setDiscoverySort] = useState<DiscoverySortMode | null>(null);
  const [sortSheetVisible, setSortSheetVisible] = useState(false);
  const [recovery, setRecovery] = useState<DiscoveryRecovery | null>(null);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  // R1: corrected query auto-applied; forceOriginal = "Search instead for ..." (no re-correction).
  const [correction, setCorrection] = useState<{ original: string; corrected: string } | null>(null);
  const [forceOriginal, setForceOriginal] = useState(false);

  const [searchDraft, setSearchDraft] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilterState>({
    category: '',
    subcategory: '',
    brand: '',
    business: '',
    collection: '',
  });
  const exportOnly = forcedExportOnly;
  useEffect(() => {
    if (!requestedCategory || !categoryRequestId) return;
    setCatalogFilters((prev) => ({
      ...prev,
      category: requestedCategory,
      subcategory: '',
    }));
  }, [requestedCategory, categoryRequestId]);
  const [snack, setSnack] = useState<string | null>(null);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);

  const {
    requestCheck,
    isPending: isAvailabilityPending,
    isSending: isAvailabilitySending,
    snack: availabilitySnack,
    clearSnack: clearAvailabilitySnack,
  } = useStockAvailabilityChecks({
    isAuthenticated: auth.isAuthenticated,
    onLoginRequired,
  });

  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(searchDraft.trim()), 450);
    return () => clearTimeout(id);
  }, [searchDraft]);

  // Market-store-driven country code: same for guests and authed users.
  // Delivery address is not affected — market only drives catalog browsing.
  const { selectedMarket, hydrated: marketHydrated, pendingPromptCountry } = useMarket();
  const catalogCountryCode = selectedMarket?.countryCode;
  const catalogState = selectedMarket?.stateCode ?? undefined;
  const catalogReady = marketHydrated;

  const { origin: catalogOrigin, resolved: catalogOriginResolved } = useCatalogOrigin(catalogReady);
  // Hold the first Shop list request until the device location settles (or a short timeout),
  // so the list loads once with the origin instead of once without it and again with it.
  const [originWaitTimedOut, setOriginWaitTimedOut] = useState(false);
  useEffect(() => {
    if (!catalogReady || catalogOriginResolved) return;
    const id = setTimeout(() => setOriginWaitTimedOut(true), CATALOG_ORIGIN_WAIT_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [catalogReady, catalogOriginResolved]);
  const catalogOriginWaitOver = isCatalogOriginWaitOver({
    originResolved: catalogOriginResolved,
    waitTimedOut: originWaitTimedOut,
  });
  const waitingForCatalogOrigin = catalogReady && !catalogOriginWaitOver;

  // Exports lane: Into [my market] (default, unchanged) / From [country].
  // The origin is browse-only state: it never touches the shopping market.
  const [exportsDirection, setExportsDirection] = useState<ExportsDirection>('into');
  const [pickedExportOrigin, setPickedExportOrigin] = useState<string | null>(null);
  useEffect(() => {
    if (!forcedExportOnly) {
      setExportsDirection('into');
      setPickedExportOrigin(null);
    }
  }, [forcedExportOnly]);
  const exportsFrom = forcedExportOnly && exportsDirection === 'from';
  const exportOriginCountry = exportsFrom
    ? (pickedExportOrigin ?? catalogCountryCode ?? '').trim().toUpperCase() || undefined
    : undefined;
  const {
    origins: exportOrigins,
    loading: exportOriginsLoading,
  } = useExportOrigins(forcedExportOnly && catalogReady);
  // Sellers carousel: same Into / From context as the grid, at most 10 cards.
  const exportSellersCtx = useMemo<ExportSellersContext>(
    () => ({
      direction: exportsFrom ? 'from' : 'into',
      marketCode: catalogCountryCode?.trim().toUpperCase() || null,
      originCode: exportOriginCountry ?? null,
    }),
    [exportsFrom, catalogCountryCode, exportOriginCountry]
  );
  const {
    sellers: exportSellers,
    total: exportSellersTotal,
    loading: exportSellersLoading,
  } = useExportSellers({
    ...exportSellersCtx,
    limit: EXPORT_SELLERS_CAROUSEL_MAX,
    enabled: forcedExportOnly && catalogReady,
  });

  // Filter options come from a 250-item facet query: load it only once the shopper opens Filters.
  const [facetsWanted, setFacetsWanted] = useState(false);
  const { facetItems, facetLoading, refetchFacets } = useInventoryCatalogFacets({
    withAuth: inventoryRequestsWithAuth,
    countryCode: catalogCountryCode,
    state: catalogState,
    food_only: foodOnly || undefined,
    enabled: catalogReady && facetsWanted,
  });

  const filterOptions = useMemo(
    () =>
      buildCatalogFilterOptions(
        facetItems,
        foodOnly ? FOOD_CATEGORY_NAME : catalogFilters.category
      ),
    [facetItems, catalogFilters.category, foodOnly]
  );

  // Mid-feed stops (top in category, deals, collections, stores, bag) are local-market rails;
  // the export grid is already the content, so none of them belong on the exports lane.
  const stopsEnabled =
    catalogReady && debouncedSearch.length === 0 && !foodOnly && !exportOnly;

  const compact = compactHome && !foodOnly && !exportOnly;
  const discoveryOn = flags.discovery_sort_v1;
  const listSearch = discoveryOn && correction ? correction.corrected : debouncedSearch;
  const discoveryDefaultSort: DiscoverySortMode =
    debouncedSearch.length > 0 ? 'relevance' : 'recommended';
  const currentDiscoverySort: DiscoverySortMode = (() => {
    const chosen = discoverySort ?? discoveryDefaultSort;
    if (chosen === 'recommended' && debouncedSearch.length > 0) return 'relevance';
    if (chosen === 'relevance' && debouncedSearch.length === 0) return 'recommended';
    return chosen;
  })();
  const requestSort: InventorySortMode | DiscoverySortMode = !discoveryOn
    ? sort
    : sort === 'deals'
      ? 'deals'
      : currentDiscoverySort;

  const {
    items,
    loading,
    loadingMore,
    error,
    loadMore,
    refetch,
    total,
    sortControl,
  } = useInventoryCatalog({
    search: listSearch,
    sort: requestSort,
    countryCode: catalogCountryCode,
    state: catalogState,
    origin: catalogOrigin,
    category: foodOnly ? FOOD_CATEGORY_NAME : catalogFilters.category,
    subcategory: catalogFilters.subcategory,
    brand: catalogFilters.brand,
    business_name: catalogFilters.business,
    collection: foodOnly ? undefined : catalogFilters.collection,
    food_only: foodOnly || undefined,
    export_only: exportOnly || undefined,
    origin_country: exportOriginCountry,
    withAuth: inventoryRequestsWithAuth,
    enabled: catalogReady && !showAllRestaurants && catalogOriginWaitOver,
    pending: waitingForCatalogOrigin && !showAllRestaurants,
    includeUnavailable: discoveryOn,
  });

  // One request per search / market once the device position settled (no duplicate first load).
  const restaurantsQuery = useRestaurants({
    q: debouncedSearch,
    countryCode: catalogCountryCode,
    state: catalogState,
    origin: catalogOrigin,
    enabled: catalogReady && foodOnly && catalogOriginResolved,
  });
  const {
    restaurants,
    loading: restaurantsLoading,
    refetch: refetchRestaurants,
  } = restaurantsQuery;

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (catalogFilters.category) n += 1;
    if (catalogFilters.subcategory) n += 1;
    if (catalogFilters.brand) n += 1;
    if (catalogFilters.business) n += 1;
    if (catalogFilters.collection) n += 1;
    if (exportOnly) n += 1;
    return n;
  }, [catalogFilters, exportOnly]);

  // The export lane counts as a filter above; users only "filter" when they pick something themselves.
  const userFilterCount = activeFilterCount - (exportOnly ? 1 : 0);

  // AC-1.4: a new search text resets sort to the default; filter changes keep it.
  useEffect(() => {
    setDiscoverySort(null);
    setCorrection(null);
    setForceOriginal(false);
  }, [debouncedSearch]);

  // Empty-result recovery (#342 §2): only when the list returned total = 0.
  useEffect(() => {
    if (!discoveryOn || foodOnly || total !== 0 || loading || correction || exportsFrom) {
      setRecovery(null);
      return;
    }
    if (debouncedSearch.length === 0 && userFilterCount === 0) {
      setRecovery(null);
      return;
    }
    const controller = new AbortController();
    setRecoveryLoading(true);
    void fetchSearchRecovery(
      {
        search: debouncedSearch || undefined,
        category: catalogFilters.category || undefined,
        subcategory: catalogFilters.subcategory || undefined,
        brand: catalogFilters.brand || undefined,
        business_name: catalogFilters.business || undefined,
        collection: catalogFilters.collection || undefined,
        country_code: catalogCountryCode,
        state: catalogState,
        food_only: foodOnly || undefined,
        export_only: exportOnly || undefined,
      },
      { signal: controller.signal }
    )
      .then((envelope) => {
        if (controller.signal.aborted) return;
        if (!(envelope.success && envelope.data.enabled)) {
          setRecovery(null);
          return;
        }
        const data = envelope.data;
        if (
          data.corrected_query &&
          data.corrected_total > 0 &&
          !forceOriginal &&
          debouncedSearch.length > 0
        ) {
          // R1: auto-run the corrected query.
          setCorrection({ original: debouncedSearch, corrected: data.corrected_query });
          setRecovery(null);
          return;
        }
        setRecovery(data);
        trackDiscoveryEvent('search_empty_shown');
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecovery(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRecoveryLoading(false);
      });
    return () => controller.abort();
  }, [
    discoveryOn,
    total,
    loading,
    correction,
    forceOriginal,
    debouncedSearch,
    userFilterCount,
    catalogFilters.category,
    catalogFilters.subcategory,
    catalogFilters.brand,
    catalogFilters.business,
    catalogFilters.collection,
    catalogCountryCode,
    catalogState,
    foodOnly,
    exportOnly,
    exportsFrom,
  ]);

  // search.results_shown: once per settled result set for a search query.
  const lastShownRef = useRef('');
  useEffect(() => {
    if (!discoveryOn || foodOnly || loading || debouncedSearch.length === 0) return;
    const key = `${listSearch}|${currentDiscoverySort}|${total}`;
    if (lastShownRef.current === key) return;
    lastShownRef.current = key;
    trackDiscoveryEvent('search_results_shown', {
      query_len: listSearch.length,
      count: total,
      mode: currentDiscoverySort,
    });
  }, [discoveryOn, foodOnly, loading, debouncedSearch, listSearch, currentDiscoverySort, total]);

  // Non-category filter count for Top in Category stop
  // (category filter alone shouldn't suppress the category rail)
  const nonCategoryFilterCount = useMemo(() => {
    let n = 0;
    if (catalogFilters.subcategory) n += 1;
    if (catalogFilters.brand) n += 1;
    if (catalogFilters.business) n += 1;
    if (catalogFilters.collection) n += 1;
    if (exportOnly) n += 1;
    return n;
  }, [catalogFilters, exportOnly]);

  // Compose feed items (inventory + mid-feed stops)
  const suppressStops =
    foodOnly ||
    debouncedSearch.length > 0 ||
    activeFilterCount > 0;

  const categoryRail = useCatalogCategoryRail({
    enabled: flags.catalog_experience_v1 && !suppressStops && catalogReady,
    countryCode: catalogCountryCode,
    state: catalogState,
    language: i18n.language,
  });

  const dealsStopEnabled = stopsEnabled && !suppressStops && sort !== 'deals';
  // Top in category shows on All browse + when category filter active
  // Only suppress for search or non-category filters (brand, business, collection, subcategory)
  const categoryStopEnabled =
    stopsEnabled &&
    !foodOnly &&
    debouncedSearch.length === 0 &&
    nonCategoryFilterCount === 0;
  const essentialsStopEnabled = stopsEnabled && !suppressStops;
  const featuredStoreStopEnabled = stopsEnabled && !suppressStops;
  const bagComplementsStopEnabled = stopsEnabled && !suppressStops && cart.items.length > 0;

  // New dedicated stop hooks using backend /catalog/stops/* endpoints
  const {
    items: dealsStopItems,
    loading: dealsStopLoading,
    refetch: refetchDealsStop,
  } = useCatalogStopDeals({
    countryCode: catalogCountryCode,
    state: catalogState,
    origin: catalogOrigin,
    limit: 4,
    enabled: dealsStopEnabled,
  });

  const {
    items: topInCategoryItems,
    categoryName: topInCategoryName,
    loading: topInCategoryLoading,
    refetch: refetchTopInCategory,
  } = useCatalogStopTopInCategory({
    category: catalogFilters.category,
    subcategory: catalogFilters.subcategory,
    countryCode: catalogCountryCode,
    state: catalogState,
    origin: catalogOrigin,
    limit: 6,
    enabled: categoryStopEnabled,
  });

  const {
    collections: essentialsCollections,
    loading: essentialsLoading,
    refetch: refetchEssentials,
  } = useCatalogStopEssentials({
    countryCode: catalogCountryCode,
    state: catalogState,
    origin: catalogOrigin,
    limit: 8,
    enabled: essentialsStopEnabled,
  });

  const {
    stores: featuredStores,
    loading: featuredStoreLoading,
    refetch: refetchFeaturedStore,
  } = useCatalogStopFeaturedStore({
    countryCode: catalogCountryCode,
    state: catalogState,
    origin: catalogOrigin,
    limit: 8,
    enabled: featuredStoreStopEnabled,
  });

  const {
    items: bagComplementsItems,
    loading: bagComplementsLoading,
    refetch: refetchBagComplements,
  } = useCatalogStopBagComplements({
    cartLines: cart.items,
    enabled: bagComplementsStopEnabled,
  });

  const feedRows = useCatalogFeedComposition({
    inventoryItems: items,
    suppressStops,
    dealsItems: dealsStopItems,
    dealsLoading: dealsStopLoading,
    topInCategoryItems,
    topInCategoryName,
    topInCategoryLoading,
    bagComplementsItems,
    bagComplementsLoading,
    collections: essentialsCollections,
    collectionsLoading: essentialsLoading,
    stores: featuredStores,
    storesLoading: featuredStoreLoading,
  });

  const resultsLabel = useMemo(() => {
    if (showAllRestaurants) {
      if (restaurantsLoading && restaurants.length === 0) {
        return t('foods.restaurants.loading', 'Loading restaurants…');
      }
      if (restaurants.length === 0) {
        return t('foods.restaurants.none', 'No restaurants to show');
      }
      return t('foods.restaurants.count', '{{count}} restaurants', {
        count: restaurantsQuery.total,
      });
    }
    if (foodOnly) {
      if (loading && items.length === 0) {
        return t('foods.results.loading', 'Loading dishes…');
      }
      if (total === 0) return t('foods.results.none', 'No dishes to show');
      return t('foods.results.count', '{{count}} dishes', { count: total });
    }
    if (loading && items.length === 0) return t('public.items.results.loading', 'Loading items…');
    if (total === 0) return t('public.items.results.none', 'No items to show');
    return t('public.items.results.count', '{{count}} items', { count: total });
  }, [foodOnly, showAllRestaurants, restaurantsLoading, restaurants.length, restaurantsQuery.total, loading, items.length, total, t]);

  const sortSummaryLabel = useMemo(() => {
    const opt = CATALOG_SORT_OPTIONS.find((o) => o.key === sort);
    const label = opt ? t(opt.labelKey, opt.labelDefault) : '';
    return `${t('public.items.sortLabel', 'Sort')}: ${label}`;
  }, [sort, t]);



  const collectionFilterOptions = useMemo(
    () => essentialsCollections.map((c) => ({ slug: c.slug, name: c.name })),
    [essentialsCollections]
  );


  const { trackView } = useTrackItemView();

  const onPrimary = useCallback(
    (catalogItem: CatalogInventoryItem, selectionId?: string | null) => {
      trackView(catalogItem.id);
      if (onGuestBuyNow) {
        onGuestBuyNow(catalogItem, selectionId);
        return;
      }
      if (onClientPlaceOrder) {
        onClientPlaceOrder(catalogItem, selectionId);
        return;
      }
      if (onLoginRequired) {
        onLoginRequired();
        return;
      }
      setSnack(t('public.items.purchaseComingSoon', 'Ordering from the catalog in the app is coming soon.'));
    },
    [onClientPlaceOrder, onGuestBuyNow, onLoginRequired, t, trackView]
  );

  const handleAddToCart = useCallback(
    (catalogItem: CatalogInventoryItem, selectionId?: string | null) => {
      if (!onAddToCart) return;
      trackView(catalogItem.id);
      onAddToCart(catalogItem, selectionId);
    },
    [onAddToCart, trackView]
  );

  const handleItemPress = useCallback(
    (inventoryItemId: string) => {
      trackView(inventoryItemId);
      onItemPress?.(inventoryItemId);
    },
    [onItemPress, trackView]
  );

  const handleStorePress = useCallback(
    (inventoryItemId: string, businessLocationId: string) => {
      trackView(inventoryItemId);
      onStorePress?.(
        businessLocationId,
        foodOnly ? { foodOnly: true } : undefined
      );
    },
    [foodOnly, onStorePress, trackView]
  );

  const buyLabel = t('public.items.buyNow', 'Buy');

  const previewItems = useMemo(() => {
    if (loading && !loadingMore) return [];
    return items.slice(0, 6);
  }, [items, loading, loadingMore]);

  const previewLoading = loading && !loadingMore;

  const canLoadMore = !loading && !loadingMore && items.length > 0 && items.length < total;

  const isSearchFetching =
    searchDraft.trim() !== debouncedSearch ||
    ((showAllRestaurants ? restaurantsLoading : loading) && debouncedSearch.length > 0);

  const onListRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      const tasks: Promise<unknown>[] = [showAllRestaurants ? refetchRestaurants() : refetch()];
      if (facetsWanted) tasks.push(refetchFacets());
      if (dealsStopEnabled) tasks.push(refetchDealsStop());
      if (categoryStopEnabled) tasks.push(refetchTopInCategory());
      if (essentialsStopEnabled) tasks.push(refetchEssentials());
      if (featuredStoreStopEnabled) tasks.push(refetchFeaturedStore());
      if (bagComplementsStopEnabled) tasks.push(refetchBagComplements());
      await Promise.all(tasks);
    } finally {
      setPullRefreshing(false);
    }
  }, [
    refetch,
    refetchFacets,
    facetsWanted,
    dealsStopEnabled,
    refetchDealsStop,
    categoryStopEnabled,
    refetchTopInCategory,
    essentialsStopEnabled,
    refetchEssentials,
    featuredStoreStopEnabled,
    refetchFeaturedStore,
    bagComplementsStopEnabled,
    refetchBagComplements,
    showAllRestaurants,
    refetchRestaurants,
  ]);

  const onClearFilterField = useCallback((field: keyof CatalogFilterState) => {
    if (field === 'category') {
      setCatalogFilters((prev) => ({ ...prev, category: '', subcategory: '' }));
      return;
    }
    setCatalogFilters((prev) => ({ ...prev, [field]: '' }));
  }, []);

  const onClearAllFilters = useCallback(() => {
    setCatalogFilters({
      category: '',
      subcategory: '',
      brand: '',
      business: '',
      collection: '',
    });
  }, []);

  const onSeeAllDeals = useCallback(() => {
    setSort('deals');
  }, []);

  // Discovery sort handlers
  const handleOpenSortSheet = useCallback(() => {
    if (sortControl === 'disabled') return;
    setSortSheetVisible(true);
  }, [sortControl]);

  const handleSelectSort = useCallback(
    (newSort: DiscoverySortMode) => {
      if (newSort !== currentDiscoverySort) {
        trackDiscoveryEvent('search_sort_changed', {
          from: currentDiscoverySort,
          to: newSort,
          surface: debouncedSearch.length > 0 ? 'search' : 'browse',
        });
      }
      if (sort === 'deals') setSort(defaultSort);
      setDiscoverySort(newSort);
    },
    [currentDiscoverySort, debouncedSearch.length, sort, defaultSort]
  );

  // Recovery ladder handlers
  const handleSearchOriginal = useCallback((query: string) => {
    setForceOriginal(true);
    setCorrection(null);
    setSearchDraft(query);
    setDebouncedSearch(query);
  }, []);

  const handleRemoveFilter = useCallback((filter: RecoveryFilterName) => {
    trackDiscoveryEvent('search_empty_rung_clicked', { rung: 'R2' });
    trackDiscoveryEvent('search_filter_removed_from_empty');
    setCatalogFilters((prev) => {
      const next = { ...prev };
      if (filter === 'category') {
        next.category = '';
        next.subcategory = '';
      } else if (filter === 'subcategory') {
        next.subcategory = '';
      } else if (filter === 'brand') {
        next.brand = '';
      } else if (filter === 'business_name') {
        next.business = '';
      }
      return next;
    });
  }, []);

  const handleBrowseCategory = useCallback((categoryName: string) => {
    trackDiscoveryEvent('search_empty_rung_clicked', { rung: 'R4' });
    setCatalogFilters((prev) => ({ ...prev, category: categoryName, subcategory: '' }));
    setSearchDraft('');
    setDebouncedSearch('');
  }, []);

  const navigation = useNavigation<{ navigate: (name: string, params?: object) => void }>();
  const handleAskRenda = useCallback(
    (query: string) => {
      trackDiscoveryEvent('search_empty_rung_clicked', { rung: 'R5' });
      navigation.navigate('AssistantChat', { prefill: query });
    },
    [navigation]
  );

  const showAskRendaRecovery =
    discoveryOn &&
    !!recovery &&
    !recoveryLoading &&
    hasRecoveryContent(recovery, flags.assistant_shopping_v1) &&
    recovery.ask_renda.enabled &&
    flags.assistant_shopping_v1 === true;

  useEffect(() => {
    if (!showAskRendaRecovery) return;
    requestAssistantAttention('zero_results');
  }, [showAskRendaRecovery, recovery?.ask_renda.query]);

  const discoverySortLabel = useCallback(
    (mode: DiscoverySortMode) => t(`public.items.discoverySort.${mode}`, mode),
    [t]
  );
  const discoverySortControl = useMemo(
    () =>
      discoveryOn
        ? {
            control: sortControl ?? ('enabled' as const),
            chipLabel:
              currentDiscoverySort === discoveryDefaultSort
                ? null
                : discoverySortLabel(currentDiscoverySort),
            a11yLabel: t('public.items.discoverySort.label', 'Sort: {{mode}}', {
              mode: discoverySortLabel(currentDiscoverySort),
            }),
            onPress: handleOpenSortSheet,
          }
        : undefined,
    [
      discoveryOn,
      sortControl,
      currentDiscoverySort,
      discoveryDefaultSort,
      discoverySortLabel,
      handleOpenSortSheet,
      t,
    ]
  );
  const discoveryBanner =
    discoveryOn && correction ? (
      <DiscoveryCorrectionBanner
        corrected={correction.corrected}
        original={correction.original}
        onSearchOriginal={() => {
          trackDiscoveryEvent('search_empty_rung_clicked', { rung: 'R1' });
          handleSearchOriginal(correction.original);
        }}
      />
    ) : null;

  const listHeaderElement = useMemo(
    () => (
      <>
        {pendingPromptCountry ? (
          <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
            <MarketSwitchBanner />
          </View>
        ) : null}
        {forcedExportOnly ? (
          <ExportsDirectionSwitch
            direction={exportsDirection}
            marketCode={catalogCountryCode ?? null}
            originCode={exportOriginCountry ?? pickedExportOrigin ?? catalogCountryCode ?? null}
            origins={exportOrigins}
            originsLoading={exportOriginsLoading}
            total={!loading && debouncedSearch.length === 0 ? total : undefined}
            sellerTotal={exportSellersLoading ? undefined : exportSellersTotal}
            onChangeDirection={setExportsDirection}
            onPickOrigin={(code) => {
              setPickedExportOrigin(code);
              setExportsDirection('from');
            }}
          />
        ) : null}
        <BrowseCatalogListHeader
          scrollY={scrollY}
          theme={theme}
          isWideHero={isWideHero}
          resultsLabel={resultsLabel}
          total={total}
          homeOrders={homeOrders}
          homeOrdersTotalActive={homeOrdersTotalActive}
          onOpenHomeOrder={onOpenHomeOrder}
          onHomeOrderCta={onHomeOrderCta}
          homeOrderCtaBusyId={homeOrderCtaBusyId}
          onSeeAllHomeOrders={onSeeAllHomeOrders}
          nearbyAgentsCount={nearbyAgentsCount}
          onHeroSlidePress={onHeroSlidePress}
          nudgeSlot={foodOnly || forcedExportOnly ? undefined : <BrowseFtueNudge />}
          exportsLane={forcedExportOnly}
          exportsSlot={
            forcedExportOnly ? (
              <ExportSellersCarousel
                sellers={exportSellers}
                total={exportSellersTotal}
                loading={exportSellersLoading}
                onViewed={(shown, all) =>
                  trackExportSellerEvent('exports_sellers_carousel_viewed', exportSellersCtx, {
                    seller_count: shown,
                    total: all,
                  })
                }
                onPressSeller={(seller, position) => {
                  trackExportSellerEvent('exports_seller_card_tapped', exportSellersCtx, {
                    position,
                    location_id: seller.business_location_id,
                  });
                  onOpenExportSeller?.({
                    ...exportSellersCtx,
                    businessLocationId: seller.business_location_id,
                    name: seller.name,
                  });
                }}
                onSeeAll={(source) => {
                  trackExportSellerEvent('exports_sellers_more_tapped', exportSellersCtx, { source });
                  onOpenExportSellers?.(exportSellersCtx);
                }}
              />
            ) : null
          }
          discoverySlot={
            categoryRail.items.length > 0 ? (
              <CatalogCategoryRail
                theme={theme}
                title={categoryRail.title}
                items={categoryRail.items}
                onSelect={(name) =>
                  setCatalogFilters((prev) => ({
                    ...prev,
                    category: prev.category === name ? '' : name,
                    subcategory: '',
                  }))
                }
                onMore={onBrowseCategories}
              />
            ) : undefined
          }
          foodOnly={foodOnly}
          showDishTools={!showAllRestaurants}
          restaurantsSlot={
            showAllRestaurants ? (
              <FoodRestaurantsFeed
                restaurants={restaurants}
                total={restaurantsQuery.total}
                loading={restaurantsLoading || !catalogOriginResolved}
                loadingMore={restaurantsQuery.loadingMore}
                error={restaurantsQuery.error}
                hasMore={restaurantsQuery.hasMore}
                search={debouncedSearch}
                onOpen={(r) => onOpenRestaurant?.(r.business_location_id)}
                onOpenDish={(_r, dish) => handleItemPress(dish.inventory_item_id)}
                onLoadMore={() => void restaurantsQuery.loadMore()}
                onRetry={() => void refetchRestaurants()}
              />
            ) : null
          }
          catalogFilters={catalogFilters}
          onClearFilterField={onClearFilterField}
          onClearAllFilters={onClearAllFilters}
          onOpenFilterSheet={() => {
            setFacetsWanted(true);
            setFilterSheetVisible(true);
          }}
          activeFilterCount={activeFilterCount}
          sortSummaryLabel={sortSummaryLabel}
          discoverySort={discoverySortControl}
          discoveryBanner={discoveryBanner}
          compactHome={compact}
          compactCategories={
            compact
              ? {
                  items: categoryRail.items,
                  loading: categoryRail.loading,
                  selected: catalogFilters.category,
                  onSelect: (name) =>
                    setCatalogFilters((prev) => ({
                      ...prev,
                      category: prev.category === name ? '' : name,
                      subcategory: '',
                    })),
                  onMore: onBrowseCategories,
                }
              : undefined
          }
          error={error}
          itemsLength={items.length}
          onListRefresh={onListRefresh}
        />
        {compact
          ? null
          : typeof discoveryExtra === 'function'
            ? discoveryExtra({ foodOnly, exportOnly })
            : discoveryExtra}
      </>
    ),
    [
      pendingPromptCountry,
      spacing.md,
      spacing.sm,
      scrollY,
      theme,
      isWideHero,
      resultsLabel,
      total,
      homeOrders,
      homeOrdersTotalActive,
      onOpenHomeOrder,
      onHomeOrderCta,
      homeOrderCtaBusyId,
      onSeeAllHomeOrders,
      nearbyAgentsCount,
      onHeroSlidePress,
      foodOnly,
      exportOnly,
      categoryRail.items,
      categoryRail.title,
      onBrowseCategories,
      catalogFilters,
      onClearFilterField,
      onClearAllFilters,
      activeFilterCount,
      sortSummaryLabel,
      discoverySortControl,
      discoveryBanner,
      compact,
      categoryRail.loading,
      catalogFilters.category,
      error,
      items.length,
      onListRefresh,
      foodOnly,
      showAllRestaurants,
      restaurants,
      restaurantsLoading,
      restaurantsQuery,
      catalogOriginResolved,
      debouncedSearch,
      onOpenRestaurant,
      handleItemPress,
      refetchRestaurants,
      spacing.sm,
      t,
      exportOnly,
      discoveryExtra,
      forcedExportOnly,
      exportsDirection,
      catalogCountryCode,
      exportOriginCountry,
      pickedExportOrigin,
      exportOrigins,
      exportOriginsLoading,
      exportsFrom,
      loading,
      exportSellers,
      exportSellersTotal,
      exportSellersLoading,
      exportSellersCtx,
      onOpenExportSeller,
      onOpenExportSellers,
    ]
  );

  /** FlashList skips header updates unless header deps are in extraData. */
  const listExtraData = useMemo(
    () => ({
      homeOrderSig: (homeOrders ?? [])
        .map((order) => `${order.id}:${order.current_status}`)
        .join('|'),
      homeOrdersTotalActive,
      homeOrderCtaBusyId,
      exportSellersSig: `${exportSellersTotal}:${exportSellers.map((x) => x.business_location_id).join(',')}`,
    }),
    [homeOrderCtaBusyId, homeOrders, homeOrdersTotalActive, exportSellers, exportSellersTotal]
  );

  // Category shelves (Option B): default unfiltered shop browse, default sort only.
  const mobileDefaultSortActive = discoveryOn
    ? sort !== 'deals' &&
      (discoverySort === null || discoverySort === discoveryDefaultSort)
    : sort === defaultSort;
  const shelvesEligible =
    !foodOnly &&
    !exportOnly &&
    debouncedSearch.length === 0 &&
    activeFilterCount === 0 &&
    mobileDefaultSortActive;

  // Shelves are created from the first loaded page only; later pages top up those shelves, then "More items".
  const shelfScopeKey = JSON.stringify([
    catalogCountryCode ?? null,
    catalogState ?? null,
    requestSort,
  ]);
  const shelfSnapshotRef = useRef<{
    scope: string;
    first: CatalogInventoryItem[];
    last: CatalogInventoryItem[];
  } | null>(null);
  if (!shelvesEligible) {
    shelfSnapshotRef.current = null;
  } else if (!loading && items.length > 0) {
    const snap = shelfSnapshotRef.current;
    const isAppend =
      snap !== null &&
      snap.scope === shelfScopeKey &&
      items.length >= snap.last.length &&
      snap.last.every((it, i) => items[i] === it);
    if (!isAppend && (!snap || snap.last !== items || snap.scope !== shelfScopeKey)) {
      shelfSnapshotRef.current = { scope: shelfScopeKey, first: items, last: items };
    } else if (snap && isAppend && snap.last !== items) {
      snap.last = items;
    }
  }
  const shelfLayout = useMemo(() => {
    if (!shelvesEligible) return null;
    const snap = shelfSnapshotRef.current;
    const source = snap && snap.scope === shelfScopeKey ? snap.first : items;
    return buildCategoryShelves(source, items);
    // shelfSnapshotRef is read on purpose; items/loading changes drive recomputation.
  }, [shelvesEligible, shelfScopeKey, items, loading]);
  const showShelves = Boolean(shelfLayout && shelfLayout.shelves.length > 0 && !loading);

  const handleShelfSeeAll = useCallback((categoryName: string) => {
    setCatalogFilters((prev) => ({ ...prev, category: categoryName, subcategory: '' }));
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  const shelfRows = useMemo<HomeFeedRow[] | null>(() => {
    if (!showShelves || !shelfLayout) return null;
    const rows: HomeFeedRow[] = shelfLayout.shelves.map((shelf) => ({
      type: 'category-shelf',
      id: 'shelf-' + shelf.key,
      categoryName: shelf.name,
      items: shelf.items,
    }));
    // Keep the existing discovery stops (deals, collections, stores...) between shelves and the rest.
    for (const row of feedRows) {
      if (row.type === 'stop') rows.push(row);
    }
    if (shelfLayout.moreItems.length > 0) {
      rows.push({ type: 'more-heading', id: 'shelf-more-heading' });
      for (let i = 0; i < shelfLayout.moreItems.length; i += 2) {
        rows.push({
          type: 'product-pair',
          id: 'more-row-' + i,
          left: shelfLayout.moreItems[i],
          right: shelfLayout.moreItems[i + 1] || null,
        });
      }
    }
    return rows;
  }, [showShelves, shelfLayout, feedRows]);

  const displayRows = useMemo<HomeFeedRow[]>(() => {
    if (shelfRows) {
      if (!compact) return shelfRows;
      const extra =
        typeof discoveryExtra === 'function'
          ? discoveryExtra({ foodOnly, exportOnly })
          : discoveryExtra;
      const rows: HomeFeedRow[] = [];
      let inserted = false;
      for (const row of shelfRows) {
        rows.push(row);
        if (!inserted && row.type === 'category-shelf') {
          rows.push({ type: 'promo', id: 'home-promo' });
          if (extra) rows.push({ type: 'extra', id: 'home-extra' });
          inserted = true;
        }
      }
      if (!inserted) {
        rows.push({ type: 'promo', id: 'home-promo' });
        if (extra) rows.push({ type: 'extra', id: 'home-extra' });
      }
      return rows;
    }
    if (!compact) return feedRows;
    const extra =
      typeof discoveryExtra === 'function'
        ? discoveryExtra({ foodOnly, exportOnly })
        : discoveryExtra;
    const rows: HomeFeedRow[] = [];
    let pairs = 0;
    let inserted = false;
    const insertAfterFirstRow = () => {
      rows.push({ type: 'promo', id: 'home-promo' });
      if (extra) rows.push({ type: 'extra', id: 'home-extra' });
      inserted = true;
    };
    for (const row of feedRows) {
      rows.push(row);
      if (row.type === 'product-pair') {
        pairs += 1;
        if (pairs === 1) insertAfterFirstRow();
      }
    }
    if (!inserted && !(loading && items.length === 0)) insertAfterFirstRow();
    return rows;
  }, [shelfRows, compact, feedRows, discoveryExtra, foodOnly, exportOnly, loading, items.length]);

  const feedRowCount = showAllRestaurants ? 0 : displayRows.length;
  useEffect(() => {
    pinListToTopIfBootstrapping();
    const t1 = setTimeout(pinListToTopIfBootstrapping, 50);
    const t2 = setTimeout(pinListToTopIfBootstrapping, 350);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [feedRowCount, listExtraData.homeOrderSig, pinListToTopIfBootstrapping]);

  const renderFeedRow = useCallback(
    ({ item: row }: { item: HomeFeedRow }) => {
      if (row.type === 'category-shelf') {
        return (
          <View style={{ width: '100%', marginBottom: spacing.md }}>
            <CategoryShelfRail
              categoryName={row.categoryName}
              items={row.items}
              onSeeAll={handleShelfSeeAll}
              onItemPress={onItemPress ? handleItemPress : undefined}
            />
          </View>
        );
      }
      if (row.type === 'more-heading') {
        return (
          <View style={{ width: '100%', paddingHorizontal: spacing.md, marginTop: spacing.sm, marginBottom: spacing.xs }}>
            <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '800' }}>
              {t('public.items.shelves.moreItems', 'More items')}
            </Text>
          </View>
        );
      }
      if (row.type === 'promo') {
        return (
          <View style={{ width: '100%', paddingHorizontal: spacing.md }}>
            <CatalogPromoBanner
              width={Math.max(0, width - spacing.md * 2)}
              onSlidePress={onHeroSlidePress}
            />
          </View>
        );
      }
      if (row.type === 'extra') {
        return (
          <View style={{ width: '100%', marginTop: spacing.sm }}>
            {typeof discoveryExtra === 'function'
              ? discoveryExtra({ foodOnly, exportOnly })
              : discoveryExtra}
          </View>
        );
      }
      if (row.type === 'stop') {
        return (
          <View style={{ width: '100%', paddingHorizontal: spacing.md }}>
            <CatalogFeedStop
              stop={row.stop}
              onItemPress={onItemPress ? handleItemPress : undefined}
              onCollectionPress={onCollectionPress}
              onStorePress={onStorePress}
              onSeeAllDeals={onSeeAllDeals}
              onSeeAllStores={onSeeAllStores}
            />
          </View>
        );
      }
      
      // Product pair row (2 columns)
      return (
        <View style={[styles.productRow, { gap: spacing.xs, paddingHorizontal: spacing.md }]}>
          <View style={styles.productColumn}>
            <CatalogGridTile
              item={row.left}
              onItemPress={onItemPress ? handleItemPress : undefined}
            />
          </View>
          {row.right ? (
            <View style={styles.productColumn}>
              <CatalogGridTile
                item={row.right}
                onItemPress={onItemPress ? handleItemPress : undefined}
              />
            </View>
          ) : (
            <View style={styles.productColumn} />
          )}
        </View>
      );
    },
    [
      spacing.md,
      spacing.xs,
      spacing.sm,
      width,
      onHeroSlidePress,
      discoveryExtra,
      foodOnly,
      exportOnly,
      onItemPress,
      handleItemPress,
      onCollectionPress,
      onStorePress,
      onSeeAllDeals,
      onSeeAllStores,
      handleShelfSeeAll,
      colors.text.primary,
      t,
    ]
  );

  const keyExtractorRow = useCallback((row: HomeFeedRow, index: number) => {
    if (row.type === 'promo' || row.type === 'extra') {
      return row.id;
    }
    if (row.type === 'category-shelf' || row.type === 'more-heading') {
      return row.id;
    }
    if (row.type === 'stop') {
      return row.stop.id;
    }
    return row.id;
  }, []);

  const listEmpty = useMemo(() => {
    if (loading && items.length === 0) {
      return compact ? <CatalogGridSkeleton /> : <CatalogItemSkeleton count={6} />;
    }
    if (error) return null;
    if (discoveryOn && recoveryLoading) return <CatalogItemSkeleton count={6} />;

    // Discovery: recovery ladder (flag on, total = 0)
    if (
      discoveryOn &&
      recovery &&
      !recoveryLoading &&
      hasRecoveryContent(recovery, flags.assistant_shopping_v1)
    ) {
      return (
        <DiscoveryRecoveryLadder
          recovery={recovery}
          onRemoveFilter={handleRemoveFilter}
          onBrowseCategory={handleBrowseCategory}
          onItemPress={onItemPress ? handleItemPress : undefined}
          onAskRenda={flags.assistant_shopping_v1 ? handleAskRenda : undefined}
        />
      );
    }

    if (exportsFrom && debouncedSearch.length === 0) {
      return <ExportsFromEmptyState originCode={exportOriginCountry} />;
    }

    const hasFilters = userFilterCount > 0 || debouncedSearch.length > 0;
    return (
      <View style={styles.centerPad}>
        <CatalogEmptyIllustration />
        <Text style={[typography.subtitle2, { color: colors.text.primary, textAlign: 'center', marginTop: spacing.md }]}>
          {foodOnly
            ? hasFilters
              ? t('foods.empty.noMatches', 'No dishes match your search')
              : t('foods.empty.noDishes', 'No restaurants near you yet')
            : exportOnly && !hasFilters
              ? t('exportCatalog.emptyTitle', 'No export items for your market yet')
              : t('public.items.emptyTitle', 'No items found')}
        </Text>
        <Text style={[typography.body2, { color: colors.text.secondary, textAlign: 'center', marginTop: spacing.xs }]}>
          {foodOnly
            ? hasFilters
              ? t('foods.empty.tryAgain', 'Try another dish name or clear the filters.')
              : t('foods.empty.checkBack', 'Check back soon as restaurants join the platform.')
            : exportOnly && !hasFilters
              ? t('exportCatalog.emptyBody', 'Check back soon as more goods become available to export.')
              : t('public.items.empty', 'No listings match your search.')}
        </Text>
        {hasFilters && !foodOnly ? (
          <Text style={[typography.caption, { color: colors.text.disabled, marginTop: spacing.sm, textAlign: 'center' }]}>
            {t('public.items.emptyHint', 'Try clearing filters or adjusting your search.')}
          </Text>
        ) : null}
        {userFilterCount > 0 ? (
          <Chip icon="filter-off" style={{ marginTop: spacing.md }} onPress={onClearAllFilters}>
            {t('public.items.emptyClearFilters', 'Clear all filters')}
          </Chip>
        ) : null}
      </View>
    );
  }, [
    discoveryOn,
    compact,
    recovery,
    recoveryLoading,
    flags.assistant_shopping_v1,
    handleRemoveFilter,
    handleBrowseCategory,
    handleAskRenda,
    handleItemPress,
    onItemPress,
    userFilterCount,
    exportOnly,
    colors.text.disabled,
    colors.text.secondary,
    debouncedSearch.length,
    error,
    foodOnly,
    loading,
    items.length,
    onClearAllFilters,
    spacing.md,
    spacing.sm,
    t,
    typography.body2,
    typography.caption,
    exportsFrom,
    exportOriginCountry,
    i18n.language,
  ]);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.pageBackground }]}
      edges={applyTopSafeArea ? ['top'] : []}
    >
      <Reanimated.View
        style={[
          styles.searchSticky,
          stickyHeaderStyle,
          {
            paddingHorizontal: spacing.md,
            paddingTop: spacing.xs,
            paddingBottom: spacing.sm,
            backgroundColor: colors.pageBackground,
            borderBottomColor: colors.divider,
          },
        ]}
      >
        <View style={styles.searchRow} testID="catalog-search-row">
          <View style={styles.searchFlex}>
            <CatalogBrowseSearchBar
              theme={theme}
              value={searchDraft}
              onChangeText={setSearchDraft}
              loading={isSearchFetching}
              onPress={onSearchBarPress}
              filterButton={
                compact
                  ? {
                      onPress: () => {
                        setFacetsWanted(true);
                        setFilterSheetVisible(true);
                      },
                      activeCount: activeFilterCount,
                      accessibilityLabel:
                        activeFilterCount > 0
                          ? `${t('public.items.filters.heading', 'Filters')} (${activeFilterCount})`
                          : t('public.items.filters.heading', 'Filters'),
                    }
                  : undefined
              }
              placeholder={
                foodOnly
                  ? t('restaurants.searchPlaceholder', 'Search a dish or a restaurant')
                  : undefined
              }
            />
          </View>
          {searchRowTrailing}
        </View>
      </Reanimated.View>
      <FlashList
        ref={listRef}
        data={showAllRestaurants ? [] : displayRows}
        keyExtractor={keyExtractorRow}
        ListHeaderComponent={listHeaderElement}
        extraData={listExtraData}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        /* The header and skeleton change height while the first page loads; FlashList's default
           scroll anchoring would move the feed to keep the skeleton in place. */
        maintainVisibleContentPosition={{ disabled: true }}
        // Android Fabric drops clipped rows, then crashes inserting the next one
        // (addViewAt index past the native child count). Keep every row mounted.
        removeClippedSubviews={false}
        renderItem={renderFeedRow}
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={onListRefresh}
            colors={[colors.primary.main]}
            tintColor={colors.primary.main}
          />
        }
        onScroll={onFeedScroll}
        onScrollBeginDrag={onFeedScrollBeginDrag}
        onContentSizeChange={pinListToTopIfBootstrapping}
        scrollEventThrottle={16}
        onEndReached={() => {
          if (showAllRestaurants) void restaurantsQuery.loadMore();
          else if (canLoadMore) loadMore();
        }}
        onEndReachedThreshold={0.35}
        ListEmptyComponent={showAllRestaurants ? null : listEmpty}
        ListFooterComponent={
          <View style={[styles.footer, { paddingBottom: bottomPad }]}>
            {loadingMore ? <ActivityIndicator color={colors.primary.main} /> : null}
          </View>
        }
        contentContainerStyle={{ paddingBottom: spacing.md }}
        showsVerticalScrollIndicator={false}
      />
      <CatalogBrowseFilterSheet
        visible={filterSheetVisible}
        onDismiss={() => setFilterSheetVisible(false)}
        sort={sort}
        onSortChange={setSort}
        hideSort={discoveryOn}
        values={catalogFilters}
        onChange={setCatalogFilters}
        categories={filterOptions.categories}
        subcategories={filterOptions.subcategories}
        brands={filterOptions.brands}
        businesses={filterOptions.businesses}
        collectionOptions={collectionFilterOptions}
        disabled={facetLoading && facetItems.length === 0}
        foodOnly={foodOnly}
      />
      <TabAwareSnackbar
        visible={!!(availabilitySnack ?? snack)}
        onDismiss={() => {
          clearAvailabilitySnack();
          setSnack(null);
        }}
        duration={4000}
      >
        {availabilitySnack ?? snack}
      </TabAwareSnackbar>
      
      {/* Discovery sort bottom sheet */}
      {discoveryOn ? (
        <DiscoverySortSheet
          visible={sortSheetVisible}
          onDismiss={() => setSortSheetVisible(false)}
          selectedSort={currentDiscoverySort}
          onSelectSort={handleSelectSort}
          isSearch={debouncedSearch.length > 0}
        />
      ) : null}
    </SafeAreaView>
  );
}

export const BrowseCatalogScreen = observer(BrowseCatalogScreenInner);

const styles = StyleSheet.create({
  safe: { flex: 1 },
  searchSticky: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 2,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  searchFlex: {
    flex: 1,
    minWidth: 0,
  },
  centerPad: { paddingVertical: 48, alignItems: 'center', paddingHorizontal: 24 },
  footer: { paddingVertical: 16, alignItems: 'center' },
  productRow: {
    flexDirection: 'row',
    width: '100%',
  },
  productColumn: {
    flex: 1,
  },
});
