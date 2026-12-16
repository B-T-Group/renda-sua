import { DEFAULT_OPERATING_HOURS } from '../common/operating-hours.util';
import type { DedicatedAgentsConfigService } from '../dedicated-agents/dedicated-agents-config.service';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  DEFAULT_DELIVERY_SLOT_STATE,
  DeliverySlotsService,
  DeliveryTimeSlot,
} from './delivery-slots.service';
import {
  DEFAULT_SLOT_RANGE_DAYS,
  MAX_SLOT_RANGE_DAYS,
  isValidSlotDate,
  parseSlotRangeDays,
} from './delivery-windows.controller';

/**
 * The range method must return, for every date, exactly what the per-day
 * getAvailableSlots returns. These tests run both against the same in-memory
 * Hasura stub and compare the output.
 */
describe('DeliverySlotsService.getAvailableSlotsForRange', () => {
  const NOW = new Date('2026-12-08T10:30:00.000Z');
  const START = '2026-12-06'; // starts in the past so lead time matters
  const DAYS = 21;

  const mk = (
    id: string,
    name: string,
    start: string,
    end: string,
    over: Partial<DeliveryTimeSlot> = {}
  ): DeliveryTimeSlot => ({
    id,
    country_code: 'CM',
    state: 'Littoral',
    slot_name: name,
    slot_type: 'standard',
    start_time: start,
    end_time: end,
    is_active: true,
    max_orders_per_slot: 2,
    display_order: 1,
    ...over,
  });
  const standard = [
    mk('m', 'Morning', '08:00:00', '12:00:00'),
    mk('a', 'Afternoon', '12:00:00', '16:00:00'),
    mk('e', 'Evening', '16:00:00', '20:00:00'),
  ];
  const fast = [mk('f1', 'Fast', '08:00:00', '20:00:00', { slot_type: 'fast' })];
  const fallback = [
    mk('dm', 'Morning', '08:00:00', '12:00:00', {
      state: DEFAULT_DELIVERY_SLOT_STATE,
    }),
  ];

  type Window = { slot_id: string; preferred_date: string; status: string };
  const windows: Window[] = [
    // Morning (cap 2) is full on 2026-12-10, one place left on 12-11.
    { slot_id: 'm', preferred_date: '2026-12-10', status: 'confirmed' },
    { slot_id: 'm', preferred_date: '2026-12-10', status: 'pending' },
    { slot_id: 'm', preferred_date: '2026-12-11', status: 'confirmed' },
    // Released orders never hold a place.
    { slot_id: 'a', preferred_date: '2026-12-10', status: 'cancelled' },
    { slot_id: 'a', preferred_date: '2026-12-10', status: 'failed' },
    { slot_id: 'a', preferred_date: '2026-12-12', status: 'refunded' },
    // Afternoon full on 12-13.
    { slot_id: 'a', preferred_date: '2026-12-13', status: 'confirmed' },
    { slot_id: 'a', preferred_date: '2026-12-13', status: 'confirmed' },
    // Outside the 21-day range: must not leak in.
    { slot_id: 'm', preferred_date: '2027-02-01', status: 'confirmed' },
  ];

  let hasura: { executeQuery: jest.Mock };
  let dedicatedEnabled: boolean;
  let operatingHours: unknown;
  let disabledPickupKeys: string[];
  let stateSlots: Record<string, DeliveryTimeSlot[]>;
  let timezone: string;
  let service: DeliverySlotsService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    dedicatedEnabled = false;
    operatingHours = null;
    disabledPickupKeys = [];
    timezone = 'Africa/Douala';
    stateSlots = {
      Littoral: standard,
      Adamawa: [],
      [DEFAULT_DELIVERY_SLOT_STATE]: fallback,
    };
    hasura = {
      executeQuery: jest.fn(async (query: string, vars: any) => {
        if (query.includes('BusinessLocationHours')) {
          return { business_locations_by_pk: { operating_hours: operatingHours } };
        }
        if (query.includes('BusinessLocationDisabledPickupSlots')) {
          return {
            business_location_pickup_slots: disabledPickupKeys.map((k) => ({
              slot_key: k,
              is_enabled: false,
            })),
          };
        }
        if (vars?.slot_ids) {
          const released: string[] = vars.released_statuses;
          const all = [...standard, ...fast, ...fallback];
          return {
            delivery_time_slots: all
              .filter((s) => vars.slot_ids.includes(s.id))
              .map((s) => ({ id: s.id, max_orders_per_slot: s.max_orders_per_slot })),
            delivery_time_windows: windows
              .filter(
                (w) =>
                  vars.slot_ids.includes(w.slot_id) &&
                  !released.includes(w.status) &&
                  (vars.date
                    ? w.preferred_date === vars.date
                    : w.preferred_date >= vars.from_date &&
                      w.preferred_date <= vars.to_date)
              )
              .map((w) => ({ slot_id: w.slot_id, preferred_date: w.preferred_date })),
          };
        }
        const list =
          vars.slot_type === 'fast' ? fast : stateSlots[vars.state] ?? [];
        return {
          delivery_time_slots: vars.slot_type === 'fast' ? list : list.filter(
            (s) => s.slot_type === vars.slot_type
          ),
        };
      }),
    };
    service = new DeliverySlotsService(
      hasura as unknown as HasuraSystemService,
      {
        getTimezone: jest.fn(async () => timezone),
      } as unknown as DeliveryConfigService,
      {
        isEnabled: jest.fn(async () => dedicatedEnabled),
      } as unknown as DedicatedAgentsConfigService
    );
  });

  afterEach(() => jest.useRealTimers());

  function dates(): string[] {
    return Array.from({ length: DAYS }, (_, i) => {
      const d = new Date(`${START}T00:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    });
  }

  async function perDay(
    state: string,
    isFast: boolean,
    locationId?: string
  ) {
    const out: Array<{ date: string; slots: unknown[] }> = [];
    for (const date of dates()) {
      out.push({
        date,
        slots: await service.getAvailableSlots(
          'CM',
          state,
          date,
          isFast,
          undefined,
          locationId
        ),
      });
    }
    return out;
  }

  async function expectRangeEqualsPerDay(
    state: string,
    isFast = false,
    locationId?: string
  ) {
    const expected = await perDay(state, isFast, locationId);
    hasura.executeQuery.mockClear();
    const range = await service.getAvailableSlotsForRange(
      'CM',
      state,
      START,
      DAYS,
      isFast,
      undefined,
      locationId
    );
    expect(range).toEqual(expected);
    return { range, queries: hasura.executeQuery.mock.calls.length };
  }

  it('matches the per-day output for every date (state slots, no location)', async () => {
    const { range } = await expectRangeEqualsPerDay('Littoral');
    expect(range).toHaveLength(DAYS);
    const byDate = Object.fromEntries(range.map((d) => [d.date, d.slots]));
    const slot = (date: string, id: string) =>
      byDate[date].find((s) => s.id === id)!;
    // Past date, and today's morning is inside the 2h lead time.
    expect(slot('2026-12-06', 'm').is_available).toBe(false);
    expect(slot('2026-12-08', 'm').is_available).toBe(false);
    expect(slot('2026-12-09', 'm').is_available).toBe(true);
    // Capacity: full, one left, released orders ignored.
    expect(slot('2026-12-10', 'm').available_capacity).toBe(0);
    expect(slot('2026-12-11', 'm').available_capacity).toBe(1);
    expect(slot('2026-12-10', 'a').available_capacity).toBe(2);
    expect(slot('2026-12-13', 'a').is_available).toBe(false);
  });

  it('answers the whole range with a constant number of queries', async () => {
    const { queries } = await expectRangeEqualsPerDay('Littoral');
    // slots + one capacity query, regardless of the 21 days.
    expect(queries).toBe(2);
  });

  it('uses the country timezone for the 2-hour lead time', async () => {
    timezone = 'Pacific/Kiritimati'; // UTC+14: "today" is already tomorrow
    await expectRangeEqualsPerDay('Littoral');
    timezone = 'America/Toronto';
    await expectRangeEqualsPerDay('Littoral');
  });

  it('applies business-location operating hours per weekday', async () => {
    operatingHours = {
      ...DEFAULT_OPERATING_HOURS,
      saturday: { closed: true },
      sunday: { closed: false, open: '08:00', close: '12:00' },
      wednesday: { closed: false, open: '12:00', close: '20:00' },
    };
    const { range, queries } = await expectRangeEqualsPerDay(
      'Littoral',
      false,
      'loc-1'
    );
    const byDate = Object.fromEntries(range.map((d) => [d.date, d.slots]));
    expect(byDate['2026-12-12']).toEqual([]); // Saturday: closed
    expect(byDate['2026-12-13'].map((s) => s.id)).toEqual(['m']); // Sunday: morning only
    expect(byDate['2026-12-09'].map((s) => s.id)).toEqual(['a', 'e']); // Wednesday
    expect(queries).toBe(3); // slots + hours + capacity
  });

  it('treats a location with no hours as always open', async () => {
    operatingHours = null;
    await expectRangeEqualsPerDay('Littoral', false, 'loc-1');
  });

  it('hides pickup slots the business turned off when dedicated agents are on', async () => {
    dedicatedEnabled = true;
    disabledPickupKeys = ['evening'];
    const { range } = await expectRangeEqualsPerDay('Littoral', false, 'loc-1');
    expect(range[3].slots.map((s) => s.id)).toEqual(['m', 'a']);
  });

  it('leaves pickup slots alone when dedicated agents are off', async () => {
    dedicatedEnabled = false;
    disabledPickupKeys = ['evening'];
    const { range } = await expectRangeEqualsPerDay('Littoral', false, 'loc-1');
    expect(range[3].slots.map((s) => s.id)).toEqual(['m', 'a', 'e']);
  });

  it('never filters fast-delivery slots by pickup slots', async () => {
    dedicatedEnabled = true;
    disabledPickupKeys = ['morning'];
    await expectRangeEqualsPerDay('Littoral', true, 'loc-1');
  });

  it('falls back to the country default slots like the per-day path', async () => {
    const { range } = await expectRangeEqualsPerDay('Adamawa');
    expect(range[5].slots.map((s) => s.id)).toEqual(['dm']);
  });

  it('returns empty days (and does not read capacity) when no slots exist', async () => {
    stateSlots = { Adamawa: [], [DEFAULT_DELIVERY_SLOT_STATE]: [] };
    const { range, queries } = await expectRangeEqualsPerDay('Adamawa');
    expect(range.every((d) => d.slots.length === 0)).toBe(true);
    expect(queries).toBe(2); // state + default slot lookups only
  });

  it('crosses a month boundary with plain calendar dates', async () => {
    const range = await service.getAvailableSlotsForRange(
      'CM',
      'Littoral',
      '2026-12-30',
      4
    );
    expect(range.map((d) => d.date)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('rejects an invalid start date', async () => {
    await expect(
      service.getAvailableSlotsForRange('CM', 'Littoral', 'nope', 3)
    ).rejects.toThrow('Invalid start date');
  });

  describe('request validation helpers', () => {
    it('accepts only real YYYY-MM-DD dates', () => {
      expect(isValidSlotDate('2026-12-08')).toBe(true);
      expect(isValidSlotDate('2026-02-30')).toBe(false);
      expect(isValidSlotDate('12/08/2026')).toBe(false);
      expect(isValidSlotDate('2026-12-8')).toBe(false);
    });

    it('defaults days to 21 and caps it at 31', () => {
      expect(parseSlotRangeDays(undefined)).toBe(DEFAULT_SLOT_RANGE_DAYS);
      expect(parseSlotRangeDays('7')).toBe(7);
      expect(parseSlotRangeDays(String(MAX_SLOT_RANGE_DAYS))).toBe(31);
      expect(parseSlotRangeDays('32')).toBeNull();
      expect(parseSlotRangeDays('0')).toBeNull();
      expect(parseSlotRangeDays('-1')).toBeNull();
      expect(parseSlotRangeDays('2.5')).toBeNull();
      expect(parseSlotRangeDays('abc')).toBeNull();
    });
  });
});
