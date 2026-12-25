import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
  FlatList,
  Pressable,
  RefreshControl,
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
import { useBusinessOrdersLocationScope } from '@/hooks/business/useBusinessOrdersLocationScope';
import {
  OrdersPeriodChips,
  OrdersSalesSummaryStrip,
  OrdersSalesViewSwitch,
  SalesByItemRow,
} from '@/components/business/orders/BusinessOrdersSalesParts';
import {
  BusinessOrdersLiveBanner,
  BusinessOrdersManagingBar,
  BusinessOrdersToolbar,
  type OrdersSurface,
} from '@/components/business/orders/BusinessOrdersChrome';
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
import { compareCounterOrders } from '@/utils/businessOrderCounterDisplay';
import { ClosedOrdersMore, OrdersClosedSections } from '@/components/orders/OrdersClosedSections';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMainTabContentBottomPadding } from '@/hooks/useMainTabContentBottomPadding';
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
  locationId?: string;
  locationName?: string;
  onClearLocation?: () => void;
  hero?: boolean;
  pane?: 'live' | 'history';
  onOpenHistory?: () => void;
  search?: string;
  onSearch?: (text: string) => void;
  queueFilter?: BusinessOrderQueue;
  showLocation?: boolean;
};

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

function filterByText(orders: BusinessOrder[], search: string): BusinessOrder[] {
  const q = search.trim().toLowerCase();
  if (!q) return orders;
  return orders.filter((o) => {
    const client = [o.client?.user?.first_name, o.client?.user?.last_name].join(' ').toLowerCase();
    const items = businessOrderItemTitle(o).toLowerCase();
    const location = o.business_location?.name?.toLowerCase() ?? '';
    return (
      o.order_number?.toLowerCase().includes(q) ||
      o.current_status?.toLowerCase().includes(q) ||
      client.includes(q) ||
      items.includes(q) ||
      location.includes(q)
    );
  });
}

function orderMatchesLocation(order: BusinessOrder, locationId?: string): boolean {
  if (!locationId) return true;
  return !order.business_location_id || order.business_location_id === locationId;
}

const BusinessOrdersAllList = observer(function BusinessOrdersAllList({
  cashMode = false,
  onOpenOrder,
  locationId,
  pane = 'live',
  onOpenHistory,
  search: searchProp,
  onSearch,
  queueFilter: queueProp,
  showLocation = false,
}: BusinessOrdersListViewProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const layout = ordersListLayoutFor(windowWidth);
  const tableLayout = layout !== 'compact';
  const [incomingNumber, setIncomingNumber] = useState<string | null>(null);
  const seenIds = useRef<Set<string> | null>(null);
  const tabListBottomPadding = useMainTabContentBottomPadding(24);
  // The Orders tab sits above the docked bottom tab bar; stack screens do not.
  const listBottomPadding =
    route.name === 'BusinessOrders' ? tabListBottomPadding : 24 + insets.bottom;
  const [localSearch, setLocalSearch] = useState('');
  const search = searchProp ?? localSearch;
  const [localQueue, setLocalQueue] = useState<BusinessOrderQueue>('all');
  const queueFilter = queueProp ?? localQueue;
  const queueParam = (route.params as { queue?: string } | undefined)?.queue;
  useEffect(() => {
    if (queueParam && BUSINESS_ORDER_QUEUE_FILTERS.includes(queueParam as BusinessOrderQueue)) {
      setLocalQueue(queueParam as BusinessOrderQueue);
    }
  }, [queueParam]);

  const issuesSelected = !cashMode && queueFilter === 'issues';
  const { feeds, sections, search: serverSearch, refresh, onOrderMutated } =
    useBusinessOrdersScreen({ cashMode, locationId, issuesSelected });
  const activeFeed = feeds.active;
  const orders = (activeFeed.orders as BusinessOrder[]).filter((order) =>
    orderMatchesLocation(order, locationId)
  );
  const summary = activeFeed.summary;
  const loading = activeFeed.loading;
  const error = activeFeed.error;
  const issueExtras = issuesSelected
    ? [...((feeds.cash?.orders ?? []) as BusinessOrder[]), ...(sections?.failed.items ?? [])]
    : [];
  const searchTerm = search.trim();
  const serverResults = ((serverSearch?.results ?? []) as BusinessOrder[]).filter((order) =>
    orderMatchesLocation(order, locationId)
  );
  const searching = !!serverSearch?.searching;

  const filtered = (() => {
    if (cashMode) return filterByText(orders, search);
    const q = searchTerm.toLowerCase();
    const loadedClosed = q
      ? CLOSED_ORDER_GROUPS.flatMap((g) => (sections?.[g].items ?? []) as BusinessOrder[])
      : [];
    const local = filterByText(mergeOrders(orders, issueExtras, loadedClosed), search);
    const pool = mergeOrders(local, q ? serverResults : []);
    const queue = pane === 'history' ? 'all' : queueFilter;
    const queued = pool.filter((order) =>
      matchesBusinessOrderQueue(resolveOrderPhase(orderToPhaseInput(order), 'business'), queue)
    );
    return [...queued].sort((a, b) => compareCounterOrders(a, b));
  })();

  const historySearching = pane === 'history' && searchTerm.length > 0;
  const showSections = pane === 'history' && !cashMode && !!sections && !historySearching;

  const setSearch = useCallback(
    (text: string) => {
      if (onSearch) onSearch(text);
      else setLocalSearch(text);
      serverSearch?.setTerm(text);
    },
    [onSearch, serverSearch]
  );

  useEffect(() => {
    serverSearch?.setTerm(search);
  }, [search, serverSearch]);

  const handleMutated = onOrderMutated;
  const historyEmpty =
    pane === 'history' &&
    !historySearching &&
    !!summary &&
    !CLOSED_ORDER_GROUPS.some((group) => summary[group] > 0);

  useEffect(() => {
    seenIds.current = null;
    setIncomingNumber(null);
  }, [locationId]);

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
    if (fresh) setIncomingNumber(fresh.order_number ?? fresh.id);
  }, [orders]);

  useEffect(() => {
    if (pane !== 'history' || !sections) return;
    sections.completed.setPinned(true);
    return () => sections.completed.setPinned(false);
  }, [pane, sections]);

  const renderItem = useCallback(
    ({ item }: { item: BusinessOrder }) => (
      <BusinessOrderCompactRow
        order={item}
        layout={layout}
        showLocation={showLocation}
        onPressDetails={() => onOpenOrder(item.id)}
        onOrderMutated={handleMutated}
      />
    ),
    [onOpenOrder, handleMutated, layout, showLocation]
  );

  const renderClosedOrder = useCallback(
    (order: BusinessOrder) => (
      <BusinessOrderCompactRow
        order={order}
        layout={layout}
        showLocation={showLocation}
        onPressDetails={() => onOpenOrder(order.id)}
        onOrderMutated={handleMutated}
      />
    ),
    [onOpenOrder, handleMutated, layout, showLocation]
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
      {cashMode ? (
        <>
          <Banner visible icon="cash">
            {t('business.orders.cashBanner', 'Orders needing cash exception reconciliation')}
          </Banner>
          <SearchInput
            placeholder={t('business.orders.search', 'Search orders')}
            value={search}
            onChangeText={setSearch}
            onClear={() => setSearch('')}
            containerStyle={styles.search}
          />
        </>
      ) : null}
      {error ? <Text style={{ color: colors.error.main, padding: 16 }}>{error}</Text> : null}
      {pane === 'live' && incomingNumber ? (
        <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text.primary }}>
            {t('business.orders.counter.newOrder', 'New order #{{number}} is waiting.', { number: incomingNumber })}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const fresh = orders.find((order) => order.order_number === incomingNumber || order.id === incomingNumber);
              if (fresh) onOpenOrder(fresh.id);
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
        <FlatList
          testID="business-orders-live-list"
          data={pane === 'history' && !historySearching ? [] : filtered}
          keyExtractor={(item) => item.id}
          extraData={locationId ?? layout}
          renderItem={renderItem}
          style={styles.listFlex}
          contentContainerStyle={[styles.list, tableLayout ? styles.listTable : null, { paddingBottom: listBottomPadding }]}
          ListHeaderComponent={
            tableLayout && filtered.length > 0 ? <BusinessOrdersTableHeader layout={layout} /> : null
          }
          ListFooterComponent={
            <>
              {searching ? <ActivityIndicator style={{ marginVertical: spacing.md }} /> : null}
              {showSections && sections ? (
                <OrdersClosedSections sections={sections} summary={summary} renderOrder={renderClosedOrder} />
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
                  <Pressable accessibilityRole="button" onPress={onOpenHistory} style={{ minHeight: 44, justifyContent: 'center' }}>
                    <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
                      {t('business.orders.counter.openHistory', 'Open recent history')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
});

function IssuesFollowUpLinks() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const ordersApi = useOrdersApi();
  const deliveries = ordersApi.mode === 'delegate' ? 'DelegateFailedDeliveries' : 'BusinessFailedDeliveriesList';
  const pickups = ordersApi.mode === 'delegate' ? 'DelegateFailedPickups' : 'BusinessFailedPickupsList';
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <Pressable onPress={() => navigation.navigate(deliveries as never)} accessibilityRole="button">
        <Text>{t('business.failedDeliveries.title', 'Failed deliveries')}</Text>
      </Pressable>
      <Pressable onPress={() => navigation.navigate(pickups as never)} accessibilityRole="button">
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
  // The Orders tab sits above the docked bottom tab bar; stack screens do not.
  const listBottomPadding =
    route.name === 'BusinessOrders' ? tabListBottomPadding : 24 + insets.bottom;
  const ordersApi = useOrdersApi();
  const { persona, incomingOrder } = useStore();
  const ordersNavAt = (route.params as { ordersNavAt?: number } | undefined)?.ordersNavAt;
  const scope = useBusinessOrdersLocationScope(props.locationId, props.locationName, ordersNavAt);
  const canManagePause =
    ordersApi.mode !== 'delegate' ||
    !!persona.activeDelegation?.permissions?.includes('delegation.orders.manage');
  const [state, setState] = useState<SalesScreenState>({ period: 'all', view: 'orders' });
  const [surface, setSurface] = useState<OrdersSurface>('live');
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
    query: { period: isSalesPeriod(state.period) ? state.period : 'today', locationId: scope.locationId },
  });
  const data = bounded ? sales.data : null;

  const onSelectPeriod = useCallback((period: OrdersPeriodChoice) => {
    setSurface('sales');
    setState((s) => selectPeriod(s, period));
  }, []);
  const onSelectView = useCallback((view: OrdersSalesView) => {
    setSurface('sales');
    setState((s) => selectView(s, view));
  }, []);
  const openSales = useCallback(() => {
    setSurface('sales');
    setState((s) => (s.period === 'all' ? { period: 'today', view: s.view === 'items' ? 'items' : 'orders' } : s));
  }, []);
  const onSurface = useCallback(
    (next: OrdersSurface) => (next === 'sales' ? openSales() : setSurface(next)),
    [openSales]
  );

  const periodOrders = useMemo(() => {
    const rows = (data?.orders ?? [])
      .map(salesOrderToBusinessOrder)
      .filter((order) => orderMatchesLocation(order, scope.locationId));
    const local = filterByText(rows, search);
    return local.filter((order) =>
      matchesBusinessOrderQueue(resolveOrderPhase(orderToPhaseInput(order), 'business'), queueFilter)
    );
  }, [data, search, queueFilter, scope.locationId]);

  const chrome = (
    <>
      <BusinessOrdersManagingBar
        locationName={scope.locationName}
        showPicker={scope.showPicker}
        locations={scope.locations}
        selectedId={scope.locationId}
        onSelectLocation={scope.selectLocation}
        pauseAllLocations={scope.pauseAllLocations}
        pauseLocationId={scope.pauseLocationId}
        pauseLocationName={scope.pauseLocationName}
        canManagePause={canManagePause}
      />
      <BusinessOrdersToolbar
        surface={surface}
        onSurface={onSurface}
        queue={queueFilter}
        onQueue={setQueueFilter}
        search={search}
        onSearch={setSearch}
        showQueue={surface !== 'history'}
      />
      <BusinessOrdersLiveBanner disconnected={incomingOrder.ordersLiveStatus === 'disconnected'} />
    </>
  );

  if (surface !== 'sales' || legacyListNeeded(state)) {
    return (
      <View style={[styles.container, { backgroundColor: colors.pageBackground }]}>
        {chrome}
        <BusinessOrdersAllList
          {...props}
          locationId={scope.locationId}
          showLocation={scope.showLocationOnRow}
          pane={surface === 'history' ? 'history' : 'live'}
          onOpenHistory={() => setSurface('history')}
          search={search}
          onSearch={setSearch}
          queueFilter={queueFilter}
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
      {chrome}
      {surface === 'sales' ? (
        <View testID="orders-sales-controls" style={{ backgroundColor: colors.pageBackground }}>
          <OrdersSalesViewSwitch view={state.view} onSelect={onSelectView} />
          <OrdersPeriodChips view={state.view} period={state.period} onSelect={onSelectPeriod} />
          {bounded && data ? <OrdersSalesSummaryStrip summary={data.summary} currency={data.currency} /> : null}
        </View>
      ) : null}
      {status ??
        (state.view === 'orders' ? (
          <FlatList
            testID="orders-period-list"
            data={periodOrders}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <BusinessOrderCompactRow
                order={item}
                layout={layout}
                hideActions
                showLocation={scope.showLocationOnRow}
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
            ListEmptyComponent={emptyText(t('business.orders.sales.emptyItems', 'No items sold in this period.'))}
          />
        ))}
    </View>
  );
});

export default function BusinessOrdersListScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const route = useRoute();
  const params = (route.params ?? {}) as OrdersRouteParams;
  const cashMode = params.cashReconciliation === true;
  return (
    <BusinessOrdersListView
      cashMode={cashMode}
      locationId={params.locationId}
      locationName={params.locationName}
      onOpenOrder={(orderId) => navigation.navigate('BusinessOrderDetail', { orderId })}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  search: { marginHorizontal: 12, marginVertical: 12, width: 'auto', alignSelf: 'stretch' },
  listFlex: { flex: 1 },
  list: { paddingHorizontal: 12, paddingBottom: 24 },
  listTable: { paddingHorizontal: 16 },
});
