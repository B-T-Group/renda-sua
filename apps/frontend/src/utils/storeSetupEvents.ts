import type { StoreSetupStatus } from './signupDraftApi';
import { getDashboardCacheGeneration } from './dashboardDataCache';

export interface StoreSetupChange {
  completed: Array<{
    locationId: string;
    isRestaurant?: boolean;
    commissionPricingMode?: 'added_to_price' | 'included_in_price';
  }>;
}
const listeners = new Set<(change: StoreSetupChange) => void>();
let cached: { generation: number; status: StoreSetupStatus } | null = null;

export function rememberStoreSetupStatus(status: StoreSetupStatus): void {
  cached = { generation: getDashboardCacheGeneration(), status };
}
export function readStoreSetupCache(): StoreSetupStatus | null {
  return cached && cached.generation === getDashboardCacheGeneration()
    ? cached.status
    : null;
}
export function publishStoreSetupChange(change: StoreSetupChange): void {
  const current = readStoreSetupCache();
  if (current) {
    const locations = (current.locations ?? []).map((l) => {
      const done = change.completed.find((c) => c.locationId === l.locationId);
      return done
        ? {
            ...l,
            completed: true,
            hoursConfirmed: true,
            isRestaurant: done.isRestaurant ?? l.isRestaurant,
            commissionPricingMode:
              done.commissionPricingMode ?? l.commissionPricingMode,
          }
        : l;
    });
    rememberStoreSetupStatus({
      ...current,
      completed: locations.length > 0 && locations.every((l) => l.completed),
      locations,
    });
  }
  listeners.forEach((listener) => listener(change));
}
export function onStoreSetupChange(
  listener: (change: StoreSetupChange) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
