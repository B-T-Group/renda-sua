import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Button,
  FAB,
  Searchbar,
  SegmentedButtons,
  Text,
} from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DashboardRentalRequestCard } from '../../components/business/DashboardRentalRequestCard';
import { BusinessRentalCatalogCard } from '../../components/business/rentals/BusinessRentalCatalogCard';
import { BusinessRentalScheduleTab } from '../../components/business/rentals/schedule/BusinessRentalScheduleTab';
import { BusinessRentalRespondDialog } from '../../components/business/rentals/BusinessRentalRespondDialog';
import { ModerationFilterBanner } from '../../components/common/ModerationFilterBanner';
import { StatusPill } from '../../components/common/StatusPill';
import { useTheme } from '../../contexts/ThemeContext';
import { useClientFlags } from '../../contexts/ClientFlagsContext';
import { rentalsApi } from '../../services/rentalsApi';
import type { BusinessRootStackParamList } from '../../navigation/types';
import {
  useMainTabContentBottomPadding,
} from '../../hooks/useMainTabContentBottomPadding';
import { useTabBarGeometry } from '../../navigation/tabBarGeometry';
import type {
  BusinessRentalItemRow,
  BusinessRentalRequestRow,
} from '../../types/rentals';
import { formatChangeDetail } from '../../utils/rentals/rentalRequestFormat';
import { compareSoonestRequestStart } from '../../utils/rentals/dashboardRentalRequests';
import {
  formatRentalRequestLocalDateTime,
  matchesBusinessQueue,
  rentalItemMatchesModerationFilter,
  rentalPhaseColors,
  resolveRentalPhase,
  type BusinessActionQueue,
  type RentalModerationFilter,
} from '../../utils/rentals';
import { RentalBufferRulesEntry } from '../../components/business/rentals/RentalBufferRulesSheet';

type Tab = 'catalog' | 'requests' | 'schedule';
type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;
type RentalsRouteParams = NonNullable<
  BusinessRootStackParamList['BusinessRentalsStudio']
>;
type ModerationFilter = NonNullable<RentalsRouteParams['moderationStatus']>;

function rentalItemMatchesSearch(item: BusinessRentalItemRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const name = item.name?.toLowerCase() ?? '';
  const description = item.description?.toLowerCase() ?? '';
  return name.includes(q) || description.includes(q);
}

const QUEUE_FILTERS: BusinessActionQueue[] = [
  'respond',
  'collect_pay',
  'start',
  'return',
  'all',
];

const QUEUE_COPY: Record<BusinessActionQueue, [string, string]> = {
  respond: ['rentals.queue.respond', 'Respond'],
  collect_pay: ['rentals.queue.collectPay', 'Collect pay'],
  start: ['rentals.queue.start', 'Start'],
  return: ['rentals.queue.return', 'Return'],
  all: ['rentals.queue.all', 'All'],
};

const QUEUE_ICONS: Record<BusinessActionQueue, React.ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  respond: 'reply',
  collect_pay: 'credit-card-outline',
  start: 'play',
  return: 'clipboard-arrow-left-outline',
  all: 'apps',
};

function RequestQueueFilters({
  value,
  onChange,
}: {
  value: BusinessActionQueue;
  onChange: (queue: BusinessActionQueue) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.queueRow}>
      {QUEUE_FILTERS.map((queue) => (
        <QueueChip key={queue} queue={queue} selected={value === queue} onPress={() => onChange(queue)} t={t} colors={colors} />
      ))}
    </ScrollView>
  );
}

function QueueChip({
  queue,
  selected,
  onPress,
  t,
  colors,
}: {
  queue: BusinessActionQueue;
  selected: boolean;
  onPress: () => void;
  t: (key: string, fallback: string) => string;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  const [key, fallback] = QUEUE_COPY[queue];
  const color = selected ? colors.primary.main : colors.text.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.queueChip, { borderColor: selected ? colors.primary.main : colors.divider, backgroundColor: selected ? colors.primaryTint : colors.surface }]}
    >
      <MaterialCommunityIcons name={QUEUE_ICONS[queue]} size={16} color={color} />
      <Text style={{ color, fontSize: 13, fontWeight: '600' }}>{t(key, fallback)}</Text>
    </Pressable>
  );
}

export default function BusinessRentalsStudioScreen() {
  const { t, i18n } = useTranslation();
  const { flags } = useClientFlags();
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const listBottomPadding = useMainTabContentBottomPadding(88);
  const tabBarGeometry = useTabBarGeometry();
  const navigation = useNavigation<Nav>();
  const route = useRoute();
  const routeParams = (route.params ?? {}) as RentalsRouteParams;
  // Main-tab hosts: Catalog (rentals) and Requests (rent focus: requests + schedule only).
  const isRequestsTab = route.name === 'BusinessRequests';
  const isCatalogTab = route.name === 'BusinessCatalog' || isRequestsTab;
  const fabBottom =
    (isCatalogTab
      ? tabBarGeometry.tabBarOverlayHeight
      : tabBarGeometry.bottomInset) + 16;
  const moderationStatus = routeParams?.moderationStatus;
  const [tab, setTab] = useState<Tab>(routeParams?.tab ?? (isRequestsTab ? 'requests' : 'catalog'));
  const [searchDraft, setSearchDraft] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(searchDraft), 300);
    return () => clearTimeout(id);
  }, [searchDraft]);

  useEffect(() => {
    const next = routeParams?.tab;
    if ((next === 'catalog' && !isRequestsTab) || next === 'requests' || next === 'schedule') {
      setTab(next);
    }
  }, [routeParams?.tab, isRequestsTab]);

  useEffect(() => {
    if (moderationStatus && !isRequestsTab) {
      setTab('catalog');
    }
  }, [moderationStatus, isRequestsTab]);

  const clearModerationFilter = useCallback(() => {
    navigation.setParams({ moderationStatus: undefined });
  }, [navigation]);

  const [items, setItems] = useState<BusinessRentalItemRow[]>([]);
  const [requests, setRequests] = useState<BusinessRentalRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [respondMode, setRespondMode] = useState<'available' | 'unavailable' | null>(
    null
  );
  const [respondReq, setRespondReq] = useState<BusinessRentalRequestRow | null>(null);
  const [staleBanner, setStaleBanner] = useState(false);

  const loadCatalog = useCallback(async () => {
    const list = await rentalsApi.getBusinessItems();
    setItems(list.filter((i) => !i.deleted_at));
  }, []);

  const loadRequests = useCallback(async () => {
    const list = await rentalsApi.getBusinessRequests();
    setRequests(list);
  }, []);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      await Promise.all([loadCatalog(), loadRequests()]);
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : t('business.rentals.loadError', 'Could not load rentals')
      );
    }
  }, [loadCatalog, loadRequests, t]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await loadAll();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  useFocusEffect(
    useCallback(() => {
      void loadCatalog();
    }, [loadCatalog])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  }, [loadAll]);

  const [queueFilter, setQueueFilter] = useState<BusinessActionQueue>('respond');
  const [queueTouched, setQueueTouched] = useState(false);

  useEffect(() => {
    if (queueTouched || loading || requests.length === 0) return;
    if (!requests.some((row) => row.status === 'pending')) setQueueFilter('all');
  }, [loading, queueTouched, requests]);

  const queuedRequests = useMemo(() => {
    const ordered = flags.rentals_dashboard_requests_enabled
      ? [...requests].sort(compareSoonestRequestStart)
      : requests;
    return ordered.filter((r) => {
      if (r.status === 'unavailable') return queueFilter === 'all';
      const info = resolveRentalPhase(
        {
          requestStatus: r.status,
          bookingStatus: r.rental_booking?.status ?? null,
        },
        'business'
      );
      return matchesBusinessQueue(info, queueFilter);
    });
  }, [flags.rentals_dashboard_requests_enabled, queueFilter, requests]);

  const scheduleItems = useMemo(
    () => items.map(({ id, name }) => ({ id, name })),
    [items]
  );

  const filteredCatalogItems = useMemo(() => {
    const list = items.filter((item) => {
      if (
        moderationStatus &&
        !rentalItemMatchesModerationFilter(item, moderationStatus as RentalModerationFilter)
      ) {
        return false;
      }
      return rentalItemMatchesSearch(item, debouncedSearch);
    });
    if (!moderationStatus) return list;
    return [...list].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  }, [debouncedSearch, items, moderationStatus]);

  const moderationBanner = moderationStatus ? (
    <ModerationFilterBanner
      message={
        moderationStatus === 'rejected'
          ? t(
              'business.rentals.rejectedFilterBanner',
              'Showing rentals that need updates after rejection.'
            )
          : t(
              'business.rentals.proposalFilterBanner',
              'Showing rentals with AI suggestions ready to review.'
            )
      }
      onClear={clearModerationFilter}
      clearLabel={t('business.rentals.clearFilter', 'Show all')}
    />
  ) : null;

  const emptyForModeration = (status: ModerationFilter) =>
    status === 'rejected'
      ? t(
          'business.rentals.emptyRejected',
          'No rejected rentals in your catalog. If this action still appears, pull to refresh the dashboard.'
        )
      : t(
          'business.rentals.emptyProposal',
          'No rentals with AI suggestions right now. Pull to refresh the dashboard if needed.'
        );

  const catalogListHeader = (
    <View style={{ marginBottom: spacing.sm, gap: spacing.sm }}>
      {moderationBanner}
      <RentalBufferRulesEntry />
      <Searchbar
        placeholder={t('business.rentals.catalog.searchPlaceholder', 'Search rentals')}
        value={searchDraft}
        onChangeText={setSearchDraft}
        style={{ backgroundColor: colors.surface }}
      />
    </View>
  );

  const catalogEmptyMessage = useMemo(() => {
    if (debouncedSearch.trim()) {
      return t('business.rentals.catalog.noSearchResults', 'No rentals match your search.');
    }
    if (moderationStatus === 'rejected') {
      return t(
        'business.rentals.emptyRejected',
        'No rejected rentals in your catalog. If this action still appears, pull to refresh the dashboard.'
      );
    }
    if (moderationStatus === 'proposal_pending') {
      return t(
        'business.rentals.emptyProposal',
        'No rentals with AI suggestions right now. Pull to refresh the dashboard if needed.'
      );
    }
    return t('business.rentals.catalog.empty', 'No rental items yet.');
  }, [debouncedSearch, moderationStatus, t]);

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => void onRefresh()}
      colors={[colors.primary.main]}
      tintColor={colors.primary.main}
    />
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
        <SegmentedButtons
          value={tab}
          onValueChange={(v) => setTab(v as Tab)}
          buttons={[
            ...(isRequestsTab
              ? []
              : [
                  {
                    value: 'catalog',
                    label: t('business.rentals.tabs.catalog', 'Catalog'),
                  },
                ]),
            {
              value: 'requests',
              label: t('business.rentals.tabs.requests', 'Requests'),
            },
            {
              value: 'schedule',
              label: t('business.rentals.tabs.schedule', 'Schedule'),
            },
          ]}
        />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary.main} />
      ) : null}

      {error && !loading ? (
        <View style={{ padding: spacing.md }}>
          <Text style={{ color: colors.error.main, marginBottom: 12 }}>{error}</Text>
          <Button mode="contained" onPress={() => void onRefresh()}>
            {t('common.retry', 'Retry')}
          </Button>
        </View>
      ) : null}

      {!loading && !error && tab === 'catalog' ? (
        <FlatList
          data={filteredCatalogItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            padding: spacing.md,
            paddingBottom: listBottomPadding,
          }}
          refreshControl={refreshControl}
          ListHeaderComponent={catalogListHeader}
          ListEmptyComponent={
            <Text style={{ color: colors.text.secondary, textAlign: 'center', marginTop: 40 }}>
              {catalogEmptyMessage}
            </Text>
          }
          renderItem={({ item }) => (
            <BusinessRentalCatalogCard
              item={item}
              onPress={(id) =>
                navigation.navigate('BusinessRentalItemDetail', { itemId: id })
              }
              onReviewProposal={(listingId) =>
                navigation.navigate('BusinessRentalAiProposal', { listingId })
              }
            />
          )}
        />
      ) : null}

      {!loading && !error && tab === 'requests' ? (
        <FlatList
          data={queuedRequests}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            padding: spacing.md,
            paddingBottom: Math.max(listBottomPadding - 64, insets.bottom + 24),
          }}
          refreshControl={refreshControl}
          ListEmptyComponent={
            <View style={{ marginTop: 40 }}>
              <Text
                style={[
                  typography.subtitle1,
                  { color: colors.text.primary, textAlign: 'center' },
                ]}
              >
                {requests.length === 0
                  ? t('business.rentals.emptyRequestsTitle', 'No booking requests')
                  : t('business.rentals.emptyQueue', 'No items in this queue.')}
              </Text>
              <Text
                style={{
                  color: colors.text.secondary,
                  textAlign: 'center',
                  marginTop: 8,
                }}
              >
                {requests.length === 0
                  ? t(
                      'business.rentals.emptyRequestsBody',
                      'When customers request your rentals, they will appear here.'
                    )
                  : t(
                      'business.rentals.emptyQueueHint',
                      'Try another queue filter.'
                    )}
              </Text>
            </View>
          }
          ListHeaderComponent={
            <View style={{ marginBottom: spacing.md, gap: 8 }}>
              {staleBanner ? (
                <View
                  style={{
                    backgroundColor: colors.primary.main + '14',
                    borderRadius: 12,
                    padding: spacing.sm,
                  }}
                >
                  <Text style={{ color: colors.primary.dark }}>
                    {t('rentals.modify.staleBanner', 'This request was updated. Review the latest version.')}
                  </Text>
                </View>
              ) : null}
              <RequestQueueFilters
                value={queueFilter}
                onChange={(queue) => {
                  setQueueTouched(true);
                  setQueueFilter(queue);
                }}
              />
            </View>
          }
          renderItem={({ item }) => {
            if (flags.rentals_dashboard_requests_enabled && item.status === 'pending') {
              return (
                <View style={{ marginBottom: spacing.md }}>
                  <DashboardRentalRequestCard
                    request={item}
                    onOpen={(selected) =>
                      navigation.navigate('BusinessRentalRequestDetail', { requestId: selected.id })
                    }
                    onAccept={(selected) => {
                      setRespondReq(selected);
                      setRespondMode('available');
                    }}
                    onDecline={(selected) => {
                      setRespondReq(selected);
                      setRespondMode('unavailable');
                    }}
                  />
                </View>
              );
            }
            const phase = resolveRentalPhase(
              {
                requestStatus: item.status,
                bookingStatus: item.rental_booking?.status ?? null,
              },
              'business'
            );
            const sc = rentalPhaseColors(phase.phase, colors);
            const client = item.client?.user;
            const name = [client?.first_name, client?.last_name]
              .filter(Boolean)
              .join(' ');
            const bookingId = item.rental_booking?.id;
            const primaryQueue = phase.businessQueue;
            const place = businessPlace(item);
            const itemName = item.rental_location_listing.rental_item.name;
            const openDetails = () => {
              if (bookingId) {
                navigation.navigate('BusinessRentalBookingDetail', { bookingId });
                return;
              }
              navigation.navigate('BusinessRentalRequestDetail', { requestId: item.id });
            };
            const actionQueue =
              primaryQueue === 'return' ||
              primaryQueue === 'collect_pay' ||
              primaryQueue === 'start';
            const canOpenDetails = item.status !== 'pending';
            return (
              <Pressable
                accessibilityRole={canOpenDetails ? 'button' : undefined}
                accessibilityLabel={
                  canOpenDetails
                    ? t('business.rentals.openRequestCardA11y', 'Open {{item}}, {{status}}', {
                        item: itemName,
                        status: t(phase.labelKey, item.status),
                      })
                    : undefined
                }
                onPress={canOpenDetails ? openDetails : undefined}
                style={[
                  styles.reqCard,
                  {
                    borderColor: colors.divider,
                    backgroundColor: colors.surface,
                    marginBottom: spacing.md,
                    padding: spacing.md,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <StatusPill
                    compact
                    label={item.status === 'pending' ? t('rentals.modify.requested', 'Requested') : t(phase.labelKey, item.status)}
                    backgroundColor={sc.backgroundColor}
                    textColor={sc.textColor}
                    borderColor={sc.borderColor}
                  />
                  {(item.change_summary?.fields?.length ?? 0) > 0 ? (
                    <StatusPill
                      compact
                      label={t('rentals.modify.updated', 'Updated')}
                      backgroundColor={colors.primary.main + '18'}
                      textColor={colors.primary.main}
                      borderColor={colors.primary.main + '44'}
                    />
                  ) : null}
                </View>
                <View style={[styles.header, { marginTop: 8 }]}>
                  <ListingThumb item={item} />
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.subtitle2, { color: colors.text.primary }]}>
                      {itemName}
                    </Text>
                    {place ? (
                      <View style={styles.metaRow}>
                        <MaterialCommunityIcons name="map-marker-outline" size={14} color={colors.text.secondary} />
                        <Text style={{ color: colors.text.secondary, marginLeft: 4, fontSize: 12, flex: 1 }}>{place}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                {(item.change_summary?.fields?.length ?? 0) > 0 ? (
                  <Text style={{ color: colors.primary.dark, marginTop: 6, fontSize: 13 }}>
                    {t('rentals.modify.changed', 'Changed: {{detail}}', {
                      detail: formatChangeDetail(item.change_summary, i18n.language),
                    })}
                  </Text>
                ) : null}
                {name ? (
                  <Text style={{ color: colors.text.secondary, marginTop: 4 }}>
                    {name}
                  </Text>
                ) : null}
                {phase.nextStepKey ? (
                  <Text
                    style={{ color: colors.text.secondary, marginTop: 4, fontSize: 12 }}
                    numberOfLines={2}
                  >
                    {t(phase.nextStepKey, '')}
                  </Text>
                ) : null}
                <Text style={{ color: colors.text.secondary, marginTop: 4, fontSize: 12 }}>
                  {formatRentalRequestLocalDateTime(item.created_at)}
                </Text>
                {item.status === 'pending' ? (
                  <View style={styles.actions}>
                    <Button
                      mode="contained"
                      compact
                      onPress={() => {
                        setRespondReq(item);
                        setRespondMode('available');
                      }}
                    >
                      {t('rentals.actions.accept', 'Accept')}
                    </Button>
                    <Button
                      mode="outlined"
                      compact
                      onPress={() => {
                        setRespondReq(item);
                        setRespondMode('unavailable');
                      }}
                    >
                      {t('rentals.actions.decline', 'Decline')}
                    </Button>
                  </View>
                ) : bookingId ? (
                  <Button
                    mode={actionQueue ? 'contained' : 'outlined'}
                    style={{ marginTop: 8 }}
                    onPress={openDetails}
                  >
                    {primaryQueue === 'return'
                      ? t('rentals.actions.confirmReturn', 'Confirm return')
                      : t('rentals.actions.openBooking', 'Open booking')}
                  </Button>
                ) : (
                  <Button mode="outlined" style={{ marginTop: 8 }} onPress={openDetails}>
                    {t('rentals.actions.viewRequest', 'View request')}
                  </Button>
                )}
              </Pressable>
            );
          }}
        />
      ) : null}

      {!loading && !error && tab === 'schedule' ? (
        <BusinessRentalScheduleTab
          items={scheduleItems}
          contentBottomPadding={Math.max(listBottomPadding - 64, insets.bottom + 24)}
          onOpenBooking={(bookingId) =>
            navigation.navigate('BusinessRentalBookingDetail', { bookingId })
          }
        />
      ) : null}

      {tab === 'catalog' ? (
        <FAB
          icon="plus"
          style={[styles.fab, { bottom: fabBottom, backgroundColor: colors.primary.main }]}
          color="#fff"
          onPress={() => navigation.navigate('BusinessAddRentalFromImage')}
          label={t('business.rentals.add', 'Add rental')}
        />
      ) : null}

      <BusinessRentalRespondDialog
        visible={!!respondMode && !!respondReq}
        mode={respondMode}
        request={respondReq}
        onDismiss={() => {
          setRespondMode(null);
          setRespondReq(null);
        }}
        onSuccess={() => void loadRequests()}
        onStale={() => {
          setStaleBanner(true);
          void loadRequests();
        }}
      />
    </View>
  );
}

function businessPlace(item: BusinessRentalRequestRow): string {
  const listing = item.rental_location_listing;
  return [listing.rental_item.business?.name, listing.business_location?.address?.city]
    .filter(Boolean)
    .join(' · ');
}

function ListingThumb({ item }: { item: BusinessRentalRequestRow }) {
  const { colors, borderRadius } = useTheme();
  const image = item.rental_location_listing.rental_item.rental_item_images?.[0];
  const uri = image?.display_url || image?.thumbnail || image?.image_url;
  return (
    <View style={[styles.thumb, { backgroundColor: colors.primary.main + '18', borderRadius: borderRadius.md }]}>
      {uri ? (
        <Image source={{ uri }} style={styles.thumbImage} resizeMode="cover" />
      ) : (
        <MaterialCommunityIcons name="warehouse" size={26} color={colors.primary.main} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  reqCard: { borderWidth: 1, borderRadius: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  thumb: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbImage: { width: 56, height: 56 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  fab: { position: 'absolute', right: 16 },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 4 },
  queueChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
