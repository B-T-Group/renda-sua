import { dayInfo, keyToUtcMs, type DayHoursListing } from './dayHoursPicker';
import { pickupPhase } from './rentalStartWindow';
import { parseBufferHours } from './rentalBufferInputs';
import {
  availabilityWindows,
  hasHourlyLateFees,
  bufferedCardEnd,
  graceEndIso,
  pickupDeadlineOf,
  reportedReturnTiming,
  returnGraceState,
} from './rentalBuffers';
import { buildReserveSummary } from './reserveSummary';
import { scheduleBufferLine } from './scheduleBufferLine';
import { startErrorMessage } from './startErrors';

const t = (_key: string, fallback: string, vars?: Record<string, unknown>) =>
  fallback.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(vars?.[k] ?? ''));

// Listing wall clock stored as UTC components; Douala is UTC+1.
const DOUALA = 'Africa/Douala';
const frozen = {
  start_at: '2026-12-01T14:00:00.000Z',
  end_at: '2026-12-01T18:00:00.000Z',
  pickup_window_hours: 2,
  pickup_deadline_at: '2026-12-01T16:00:00.000Z',
  return_buffer_hours: 2,
};

describe('availabilityWindows', () => {
  it('still blocks the server buffer end when the buffer settings are unknown', () => {
    const windows = [{ startAt: '2026-12-01T14:00:00.000Z', endAt: '2026-12-01T18:00:00.000Z', blockedEndAt: '2026-12-01T20:00:00.000Z', unitsBooked: 1 }];
    expect(availabilityWindows(windows, null)).toEqual([
      { startAt: '2026-12-01T14:00:00.000Z', endAt: '2026-12-01T20:00:00.000Z', unitsBooked: 1 },
    ]);
  });

  it('a 1-3 PM booking leaves 3-5 PM unavailable and 5 PM open (2h return buffer)', () => {
    const weekly = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, is_available: true, start_time: '08:00:00', end_time: '20:00:00' }));
    const booked = availabilityWindows(
      [{ startAt: '2026-12-02T13:00:00.000Z', endAt: '2026-12-02T15:00:00.000Z', blockedEndAt: '2026-12-02T17:00:00.000Z', unitsBooked: 1 }],
      { pickupWindowHours: 2, returnBufferHours: 2, ongoingUnits: 0 }
    );
    const listing: DayHoursListing = { weekly, booked, units: 1, offersDaily: true, offersHourly: true, minHours: 1, maxHours: null, dayRate: 24000, hourRate: 2000 };
    const cells = dayInfo('2026-12-02', listing, keyToUtcMs('2026-11-25')).cells;
    const state = (hour: number) => cells.find((c) => c.hour === hour)?.state;
    expect(state(10)).toBe('free'); // a 10-11 AM rental still leaves the 2h gap before 1 PM
    expect([11, 12, 13, 14, 15, 16].map(state)).toEqual(Array(6).fill('booked'));
    expect(state(17)).toBe('free');
  });

  it('blocks [start - buffer, blockedEnd) and holds ongoing units on every date', () => {
    const rows = availabilityWindows(
      [{ startAt: '2026-12-01T14:00:00.000Z', endAt: '2026-12-01T18:00:00.000Z', blockedEndAt: '2026-12-01T20:00:00.000Z', unitsBooked: 1 }],
      { pickupWindowHours: 2, returnBufferHours: 2, ongoingUnits: 1 }
    );
    expect(rows[0]).toEqual({ startAt: '2026-12-01T12:00:00.000Z', endAt: '2026-12-01T20:00:00.000Z', unitsBooked: 1 });
    expect(rows[1]).toEqual({ startAt: '2000-01-01T00:00:00.000Z', endAt: '2100-01-01T00:00:00.000Z', unitsBooked: 1 });
  });

  it('moves the last card end earlier by the return buffer', () => {
    const buffers = { pickupWindowHours: 2, returnBufferHours: 3, ongoingUnits: 0 };
    expect(bufferedCardEnd('2026-12-06T12:00:00.000Z', buffers)).toBe('2026-12-06T09:00:00.000Z');
    expect(bufferedCardEnd('2026-12-06T12:00:00.000Z', null)).toBe('2026-12-06T12:00:00.000Z');
    expect(bufferedCardEnd(null, buffers)).toBeNull();
  });
});

describe('late fees are hourly only', () => {
  it('needs an hourly rate on the snapshot or the listing', () => {
    expect(hasHourlyLateFees({ rental_location_listing: { base_price_per_hour: 500 } })).toBe(true);
    expect(hasHourlyLateFees({ rental_pricing_snapshot: { lines: [{ kind: 'hourly', ratePerHour: 700 }] } })).toBe(true);
    expect(hasHourlyLateFees({ rental_location_listing: { base_price_per_hour: 0 } })).toBe(false);
    expect(hasHourlyLateFees({ rental_pricing_snapshot: { lines: [{ kind: 'daily' }] } })).toBe(false);
    expect(hasHourlyLateFees(null)).toBe(false);
  });
});

describe('return grace', () => {
  it('is due, then grace, then overdue on the listing clock', () => {
    // 18:00 Douala is 17:00Z; grace ends 20:00 Douala (19:00Z).
    expect(returnGraceState(frozen, Date.parse('2026-12-01T16:59:00Z'), DOUALA)).toBe('due');
    expect(returnGraceState(frozen, Date.parse('2026-12-01T18:30:00Z'), DOUALA)).toBe('grace');
    expect(returnGraceState(frozen, Date.parse('2026-12-01T19:01:00Z'), DOUALA)).toBe('overdue');
    expect(graceEndIso(frozen)).toBe('2026-12-01T20:00:00.000Z');
  });

  it('ignores legacy bookings', () => {
    const legacy = { ...frozen, pickup_window_hours: null, return_buffer_hours: 0 };
    expect(returnGraceState(legacy, Date.now(), DOUALA)).toBeNull();
    expect(graceEndIso(legacy)).toBeNull();
    expect(pickupDeadlineOf(legacy)).toBeNull();
  });

  it('places the renter report against due and the grace end', () => {
    const at = (iso: string) => reportedReturnTiming({ ...frozen, renter_reported_returned_at: iso }, DOUALA);
    expect(at('2026-12-01T16:50:00Z')).toEqual({ kind: 'onTime' });
    expect(at('2026-12-01T18:10:00Z')).toEqual({ kind: 'inGrace', hours: 2 });
    expect(at('2026-12-01T20:30:00Z')).toEqual({ kind: 'pastGrace', hours: 2 });
  });
});

describe('pickupPhase with a frozen deadline', () => {
  const input = (now: string) => ({
    now: Date.parse(now),
    startAt: frozen.start_at,
    endAt: frozen.end_at,
    timeZone: DOUALA,
    pickupDeadlineAt: frozen.pickup_deadline_at,
  });

  it('closes at the deadline instead of the booked end', () => {
    expect(pickupPhase(input('2026-12-01T14:30:00Z'))).toBe('late');
    expect(pickupPhase(input('2026-12-01T15:00:00Z'))).toBe('closed');
    expect(pickupPhase({ ...input('2026-12-01T15:00:00Z'), pickupDeadlineAt: null })).toBe('late');
  });
});

describe('reserve summary copy', () => {
  const base = {
    windows: [{ start_at: frozen.start_at, end_at: frozen.end_at }],
    quote: { currency: 'XAF', total: 10000 },
    listingZone: DOUALA,
    language: 'en',
    t,
  };

  it('names the pickup window and the grace when frozen', () => {
    const summary = buildReserveSummary({ ...base, mode: 'fee', booking: { reservation_fee_amount: 1000, ...frozen } });
    expect(summary.rows[0].sub).toBe('2h return grace included');
    expect(summary.box.lines.map((l) => l.text)).toContain(
      'Pick up within 2h of start time, or the reservation is cancelled and the fee is kept by the business.'
    );
    const free = buildReserveSummary({ ...base, mode: 'free', booking: frozen });
    expect(free.box.lines.map((l) => l.text)).toContain('Pick up within 2h of start time so your reservation isn’t cancelled.');
  });

  it('keeps the legacy copy without frozen buffers', () => {
    const summary = buildReserveSummary({ ...base, mode: 'fee', booking: { reservation_fee_amount: 1000 } });
    expect(summary.rows[0].sub).toBeUndefined();
    expect(summary.box.lines.map((l) => l.text)).toContain('Kept by the business if you don’t come to pick up.');
  });
});

describe('inputs and start errors', () => {
  it('parses override hours', () => {
    expect(parseBufferHours('', 1)).toBeNull();
    expect(parseBufferHours('3', 1)).toBe(3);
    expect(parseBufferHours('0', 1)).toBeUndefined();
    expect(parseBufferHours('0', 0)).toBe(0);
    expect(parseBufferHours('25', 0)).toBeUndefined();
    expect(parseBufferHours('1.5', 0)).toBeUndefined();
  });

  it('maps the new start refusals', () => {
    expect(startErrorMessage({ code: 'RENTAL_UNIT_STILL_IN_USE' }, t)).toMatch(/hasn't been returned/);
    expect(startErrorMessage({ code: 'RENTAL_START_WINDOW', data: { pickup_deadline_at: 'x' } }, t)).toMatch(/pickup window/);
    expect(startErrorMessage({ code: 'RENTAL_START_WINDOW', data: {} }, t)).toBeNull();
  });
});

describe('scheduleBufferLine', () => {
  const input = (now: string) => ({ now: Date.parse(now), timeZone: DOUALA, language: 'en', t });

  it('shows the pickup deadline before the start and the free time after', () => {
    expect(scheduleBufferLine({ ...frozen, status: 'confirmed' }, input('2026-12-01T10:00:00Z'))?.text).toMatch(/^Pickup by /);
    const active = scheduleBufferLine({ ...frozen, status: 'active' }, input('2026-12-01T15:00:00Z'));
    expect(active).toEqual({ text: expect.stringMatching(/^\+ 2h buffer · free at /), tone: 'muted' });
    expect(scheduleBufferLine({ ...frozen, status: 'active' }, input('2026-12-01T18:30:00Z'))?.tone).toBe('warning');
    expect(scheduleBufferLine({ ...frozen, status: 'active' }, input('2026-12-01T19:30:00Z'))).toEqual({ text: 'Overdue', tone: 'error' });
  });

  it('stays quiet on legacy bookings', () => {
    const legacy = { ...frozen, pickup_window_hours: null, pickup_deadline_at: null, return_buffer_hours: 0, status: 'confirmed' };
    expect(scheduleBufferLine(legacy, input('2026-12-01T10:00:00Z'))).toBeNull();
  });
});
