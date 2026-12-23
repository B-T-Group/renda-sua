import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { SearchInput } from '@/components/common/SearchInput';
import { LocationOrdersAvailability } from '@/components/business/locations/LocationOrdersAvailability';
import { useTheme } from '@/contexts/ThemeContext';
import type { BusinessLocation } from '@/types/business/locations';
import { BUSINESS_ORDER_QUEUE_FILTERS, type BusinessOrderQueue } from '@/utils/orderPhase';

export type OrdersSurface = 'live' | 'history' | 'sales';

type ScopeProps = {
  locationName?: string;
  showPicker: boolean;
  locations: BusinessLocation[];
  selectedId?: string;
  onSelectLocation: (id: string | null) => void;
  pauseAllLocations: boolean;
  pauseLocationId?: string;
  pauseLocationName?: string;
  canManagePause: boolean;
};

export function BusinessOrdersManagingBar(props: ScopeProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const [open, setOpen] = useState(false);
  const name = props.locationName
    ?? (props.showPicker || !props.selectedId
      ? t('business.orders.allLocations', 'All locations')
      : t('business.orders.thisLocation', 'this location'));
  const pauseMessage = props.pauseAllLocations
    ? t('business.orders.pauseAllBody', 'All locations will stop accepting new orders.')
    : t('business.orders.pauseStoreBody', '{{name}} will stop accepting new orders. Other stores stay unchanged.', {
        name: props.pauseLocationName ?? name,
      });

  return (
    <View testID="orders-managing-bar" style={[styles.bar, { borderBottomColor: colors.divider, paddingHorizontal: spacing.md }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
          {t('business.orders.managing', 'Managing orders for')}
        </Text>
        {props.showPicker ? (
          <Pressable
            testID="orders-location-picker"
            accessibilityRole="button"
            onPress={() => setOpen(true)}
            style={styles.pickerHit}
          >
            <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={1}>
              {name}
            </Text>
          </Pressable>
        ) : (
          <Text testID="orders-location-name" variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={1}>
            {name}
          </Text>
        )}
      </View>
      <LocationOrdersAvailability
        compact
        allLocations={props.pauseAllLocations}
        locationId={props.pauseLocationId}
        locationName={props.pauseLocationName}
        canManage={props.canManagePause}
        pauseScopeMessage={pauseMessage}
      />
      <LocationPickerModal
        open={open}
        locations={props.locations}
        selectedId={props.selectedId}
        onClose={() => setOpen(false)}
        onSelect={(id) => {
          props.onSelectLocation(id);
          setOpen(false);
        }}
      />
    </View>
  );
}

function LocationPickerModal({
  open,
  locations,
  selectedId,
  onClose,
  onSelect,
}: {
  open: boolean;
  locations: BusinessLocation[];
  selectedId?: string;
  onClose: () => void;
  onSelect: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!open) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <PickerRow
            label={t('business.orders.allLocations', 'All locations')}
            selected={!selectedId}
            onPress={() => onSelect(null)}
          />
          {locations.map((location) => (
            <PickerRow
              key={location.id}
              label={location.name}
              selected={selectedId === location.id}
              onPress={() => onSelect(location.id)}
            />
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

function PickerRow({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.pickerRow, { borderBottomColor: colors.divider }]}
    >
      <Text style={{ color: selected ? colors.primary.main : colors.text.primary, fontWeight: selected ? '700' : '400' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function BusinessOrdersToolbar({
  surface,
  onSurface,
  queue,
  onQueue,
  search,
  onSearch,
  showQueue,
}: {
  surface: OrdersSurface;
  onSurface: (surface: OrdersSurface) => void;
  queue: BusinessOrderQueue;
  onQueue: (queue: BusinessOrderQueue) => void;
  search: string;
  onSearch: (text: string) => void;
  showQueue: boolean;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { width } = useWindowDimensions();
  const phone = width < 700;
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <View testID="orders-toolbar" style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.xs, gap: spacing.xs }}>
      <View style={styles.toolbarRow}>
        {(['live', 'history', 'sales'] as const).map((id) => (
          <Chip
            key={id}
            testID={'orders-surface-' + id}
            label={t('business.orders.counter.' + id, id === 'live' ? 'Live' : id === 'history' ? 'History' : 'Sales')}
            selected={surface === id}
            onPress={() => onSurface(id)}
          />
        ))}
        {!phone && showQueue ? <QueueChips queue={queue} onQueue={onQueue} /> : null}
        <View style={{ flex: 1 }} />
        <Pressable
          testID="orders-search-toggle"
          accessibilityRole="button"
          accessibilityLabel={t('business.orders.search', 'Search orders')}
          onPress={() => setSearchOpen((v) => !v)}
          style={styles.searchToggle}
        >
          <MaterialCommunityIcons name="magnify" size={22} color={colors.text.primary} />
        </Pressable>
      </View>
      {phone && showQueue ? <QueueChips queue={queue} onQueue={onQueue} /> : null}
      <View style={searchOpen ? undefined : styles.searchHidden} pointerEvents={searchOpen ? 'auto' : 'none'}>
        <SearchInput
          placeholder={t('business.orders.search', 'Search orders')}
          value={search}
          onChangeText={onSearch}
          onClear={() => onSearch('')}
          containerStyle={styles.search}
        />
      </View>
      <View style={{ height: 0, backgroundColor: colors.pageBackground }} />
    </View>
  );
}

function QueueChips({ queue, onQueue }: { queue: BusinessOrderQueue; onQueue: (q: BusinessOrderQueue) => void }) {
  const { t } = useTranslation();
  const defaults: Record<BusinessOrderQueue, string> = {
    confirm: 'Confirm',
    prep: 'Prep',
    pickup: 'Ready',
    issues: 'Issues',
    all: 'All active',
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.queue}>
      {BUSINESS_ORDER_QUEUE_FILTERS.map((filter) => (
        <Chip
          key={filter}
          testID={'orders-queue-' + filter}
          label={filter === 'all' ? t('business.orders.counter.allActive', 'All active') : t(`orders.queue.${filter}`, defaults[filter])}
          selected={queue === filter}
          onPress={() => onQueue(filter)}
        />
      ))}
    </ScrollView>
  );
}

function Chip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: selected ? colors.primary.main : colors.divider,
          backgroundColor: selected ? colors.primaryTint : colors.surface,
        },
      ]}
    >
      <Text style={{ color: selected ? colors.primary.main : colors.text.primary, fontSize: 13, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function BusinessOrdersLiveBanner({ disconnected }: { disconnected: boolean }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  if (!disconnected) return null;
  return (
    <View testID="orders-live-disconnected" style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.xs }}>
      <Text style={{ color: colors.warning.dark }}>
        {t('business.orders.liveDisconnected', 'Live updates paused. Reconnecting…')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
  },
  pickerHit: { minHeight: 44, justifyContent: 'center' },
  toolbarRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  queue: { alignItems: 'center', gap: 6 },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  search: { marginHorizontal: 0, marginVertical: 4, width: 'auto', alignSelf: 'stretch' },
  searchToggle: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  searchHidden: { height: 0, overflow: 'hidden', opacity: 0 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 24 },
  sheet: { borderRadius: 12, overflow: 'hidden' },
  pickerRow: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
});
