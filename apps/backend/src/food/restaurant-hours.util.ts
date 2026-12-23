import {
  getDayNameForIndex,
  normalizeOperatingHours,
  parseTimeToMinutes,
} from '../common/operating-hours.util';
import type { FoodAvailabilitySlot } from './food-availability.util';

const DAY_MINUTES = 24 * 60;

export interface RestaurantLocationHours {
  is_restaurant?: boolean | null;
  hours_confirmed?: boolean | null;
  operating_hours?: unknown;
}

interface MinuteSpan {
  start: number;
  end: number;
}

/** Minutes since midnight. `24:00` is the end of the day. */
export function parseFoodTimeToMinutes(
  value: string | undefined | null
): number | null {
  const trimmed = (value ?? '').trim();
  if (trimmed === '24:00' || trimmed === '24:00:00') return DAY_MINUTES;
  return parseTimeToMinutes(trimmed);
}

function formatFoodClock(minutes: number): string {
  if (minutes >= DAY_MINUTES) return '24:00';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/** True when every open day has a real window and at least one day is open. */
export function restaurantHoursUsable(raw: unknown): boolean {
  const hours = normalizeOperatingHours(raw);
  if (!hours) return false;
  let openDays = 0;
  for (let day = 0; day < 7; day += 1) {
    const entry = hours[getDayNameForIndex(day)];
    if (!entry || entry.closed) continue;
    const open = parseTimeToMinutes(entry.open);
    const close = parseTimeToMinutes(entry.close);
    if (open == null || close == null || open === close) return false;
    openDays += 1;
  }
  return openDays > 0;
}

/** Restaurant orders need confirmed, usable hours. Shops are unchanged. */
export function restaurantHoursBlockOrders(
  location: RestaurantLocationHours | null | undefined
): boolean {
  if (location?.is_restaurant !== true) return false;
  if (location.hours_confirmed !== true) return true;
  return !restaurantHoursUsable(location.operating_hours);
}

/** Weekly food slots for a location schedule. Overnight close stays on the start day. */
export function operatingHoursToFoodSlots(
  raw: unknown
): FoodAvailabilitySlot[] {
  const hours = normalizeOperatingHours(raw);
  if (!hours) return [];
  const slots: FoodAvailabilitySlot[] = [];
  for (let day = 0; day < 7; day += 1) {
    const entry = hours[getDayNameForIndex(day)];
    if (!entry || entry.closed) continue;
    const open = parseTimeToMinutes(entry.open);
    const close = parseTimeToMinutes(entry.close);
    if (open == null || close == null || open === close) continue;
    slots.push({
      day_of_week: day,
      start_time: formatFoodClock(open),
      end_time: formatFoodClock(close),
    });
  }
  return slots;
}

function mergeSpans(spans: MinuteSpan[]): MinuteSpan[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: MinuteSpan[] = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    if (!last || span.start > last.end) {
      merged.push({ ...span });
      continue;
    }
    last.end = Math.max(last.end, span.end);
  }
  return merged;
}

function spansForDay(slots: FoodAvailabilitySlot[], day: number): MinuteSpan[] {
  const spans: MinuteSpan[] = [];
  const previous = (day + 6) % 7;
  for (const slot of slots) {
    const start = parseFoodTimeToMinutes(slot.start_time);
    const end = parseFoodTimeToMinutes(slot.end_time);
    if (start == null || end == null || start === end) continue;
    if (slot.day_of_week === day) {
      spans.push(
        end > start
          ? { start, end }
          : { start, end: DAY_MINUTES }
      );
    } else if (slot.day_of_week === previous && end < start) {
      spans.push({ start: 0, end });
    }
  }
  return mergeSpans(spans);
}

function intersectSpans(left: MinuteSpan[], right: MinuteSpan[]): MinuteSpan[] {
  const spans: MinuteSpan[] = [];
  for (const a of left) {
    for (const b of right) {
      const start = Math.max(a.start, b.start);
      const end = Math.min(a.end, b.end);
      if (end > start) spans.push({ start, end });
    }
  }
  return mergeSpans(spans);
}

function spansToSlots(day: number, spans: MinuteSpan[]): FoodAvailabilitySlot[] {
  return spans.map((span) => ({
    day_of_week: day,
    start_time: formatFoodClock(span.start),
    end_time: formatFoodClock(span.end),
  }));
}

/** Overlap of two weekly schedules. No overlap means no slots. */
export function intersectFoodSlots(
  left: FoodAvailabilitySlot[],
  right: FoodAvailabilitySlot[]
): FoodAvailabilitySlot[] {
  const slots: FoodAvailabilitySlot[] = [];
  for (let day = 0; day < 7; day += 1) {
    slots.push(
      ...spansToSlots(
        day,
        intersectSpans(spansForDay(left, day), spansForDay(right, day))
      )
    );
  }
  return slots;
}

function spanCovered(span: MinuteSpan, container: MinuteSpan[]): boolean {
  return container.some(
    (open) => span.start >= open.start && span.end <= open.end
  );
}

/** True when every minute of `slot` sits inside `container`. */
export function slotFitsWithin(
  slot: FoodAvailabilitySlot,
  container: FoodAvailabilitySlot[]
): boolean {
  let coveredAny = false;
  for (let day = 0; day < 7; day += 1) {
    const wanted = spansForDay([slot], day);
    if (wanted.length === 0) continue;
    coveredAny = true;
    const open = spansForDay(container, day);
    if (!wanted.every((span) => spanCovered(span, open))) return false;
  }
  return coveredAny;
}

export function customSlotsFitLocation(
  slots: FoodAvailabilitySlot[],
  operatingHours: unknown
): boolean {
  const locationSlots = operatingHoursToFoodSlots(operatingHours);
  return slots.every((slot) => slotFitsWithin(slot, locationSlots));
}

/**
 * Effective weekly windows for one restaurant item.
 * Null means the restaurant cannot take orders. Empty custom slots inherit.
 */
export function effectiveRestaurantSlots(
  customSlots: FoodAvailabilitySlot[],
  location: RestaurantLocationHours
): FoodAvailabilitySlot[] | null {
  if (restaurantHoursBlockOrders(location)) return null;
  const locationSlots = operatingHoursToFoodSlots(location.operating_hours);
  if (customSlots.length === 0) return locationSlots;
  return intersectFoodSlots(customSlots, locationSlots);
}

/** Shared window across every line. A later item cannot extend an earlier cutoff. */
export function commonFoodSlots(
  lineSlots: FoodAvailabilitySlot[][]
): FoodAvailabilitySlot[] {
  if (lineSlots.length === 0) return [];
  return lineSlots.reduce((common, slots) => intersectFoodSlots(common, slots));
}

/** True when a saved custom window no longer sits inside current restaurant hours. */
export function customSlotsConflict(
  customSlots: FoodAvailabilitySlot[],
  operatingHours: unknown
): boolean {
  if (customSlots.length === 0) return false;
  return !customSlotsFitLocation(customSlots, operatingHours);
}
