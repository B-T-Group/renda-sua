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
import type { AgentContractStatus } from '../services/agentContractApi';

export type CacheEntry<T> = { value: T; updatedAt: number };

export type ProfileMeCache = {
  me: MeUser;
  auth0User: MeResponse['auth0User'];
};

export const DASHBOARD_CACHE_KEYS = {
  aggregates: 'dashboard:aggregates',
  profileMe: 'dashboard:profileMe',
  verification: 'dashboard:verification',
  agentContract: 'agent:contractStatus',
} as const;

let generation = 0;
let aggregatesCache: CacheEntry<DashboardAggregates> | null = null;
let profileCache: CacheEntry<ProfileMeCache> | null = null;
let verificationCache: CacheEntry<BusinessVerificationStatus> | null = null;
let agentContractCache: CacheEntry<AgentContractStatus> | null = null;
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

export function getAgentContractStatusCache(): CacheEntry<AgentContractStatus> | null {
  return agentContractCache;
}

export function setAgentContractStatusCache(value: AgentContractStatus): void {
  agentContractCache = { value, updatedAt: Date.now() };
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

/**
 * Contract status may have changed on the merchant agreement screen (the
 * business signed, or refreshed a BoldSign status). The cached verification
 * status is kept so screens can still paint, but it is marked as possibly
 * outdated: Home refetches it on its next focus (even inside the return-fresh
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
  inflight.delete(DASHBOARD_CACHE_KEYS.verification);
  if (verificationCache) {
    verificationCache = { ...verificationCache, updatedAt: 0 };
  }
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
  aggregatesCache = null;
  profileCache = null;
  verificationCache = null;
  agentContractCache = null;
  inflight.clear();
}
