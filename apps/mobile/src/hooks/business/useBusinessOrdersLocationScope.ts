import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOrdersApi } from '../../contexts/OrdersApiContext';
import { useStore } from '../../stores/RootStore';
import type { BusinessLocation } from '../../types/business/locations';
import {
  lockedDelegateOrdersScope,
  ownerOrdersLocationScope,
  type OrdersLocationScopeData,
} from '../../utils/businessOrdersLocationScope';
import {
  fetchBusinessLocations,
  readLocationsCache,
} from './useBusinessLocationsList';
import { useFocusEffect } from '@react-navigation/native';

export type OrdersLocationScope = OrdersLocationScopeData<BusinessLocation> & {
  selectLocation: (id: string | null) => void;
};

function useOwnerLocations(enabled: boolean): { locations: BusinessLocation[]; loaded: boolean } {
  const cached = enabled ? readLocationsCache() : null;
  const [locations, setLocations] = useState<BusinessLocation[]>(cached ?? []);
  const [loaded, setLoaded] = useState(Boolean(cached) || !enabled);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      setLocations(await fetchBusinessLocations());
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  }, [enabled]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return { locations: enabled ? locations : [], loaded };
}

/** Location filter for Orders. Delegates stay on the grant location and never list stores. */
export function useBusinessOrdersLocationScope(
  routeLocationId?: string,
  routeLocationName?: string,
  ordersNavAt?: number
): OrdersLocationScope {
  const ordersApi = useOrdersApi();
  const { persona } = useStore();
  const delegate = ordersApi.mode === 'delegate';
  const owner = useOwnerLocations(!delegate);
  const grantId = persona.activeDelegation?.locationId;
  const grantName = persona.activeDelegation?.locationName;
  const [selectedId, setSelectedId] = useState<string | undefined>(routeLocationId);

  useEffect(() => {
    setSelectedId(routeLocationId);
  }, [routeLocationId, ordersNavAt]);

  const selectLocation = useCallback((id: string | null) => {
    setSelectedId(id ?? undefined);
  }, []);

  return useMemo(() => {
    if (delegate) {
      return {
        ...lockedDelegateOrdersScope(
          routeLocationId || grantId,
          routeLocationName || grantName
        ),
        locations: [],
        selectLocation: () => undefined,
      };
    }
    return {
      ...ownerOrdersLocationScope({
        locations: owner.locations,
        loaded: owner.loaded,
        selectedId,
        routeLocationName,
      }),
      selectLocation,
    };
  }, [
    delegate,
    routeLocationId,
    routeLocationName,
    grantId,
    grantName,
    owner.locations,
    owner.loaded,
    selectedId,
    selectLocation,
  ]);
}
