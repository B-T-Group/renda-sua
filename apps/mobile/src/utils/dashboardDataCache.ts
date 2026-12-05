/**
 * In-memory cache for business dashboard fetches so a second screen
 * (To-do) can paint immediately with data Home already loaded, and so
 * multiple hook instances share one in-flight request.
 *
 * Cleared on logout / session reset. Writes after logout are ignored via
 * a generation counter.
 */

import type { DashboardAggregates } from '../types/business/dashboard';
import type { MeResponse, MeUser } from '../types/me';
import type { BusinessVerificationStatus } from '../services/businessVerificationApi';

export type CacheEntry<T> = { value: T; updatedAt: number };

export type ProfileMeCache = {
  me: MeUser;
  auth0User: MeResponse['auth0User'];
};

export const DASHBOARD_CACHE_KEYS = {
  aggregates: 'dashboard:aggregates',
  profileMe: 'dashboard:profileMe',
  verification: 'dashboard:verification',
} as const;

let generation = 0;
let aggregatesCache: CacheEntry<DashboardAggregates> | null = null;
let profileCache: CacheEntry<ProfileMeCache> | null = null;
let verificationCache: CacheEntry<BusinessVerificationStatus> | null = null;
const inflight = new Map<string, Promise<unknown>>();

export function getDashboardCacheGeneration(): number {
  return generation;
}

export function shareInflight<T>(key: string, factory: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const promise = factory().finally(() => {
    if (inflight.get(key) === promise) inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

export function getDashboardAggregatesCache(): CacheEntry<DashboardAggregates> | null {
  return aggregatesCache;
}

export function setDashboardAggregatesCache(value: DashboardAggregates): void {
  aggregatesCache = { value, updatedAt: Date.now() };
}

export function getProfileMeCache(): CacheEntry<ProfileMeCache> | null {
  return profileCache;
}

export function setProfileMeCache(value: ProfileMeCache): void {
  profileCache = { value, updatedAt: Date.now() };
}

export function getVerificationStatusCache(): CacheEntry<BusinessVerificationStatus> | null {
  return verificationCache;
}

export function setVerificationStatusCache(value: BusinessVerificationStatus): void {
  verificationCache = { value, updatedAt: Date.now() };
}

export function isCoreDashboardCacheFresh(maxAgeMs: number): boolean {
  if (!aggregatesCache || !profileCache || !verificationCache) return false;
  const oldest = Math.min(
    aggregatesCache.updatedAt,
    profileCache.updatedAt,
    verificationCache.updatedAt
  );
  return Date.now() - oldest < maxAgeMs;
}

export function clearDashboardDataCache(): void {
  generation += 1;
  aggregatesCache = null;
  profileCache = null;
  verificationCache = null;
  inflight.clear();
}
