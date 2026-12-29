import { api } from './apiClient';
import type { ActiveBonus, BonusDetail, BonusHistory } from '../utils/referralBonus';

const TTL_MS = 5 * 60 * 1000;
let cache: { userId: string; at: number; value: Promise<ActiveBonus | null> } | null = null;

/** One shared lookup for the Home and referral entry cards. */
export function loadActiveBonus(userId: string, now = Date.now()): Promise<ActiveBonus | null> {
  if (cache && cache.userId === userId && now - cache.at < TTL_MS) return cache.value;
  const entry = {
    userId,
    at: now,
    value: api
      .get<{ campaign: ActiveBonus | null }>('/referral-bounties/active')
      .then((res) => res?.campaign ?? null)
      .catch(() => {
        if (cache === entry) cache = null;
        return null;
      }),
  };
  cache = entry;
  return entry.value;
}

export function clearActiveBonusCache(): void {
  cache = null;
}

export const loadBonusDetail = (id: string) => api.get<BonusDetail>('/referral-bounties/' + encodeURIComponent(id));

export const loadBonusHistory = (offset = 0) => api.get<BonusHistory>('/referral-bounties/history?offset=' + offset);
