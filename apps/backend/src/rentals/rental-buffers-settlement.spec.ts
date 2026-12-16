import { RentalsService } from './rentals.service';
import {
  keptReservationFee,
  lateFeesApply,
  bookingHourlyRate,
  hasFrozenBuffers,
  overtimeHoursPastGrace,
  returnGraceEndMs,
} from './rental-buffers.policy';
import { isNoShow, pickupClosingSoon, reservedUnpaidDue } from './simple-start/simple-start.policy';

const H = 3_600_000;
const DOUALA = 'Africa/Douala';

/** Douala 14:00–18:00 wall clock (UTC+1): the due instant is 17:00Z. */
function booking(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b1',
    status: 'awaiting_return',
    payment_status: 'paid',
    total_amount: 45000,
    security_deposit_amount: 0,
    units_booked: 1,
    start_at: '2026-11-26T14:00:00.000Z',
    end_at: '2026-11-26T18:00:00.000Z',
    actual_start_at: '2026-11-26T13:00:00.000Z',
    return_buffer_hours: 0,
    pickup_window_hours: null,
    rental_location_listing: {
      base_price_per_hour: 11250,
      base_price_per_day: 24000,
      business_location: { address: { country: 'CM' } },
    },
    rental_pricing_snapshot: { total: 45000, currency: 'XAF', ratePerHour: 11250, lines: [] },
    ...overrides,
  };
}

function settle(row: Record<string, unknown>, returnedAt: string) {
  const svc: any = Object.create(RentalsService.prototype);
  return svc.returnSettlement(row, returnedAt);
}

describe('overtime after the return grace (D3)', () => {
  it('legacy bookings keep overtime from the due time', () => {
    expect(settle(booking(), '2026-11-26T19:30:00.000Z')).toEqual(
      expect.objectContaining({ overtimeHours: 3, overtimeAmount: 33750 })
    );
  });

  it('a frozen 2h buffer charges nothing inside the grace', () => {
    const frozen = booking({ pickup_window_hours: 2, return_buffer_hours: 2 });
    expect(settle(frozen, '2026-11-26T18:59:00.000Z')).toEqual(
      expect.objectContaining({ overtimeHours: 0, overtimeAmount: 0 })
    );
  });

  it('charges only the hours past the grace, rounded up, times units', () => {
    const frozen = booking({ pickup_window_hours: 2, return_buffer_hours: 2, units_booked: 2 });
    expect(settle(frozen, '2026-11-26T19:30:00.000Z')).toEqual(
      expect.objectContaining({ overtimeHours: 1, overtimeAmount: 22500 })
    );
  });

  it('daily-only listings never bill overtime, frozen or legacy', () => {
    const daily = {
      rental_pricing_snapshot: { total: 45000, currency: 'XAF', lines: [{ kind: 'daily' }] },
      rental_location_listing: {
        base_price_per_hour: 0,
        base_price_per_day: 24000,
        business_location: { address: { country: 'CM' } },
      },
    };
    const frozen = booking({ ...daily, pickup_window_hours: 2, return_buffer_hours: 1 });
    expect(settle(frozen, '2026-11-26T22:30:00.000Z')).toEqual(
      expect.objectContaining({ overtimeHours: 5, overtimeAmount: 0 })
    );
    expect(settle(booking(daily), '2026-11-26T22:30:00.000Z').overtimeAmount).toBe(0);
  });
});

describe('buffer policy helpers', () => {
  it('grace end and hours past it', () => {
    expect(returnGraceEndMs(0, 2)).toBe(2 * H);
    expect(returnGraceEndMs(0, null)).toBe(0);
    expect(overtimeHoursPastGrace(2 * H, 0, 2)).toBe(0);
    expect(overtimeHoursPastGrace(2 * H + 1, 0, 2)).toBe(1);
    expect(overtimeHoursPastGrace(NaN, 0, 2)).toBe(0);
  });

  it('late fees apply to hourly rates only', () => {
    expect(lateFeesApply(500)).toBe(true);
    expect(lateFeesApply(0)).toBe(false);
    expect(lateFeesApply(null)).toBe(false);
    expect(bookingHourlyRate({ rental_location_listing: { base_price_per_hour: 0, base_price_per_day: 25000 } })).toBe(0);
    expect(bookingHourlyRate({ rental_pricing_snapshot: { lines: [{ kind: 'hourly', ratePerHour: 700 }] } })).toBe(700);
    expect(bookingHourlyRate({ rental_location_listing: { base_price_per_hour: 500 } })).toBe(500);
  });

  it('kept fee needs a positive amount', () => {
    expect(keptReservationFee({ reservation_fee_amount: 150, currency: 'XAF' })).toEqual({ amount: 150, currency: 'XAF' });
    expect(keptReservationFee({ reservation_fee_amount: 0 })).toBeNull();
    expect(keptReservationFee(null)).toBeNull();
  });

  it('does not start overtime inside a negative or unreadable buffer', () => {
    expect(returnGraceEndMs(1_000, -4)).toBe(1_000);
    expect(returnGraceEndMs(1_000, 'nope' as unknown as number)).toBe(1_000);
    expect(returnGraceEndMs(1_000, '2' as unknown as number)).toBe(1_000 + 2 * H);
    expect(overtimeHoursPastGrace(2 * H - 1, 0, 2)).toBe(0);
    expect(overtimeHoursPastGrace(3 * H, 0, 2)).toBe(1);
    expect(overtimeHoursPastGrace(3 * H + 1, 0, 2)).toBe(2);
    expect(overtimeHoursPastGrace(5 * H, Number.NaN, 2)).toBe(0);
  });

  it('reads a string hourly rate and does not bill a negative one', () => {
    expect(
      bookingHourlyRate({
        rental_pricing_snapshot: { lines: [{ kind: 'hourly', ratePerHour: '700' }] },
      })
    ).toBe(700);
    expect(
      bookingHourlyRate({
        rental_pricing_snapshot: {
          lines: [{ kind: 'hourly', ratePerHour: 0 }],
          ratePerHour: 400,
        },
        rental_location_listing: { base_price_per_hour: 500 },
      })
    ).toBe(400);
    expect(
      bookingHourlyRate({
        rental_pricing_snapshot: { lines: [{ kind: 'hourly', ratePerHour: -5 }] },
        rental_location_listing: { base_price_per_hour: 500 },
      })
    ).toBe(500);
    expect(
      bookingHourlyRate({ rental_location_listing: { base_price_per_hour: -10 } })
    ).toBe(0);
    expect(bookingHourlyRate(null)).toBe(0);
    expect(lateFeesApply('500' as unknown as number)).toBe(true);
    expect(lateFeesApply('0' as unknown as number)).toBe(false);
    expect(lateFeesApply(-1)).toBe(false);
    expect(hasFrozenBuffers({ pickup_window_hours: 0 })).toBe(true);
    expect(hasFrozenBuffers({ pickup_window_hours: null })).toBe(false);
    expect(hasFrozenBuffers(undefined)).toBe(false);
  });

  it('keeps a numeric string fee and drops a non-positive one', () => {
    expect(keptReservationFee({ reservation_fee_amount: '150' })).toEqual({
      amount: 150,
      currency: '',
    });
    expect(keptReservationFee({ reservation_fee_amount: '0', currency: 'XAF' })).toBeNull();
    expect(keptReservationFee({ reservation_fee_amount: -1, currency: 'XAF' })).toBeNull();
    expect(keptReservationFee({ reservation_fee_amount: 'nope', currency: 'XAF' })).toBeNull();
    expect(
      keptReservationFee({ reservation_fee_amount: Number.POSITIVE_INFINITY, currency: 'XAF' })
    ).toBeNull();
  });
});

describe('pickup deadline policy (D1, D2)', () => {
  const startAt = new Date('2026-11-26T14:00:00.000Z');
  const deadline = new Date('2026-11-26T16:00:00.000Z');
  // 16:00 Douala wall = 15:00Z.
  const atDeadline = new Date('2026-11-26T15:00:00.000Z');
  const before = new Date('2026-11-26T14:59:00.000Z');

  it('reserved bookings expire at the frozen deadline instead of the end of the start day', () => {
    const base = { startAt, timeZone: DOUALA, policyVersion: null, pickupInspectionPending: false };
    expect(reservedUnpaidDue({ ...base, now: before, pickupDeadlineAt: deadline })).toBe(false);
    expect(reservedUnpaidDue({ ...base, now: atDeadline, pickupDeadlineAt: deadline })).toBe(true);
    expect(reservedUnpaidDue({ ...base, now: atDeadline })).toBe(false);
  });

  it('an open pickup inspection pauses the reserved expiry; a flag left unfixed keeps the end-of-day rule', () => {
    const base = { startAt, timeZone: DOUALA, policyVersion: 1, pickupDeadlineAt: deadline, now: atDeadline };
    expect(reservedUnpaidDue({ ...base, pickupInspectionPending: true })).toBe(false);
    expect(reservedUnpaidDue({ ...base, pickupInspectionPending: true, pickupCheckFlagged: true })).toBe(false);
  });

  it('confirmed bookings are no-shows at the deadline, unless a pickup inspection is open', () => {
    const base = { status: 'confirmed', actualStartAt: null, endAt: new Date('2026-11-26T18:00:00.000Z'), timeZone: DOUALA };
    expect(isNoShow({ ...base, now: before, pickupDeadlineAt: deadline })).toBe(false);
    expect(isNoShow({ ...base, now: atDeadline, pickupDeadlineAt: deadline })).toBe(true);
    expect(isNoShow({ ...base, now: atDeadline, pickupDeadlineAt: deadline, pickupInspectionPending: true })).toBe(false);
    expect(isNoShow({ ...base, now: atDeadline })).toBe(false);
  });

  it('pickup closing fires only in the 30 minutes before the deadline', () => {
    const lead = 30 * 60 * 1000;
    expect(pickupClosingSoon(deadline, new Date('2026-11-26T14:29:00.000Z'), DOUALA, lead)).toBe(false);
    expect(pickupClosingSoon(deadline, new Date('2026-11-26T14:30:00.000Z'), DOUALA, lead)).toBe(true);
    expect(pickupClosingSoon(deadline, atDeadline, DOUALA, lead)).toBe(false);
    expect(pickupClosingSoon(null, atDeadline, DOUALA, lead)).toBe(false);
  });
});
