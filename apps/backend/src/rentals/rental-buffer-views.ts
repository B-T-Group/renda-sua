import { type BufferCapacityContext, type HeldWindowRow, isOngoingStatus } from './rental-capacity';

export interface PublicBookedWindow {
  startAt: string;
  endAt: string;
  /** End of the return buffer: the unit is not bookable again before this. Equals endAt with the flag off. */
  blockedEndAt: string;
  unitsBooked: number;
}

export interface PublicListingBuffers {
  pickupWindowHours: number;
  returnBufferHours: number;
  /** Units out on a started rental; they are held on every date until the return is confirmed. */
  ongoingUnits: number;
}

/**
 * Booked windows for the public date picker. With the buffer rules on, ongoing
 * bookings are reported through PublicListingBuffers.ongoingUnits instead.
 */
export function publicBookedWindows(
  rows: HeldWindowRow[],
  ctx?: BufferCapacityContext | null
): PublicBookedWindow[] {
  const shown = ctx?.enabled ? rows.filter((r) => !isOngoingStatus(r.rental_booking?.status)) : rows;
  return shown.map((r) => ({
    startAt: r.start_at,
    endAt: r.end_at,
    blockedEndAt: ctx?.enabled ? r.blocked_end_at ?? r.end_at : r.end_at,
    unitsBooked: Math.max(1, Number(r.rental_booking?.units_booked) || 1),
  }));
}

export interface SearchHitBufferFields {
  effectivePickupWindowHours?: number;
  effectiveReturnBufferHours?: number;
  /** Units not out on a started rental right now. */
  availableUnitsNow?: number;
  hasOngoingRental?: boolean;
}

export function searchHitBufferFields(
  unitsAvailable: number | null | undefined,
  ctx?: (BufferCapacityContext & { pickupWindowHours: number }) | null
): SearchHitBufferFields {
  if (!ctx?.enabled) return {};
  const free = Math.max(0, Math.max(1, Number(unitsAvailable) || 1) - ctx.ongoingUnits);
  return {
    effectivePickupWindowHours: ctx.pickupWindowHours,
    effectiveReturnBufferHours: ctx.returnBufferHours,
    availableUnitsNow: free,
    hasOngoingRental: free === 0,
  };
}

export function publicListingBuffers(
  ctx?: (BufferCapacityContext & { pickupWindowHours: number }) | null
): PublicListingBuffers | null {
  if (!ctx?.enabled) return null;
  return {
    pickupWindowHours: ctx.pickupWindowHours,
    returnBufferHours: ctx.returnBufferHours,
    ongoingUnits: ctx.ongoingUnits,
  };
}
