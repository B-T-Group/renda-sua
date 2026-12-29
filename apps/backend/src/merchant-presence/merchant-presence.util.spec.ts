import {
  MerchantPresenceRow,
  computePresence,
  presenceForAge,
  resolveDelayNoteDays,
} from './merchant-presence.util';

const S = 1000;
const M = 60 * S;
const H = 60 * M;
const D = 24 * H;
const NOW = Date.parse('2026-12-29T15:00:00Z');
const TZ = 'America/Toronto';

const row = (age: number, extra: Partial<MerchantPresenceRow> = {}): MerchantPresenceRow => ({
  business_id: 'b1',
  business_location_id: null,
  last_active_at: new Date(NOW - age).toISOString(),
  hidden: false,
  ...extra,
});
const compute = (rows: MerchantPresenceRow[], delayNoteDays?: number, locationId = 'l1') =>
  computePresence({ rows, businessId: 'b1', locationId, now: NOW, timezone: TZ, delayNoteDays });
const at = (age: number) => presenceForAge(NOW - age, NOW, TZ);
const p = (state: string, unit: string, value: number | null) => ({
  state,
  last_active: { unit, value },
});

describe('presenceForAge', () => {
  it.each([
    [-2 * M, p('online', 'now', null)],
    [0, p('online', 'now', null)],
    [5 * M - S, p('online', 'now', null)],
    [5 * M, p('recent', 'minutes', 5)],
    [17 * M, p('recent', 'minutes', 15)],
    [30 * M - S, p('recent', 'minutes', 25)],
    [30 * M, p('offline', 'minutes', 30)],
    [50 * M, p('offline', 'minutes', 45)],
    [H, p('offline', 'hours', 1)],
    [D - S, p('offline', 'hours', 23)],
    [D, p('offline', 'yesterday', null)],
    [3 * D, p('offline', 'days', 3)],
    [7 * D, null],
    [30 * D, null],
  ])('age %d ms', (age, expected) => {
    expect(at(age as number)).toEqual(expected);
  });

  it('still shows presence just before 7 days', () => {
    expect(at(7 * D - S)?.state).toBe('offline');
  });

  it('uses the store time zone for yesterday', () => {
    const last = Date.parse('2026-12-27T03:00:00Z'); // Dec 26 22:00 Toronto, Dec 27 Douala
    const now = Date.parse('2026-12-28T06:00:00Z');
    expect(presenceForAge(last, now, 'America/Toronto')).toEqual(p('offline', 'days', 2));
    expect(presenceForAge(last, now, 'Africa/Douala')).toEqual(p('offline', 'yesterday', null));
    expect(presenceForAge(last, now, 'Not/AZone')).toEqual(p('offline', 'yesterday', null));
  });

  it('counts calendar days across DST', () => {
    const last = Date.parse('2026-03-07T17:00:00Z');
    const now = Date.parse('2026-03-09T15:00:00Z'); // 46h, two calendar days
    expect(presenceForAge(last, now, TZ)).toEqual(p('offline', 'days', 2));
  });
});

describe('computePresence', () => {
  it('moves through every state with no new write', () => {
    const rows = [row(0)];
    const states = [0, 10 * M, 2 * H, 8 * D].map(
      (later) =>
        computePresence({ rows, businessId: 'b1', locationId: 'l1', now: NOW + later }).presence
          ?.state ?? null
    );
    expect(states).toEqual(['online', 'recent', 'offline', null]);
  });

  it('returns nothing for unknown or unparsable activity', () => {
    const none = { presence: null, may_delay_confirmation: false };
    expect(compute([])).toEqual(none);
    expect(compute([row(0, { last_active_at: null })])).toEqual(none);
    expect(compute([row(0, { last_active_at: 'nope' })])).toEqual(none);
  });

  it('flags a possible delay only after more than 3 days by default', () => {
    expect(compute([row(3 * D)]).may_delay_confirmation).toBe(false);
    expect(compute([row(3 * D + S)]).may_delay_confirmation).toBe(true);
  });

  it('honours a configured threshold', () => {
    expect(compute([row(2 * D)], 1).may_delay_confirmation).toBe(true);
    expect(compute([row(4 * D)], 5).may_delay_confirmation).toBe(false);
    expect(compute([row(11 * D)], 10)).toEqual({ presence: null, may_delay_confirmation: true });
  });

  it('keeps the delay flag after presence is hidden at 7 days', () => {
    expect(compute([row(20 * D)])).toEqual({ presence: null, may_delay_confirmation: true });
  });

  it('falls back to 3 days for invalid config', () => {
    for (const bad of [null, undefined, '', 'x', 0, -1, 500]) {
      expect(resolveDelayNoteDays(bad)).toBe(3);
    }
    expect(resolveDelayNoteDays('5.0000')).toBe(5);
  });

  it('takes the latest of owner and staff activity', () => {
    expect(compute([row(2 * D), row(M, { business_location_id: 'l1' })]).presence?.state).toBe('online');
    expect(compute([row(M), row(2 * D, { business_location_id: 'l1' })]).presence?.state).toBe('online');
  });

  it('does not apply staff activity to another location or business', () => {
    expect(compute([row(0, { business_location_id: 'l2' })]).presence).toBeNull();
    expect(compute([row(0, { business_id: 'b2', business_location_id: 'l1' })]).presence).toBeNull();
  });

  it('hides everything when the owner opted out', () => {
    const none = { presence: null, may_delay_confirmation: false };
    const hidden = row(0, { hidden: true, last_active_at: null });
    expect(compute([row(0, { business_location_id: 'l1' }), hidden])).toEqual(none);
    expect(compute([row(10 * D, { business_location_id: 'l1' }), hidden])).toEqual(none);
  });
});
