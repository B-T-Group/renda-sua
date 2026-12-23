import { collectCookedFoodSlots } from './cooked-food-closed-message.util';
import type { FoodAvailabilitySlot } from './food-availability.util';
import {
  commonFoodSlots,
  effectiveRestaurantSlots,
  restaurantHoursBlockOrders,
  slotFitsWithin,
  type RestaurantLocationHours,
} from './restaurant-hours.util';

export interface CheckoutAvailabilityRow {
  item?: { is_cooked_food?: boolean | null } | null;
  food_settings?: Array<{
    availability_slots?: FoodAvailabilitySlot[] | null;
  }> | null;
  business_location?: RestaurantLocationHours | null;
}

export interface CheckoutServingWindow {
  restaurant: boolean;
  blocked: boolean;
  slots: FoodAvailabilitySlot[];
}

function customSlots(row: CheckoutAvailabilityRow): FoodAvailabilitySlot[] {
  return row.food_settings?.[0]?.availability_slots ?? [];
}

/** Serving window used for ASAP and scheduled checkout. */
export function checkoutServingWindow(
  rows: CheckoutAvailabilityRow[]
): CheckoutServingWindow {
  const location = rows[0]?.business_location;
  if (location?.is_restaurant !== true) {
    return {
      restaurant: false,
      blocked: false,
      slots: collectCookedFoodSlots(rows),
    };
  }
  if (restaurantHoursBlockOrders(location)) {
    return { restaurant: true, blocked: true, slots: [] };
  }
  const lineSlots = rows.map(
    (row) => effectiveRestaurantSlots(customSlots(row), location) ?? []
  );
  const slots = commonFoodSlots(lineSlots);
  return { restaurant: true, blocked: slots.length === 0, slots };
}

/** True when a scheduled slot sits inside every open minute of the serving window. */
export function scheduledSlotFitsServingWindow(
  slots: FoodAvailabilitySlot[],
  preferredDate: string,
  slotStart: string,
  slotEnd: string
): boolean {
  const [year, month, day] = preferredDate.split('-').map(Number);
  const weekday = new Date(year, month - 1, day).getDay();
  return slotFitsWithin(
    { day_of_week: weekday, start_time: slotStart, end_time: slotEnd },
    slots
  );
}
