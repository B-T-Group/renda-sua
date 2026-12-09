import type { BrowseLaneId } from './browseMarketLanes';

/**
 * Remembers the last browse lane (Rentals, Exports, Shop, Food) per account, so opening
 * Home / the dashboard again lands on the lane the user last browsed instead of Shop.
 * Local only: one localStorage entry holding a map of account key -> lane.
 */
export const HOME_LANE_MEMORY_KEY = 'rs_home_lane_v1';

const LANE_PATHS: Record<BrowseLaneId, string> = {
  rentals: '/rentals',
  exports: '/exports',
  shop: '/items',
  food: '/foods',
};

export function isBrowseLaneId(value: unknown): value is BrowseLaneId {
  return (
    value === 'rentals' || value === 'exports' || value === 'shop' || value === 'food'
  );
}

/** Account key: the signed-in profile id, or `guest` when signed out / not loaded. */
export function homeLaneAccountKey(
  isAuthenticated: boolean,
  userId: string | null | undefined
): string {
  return isAuthenticated && userId ? `user:${userId}` : 'guest';
}

function readMap(): Record<string, BrowseLaneId> {
  try {
    const raw = window.localStorage.getItem(HOME_LANE_MEMORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, BrowseLaneId> = {};
    for (const [key, value] of Object.entries(parsed ?? {})) {
      if (isBrowseLaneId(value)) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function readRememberedHomeLane(accountKey: string): BrowseLaneId | null {
  return readMap()[accountKey] ?? null;
}

export function rememberHomeLane(accountKey: string, lane: BrowseLaneId): void {
  try {
    const map = readMap();
    if (map[accountKey] === lane) return;
    map[accountKey] = lane;
    window.localStorage.setItem(HOME_LANE_MEMORY_KEY, JSON.stringify(map));
  } catch {
    // Storage unavailable (private mode, blocked): remembering is best-effort.
  }
}

/** Path of the remembered lane for this account, or Shop when nothing valid is saved. */
export function rememberedHomeLanePath(accountKey: string): string {
  const lane = readRememberedHomeLane(accountKey);
  return LANE_PATHS[lane ?? 'shop'];
}

/**
 * The browse lane a pathname belongs to, for remembering. Only the lane root pages
 * count: item / listing detail pages and "My rentals" (`/rentals/requests`) do not.
 */
export function browseLaneForRootPath(pathname: string): BrowseLaneId | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const entry = (Object.entries(LANE_PATHS) as [BrowseLaneId, string][]).find(
    ([, lanePath]) => lanePath === path
  );
  return entry ? entry[0] : null;
}
