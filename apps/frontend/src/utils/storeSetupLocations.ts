export interface SetupLocationShape {
  locationId: string;
  locationName: string;
  isRestaurant: boolean;
  isPrimary: boolean;
  completed: boolean;
  needsRestaurantChoice: boolean;
  hoursConfirmed: boolean;
}

type RawLocation = Partial<SetupLocationShape> & {
  id?: string;
  name?: string | null;
  storeSetupCompleted?: boolean;
  [key: string]: unknown;
};

/** The API returns id, name and storeSetupCompleted for each location. */
export function normalizeStoreSetupStatus<T extends object>(status: T): T {
  const s = status as T & {
    locations?: RawLocation[];
    locationId?: string | null;
    locationName?: string | null;
    isRestaurant?: boolean;
    completed?: boolean;
    needsRestaurantChoice?: boolean;
    commissionPricingMode?: unknown;
    hoursConfirmed?: boolean;
  };
  const raw: RawLocation[] =
    Array.isArray(s.locations) && s.locations.length > 0
      ? s.locations
      : s.locationId
      ? [
          {
            locationId: s.locationId,
            locationName: s.locationName || '',
            isRestaurant: s.isRestaurant,
            isPrimary: true,
            completed: s.completed,
            needsRestaurantChoice: s.needsRestaurantChoice,
            commissionPricingMode: s.commissionPricingMode,
            hoursConfirmed: s.hoursConfirmed,
          },
        ]
      : [];
  if (raw.length === 0) return status;
  const locations = raw
    .map((l) => ({
      ...l,
      locationId: l.locationId || l.id || '',
      locationName: (l.locationName || l.name || '').trim(),
      isRestaurant: l.isRestaurant === true,
      isPrimary: l.isPrimary === true,
      completed: l.storeSetupCompleted ?? l.completed ?? false,
      needsRestaurantChoice:
        l.needsRestaurantChoice ?? s.needsRestaurantChoice ?? false,
      hoursConfirmed: l.hoursConfirmed === true,
    }))
    .filter((l) => l.locationId);
  return { ...status, locations };
}

export function remainingSetupSteps(location: {
  completed: boolean;
  needsRestaurantChoice: boolean;
  hoursConfirmed: boolean;
}): number {
  if (location.completed) return 0;
  // Commission and/or hours are confirmed together when the setup is saved.
  return (
    1 +
    (location.hoursConfirmed ? 0 : 1) +
    (location.needsRestaurantChoice ? 1 : 0)
  );
}

export function formatSetupStatus(
  location: SetupLocationShape,
  isFr: boolean
): string {
  if (location.completed) return isFr ? 'Prête' : 'Ready';
  const n = remainingSetupSteps(location);
  if (isFr) return n === 1 ? '1 étape restante' : n + ' étapes restantes';
  return n === 1 ? '1 step left' : n + ' steps left';
}

export function setupLocationName(
  location: { locationName?: string | null },
  fallback: string | null | undefined,
  isFr: boolean
): string {
  return (
    location.locationName?.trim() ||
    fallback?.trim() ||
    (isFr ? 'Point de vente' : 'Location')
  );
}

export function copiedIdsFromSetupResponse(response: unknown): string[] {
  const r = response as {
    data?: {
      location?: { copiedLocationIds?: string[] };
      copiedLocationIds?: string[];
    };
  } | null;
  return (
    r?.data?.location?.copiedLocationIds ?? r?.data?.copiedLocationIds ?? []
  );
}
