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

export function clearDashboardDataCache(): void {
  generation += 1;
  entries.clear();
  inflight.clear();
}
