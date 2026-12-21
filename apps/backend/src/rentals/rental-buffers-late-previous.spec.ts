import { RentalsCronService } from './rentals-cron.service';
import { RentalsService } from './rentals.service';

/** Douala wall clock (UTC+1): 14:00-18:00 booking, pickup deadline 16:00 (wall clock stored as UTC). */
function confirmed(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b1',
    booking_number: 'RB-1',
    status: 'confirmed',
    actual_start_at: null,
    start_at: '2026-11-26T14:00:00.000Z',
    end_at: '2026-11-26T18:00:00.000Z',
    pickup_window_hours: 2,
    pickup_deadline_at: '2026-11-26T16:00:00.000Z',
    rental_location_listing_id: 'l1',
    units_booked: 1,
    reservation_fee_status: 'paid',
    client: { user_id: 'client-user' },
    business: { user_id: 'business-user' },
    rental_location_listing: { units_available: 1, rental_item: { name: 'Drill' } },
    ...overrides,
  };
}

function rentals(ongoingUnits: number) {
  const svc: any = Object.create(RentalsService.prototype);
  svc.bufferContext = jest.fn().mockResolvedValue({ returnBufferHours: 2, ongoingUnits });
  svc.logger = { log: jest.fn(), warn: jest.fn() };
  svc.casBooking = jest.fn().mockResolvedValue(true);
  svc.releaseFreeCancelFunds = jest.fn();
  svc.settleReservationFeeOnCancel = jest.fn().mockResolvedValue('refund');
  svc.momoWasCollected = jest.fn().mockResolvedValue(false);
  svc.logHistory = jest.fn();
  svc.deliveryPinService = { clearPinForOrder: jest.fn() };
  svc.notificationsService = { sendRentalBookingCancelledPush: jest.fn(), sendRentalNoShowNotice: jest.fn() };
  return svc;
}

describe('late previous renter (unit still out)', () => {
  afterEach(() => jest.useRealTimers());
  const at = (iso: string) => jest.useFakeTimers().setSystemTime(new Date(iso));

  it('waits while the unit is out and the booking window is open', async () => {
    at('2026-11-26T16:30:00.000Z'); // 17:30 wall: past the 16:00 deadline, before the 18:00 end
    const svc = rentals(1);
    svc.fetchBooking = jest.fn().mockResolvedValue(confirmed());
    expect(await svc.unitHold(confirmed())).toBe('wait');
    expect(await svc.cancelNoShowBooking('b1')).toBe(false);
    expect(svc.casBooking).not.toHaveBeenCalled();
    expect(svc.settleReservationFeeOnCancel).not.toHaveBeenCalled();
  });

  it('is a plain no-show once the unit is back', async () => {
    at('2026-11-26T16:30:00.000Z');
    const svc = rentals(0);
    svc.fetchBooking = jest.fn().mockResolvedValue(confirmed());
    expect(await svc.unitHold(confirmed())).toBe('free');
    expect(await svc.cancelNoShowBooking('b1')).toBe(true);
    expect(svc.settleReservationFeeOnCancel).toHaveBeenCalledWith(expect.anything(), 'no_show');
    expect(svc.notificationsService.sendRentalNoShowNotice).toHaveBeenCalled();
  });

  it('cancels with a full refund, not as a no-show, once the whole window passed with the unit out', async () => {
    at('2026-11-26T18:30:00.000Z'); // 19:30 wall: past the 18:00 end
    const svc = rentals(1);
    svc.fetchBooking = jest.fn().mockResolvedValue(confirmed());
    expect(await svc.unitHold(confirmed())).toBe('unavailable');
    expect(await svc.cancelNoShowBooking('b1')).toBe(true);
    expect(svc.settleReservationFeeOnCancel).toHaveBeenCalledWith(expect.anything(), 'business_cancel');
    expect(svc.notificationsService.sendRentalNoShowNotice).not.toHaveBeenCalled();
    expect(svc.notificationsService.sendRentalBookingCancelledPush).toHaveBeenCalledWith(
      expect.objectContaining({ itemNotReturned: true, cancelledBy: 'system' })
    );
  });

  it('counts units: a two-unit listing with one unit out is not blocked', async () => {
    const svc = rentals(1);
    expect(await svc.unitStillOut(confirmed({ rental_location_listing: { units_available: 2 } }))).toBe(false);
    expect(await svc.unitStillOut(confirmed({ units_booked: 2, rental_location_listing: { units_available: 2 } }))).toBe(true);
  });

  it('the reserved-expiry cron waits while the unit is out and refund-cancels afterwards', async () => {
    const cron: any = Object.create(RentalsCronService.prototype);
    cron.logger = { warn: jest.fn(), error: jest.fn() };
    cron.hasuraSystemService = {
      executeMutation: jest.fn().mockResolvedValue({ update_rental_bookings: { affected_rows: 1 } }),
    };
    cron.logHistory = jest.fn();
    cron.notifyReservationExpired = jest.fn();
    cron.settleExpiredFee = jest.fn().mockResolvedValue('refund');
    cron.fetchBooking = jest.fn().mockResolvedValue(confirmed({ status: 'reserved' }));
    cron.rentalsService = {
      unpaidReservationDue: jest.fn().mockReturnValue(true),
      unitHold: jest.fn().mockResolvedValue('wait'),
      notifyItemNotReturned: jest.fn(),
      releaseFreeCancelFunds: jest.fn(),
    };
    expect(await cron.expireOneReservedBooking('b1')).toBe(false);
    expect(cron.settleExpiredFee).not.toHaveBeenCalled();
    cron.rentalsService.unitHold.mockResolvedValue('unavailable');
    expect(await cron.expireOneReservedBooking('b1')).toBe(true);
    expect(cron.settleExpiredFee).toHaveBeenCalledWith(expect.anything(), true);
    expect(cron.rentalsService.notifyItemNotReturned).toHaveBeenCalled();
    expect(cron.notifyReservationExpired).not.toHaveBeenCalled();
  });
});
