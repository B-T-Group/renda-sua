import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOrdersApi } from '../../contexts/OrdersApiContext';
import { useStore } from '../../stores/RootStore';
import type { BusinessLocation } from '../../types/business/locations';
import {
  fetchBusinessLocations,
  readLocationsCache,
} from './useBusinessLocationsList';
import { useFocusEffect } from '@react-navigation/native';

export type OrdersLocationScope = {
  locationId?: string;
  locationName?: string;
  locations: BusinessLocation[];
  showPicker: boolean;
  showLocationOnRow: boolean;
  pauseAllLocations: boolean;
  pauseLocationId?: string;
  pauseLocationName?: string;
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

function lockedDelegateScope(
  locationId: string | undefined,
  locationName: string | undefined
): OrdersLocationScope {
  return {
    locationId,
    locationName,
    locations: [],
    showPicker: false,
    showLocationOnRow: false,
    pauseAllLocations: false,
    pauseLocationId: locationId,
    pauseLocationName: locationName,
    selectLocation: () => undefined,
  };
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
    if (delegate) return lockedDelegateScope(routeLocationId || grantId, routeLocationName || grantName);
    return ownerScope({
      locations: owner.locations,
      loaded: owner.loaded,
      selectedId,
      routeLocationName,
      selectLocation,
    });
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

function ownerScope(input: {
  locations: BusinessLocation[];
  loaded: boolean;
  selectedId?: string;
  routeLocationName?: string;
  selectLocation: (id: string | null) => void;
}): OrdersLocationScope {
  const { locations, loaded, selectedId, routeLocationName, selectLocation } = input;
  const single = loaded && locations.length === 1 ? locations[0] : null;
  const picked = locations.find((row) => row.id === selectedId);
  const locationId = single ? undefined : selectedId;
  const locationName = single?.name ?? picked?.name ?? routeLocationName;
  const pauseId = selectedId || single?.id;
  return {
    locationId,
    locationName,
    locations,
    showPicker: loaded && locations.length > 1,
    showLocationOnRow: !single && !selectedId,
    pauseAllLocations: !pauseId && !single,
    pauseLocationId: pauseId,
    pauseLocationName: locationName,
    selectLocation,
  };
}
