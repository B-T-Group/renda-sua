import { RentalsService } from './rentals.service';
import {
  keptReservationFee,
  overtimeHourlyRate,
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

  it('daily-only frozen bookings bill a twelfth of the day rate; legacy daily-only stays at 0', () => {
    const daily = {
      rental_pricing_snapshot: { total: 45000, currency: 'XAF', lines: [{ kind: 'daily' }] },
      rental_location_listing: {
        base_price_per_hour: 0,
        base_price_per_day: 24000,
        business_location: { address: { country: 'CM' } },
      },
    };
    const frozen = booking({ ...daily, pickup_window_hours: 2, return_buffer_hours: 1 });
    expect(settle(frozen, '2026-11-26T18:30:00.000Z').overtimeAmount).toBe(2000);
    expect(settle(booking(daily), '2026-11-26T18:30:00.000Z').overtimeAmount).toBe(0);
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

  it('hourly rate fallback only for frozen bookings without an hourly rate', () => {
    expect(overtimeHourlyRate(500, 24000, true)).toBe(500);
    expect(overtimeHourlyRate(0, 25000, true)).toBe(2083);
    expect(overtimeHourlyRate(0, 25000, false)).toBe(0);
    expect(overtimeHourlyRate(0, null, true)).toBe(0);
  });

  it('kept fee needs a positive amount', () => {
    expect(keptReservationFee({ reservation_fee_amount: 150, currency: 'XAF' })).toEqual({ amount: 150, currency: 'XAF' });
    expect(keptReservationFee({ reservation_fee_amount: 0 })).toBeNull();
    expect(keptReservationFee(null)).toBeNull();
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
