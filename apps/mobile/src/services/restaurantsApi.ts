/**
 * Client Food section: restaurants and their menus (public endpoints).
 *
 * One small in-memory cache shared by every screen: a list page or a menu fetched in the
 * last minute is reused, and a request already in flight is joined instead of repeated.
 * Restaurant rows seen in a list are kept so the menu page can draw its header at once.
 */
import type { RestaurantMenu, RestaurantRow, RestaurantsPage } from '../types/restaurants';
import { publicApiGet } from './publicApiClient';

export const RESTAURANTS_PAGE_SIZE = 20;
/** Matches the server's 60 s list cache. */
export const RESTAURANTS_CACHE_TTL_MS = 60_000;

export interface RestaurantsQuery {
  q?: string;
  limit?: number;
  offset?: number;
  countryCode?: string;
  state?: string;
  origin?: { lat: number; lng: number } | null;
}

type Envelope<T> = { success: boolean; data: T; message?: string; error?: string };
type Entry<T> = { at: number; value?: T; pending?: Promise<T> };

const pages = new Map<string, Entry<RestaurantsPage>>();
const menus = new Map<string, Entry<RestaurantMenu>>();
const rows = new Map<string, RestaurantRow>();

function roundCoord(n: number): string {
  // ~100 m: keeps the cache useful while the device position jitters.
  return n.toFixed(3);
}

export function restaurantsParams(query: RestaurantsQuery): Record<string, string | number | undefined> {
  const q = (query.q ?? '').trim();
  return {
    q: q.length >= 2 ? q : undefined,
    limit: query.limit ?? RESTAURANTS_PAGE_SIZE,
    offset: query.offset && query.offset > 0 ? query.offset : undefined,
    country_code: query.countryCode?.trim().toUpperCase() || undefined,
    state: query.state?.trim() || undefined,
    origin_lat: query.origin ? roundCoord(query.origin.lat) : undefined,
    origin_lng: query.origin ? roundCoord(query.origin.lng) : undefined,
  };
}

export function restaurantsCacheKey(query: RestaurantsQuery): string {
  return JSON.stringify(restaurantsParams(query));
}

async function cached<T>(
  map: Map<string, Entry<T>>,
  key: string,
  load: () => Promise<T>,
  force: boolean,
  now: number
): Promise<T> {
  const hit = map.get(key);
  if (hit?.pending) return hit.pending;
  if (!force && hit?.value !== undefined && now - hit.at < RESTAURANTS_CACHE_TTL_MS) {
    return hit.value;
  }
  const pending = load()
    .then((value) => {
      map.set(key, { at: Date.now(), value });
      return value;
    })
    .catch((e: unknown) => {
      map.delete(key);
      throw e;
    });
  map.set(key, { at: hit?.at ?? 0, value: hit?.value, pending });
  return pending;
}

function unwrap<T>(env: Envelope<T>): T {
  if (!env?.success) throw new Error(env?.message || env?.error || 'Request failed');
  return env.data;
}

/** Last fresh list page for a query, without a request. */
export function peekRestaurantsPage(query: RestaurantsQuery, now = Date.now()): RestaurantsPage | null {
  const hit = pages.get(restaurantsCacheKey(query));
  if (!hit?.value || now - hit.at >= RESTAURANTS_CACHE_TTL_MS) return null;
  return hit.value;
}

export async function fetchRestaurants(
  query: RestaurantsQuery,
  opts: { force?: boolean } = {}
): Promise<RestaurantsPage> {
  const params = restaurantsParams(query);
  const page = await cached(
    pages,
    JSON.stringify(params),
    async () => unwrap(await publicApiGet<Envelope<RestaurantsPage>>('/restaurants', params)),
    opts.force === true,
    Date.now()
  );
  for (const row of page.restaurants ?? []) rows.set(row.business_location_id, row);
  return page;
}

/** A restaurant row already seen in a list or menu (for an instant menu header). */
export function peekRestaurantRow(locationId: string): RestaurantRow | null {
  return rows.get(locationId) ?? null;
}

export function peekRestaurantMenu(locationId: string, now = Date.now()): RestaurantMenu | null {
  const hit = menus.get(locationId);
  if (!hit?.value || now - hit.at >= RESTAURANTS_CACHE_TTL_MS) return null;
  return hit.value;
}

export class RestaurantNotFoundError extends Error {
  constructor() {
    super('Restaurant not found');
    this.name = 'RestaurantNotFoundError';
  }
}

export async function fetchRestaurantMenu(
  locationId: string,
  opts: { origin?: { lat: number; lng: number } | null; force?: boolean } = {}
): Promise<RestaurantMenu> {
  const id = locationId.trim();
  const menu = await cached(
    menus,
    id,
    async () => {
      try {
        return unwrap(
          await publicApiGet<Envelope<RestaurantMenu>>(`/restaurants/${encodeURIComponent(id)}/menu`, {
            origin_lat: opts.origin ? roundCoord(opts.origin.lat) : undefined,
            origin_lng: opts.origin ? roundCoord(opts.origin.lng) : undefined,
          })
        );
      } catch (e: unknown) {
        if (e instanceof Error && /not found|\b404\b/i.test(e.message)) throw new RestaurantNotFoundError();
        throw e;
      }
    },
    opts.force === true,
    Date.now()
  );
  // Presence goes stale; only the fresh menu payload carries it.
  const row = { ...menu.restaurant };
  delete row.presence;
  delete row.may_delay_confirmation;
  rows.set(id, row);
  return menu;
}

/** Drop cached menus after a merchant changes hours or item availability. */
export function clearRestaurantCaches(): void {
  pages.clear();
  menus.clear();
  rows.clear();
}

/** Tests only. */
export function __resetRestaurantsCache(): void {
  clearRestaurantCaches();
}
