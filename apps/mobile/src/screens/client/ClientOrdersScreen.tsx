import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Button, IconButton, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ClientOrderListRow } from '../../components/client/ClientOrderListRow';
import { HubTabs } from '../../components/common/HubTabs';
import { SearchInput } from '../../components/common/SearchInput';
import { OrdersActivityGroupedFooter } from '../../components/orders/OrdersActivityGroupedFooter';
import { useTheme } from '../../contexts/ThemeContext';
import { useClientOrders } from '../../hooks/useClientOrders';
import { useMyOrdersLive } from '../../hooks/useMyOrdersLive';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { useOrdersActivityPartition } from '../../hooks/useOrdersActivityPartition';
import { pickInitialClientOrdersSegment } from '../../utils/clientOrdersHubSegment';
import { sortOrdersByModifiedDesc } from '../../utils/orderListSort';
import {
  type OrderHubFilter,
  matchesOrderHub,
  orderToPhaseInput,
  resolveOrderPhase,
} from '../../utils/orderPhase';
import type { ClientRootStackParamList } from '../../navigation/types';
import type { Order } from '../../types/agent';

function actionNeededCount(orders: Order[]): number {
  return orders.filter((order) =>
    matchesOrderHub(
      resolveOrderPhase(orderToPhaseInput(order), 'client'),
      'action_needed'
    )
  ).length;
}

export default function ClientOrdersScreen() {
  const { t, i18n } = useTranslation();
  const { colors, spacing, typography } = useTheme();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const { orders, loading, error, fetchOrders, refresh } = useClientOrders();
  const listBottomPadding = useMainTabContentBottomPadding();
  const [hubSegment, setHubSegmentState] = useState<OrderHubFilter>('action_needed');
  // Each time the tab gains focus, open on the first non-empty segment once the
  // list has loaded. A tap on a segment cancels that, so it never flips under the user.
  const pickPending = useRef(true);
  const [focusTick, setFocusTick] = useState(0);
  const setHubSegment = useCallback((next: OrderHubFilter) => {
    pickPending.current = false;
    setHubSegmentState(next);
  }, []);
  useFocusEffect(
    useCallback(() => {
      pickPending.current = true;
      setFocusTick((n) => n + 1);
    }, [])
  );
  const [searchDraft, setSearchDraft] = useState('');
  // Live order changes (Hasura subscription, only while this tab is focused and
  // the app is in front): reload silently, keeping the current search.
  const liveSearchRef = useRef(searchDraft);
  liveSearchRef.current = searchDraft;
  useMyOrdersLive({
    onChange: () => {
      const term = liveSearchRef.current.trim();
      void fetchOrders(term ? { search: term } : {}, true);
    },
  });
  const navigation = useNavigation();
  const rootNav = navigation.getParent<NativeStackNavigationProp<ClientRootStackParamList>>();
  const needsActionCount = useMemo(() => actionNeededCount(orders), [orders]);
  useEffect(() => {
    if (!pickPending.current || loading) return;
    pickPending.current = false;
    setHubSegmentState(pickInitialClientOrdersSegment(orders));
  }, [focusTick, loading, orders]);

  const listData = useMemo(() => {
    const filtered = orders.filter((order) =>
      matchesOrderHub(resolveOrderPhase(orderToPhaseInput(order), 'client'), hubSegment)
    );
    return sortOrdersByModifiedDesc(filtered);
  }, [hubSegment, orders]);

  const groupInactive = hubSegment === 'all' || hubSegment === 'past';
  const { active, completed, cancelled, hasInactive } = useOrdersActivityPartition(
    listData,
    groupInactive
  );

  const applySearch = useCallback(() => {
    void fetchOrders(searchDraft.trim() ? { search: searchDraft.trim() } : {});
  }, [fetchOrders, searchDraft]);

  const clearSearch = useCallback(() => {
    setSearchDraft('');
    void fetchOrders({});
  }, [fetchOrders]);

  const onSearchSubmit = useCallback(() => {
    applySearch();
  }, [applySearch]);

  const onBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('ClientBrowse' as never);
  }, [navigation]);

  const renderItem = useCallback(
    ({ item }: { item: Order }) => (
      <ClientOrderListRow
        order={item}
        locale={locale}
        onPress={() =>
          rootNav?.navigate('OrderDetail', { orderId: item.id, backTo: 'orders' })
        }
        onOrderMutated={refresh}
        onRatePress={(mode) =>
          rootNav?.navigate('OrderDetail', {
            orderId: item.id,
            rate: mode,
            backTo: 'orders',
          })
        }
      />
    ),
    [locale, refresh, rootNav]
  );

  const listHeader = useMemo(
    () => (
      <View style={{ paddingTop: spacing.md }}>
        <View style={styles.titleRow}>
          <IconButton
            icon="arrow-left"
            iconColor={colors.text.primary}
            onPress={onBack}
            accessibilityLabel={t('common.back', 'Back')}
            style={styles.backButton}
          />
          <View style={{ flex: 1, paddingRight: spacing.sm }}>
            <Text variant="headlineSmall" style={[typography.h5, { color: colors.text.primary }]}>
              {t('client.orders.title', 'My orders')}
            </Text>
          </View>
          <IconButton
            icon="refresh"
            mode="contained-tonal"
            onPress={() => void refresh()}
            accessibilityLabel={t('common.refresh', 'Refresh')}
          />
        </View>

        {loading && orders.length === 0 ? (
          <ActivityIndicator style={{ marginVertical: spacing.lg }} size="large" />
        ) : null}

        {error ? (
          <View style={[styles.banner, { borderColor: colors.error.main, backgroundColor: colors.surface, marginBottom: spacing.md }]}>
            <Text style={{ color: colors.error.main, flex: 1 }}>{error}</Text>
            <Button mode="text" onPress={() => void refresh()} compact>
              {t('common.retry', 'Retry')}
            </Button>
          </View>
        ) : null}

        {!loading || orders.length > 0 ? (
          <>
            <View style={[styles.searchRow, { marginBottom: spacing.sm }]}>
              <SearchInput
                value={searchDraft}
                onChangeText={setSearchDraft}
                onSubmitEditing={onSearchSubmit}
                onClear={clearSearch}
                placeholder={t('client.orders.searchPlaceholder', 'Order number, store...')}
                containerStyle={styles.searchInput}
              />
            </View>

            <View style={{ marginBottom: spacing.md, marginTop: spacing.xs }}>
              <HubTabs
                value={hubSegment}
                onChange={setHubSegment}
                tabs={[
                  { value: 'all', label: t('orders.hub.all', 'All') },
                  {
                    value: 'action_needed',
                    label: t('orders.hub.actionNeeded', 'Action'),
                    count: needsActionCount,
                  },
                  { value: 'waiting', label: t('orders.hub.waiting', 'Waiting') },
                  { value: 'past', label: t('orders.hub.past', 'Past') },
                ]}
              />
            </View>

            {hasInactive && active.length > 0 ? (
              <Text
                variant="titleSmall"
                style={{
                  color: colors.text.primary,
                  fontWeight: '700',
                  marginBottom: spacing.sm,
                }}
              >
                {t('orders.sections.activeOrders', 'Active orders')}
              </Text>
            ) : null}
          </>
        ) : null}
      </View>
    ),
    [
      active.length,
      clearSearch,
      colors,
      error,
      hasInactive,
      hubSegment,
      loading,
      needsActionCount,
      onBack,
      onSearchSubmit,
      orders.length,
      refresh,
      searchDraft,
      spacing,
      t,
      typography.h5,
    ]
  );

  const listFooter = useMemo(
    () =>
      groupInactive ? (
        <OrdersActivityGroupedFooter
          completed={completed}
          cancelled={cancelled}
          renderOrder={(order) => (
            <ClientOrderListRow
              order={order}
              locale={locale}
              onPress={() =>
                rootNav?.navigate('OrderDetail', {
                  orderId: order.id,
                  backTo: 'orders',
                })
              }
              onOrderMutated={refresh}
              onRatePress={(mode) =>
                rootNav?.navigate('OrderDetail', {
                  orderId: order.id,
                  rate: mode,
                  backTo: 'orders',
                })
              }
            />
          )}
        />
      ) : null,
    [
      cancelled,
      completed,
      groupInactive,
      locale,
      refresh,
      rootNav,
    ]
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.pageBackground }]} edges={['top']}>
      <FlatList
        data={active}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        contentContainerStyle={{ paddingBottom: listBottomPadding, paddingHorizontal: spacing.md }}
        refreshControl={<RefreshControl refreshing={loading && orders.length > 0} onRefresh={() => void refresh()} />}
        ListEmptyComponent={
          loading || hasInactive ? null : (
            <View style={{ padding: spacing.lg }}>
              <Text variant="bodyMedium" style={{ color: colors.text.secondary, textAlign: 'center' }}>
                {hubSegment === 'action_needed'
                  ? t(
                      'orders.hub.emptyActionNeeded',
                      'Nothing needs your attention right now.'
                    )
                  : hubSegment === 'waiting'
                    ? t('orders.hub.emptyWaiting', 'No orders waiting.')
                    : hubSegment === 'past'
                      ? t('orders.hub.emptyPast', 'No past orders yet.')
                      : t(
                          'orders.hub.emptyAll',
                          'When you place an order, it will appear here.'
                        )}
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { margin: 0, marginLeft: -8 },
  searchRow: { flexDirection: 'row', alignItems: 'center' },
  searchInput: { flex: 1 },
  banner: { padding: 12, borderWidth: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
});
