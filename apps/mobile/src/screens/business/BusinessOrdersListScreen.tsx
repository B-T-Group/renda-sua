import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Banner, Text } from 'react-native-paper';
import { SearchInput } from '@/components/common/SearchInput';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessRootStackParamList } from '@/navigation/types';
import { useBusinessOrdersScreen } from '@/hooks/business/useBusinessOrdersScreen';
import { useBusinessOrderSales } from '@/hooks/business/useBusinessOrderSales';
import {
  OrdersPeriodChips,
  OrdersSalesSummaryStrip,
  OrdersSalesViewSwitch,
  SalesByItemRow,
} from '@/components/business/orders/BusinessOrdersSalesParts';
import type { OrdersPeriodChoice, OrdersSalesView } from '@/types/business/orderSales';
import {
  isSalesPeriod,
  legacyListNeeded,
  salesItemKey,
  salesNeeded,
  salesOrderToBusinessOrder,
  salesStateFromNavParams,
  selectPeriod,
  selectView,
  type SalesNavParams,
  type SalesScreenState,
} from '@/utils/businessOrderSales';
import {
  BusinessOrderCompactRow,
  BusinessOrdersTableHeader,
} from '@/components/business/BusinessOrderCompactRow';
import { ordersListLayoutFor } from '@/utils/ordersListLayout';
import { compareCounterOrders, ordersCounterSplit } from '@/utils/businessOrderCounterDisplay';
import { BusinessOrderQueueRow } from '@/components/business/orders/BusinessOrderQueueRow';
import { BusinessOrderTicketPane } from '@/components/business/orders/BusinessOrderTicketPane';
import { ClosedOrdersMore, OrdersClosedSections } from '@/components/orders/OrdersClosedSections';
import { useMainTabContentBottomPadding } from '@/hooks/useMainTabContentBottomPadding';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandHero } from '@/components/common/BrandHero';
import { LocationOrdersAvailability } from '@/components/business/locations/LocationOrdersAvailability';
import { useOrdersApi } from '@/contexts/OrdersApiContext';
import { useStore } from '@/stores/RootStore';
import type { BusinessOrder } from '@/types/business/orders';
import { CLOSED_ORDER_GROUPS } from '@/utils/orderListGrouping';
import { businessOrderItemTitle } from '@/utils/businessOrderListDisplay';
import {
  BUSINESS_ORDER_QUEUE_FILTERS,
  type BusinessOrderQueue,
  matchesBusinessOrderQueue,
  orderToPhaseInput,
  resolveOrderPhase,
} from '@/utils/orderPhase';

export type BusinessOrdersListViewProps = {
  cashMode?: boolean;
  onOpenOrder: (orderId: string) => void;
  /** Only show orders placed at this business location (Locations tab). */
  locationId?: string;
  locationName?: string;
  /** Drop the location filter and show every location again. */
  onClearLocation?: () => void;
  /** Business owner Orders: search and queue chips sit on the blue Sillage hero. */
  hero?: boolean;
  /** Live queue, or closed history. Sales is a separate surface. */
  pane?: 'live' | 'history';
  onOpenHistory?: () => void;
};

/** Newest first, each order once (a row can arrive from several sources). */
function mergeOrders(...lists: BusinessOrder[][]): BusinessOrder[] {
  const seen = new Set<string>();
  const merged: BusinessOrder[] = [];
  for (const list of lists) {
    for (const order of list) {
      if (seen.has(order.id)) continue;
      seen.add(order.id);
      merged.push(order);
    }
  }
  if (lists.filter((list) => list.length > 0).length <= 1) return merged;
  return merged.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
}

/** Type-as-you-go filter over the orders already on the phone. */
function filterByText(orders: BusinessOrder[], search: string): BusinessOrder[] {
  const q = search.trim().toLowerCase();
  if (!q) return orders;
  return orders.filter((o) => {
    const client = [o.client?.user?.first_name, o.client?.user?.last_name].join(' ').toLowerCase();
    const items = businessOrderItemTitle(o).toLowerCase();
    return (
      o.order_number?.toLowerCase().includes(q) ||
      o.current_status?.toLowerCase().includes(q) ||
      client.includes(q) ||
      items.includes(q)
    );
  });
}

/** Shared orders list UI for owner business and location delegates. */
const BusinessOrdersAllList = observer(function BusinessOrdersAllList({
  cashMode = false,
  onOpenOrder,
  locationId,
  locationName,
  onClearLocation,
  hero = false,
  pane = 'live',
  onOpenHistory,
}: BusinessOrdersListViewProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const ordersApi = useOrdersApi();
  const { persona } = useStore();
  const pauseLocationId =
    locationId ||
    (ordersApi.mode === 'delegate' ? persona.activeDelegation?.locationId : undefined);
  const pauseLocationName =
    locationName ||
    (ordersApi.mode === 'delegate' ? persona.activeDelegation?.locationName : undefined);
  const canManagePause =
    ordersApi.mode !== 'delegate' ||
    !!persona.activeDelegation?.permissions?.includes('delegation.orders.manage');
  const route = useRoute();
  const insets = useSafeAreaInsets();
  // Slim rows on phones, a table on wider windows (iPad, rotation, split view).
  const { width: windowWidth } = useWindowDimensions();
  const layout = ordersListLayoutFor(windowWidth);
  const counterSplit = !cashMode && ordersCounterSplit(windowWidth);
  const tableLayout = layout !== 'compact' && !counterSplit;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [incomingNumber, setIncomingNumber] = useState<string | null>(null);
  const seenIds = useRef<Set<string> | null>(null);
  const tabListBottomPadding = useMainTabContentBottomPadding(24);
  const listBottomPadding =
    route.name === 'BusinessOrders'
      ? tabListBottomPadding
      : 24 + insets.bottom;
  const [search, setSearch] = useState('');
  const [queueFilter, setQueueFilter] = useState<BusinessOrderQueue>('all');
  // Deep link from the pay-after confirm dialog: BusinessOrdersList { queue: 'prep' }.
  const queueParam = (route.params as { queue?: string } | undefined)?.queue;
  useEffect(() => {
    if (queueParam && BUSINESS_ORDER_QUEUE_FILTERS.includes(queueParam as BusinessOrderQueue)) {
      setQueueFilter(queueParam as BusinessOrderQueue);
    }
  }, [queueParam]);

  const issuesSelected = !cashMode && queueFilter === 'issues';
  const { feeds, sections, search: serverSearch, refresh, onOrderMutated } =
    useBusinessOrdersScreen({ cashMode, locationId, issuesSelected });
  const activeFeed = feeds.active;
  const orders = activeFeed.orders as BusinessOrder[];
  const summary = activeFeed.summary;
  const loading = activeFeed.loading;
  const error = activeFeed.error;
  const issueExtras = issuesSelected
    ? [...((feeds.cash?.orders ?? []) as BusinessOrder[]), ...(sections?.failed.items ?? [])]
    : [];
  const searchTerm = search.trim();
  const serverResults = (serverSearch?.results ?? []) as BusinessOrder[];
  const searching = !!serverSearch?.searching;

  const filtered = (() => {
    if (cashMode) return filterByText(orders, search);
    const q = searchTerm.toLowerCase();
    // While searching, rows already loaded (closed sections included) are matched
    // here as you type; the server adds the ones that are not loaded.
    const loadedClosed = q
      ? CLOSED_ORDER_GROUPS.flatMap((g) => (sections?.[g].items ?? []) as BusinessOrder[])
      : [];
    const local = filterByText(
      mergeOrders(orders, issueExtras, loadedClosed),
      search
    );
    const pool = mergeOrders(local, q ? serverResults : []);
    const queue = pane === 'history' ? 'all' : queueFilter;
    const queued = pool.filter((order) =>
      matchesBusinessOrderQueue(resolveOrderPhase(orderToPhaseInput(order), 'business'), queue)
    );
    return counterSplit ? [...queued].sort((a, b) => compareCounterOrders(a, b)) : queued;
  })();

  const historySearching = pane === 'history' && searchTerm.length > 0;
  const showSections = pane === 'history' && !cashMode && !!sections && !historySearching;

  const onSearch = useCallback(
    (text: string) => {
      setSearch(text);
      serverSearch?.setTerm(text);
    },
    [serverSearch]
  );

  const handleMutated = onOrderMutated;
  const historyEmpty =
    pane === 'history' &&
    !historySearching &&
    !!summary &&
    !CLOSED_ORDER_GROUPS.some((group) => summary[group] > 0);

  const openQueueOrder = useCallback(
    (orderId: string) => {
      if (!counterSplit) {
        onOpenOrder(orderId);
        return;
      }
      setSelectedId(orderId);
      setTicketOpen(true);
    },
    [counterSplit, onOpenOrder]
  );

  useEffect(() => {
    const ids = new Set(orders.map((order) => order.id));
    if (!seenIds.current) {
      seenIds.current = ids;
      return;
    }
    const fresh = orders.find(
      (order) => order.current_status === 'pending' && !seenIds.current?.has(order.id)
    );
    seenIds.current = ids;
    if (fresh && fresh.id !== selectedId) setIncomingNumber(fresh.order_number ?? fresh.id);
  }, [orders, selectedId]);

  useEffect(() => {
    if (!counterSplit || pane !== 'live' || selectedId) return;
    if (filtered[0]) setSelectedId(filtered[0].id);
  }, [counterSplit, pane, selectedId, filtered[0]?.id]);

  const closedOrders = CLOSED_ORDER_GROUPS.flatMap(
    (group) => (sections?.[group].items ?? []) as BusinessOrder[]
  );
  const selectedOrder =
    filtered.find((order) => order.id === selectedId) ??
    orders.find((order) => order.id === selectedId) ??
    closedOrders.find((order) => order.id === selectedId) ??
    null;

  useEffect(() => {
    if (pane !== 'history' || !sections) return;
    sections.completed.setPinned(true);
    return () => sections.completed.setPinned(false);
  }, [pane, sections]);

  const renderItem = useCallback(
    ({ item }: { item: BusinessOrder }) =>
      counterSplit ? (
        <BusinessOrderQueueRow
          order={item}
          selected={item.id === selectedId}
          onPress={() => openQueueOrder(item.id)}
        />
      ) : (
        <BusinessOrderCompactRow
          order={item}
          layout={layout}
          onPressDetails={() => onOpenOrder(item.id)}
          onOrderMutated={handleMutated}
        />
      ),
    [counterSplit, selectedId, openQueueOrder, onOpenOrder, handleMutated, layout]
  );

  const renderClosedOrder = useCallback(
    (order: BusinessOrder) =>
      counterSplit ? (
        <BusinessOrderQueueRow
          order={order}
          selected={order.id === selectedId}
          onPress={() => openQueueOrder(order.id)}
        />
      ) : (
        <BusinessOrderCompactRow
          order={order}
          layout={layout}
          onPressDetails={() => onOpenOrder(order.id)}
          onOrderMutated={handleMutated}
        />
      ),
    [counterSplit, selectedId, openQueueOrder, onOpenOrder, handleMutated, layout]
  );

  const filterControls = (
    <>
      {locationId && onClearLocation ? (
        <View
          testID="orders-location-filter"
          style={[styles.locationFilter, { backgroundColor: colors.primaryTint }]}
        >
          <Text
            variant="labelLarge"
            style={{ color: colors.primary.main, flexShrink: 1 }}
            numberOfLines={1}
          >
            {t('business.orders.locationFilter', 'Showing {{name}}', {
              name: locationName ?? t('business.orders.thisLocation', 'this location'),
            })}
          </Text>
          <Pressable
            testID="orders-location-filter-clear"
            accessibilityRole="button"
            onPress={onClearLocation}
            hitSlop={8}
          >
            <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
              {t('business.orders.allLocations', 'All locations')}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <SearchInput
        placeholder={t('business.orders.search', 'Search orders')}
        value={search}
        onChangeText={onSearch}
        onClear={() => onSearch('')}
        containerStyle={styles.search}
      />
      {!cashMode && pauseLocationId ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          <LocationOrdersAvailability
            allLocations={false}
            locationId={pauseLocationId}
            locationName={pauseLocationName}
            canManage={canManagePause}
          />
        </View>
      ) : !cashMode && ordersApi.mode === 'owner' ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          <LocationOrdersAvailability allLocations />
        </View>
      ) : null}
      {!cashMode && pane === 'live' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.queueFiltersScroll}
          contentContainerStyle={[
            styles.queueFilters,
            {
              gap: spacing.xs,
              paddingHorizontal: spacing.md,
              paddingTop: spacing.xs,
              paddingBottom: spacing.sm,
            },
          ]}
        >
          {BUSINESS_ORDER_QUEUE_FILTERS.map((filter) => {
            const selected = queueFilter === filter;
            const defaults: Record<BusinessOrderQueue, string> = {
              confirm: 'Confirm',
              prep: 'Prep',
              pickup: 'Ready',
              issues: 'Issues',
              all: 'All',
            };
            return (
              <Pressable
                key={filter}
                onPress={() => setQueueFilter(filter)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[
                  styles.queueChip,
                  {
                    borderColor: selected
                      ? hero
                        ? colors.accent.main
                        : colors.primary.main
                      : hero
                        ? colors.surface
                        : colors.divider,
                    backgroundColor: selected
                      ? hero
                        ? colors.accent.main
                        : colors.primaryTint
                      : colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.queueChipLabel,
                    {
                      color: selected
                        ? hero
                          ? colors.accent.ink
                          : colors.primary.main
                        : colors.text.primary,
                    },
                  ]}
                >
                  {filter === 'all'
                    ? t('business.orders.counter.allActive', 'All active')
                    : t(`orders.queue.${filter}`, defaults[filter])}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
      {cashMode ? (
        <Banner visible icon="cash">
          {t(
            'business.orders.cashBanner',
            'Orders needing cash exception reconciliation'
          )}
        </Banner>
      ) : null}
      {hero ? (
        <BrandHero testID="business-orders-hero" style={{ marginBottom: spacing.xs }}>
          {filterControls}
        </BrandHero>
      ) : (
        filterControls
      )}
      {error ? (
        <Text style={{ color: colors.error.main, padding: 16 }}>{error}</Text>
      ) : null}
      {pane === 'live' && incomingNumber ? (
        <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text.primary }}>
            {t('business.orders.counter.newOrder', 'New order #{{number}} is waiting.', { number: incomingNumber })}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const fresh = orders.find((order) => order.order_number === incomingNumber || order.id === incomingNumber);
              if (fresh) openQueueOrder(fresh.id);
              setIncomingNumber(null);
            }}
          >
            <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
              {t('business.orders.counter.openNewOrder', 'Open new order')}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setIncomingNumber(null)}>
            <Text style={{ color: colors.text.secondary }}>{t('business.orders.counter.dismiss', 'Dismiss')}</Text>
          </Pressable>
        </View>
      ) : null}
      {loading && filtered.length === 0 && (pane === 'live' || (pane === 'history' && !summary)) ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <View style={{ flex: 1, flexDirection: counterSplit && windowWidth >= 900 ? 'row' : 'column' }}>
          {counterSplit && windowWidth < 900 && ticketOpen ? null : (
            <FlatList
              data={pane === 'history' && !historySearching ? [] : filtered}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              style={styles.listFlex}
              contentContainerStyle={[
                styles.list,
                tableLayout ? styles.listTable : null,
                { paddingBottom: listBottomPadding },
              ]}
              extraData={selectedId ?? layout}
              ListHeaderComponent={
                tableLayout && filtered.length > 0 ? <BusinessOrdersTableHeader layout={layout} /> : null
              }
              ListFooterComponent={
                <>
                  {searching ? <ActivityIndicator style={{ marginVertical: spacing.md }} /> : null}
                  {showSections && sections ? (
                    <OrdersClosedSections
                      sections={sections}
                      summary={summary}
                      renderOrder={renderClosedOrder}
                    />
                  ) : null}
                  {issuesSelected && sections ? (
                    <ClosedOrdersMore section={sections.failed} testID="orders-issues-failed-more" />
                  ) : null}
                  {issuesSelected ? <IssuesFollowUpLinks /> : null}
                </>
              }
              refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
              ListEmptyComponent={
                historyEmpty ? (
                  <Text style={{ textAlign: 'center', marginTop: 24, color: colors.text.secondary }}>
                    {t('business.orders.counter.noHistory', 'No recent history.')}
                  </Text>
                ) : pane === 'history' || searching ? null : pane === 'live' && filtered.length === 0 ? (
                  <View style={{ alignItems: 'center', marginTop: 24, gap: 8 }}>
                    <Text style={{ color: colors.text.primary, fontWeight: '700' }}>
                      {cashMode
                        ? t('business.orders.empty', 'No orders found')
                        : t('business.orders.counter.noActive', 'No active orders.')}
                    </Text>
                    {!cashMode && onOpenHistory ? (
                      <>
                        <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>
                          {t('business.orders.counter.noActiveHelp', 'The counter is clear. Recent history is one tap away.')}
                        </Text>
                        <Pressable accessibilityRole="button" onPress={onOpenHistory} style={{ minHeight: 44, justifyContent: 'center' }}>
                          <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
                            {t('business.orders.counter.openHistory', 'Open recent history')}
                          </Text>
                        </Pressable>
                      </>
                    ) : null}
                  </View>
                ) : null
              }
            />
          )}
          {counterSplit && (windowWidth >= 900 || ticketOpen) ? (
            <View style={{ flex: windowWidth >= 900 ? 1.15 : 1, borderLeftWidth: windowWidth >= 900 ? 1 : 0, borderLeftColor: colors.divider }}>
              <BusinessOrderTicketPane
                order={selectedOrder}
                showBack={windowWidth < 900}
                onBack={() => setTicketOpen(false)}
                onOpenFull={onOpenOrder}
                onOrderMutated={handleMutated}
              />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
});

function IssuesFollowUpLinks() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const ordersApi = useOrdersApi();
  const deliveries =
    ordersApi.mode === 'delegate'
      ? 'DelegateFailedDeliveries'
      : 'BusinessFailedDeliveriesList';
  const pickups =
    ordersApi.mode === 'delegate' ? 'DelegateFailedPickups' : 'BusinessFailedPickupsList';
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <Pressable
        onPress={() => navigation.navigate(deliveries as never)}
        accessibilityRole="button"
      >
        <Text>
          {t('business.failedDeliveries.title', 'Failed deliveries')}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => navigation.navigate(pickups as never)}
        accessibilityRole="button"
      >
        <Text>{t('business.failedPickups.title', 'Failed pickups')}</Text>
      </Pressable>
    </View>
  );
}

type OrdersRouteParams = SalesNavParams & {
  cashReconciliation?: boolean;
  locationId?: string;
  locationName?: string;
};

/**
 * Business Orders with period chips (Today / Yesterday / 7 days / All) and the
 * Orders | By item switch. All + Orders is the existing paginated list, unchanged.
 * A bounded period reads GET /orders/sales once per (period, status, location) and
 * both views share that response. The paginated list is only mounted on All + Orders,
 * so it never loads while a period is shown, and sales never loads on All + Orders.
 */
export const BusinessOrdersListView = observer(function BusinessOrdersListView(
  props: BusinessOrdersListViewProps
) {
  if (props.cashMode) return <BusinessOrdersAllList {...props} />;
  return <BusinessOrdersSalesScreen {...props} />;
});

const BusinessOrdersSalesScreen = observer(function BusinessOrdersSalesScreen(
  props: BusinessOrdersListViewProps
) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const layout = ordersListLayoutFor(windowWidth);
  const tabListBottomPadding = useMainTabContentBottomPadding(24);
  const listBottomPadding =
    route.name === 'BusinessOrders' ? tabListBottomPadding : 24 + insets.bottom;

  const ordersApi = useOrdersApi();
  const { persona } = useStore();
  const pauseLocationId =
    props.locationId ||
    (ordersApi.mode === 'delegate' ? persona.activeDelegation?.locationId : undefined);
  const pauseLocationName =
    props.locationName ||
    (ordersApi.mode === 'delegate' ? persona.activeDelegation?.locationName : undefined);
  const canManagePause =
    ordersApi.mode !== 'delegate' ||
    !!persona.activeDelegation?.permissions?.includes('delegation.orders.manage');
  const [state, setState] = useState<SalesScreenState>({ period: 'all', view: 'orders' });
  const [surface, setSurface] = useState<'live' | 'history' | 'sales'>('live');
  const params = route.params as SalesNavParams | undefined;
  const navKey = params
    ? [params.initialPeriod ?? '', params.initialView ?? '', params.salesNavAt ?? ''].join('|')
    : '';
  const appliedNavKey = useRef<string | null>(null);
  useEffect(() => {
    if (appliedNavKey.current === navKey) return;
    appliedNavKey.current = navKey;
    const next = salesStateFromNavParams(params);
    if (next) {
      setState(next);
      setSurface(next.period === 'all' && next.view === 'orders' ? 'live' : 'sales');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- navKey covers the sales params
  }, [navKey]);

  const queueParam = (route.params as { queue?: string } | undefined)?.queue;
  const [queueFilter, setQueueFilter] = useState<BusinessOrderQueue>('all');
  useEffect(() => {
    if (queueParam && BUSINESS_ORDER_QUEUE_FILTERS.includes(queueParam as BusinessOrderQueue)) {
      setQueueFilter(queueParam as BusinessOrderQueue);
    }
  }, [queueParam]);
  const [search, setSearch] = useState('');

  const bounded = salesNeeded(state);
  const sales = useBusinessOrderSales({
    enabled: bounded,
    query: { period: isSalesPeriod(state.period) ? state.period : 'today', locationId: props.locationId },
  });
  const data = bounded ? sales.data : null;

  const onSelectPeriod = useCallback(
    (period: OrdersPeriodChoice) => {
      setSurface('sales');
      setState((s) => selectPeriod(s, period));
    },
    []
  );
  const onSelectView = useCallback(
    (view: OrdersSalesView) => {
      setSurface('sales');
      setState((s) => selectView(s, view));
    },
    []
  );
  const openSales = useCallback(() => {
    setSurface('sales');
    setState((s) => (s.period === 'all' ? { period: 'today', view: s.view === 'items' ? 'items' : 'orders' } : s));
  }, []);

  const periodOrders = useMemo(() => {
    const rows = (data?.orders ?? []).map(salesOrderToBusinessOrder);
    const local = filterByText(rows, search);
    return local.filter((order) =>
      matchesBusinessOrderQueue(resolveOrderPhase(orderToPhaseInput(order), 'business'), queueFilter)
    );
  }, [data, search, queueFilter]);

  const surfaceSwitch = (
    <View style={{ flexDirection: 'row', gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.xs }}>
      {([
        ['live', t('business.orders.counter.live', 'Live')],
        ['history', t('business.orders.counter.history', 'History')],
        ['sales', t('business.orders.counter.sales', 'Sales')],
      ] as const).map(([id, label]) => {
        const selected = surface === id;
        return (
          <Pressable
            key={id}
            testID={'orders-surface-' + id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => (id === 'sales' ? openSales() : setSurface(id))}
            style={[
              styles.queueChip,
              {
                borderColor: selected ? colors.primary.main : colors.divider,
                backgroundColor: selected ? colors.primaryTint : colors.surface,
              },
            ]}
          >
            <Text style={[styles.queueChipLabel, { color: selected ? colors.primary.main : colors.text.primary }]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const controls = (
    <View testID="orders-sales-controls" style={{ backgroundColor: colors.pageBackground, paddingTop: spacing.xs }}>
      {surfaceSwitch}
      {surface === 'sales' ? (
        <>
          <OrdersSalesViewSwitch view={state.view} onSelect={onSelectView} />
          <OrdersPeriodChips view={state.view} period={state.period} onSelect={onSelectPeriod} />
          {bounded && data ? (
            <OrdersSalesSummaryStrip summary={data.summary} currency={data.currency} />
          ) : null}
        </>
      ) : null}
    </View>
  );

  if (surface !== 'sales' || legacyListNeeded(state)) {
    return (
      <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
        {controls}
        <BusinessOrdersAllList
          {...props}
          pane={surface === 'history' ? 'history' : 'live'}
          onOpenHistory={() => setSurface('history')}
        />
      </View>
    );
  }

  const refreshControl = (
    <RefreshControl refreshing={sales.loading && !!data} onRefresh={() => void sales.refresh()} />
  );
  const emptyText = (text: string) => (
    <Text style={{ textAlign: 'center', marginTop: 24, color: colors.text.secondary }}>{text}</Text>
  );
  const status = sales.error ? (
    <View style={{ padding: 16, alignItems: 'center' }}>
      <Text style={{ color: colors.error.main, textAlign: 'center' }}>{sales.error}</Text>
      <Pressable accessibilityRole="button" onPress={() => void sales.refresh()} style={{ marginTop: 8 }}>
        <Text style={{ color: colors.primary.main, fontWeight: '700' }}>{t('common.retry', 'Retry')}</Text>
      </Pressable>
    </View>
  ) : !data ? (
    <ActivityIndicator style={{ marginTop: 32 }} />
  ) : null;

  return (
    <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
      {controls}
      {pauseLocationId ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          <LocationOrdersAvailability
            allLocations={false}
            locationId={pauseLocationId}
            locationName={pauseLocationName}
            canManage={canManagePause}
          />
        </View>
      ) : ordersApi.mode === 'owner' ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          <LocationOrdersAvailability allLocations />
        </View>
      ) : null}
      {status ??
        (state.view === 'orders' ? (
          <>
            <SearchInput
              placeholder={t('business.orders.search', 'Search orders')}
              value={search}
              onChangeText={setSearch}
              onClear={() => setSearch('')}
              containerStyle={styles.search}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.queueFiltersScroll}
              contentContainerStyle={[
                styles.queueFilters,
                { gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.sm },
              ]}
            >
              {BUSINESS_ORDER_QUEUE_FILTERS.map((filter) => {
                const selected = queueFilter === filter;
                const defaults: Record<BusinessOrderQueue, string> = {
                  confirm: 'Confirm',
                  prep: 'Prep',
                  pickup: 'Ready',
                  issues: 'Issues',
                  all: 'All',
                };
                return (
                  <Pressable
                    key={filter}
                    testID={'orders-period-queue-' + filter}
                    onPress={() => setQueueFilter(filter)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[
                      styles.queueChip,
                      {
                        borderColor: selected ? colors.primary.main : colors.divider,
                        backgroundColor: selected ? colors.primaryTint : colors.surface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.queueChipLabel,
                        { color: selected ? colors.primary.main : colors.text.primary },
                      ]}
                    >
                      {t('orders.queue.' + filter, defaults[filter])}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <FlatList
              testID="orders-period-list"
              data={periodOrders}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <BusinessOrderCompactRow
                  order={item}
                  layout={layout}
                  hideActions
                  onPressDetails={() => props.onOpenOrder(item.id)}
                />
              )}
              contentContainerStyle={[styles.list, { paddingBottom: listBottomPadding }]}
              refreshControl={refreshControl}
              ListEmptyComponent={emptyText(
                search.trim() || queueFilter !== 'all'
                  ? t('orders.queue.empty', 'No items in this queue.')
                  : t('business.orders.sales.emptyOrders', 'No orders in this period.')
              )}
            />
          </>
        ) : (
          <FlatList
            testID="orders-sales-items-list"
            data={data?.items ?? []}
            keyExtractor={(item, index) => salesItemKey(item, index)}
            renderItem={({ item, index }) => (
              <SalesByItemRow item={item} rank={index} fallbackCurrency={data?.currency ?? null} />
            )}
            contentContainerStyle={[styles.list, { paddingTop: spacing.sm, paddingBottom: listBottomPadding }]}
            refreshControl={refreshControl}
            ListEmptyComponent={emptyText(
              t('business.orders.sales.emptyItems', 'No items sold in this period.')
            )}
          />
        ))}
    </View>
  );
});

export default function BusinessOrdersListScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const route = useRoute();
  const params = (route.params ?? {}) as OrdersRouteParams;
  const cashMode = params.cashReconciliation === true;
  return (
    <BusinessOrdersListView
      hero
      cashMode={cashMode}
      locationId={params.locationId}
      locationName={params.locationName}
      onClearLocation={() =>
        (navigation as unknown as { setParams: (p: OrdersRouteParams) => void }).setParams({
          locationId: undefined,
          locationName: undefined,
        })
      }
      onOpenOrder={(orderId) =>
        navigation.navigate('BusinessOrderDetail', { orderId })
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // SearchInput is width: '100%', so side margins would push it past the right edge;
  // let it stretch between 12pt insets instead, matching the switch and summary card.
  search: { marginHorizontal: 12, marginVertical: 12, width: 'auto', alignSelf: 'stretch' },
  locationFilter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  queueFiltersScroll: { flexGrow: 0, flexShrink: 0 },
  queueFilters: { alignItems: 'center' },
  queueChip: {
    borderWidth: 1,
    borderRadius: 999,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  queueChipLabel: {
    fontSize: 13,
    fontWeight: '600',
    includeFontPadding: false,
  },
  listFlex: { flex: 1 },
  list: { paddingHorizontal: 12, paddingBottom: 24 },
  listTable: { paddingHorizontal: 16 },
});
