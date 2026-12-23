import { timezoneFromAddressCountryCode } from '../users/user-timezone.util';
import {
  FoodAvailabilitySlot,
  minutesUntilFoodWindowCloses,
  resolveFoodAvailability,
} from './food-availability.util';
import { FOOD_CATEGORY_NAME } from './food.constants';
import {
  effectiveRestaurantSlots,
  type RestaurantLocationHours,
} from './restaurant-hours.util';

export interface FoodSettingsRow {
  marked_unavailable_at?: string | null;
  availability_slots?: FoodAvailabilitySlot[] | null;
}

export interface FoodAvailabilityRow {
  item?: {
    is_cooked_food?: boolean | null;
    preparation_minutes?: number | null;
    item_sub_category?: {
      item_category?: { name?: string | null } | null;
    } | null;
  } | null;
  food_settings?: FoodSettingsRow[] | null;
  business_location?:
    | ({
        address?: { country?: string | null } | null;
      } & RestaurantLocationHours)
    | null;
}

export interface FoodAvailabilityPayload {
  has_schedule: boolean;
  is_open_now: boolean;
  is_marked_unavailable_today: boolean;
  is_available_now: boolean;
  next_opening_at: string | null;
  /** Next instant when availability should be recomputed. */
  refresh_at: string | null;
  timezone: string;
  slots: FoodAvailabilitySlot[];
}

export function isFoodCategoryName(name?: string | null): boolean {
  return (name ?? '').trim() === FOOD_CATEGORY_NAME;
}

export function isFoodRow(row: FoodAvailabilityRow): boolean {
  if (row?.item?.is_cooked_food === true) return true;
  if (row?.item?.is_cooked_food === false) return false;
  return isFoodCategoryName(row?.item?.item_sub_category?.item_category?.name);
}

export function isRestaurantRow(row: FoodAvailabilityRow): boolean {
  return row?.business_location?.is_restaurant === true;
}

export function resolveRowTimezone(row: FoodAvailabilityRow): string {
  return timezoneFromAddressCountryCode(
    row?.business_location?.address?.country ?? ''
  );
}

function sortSlots(slots: FoodAvailabilitySlot[]): FoodAvailabilitySlot[] {
  return [...slots].sort(
    (a, b) =>
      a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time)
  );
}

function closedRestaurantPayload(
  timezone: string,
  markedUnavailableAt: string | null | undefined,
  now: Date
): FoodAvailabilityPayload {
  const soldOut = resolveFoodAvailability({
    slots: [],
    markedUnavailableAt,
    now,
    timezone,
  });
  return {
    has_schedule: true,
    is_open_now: false,
    is_marked_unavailable_today: soldOut.isMarkedUnavailableToday,
    is_available_now: false,
    next_opening_at: null,
    refresh_at: null,
    timezone,
    slots: [],
  };
}

function refreshAt(
  slots: FoodAvailabilitySlot[],
  now: Date,
  timezone: string,
  openNow: boolean,
  nextOpeningAt: string | null
): string | null {
  if (!openNow) return nextOpeningAt;
  const remaining = minutesUntilFoodWindowCloses({ slots, now, timezone });
  if (remaining == null) return nextOpeningAt;
  return new Date(now.getTime() + remaining * 60_000).toISOString();
}

function restaurantPayload(
  row: FoodAvailabilityRow,
  now: Date,
  timezone: string
): FoodAvailabilityPayload {
  const settings = row.food_settings?.[0];
  const custom = sortSlots(settings?.availability_slots ?? []);
  const effective = effectiveRestaurantSlots(
    custom,
    row.business_location ?? {}
  );
  if (!effective || effective.length === 0) {
    return closedRestaurantPayload(
      timezone,
      settings?.marked_unavailable_at,
      now
    );
  }
  const availability = resolveFoodAvailability({
    slots: effective,
    markedUnavailableAt: settings?.marked_unavailable_at ?? null,
    now,
    timezone,
  });
  return {
    has_schedule: true,
    is_open_now: availability.isOpenNow,
    is_marked_unavailable_today: availability.isMarkedUnavailableToday,
    is_available_now: availability.isAvailableNow,
    next_opening_at: availability.nextOpeningAt?.toISOString() ?? null,
    refresh_at: refreshAt(
      effective,
      now,
      timezone,
      availability.isOpenNow,
      availability.nextOpeningAt?.toISOString() ?? null
    ),
    timezone,
    slots: effective,
  };
}

/**
 * Availability for one storefront row. Restaurant rows always carry the block,
 * including drinks. Other non-food rows stay untouched.
 */
export function buildFoodAvailabilityPayload(
  row: FoodAvailabilityRow,
  now: Date
): FoodAvailabilityPayload | null {
  const timezone = resolveRowTimezone(row);
  if (isRestaurantRow(row)) return restaurantPayload(row, now, timezone);
  if (!isFoodRow(row)) return null;
  const settings = row.food_settings?.[0];
  const slots = sortSlots(settings?.availability_slots ?? []);
  const availability = resolveFoodAvailability({
    slots,
    markedUnavailableAt: settings?.marked_unavailable_at ?? null,
    now,
    timezone,
  });
  return {
    has_schedule: availability.hasSchedule,
    is_open_now: availability.isOpenNow,
    is_marked_unavailable_today: availability.isMarkedUnavailableToday,
    is_available_now: availability.isAvailableNow,
    next_opening_at: availability.nextOpeningAt?.toISOString() ?? null,
    refresh_at: refreshAt(
      slots,
      now,
      timezone,
      availability.isOpenNow,
      availability.nextOpeningAt?.toISOString() ?? null
    ),
    timezone,
    slots,
  };
}
