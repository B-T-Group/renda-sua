export type OrdersLocationRow = {
  id: string;
  name: string;
};

export type OrdersLocationScopeData<T extends OrdersLocationRow> = {
  locationId?: string;
  locationName?: string;
  locations: T[];
  showPicker: boolean;
  showLocationOnRow: boolean;
  pauseAllLocations: boolean;
  pauseLocationId?: string;
  pauseLocationName?: string;
};

/** Delegates stay on the grant location and never list stores. */
export function lockedDelegateOrdersScope(
  locationId: string | undefined,
  locationName: string | undefined
): OrdersLocationScopeData<OrdersLocationRow> {
  return {
    locationId,
    locationName,
    locations: [],
    showPicker: false,
    showLocationOnRow: false,
    pauseAllLocations: false,
    pauseLocationId: locationId,
    pauseLocationName: locationName,
  };
}

export function ownerOrdersLocationScope<T extends OrdersLocationRow>(input: {
  locations: T[];
  loaded: boolean;
  selectedId?: string;
  routeLocationName?: string;
}): OrdersLocationScopeData<T> {
  const { locations, loaded, selectedId, routeLocationName } = input;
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
  };
}
