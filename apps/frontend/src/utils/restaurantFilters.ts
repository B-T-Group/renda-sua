import type { RestaurantOrderMode, RestaurantRow } from '../types/restaurants';

export type RestaurantModeFilter = 'all' | 'open' | RestaurantOrderMode;

export function matchesRestaurantFilter(r: RestaurantRow, filter: RestaurantModeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'open') return r.is_open_now === true;
  return r.order_modes?.[filter] === true;
}
