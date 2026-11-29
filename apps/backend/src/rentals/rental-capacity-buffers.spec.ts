import {
  candidateBufferMs,
  capacityWindowsFor,
  nextFreeStartMs,
  unitsStillFree,
  type BufferCapacityContext,
  type HeldWindowRow,
} from './rental-capacity';
import { publicBookedWindows, publicListingBuffers, searchHitBufferFields } from './rental-buffer-views';
import { availabilityForListing, parseSearchDateRange } from './rental-search.dates';

const H = 3_600_000;
const t = (iso: string) => Date.parse(iso);
const on = (over: Partial<BufferCapacityContext> = {}): BufferCapacityContext => ({
  returnBufferHours: 2,
  ongoingUnits: 0,
  ...over,
});

const row = (status: string, start: string, end: string, blocked?: string, id = status): HeldWindowRow => ({
  start_at: start,
  end_at: end,
  blocked_end_at: blocked ?? end,
  rental_booking: { id, status, units_booked: 1 },
});

describe('buffer-aware capacity windows', () => {
  const scheduled = row('confirmed', '2030-03-10T10:00:00Z', '2030-03-10T14:00:00Z', '2030-03-10T16:00:00Z');
  const ongoing = row('active', '2030-03-01T10:00:00Z', '2030-03-01T12:00:00Z');

  it('without a context (config lookup unavailable) keeps every row on its booked end', () => {
    expect(capacityWindowsFor([scheduled, ongoing])).toEqual([
      { startMs: t('2030-03-10T10:00:00Z'), endMs: t('2030-03-10T14:00:00Z'), units: 1 },
      { startMs: t('2030-03-01T10:00:00Z'), endMs: t('2030-03-01T12:00:00Z'), units: 1 },
    ]);
  });

  it('a 1-3 PM booking blocks 3-5 PM and allows a 5 PM start', () => {
    const windows = capacityWindowsFor([row('confirmed', '2030-03-10T13:00:00Z', '2030-03-10T15:00:00Z', '2030-03-10T17:00:00Z')], on());
    const free = (start: string, end: string) =>
      unitsStillFree(1, windows, t(start), t(end) + candidateBufferMs(on({ returnBufferHours: 0 })));
    expect(free('2030-03-10T15:00:00Z', '2030-03-10T16:00:00Z')).toBe(false);
    expect(free('2030-03-10T16:59:00Z', '2030-03-10T18:00:00Z')).toBe(false);
    expect(free('2030-03-10T17:00:00Z', '2030-03-10T18:00:00Z')).toBe(true);
  });

  it('holds scheduled rows to blocked_end_at and ongoing units on every date', () => {
    const windows = capacityWindowsFor([scheduled, ongoing], on({ ongoingUnits: 1 }));
    expect(windows[0]).toEqual({ startMs: t('2030-03-10T10:00:00Z'), endMs: t('2030-03-10T16:00:00Z'), units: 1 });
    expect(windows[1]).toEqual({ startMs: -Infinity, endMs: Infinity, units: 1 });
    expect(unitsStillFree(1, windows, t('2030-05-01T10:00:00Z'), t('2030-05-01T12:00:00Z'))).toBe(false);
    expect(unitsStillFree(2, windows, t('2030-05-01T10:00:00Z'), t('2030-05-01T12:00:00Z'))).toBe(true);
    expect(unitsStillFree(2, windows, t('2030-03-10T15:00:00Z'), t('2030-03-10T17:00:00Z'))).toBe(false);
  });

  it('drops the excluded booking before counting', () => {
    expect(capacityWindowsFor([scheduled], on(), 'confirmed')).toEqual([]);
  });

  it('adds the candidate buffer whenever a context exists', () => {
    expect(candidateBufferMs(on({ returnBufferHours: 3 }))).toBe(3 * H);
    expect(candidateBufferMs(on({ returnBufferHours: 0 }))).toBe(0);
    expect(candidateBufferMs(null)).toBe(0);
  });

  it('moves the next free start past a booking that begins inside the candidate buffer', () => {
    const windows = capacityWindowsFor([row('confirmed', '2030-03-10T14:00:00Z', '2030-03-10T18:00:00Z')], on());
    const input = {
      unitsAvailable: 1,
      windows,
      startMs: t('2030-03-10T08:00:00Z'),
      endMs: t('2030-03-10T13:00:00Z'),
      nowMs: t('2030-03-01T00:00:00Z'),
    };
    expect(nextFreeStartMs(input)).toBe(input.startMs);
    expect(nextFreeStartMs({ ...input, bufferMs: 2 * H })).toBe(input.startMs + 24 * H);
  });

  it('search availability reports unavailable when the buffer runs into the next booking', () => {
    const range = parseSearchDateRange('2030-03-10', '2030-03-11');
    if (!range) throw new Error('range');
    const windows = capacityWindowsFor([row('confirmed', '2030-03-11T01:00:00Z', '2030-03-11T05:00:00Z')], on());
    const base = { unitsAvailable: 1, windows, range, nowMs: t('2030-03-01T00:00:00Z'), pricePerDay: 1000 };
    expect(availabilityForListing(base).available).toBe(true);
    expect(availabilityForListing({ ...base, bufferMs: 2 * H }).available).toBe(false);
  });
});

describe('public buffer views', () => {
  const scheduled = row('reserved', '2030-03-10T10:00:00Z', '2030-03-10T14:00:00Z', '2030-03-10T16:00:00Z');
  const ongoing = row('awaiting_return', '2030-03-01T10:00:00Z', '2030-03-01T12:00:00Z');

  it('flag off lists every window with blockedEndAt equal to its end', () => {
    expect(publicBookedWindows([scheduled], null)).toEqual([
      { startAt: scheduled.start_at, endAt: scheduled.end_at, blockedEndAt: scheduled.end_at, unitsBooked: 1 },
    ]);
    expect(publicListingBuffers(null)).toBeNull();
  });

  it('flag on hides ongoing rows and exposes the buffer end and ongoing units', () => {
    const ctx = { ...on({ ongoingUnits: 1 }), pickupWindowHours: 3 };
    expect(publicBookedWindows([scheduled, ongoing], ctx)).toEqual([
      { startAt: scheduled.start_at, endAt: scheduled.end_at, blockedEndAt: '2030-03-10T16:00:00Z', unitsBooked: 1 },
    ]);
    expect(publicListingBuffers(ctx)).toEqual({ pickupWindowHours: 3, returnBufferHours: 2, ongoingUnits: 1 });
  });

  it('search hits carry buffer fields only when the flag is on', () => {
    expect(searchHitBufferFields(2, null)).toEqual({});
    expect(searchHitBufferFields(2, { ...on({ ongoingUnits: 2 }), pickupWindowHours: 2 })).toEqual({
      effectivePickupWindowHours: 2,
      effectiveReturnBufferHours: 2,
      availableUnitsNow: 0,
      hasOngoingRental: true,
    });
    expect(searchHitBufferFields(3, { ...on({ ongoingUnits: 1 }), pickupWindowHours: 2 }).availableUnitsNow).toBe(2);
  });
});
