import { getDashboardCacheGeneration } from './dashboardDataCache';
import type { MobileStoreSetupLocationSummary } from '../services/signupDraftService';

export interface StoreSetupChange {
  completed: Array<{
    locationId: string;
    isRestaurant?: boolean;
    commissionPricingMode?: 'added_to_price' | 'included_in_price';
  }>;
}

const listeners = new Set<(change: StoreSetupChange) => void>();
let cached: {
  generation: number;
  locations: MobileStoreSetupLocationSummary[];
} | null = null;

export function rememberStoreSetupStatus(
  locations: MobileStoreSetupLocationSummary[]
): void {
  cached = { generation: getDashboardCacheGeneration(), locations };
}

export function readStoreSetupCache():
  | MobileStoreSetupLocationSummary[]
  | null {
  return cached && cached.generation === getDashboardCacheGeneration()
    ? cached.locations
    : null;
}

export function publishStoreSetupChange(change: StoreSetupChange): void {
  const current = readStoreSetupCache();
  if (current) {
    rememberStoreSetupStatus(
      current.map((l) => {
        const done = change.completed.find(
          (c) => c.locationId === l.locationId
        );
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
      })
    );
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
