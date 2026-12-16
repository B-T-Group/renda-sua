import React, { useCallback, useEffect, useState } from 'react';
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
import {
  BusinessOrderCompactRow,
  BusinessOrdersTableHeader,
} from '@/components/business/BusinessOrderCompactRow';
import { ordersListLayoutFor } from '@/utils/ordersListLayout';
import { ClosedOrdersMore, OrdersClosedSections } from '@/components/orders/OrdersClosedSections';
import { useMainTabContentBottomPadding } from '@/hooks/useMainTabContentBottomPadding';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandHero } from '@/components/common/BrandHero';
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
export const BusinessOrdersListView = observer(function BusinessOrdersListView({
  cashMode = false,
  onOpenOrder,
  locationId,
  locationName,
  onClearLocation,
  hero = false,
}: BusinessOrdersListViewProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  // Slim rows on phones, a table on wider windows (iPad, rotation, split view).
  const { width: windowWidth } = useWindowDimensions();
  const layout = ordersListLayoutFor(windowWidth);
  const tableLayout = layout !== 'compact';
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
    return pool.filter((order) =>
      matchesBusinessOrderQueue(
        resolveOrderPhase(orderToPhaseInput(order), 'business'),
        queueFilter
      )
    );
  })();

  const showSections = !cashMode && !!sections && queueFilter === 'all' && !searchTerm;

  const onSearch = useCallback(
    (text: string) => {
      setSearch(text);
      serverSearch?.setTerm(text);
    },
    [serverSearch]
  );

  const handleMutated = onOrderMutated;
  /** Closed sections exist when the summary says some closed orders are there to open. */
  const hasClosedSections =
    showSections && !!summary && CLOSED_ORDER_GROUPS.some((g) => summary[g] > 0);

  const renderItem = useCallback(
    ({ item }: { item: BusinessOrder }) => (
      <BusinessOrderCompactRow
        order={item}
        layout={layout}
        onPressDetails={() => onOpenOrder(item.id)}
        onOrderMutated={handleMutated}
      />
    ),
    [onOpenOrder, handleMutated, layout]
  );

  const renderClosedOrder = useCallback(
    (order: BusinessOrder) => (
      <BusinessOrderCompactRow
        order={order}
        layout={layout}
        onPressDetails={() => onOpenOrder(order.id)}
        onOrderMutated={handleMutated}
      />
    ),
    [onOpenOrder, handleMutated, layout]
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
      {!cashMode ? (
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
              pickup: 'Pickup',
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
                  {t(`orders.queue.${filter}`, defaults[filter])}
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
      {loading && filtered.length === 0 ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          style={styles.listFlex}
          contentContainerStyle={[
            styles.list,
            tableLayout ? styles.listTable : null,
            { paddingBottom: listBottomPadding },
          ]}
          extraData={layout}
          ListHeaderComponent={
            <>
              {hasClosedSections && filtered.length > 0 ? (
                <Text
                  variant="titleSmall"
                  style={{
                    color: colors.text.primary,
                    fontWeight: '700',
                    marginBottom: 8,
                  }}
                >
                  {t('orders.sections.activeOrders', 'Active orders')}
                </Text>
              ) : null}
              {tableLayout && filtered.length > 0 ? <BusinessOrdersTableHeader layout={layout} /> : null}
            </>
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
            </>
          }
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={() => void refresh()} />
          }
          ListEmptyComponent={
            hasClosedSections || searching ? null : (
              <Text style={{ textAlign: 'center', marginTop: 24, color: colors.text.secondary }}>
                {cashMode
                  ? t('business.orders.empty', 'No orders found')
                  : t('orders.queue.empty', 'No items in this queue.')}
              </Text>
            )
          }
        />
      )}
    </View>
  );
});

type OrdersRouteParams = {
  cashReconciliation?: boolean;
  locationId?: string;
  locationName?: string;
};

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
  search: { margin: 12 },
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
    minHeight: 36,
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
