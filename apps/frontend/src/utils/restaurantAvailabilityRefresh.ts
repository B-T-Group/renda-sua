import type { RestaurantMenu } from '../types/restaurants';

/** Milliseconds until the soonest availability boundary, or null when none is known. */
export function msUntilRestaurantRefresh(
  menu: RestaurantMenu | null,
  now = Date.now()
): number | null {
  if (!menu) return null;
  const times: number[] = [];
  const push = (iso?: string | null) => {
    if (!iso) return;
    const at = Date.parse(iso);
    if (Number.isFinite(at) && at > now) times.push(at);
  };
  push(menu.restaurant.next_change?.at);
  for (const section of menu.sections) {
    for (const dish of section.dishes) {
      const availability = dish.food_availability;
      push(availability?.refresh_at ?? availability?.next_opening_at);
    }
  }
  if (times.length === 0) return null;
  return Math.max(1000, Math.min(...times) - now);
}
