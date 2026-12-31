/**
 * In-memory cache shared by the business dashboard screens (Home, To-do, More,
 * Catalog menu, Admin). The second screen paints at once from what the first
 * one loaded, hook instances mounted together share one in-flight request,
 * and a recent response is reused instead of re-fetched on every navigation.
 *
 * Cleared on logout. Writes that land after a clear are ignored through a
 * generation counter. See docs/engineering/data-loading.md.
 */

export type CacheEntry<T> = { value: T; updatedAt: number };

/**
 * How long a response counts as fresh: no refetch on mount inside this window.
 * Short on purpose: it covers quick hops (Home -> To-do -> back) but a catalog
 * or order change made on another screen is picked up on the next visit.
 */
export const DASHBOARD_CACHE_FRESH_MS = 10_000;

let generation = 0;
const entries = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export const dashboardCacheKeys = {
  aggregates: (businessId: string) => `aggregates:${businessId}`,
  locations: (businessId: string) => `locations:${businessId}`,
  locationAggregates: (businessId: string) => `location-aggregates:${businessId}`,
  verification: 'business-verification',
  actions: 'dashboard-actions:business',
} as const;

export function getDashboardCacheGeneration(): number {
  return generation;
}

export function readDashboardCache<T>(key: string): CacheEntry<T> | null {
  return (entries.get(key) as CacheEntry<T> | undefined) ?? null;
}

export function writeDashboardCache<T>(key: string, value: T, gen = generation): void {
  if (gen !== generation) return;
  entries.set(key, { value, updatedAt: Date.now() });
}

export function invalidateDashboardCache(key: string): void {
  const hit = entries.get(key);
  if (hit) entries.set(key, { ...hit, updatedAt: 0 });
}

export function invalidateAllLocationsCache(): void {
  for (const [key, value] of entries) {
    if (key.startsWith('locations:'))
      entries.set(key, { ...value, updatedAt: 0 });
  }
}

export function isDashboardCacheFresh(
  key: string,
  maxAgeMs = DASHBOARD_CACHE_FRESH_MS
): boolean {
  const hit = entries.get(key);
  return !!hit && Date.now() - hit.updatedAt < maxAgeMs;
}

/** One request per key at a time: concurrent callers get the same promise. */
export function shareInflight<T>(key: string, factory: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const promise = factory().finally(() => {
    if (inflight.get(key) === promise) inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

/**
 * Contract status may have changed on the merchant agreement page (the
 * business signed, or refreshed a BoldSign status). The cached verification
 * status is kept so screens can still paint, but it is marked as possibly
 * outdated: the dashboard refetches it on mount (even inside the fresh
 * window) and shows the setup card skeleton until that refetch settles.
 */
let verificationOutdated = false;
let verificationEpoch = 0;
const verificationOutdatedListeners = new Set<() => void>();

function notifyVerificationOutdated(): void {
  verificationOutdatedListeners.forEach((listener) => listener());
}

export function markVerificationStatusOutdated(): void {
  verificationOutdated = true;
  verificationEpoch += 1;
  // A request already in flight may predate the change: don't share it.
  inflight.delete(dashboardCacheKeys.verification);
  const key = dashboardCacheKeys.verification;
  const hit = entries.get(key);
  if (hit) entries.set(key, { ...hit, updatedAt: 0 });
  notifyVerificationOutdated();
}

/** Bumped each time the status is marked outdated. */
export function getVerificationStatusEpoch(): number {
  return verificationEpoch;
}

export function isVerificationStatusOutdated(): boolean {
  return verificationOutdated;
}

/**
 * Called when a verification status request settles (success or failure).
 * Only a request that started after the mark may clear it, so an older
 * in-flight response can never hide a newer change.
 */
export function settleVerificationStatusOutdated(outdatedAtStart: boolean): void {
  if (outdatedAtStart) clearVerificationStatusOutdated();
}


export function clearVerificationStatusOutdated(): void {
  if (!verificationOutdated) return;
  verificationOutdated = false;
  notifyVerificationOutdated();
}

export function subscribeVerificationStatusOutdated(listener: () => void): () => void {
  verificationOutdatedListeners.add(listener);
  return () => {
    verificationOutdatedListeners.delete(listener);
  };
}

export function clearDashboardDataCache(): void {
  verificationOutdated = false;
  generation += 1;
  entries.clear();
  inflight.clear();
}
