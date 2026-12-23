import { useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BusinessRootStackParamList } from '../../navigation/types';
import {
  navigateBusinessOrdersTab,
  navigateBusinessRentals,
  navigateBusinessSaleItems,
} from '../../utils/navigateBusinessTabs';
import { normalizeBusinessFocus } from '../../types/businessFocus';
import type { LocationDetailActions } from '../../components/business/locations/LocationDetailView';
import type { BusinessLocation } from '../../types/business/locations';
import type { LocationSettingId } from '../../utils/locationHub';

/**
 * Shortcuts from a location: Orders and Preview store open scoped to it,
 * items and listings open the catalog filtered to it.
 */
export function useLocationDetailActions(
  location: BusinessLocation,
  focus: unknown,
  withAddAnother = false
): LocationDetailActions {
  const navigation =
    useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const interest = normalizeBusinessFocus(focus);
  return useMemo(
    () => ({
      onOrders: () =>
        navigateBusinessOrdersTab(navigation, {
          locationId: location.id,
          locationName: location.name,
        }),
      onItems: () =>
        navigateBusinessSaleItems(navigation, interest, { locationId: location.id }),
      onPreview: () =>
        navigation.navigate('StoreDetail', {
          businessId: location.id,
          previewMode: true,
        }),
      onSettings: () => navigation.navigate('BusinessLocationDetail', { locationId: location.id }),
      onHours: () => navigation.navigate('BusinessLocationHours', { locationId: location.id }),
      onLogo: () =>
        navigation.navigate('BusinessLocationSection', {
          locationId: location.id,
          section: 'identity',
        }),
      onTables: () =>
        navigation.navigate('BusinessLocationTables', {
          locationId: location.id,
          locationName: location.name,
        }),
      onListings: () =>
        navigateBusinessRentals(navigation, interest, {
          tab: 'catalog',
          locationId: location.id,
        }),
      onRequests: () =>
        interest === 'rent_items'
          ? navigation.navigate('BusinessMainTabs', {
              screen: 'BusinessRequests',
              params: { tab: 'requests' },
            })
          : navigateBusinessRentals(navigation, interest, { tab: 'requests' }),
      onSection: (section: LocationSettingId) => {
        if (section === 'hours') {
          navigation.navigate('BusinessLocationHours', { locationId: location.id });
          return;
        }
        if (section === 'tables') {
          navigation.navigate('BusinessLocationTables', {
            locationId: location.id,
            locationName: location.name,
          });
          return;
        }
        if (section === 'dedicated-agents') {
          navigation.navigate('BusinessLocationDedicatedAgents', { locationId: location.id });
          return;
        }
        navigation.navigate('BusinessLocationSection', {
          locationId: location.id,
          section,
        });
      },
      onBoost: () => navigation.navigate('BusinessBoostCreate', { locationId: location.id }),
      onAddAnother: withAddAnother
        ? () => navigation.navigate('BusinessLocationForm', {})
        : undefined,
    }),
    [navigation, location.id, location.name, interest, withAddAnother]
  );
}
