/**
 * Rental pickup window and return buffer precedence. Mirrors the SQL helpers
 * rental_effective_pickup_window_hours / rental_effective_return_buffer_hours:
 * listing > location > business > country > global > 2.
 */

export const RENTAL_PICKUP_WINDOW_KEY = 'rental_pickup_window_hours';
export const RENTAL_RETURN_BUFFER_KEY = 'rental_return_buffer_hours';
export const RENTAL_BUFFER_FALLBACK_HOURS = 2;

export const RENTAL_PICKUP_WINDOW_RANGE = { min: 1, max: 24 } as const;
export const RENTAL_RETURN_BUFFER_RANGE = { min: 0, max: 24 } as const;

export type RentalBufferSource = 'listing' | 'location' | 'business' | 'country' | 'default';

export interface RentalBufferConfigRow {
  config_key: string;
  country_code?: string | null;
  boolean_value?: boolean | null;
  number_value?: number | string | null;
}

export interface RentalBufferLevels {
  listing?: number | null;
  location?: number | null;
  business?: number | null;
}

export interface ResolvedHours {
  hours: number;
  source: RentalBufferSource;
}

type HoursRange = { min: number; max: number };

function inRange(value: unknown, range: HoursRange): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= range.min && value <= range.max;
}

/** Country row wins over the global row; rows arrive newest version first. */
export function pickBufferConfig(
  rows: RentalBufferConfigRow[],
  key: string,
  country: string | null
): RentalBufferConfigRow | undefined {
  const own = rows.filter((r) => r.config_key === key);
  const code = (country ?? '').toUpperCase();
  const scoped = code ? own.find((r) => (r.country_code ?? '').toUpperCase() === code) : undefined;
  return scoped ?? own.find((r) => !r.country_code);
}

/** Platform or country default for one key, in whole hours inside the range. */
export function configDefaultHours(
  rows: RentalBufferConfigRow[],
  key: string,
  country: string | null,
  range: HoursRange
): ResolvedHours {
  const row = pickBufferConfig(rows, key, country);
  const value = row?.number_value == null ? NaN : Number(row.number_value);
  if (!inRange(value, range)) return { hours: RENTAL_BUFFER_FALLBACK_HOURS, source: 'default' };
  return { hours: value, source: row?.country_code ? 'country' : 'default' };
}

/** First set level wins; 0 is a real value for the return buffer. */
export function resolveBufferHours(
  levels: RentalBufferLevels,
  fallback: ResolvedHours,
  range: HoursRange
): ResolvedHours {
  const order: Array<[RentalBufferSource, number | null | undefined]> = [
    ['listing', levels.listing],
    ['location', levels.location],
    ['business', levels.business],
  ];
  const hit = order.find(([, value]) => inRange(value, range));
  return hit ? { hours: hit[1] as number, source: hit[0] } : fallback;
}

/** Copies the buffer fields a patch actually sent (null clears the override). */
export function pickDefinedBufferFields<K extends string>(
  dto: Partial<Record<K, number | null>>,
  keys: readonly K[]
): Partial<Record<K, number | null>> {
  const out: Partial<Record<K, number | null>> = {};
  for (const key of keys) {
    if (dto[key] !== undefined) out[key] = dto[key];
  }
  return out;
}

const LISTING_BUFFER_FIELDS = ['pickup_window_hours', 'return_buffer_hours'] as const;

export type ListingBufferFields = Partial<Record<(typeof LISTING_BUFFER_FIELDS)[number], number | null>>;

/** Listing override fields from a create/update body, or an error message when out of range. */
export function listingBufferFields(dto: ListingBufferFields): ListingBufferFields | string {
  const set = pickDefinedBufferFields(dto, LISTING_BUFFER_FIELDS);
  const pickup = set.pickup_window_hours;
  if (pickup != null && !inRange(pickup, RENTAL_PICKUP_WINDOW_RANGE)) {
    return 'pickup_window_hours must be a whole number from 1 to 24';
  }
  const buffer = set.return_buffer_hours;
  if (buffer != null && !inRange(buffer, RENTAL_RETURN_BUFFER_RANGE)) {
    return 'return_buffer_hours must be a whole number from 0 to 24';
  }
  return set;
}

const HOUR_MS = 3_600_000;

/** Values were frozen at accept (every booking made after the buffers migration). */
export function hasFrozenBuffers(booking: { pickup_window_hours?: number | null } | null | undefined): boolean {
  return booking?.pickup_window_hours != null;
}

/** End of the penalty-free return grace: the due instant plus the frozen buffer. */
export function returnGraceEndMs(dueMs: number, bufferHours: number | null | undefined): number {
  return dueMs + Math.max(0, Number(bufferHours) || 0) * HOUR_MS;
}

/** Whole hours (rounded up) past the grace end; 0 inside the grace. */
export function overtimeHoursPastGrace(returnedMs: number, dueMs: number, bufferHours: number | null | undefined): number {
  const late = returnedMs - returnGraceEndMs(dueMs, bufferHours);
  return Number.isFinite(late) ? Math.max(0, Math.ceil(late / HOUR_MS)) : 0;
}

/** Hourly rate that overtime bills at: the pricing snapshot first, else the listing's hourly price. */
export function bookingHourlyRate(booking: any): number {
  const snap = booking?.rental_pricing_snapshot;
  const hourlyLine = (snap?.lines ?? []).find((l: any) => l?.kind === 'hourly');
  const fromSnapshot = Number(hourlyLine?.ratePerHour) || Number(snap?.ratePerHour);
  if (Number.isFinite(fromSnapshot) && fromSnapshot > 0) return fromSnapshot;
  return Math.max(0, Number(booking?.rental_location_listing?.base_price_per_hour) || 0);
}

/**
 * Late fees are hourly only: a daily-only listing (no hourly rate) never bills
 * overtime, so no late-fee wording may be shown for it.
 */
export function lateFeesApply(hourlyRate: number | null | undefined): boolean {
  return Number(hourlyRate) > 0;
}

export interface KeptReservationFee {
  amount: number;
  currency: string;
}

/** The reservation fee amount the business kept, for notice copy. */
export function keptReservationFee(
  booking: { reservation_fee_amount?: unknown; currency?: string | null } | null | undefined
): KeptReservationFee | null {
  const amount = Number(booking?.reservation_fee_amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return { amount, currency: booking?.currency ?? '' };
}
