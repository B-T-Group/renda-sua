import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ActivityIndicator, SegmentedButtons } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '@/contexts/ThemeContext';
import { useBusinessFocus } from '../../hooks/business/useBusinessFocus';
import BusinessItemsListScreen from './BusinessItemsListScreen';
import BusinessRentalsStudioScreen from './BusinessRentalsStudioScreen';

type Segment = 'items' | 'rentals';
type CatalogParams = { segment?: Segment; tab?: string; moderationStatus?: string } | undefined;

/**
 * Catalog tab: sale items (sell), the rentals studio (rent), or both behind an
 * Items | Rentals switch (both). Both sides stay mounted so switching never
 * reloads or flashes.
 */
export default function BusinessCatalogTabScreen() {
  const { t } = useTranslation();
  const { focus, loading, me } = useBusinessFocus();
  const { colors, spacing } = useTheme();
  const route = useRoute();
  const navigation = useNavigation<{ setParams: (p: Record<string, unknown>) => void }>();
  const params = route.params as CatalogParams;
  // Opening rental requests or the schedule lands on the Rentals side.
  const wanted: Segment | undefined =
    params?.segment ?? (params?.tab === 'requests' || params?.tab === 'schedule' ? 'rentals' : undefined);
  const [segment, setSegment] = useState<Segment>(wanted ?? 'items');
  const [mounted, setMounted] = useState<Record<Segment, boolean>>({ items: segment === 'items', rentals: segment === 'rentals' });

  useEffect(() => {
    if (wanted) setSegment(wanted);
  }, [wanted]);
  useEffect(() => {
    setMounted((m) => (m[segment] ? m : { ...m, [segment]: true }));
  }, [segment]);

  if (loading && !me) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          padding: spacing.lg,
          backgroundColor: colors.pageBackground,
        }}
      >
        <ActivityIndicator />
      </View>
    );
  }

  if (focus === 'rent_items') return <BusinessRentalsStudioScreen />;
  if (focus !== 'both') return <BusinessItemsListScreen />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.pageBackground }} testID="business-catalog-both">
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
        <SegmentedButtons
          value={segment}
          onValueChange={(v) => {
            setSegment(v as Segment);
            navigation.setParams({ segment: v });
          }}
          buttons={[
            { value: 'items', label: t('business.tabs.items', 'Items'), testID: 'catalog-segment-items' },
            { value: 'rentals', label: t('business.tabs.rentals', 'Rentals'), testID: 'catalog-segment-rentals' },
          ]}
        />
      </View>
      {mounted.items ? (
        <View style={segment === 'items' ? { flex: 1 } : { display: 'none' }}>
          <BusinessItemsListScreen />
        </View>
      ) : null}
      {mounted.rentals ? (
        <View style={segment === 'rentals' ? { flex: 1 } : { display: 'none' }}>
          <BusinessRentalsStudioScreen />
        </View>
      ) : null}
    </View>
  );
}
