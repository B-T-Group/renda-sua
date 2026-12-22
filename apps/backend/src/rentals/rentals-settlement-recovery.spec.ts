import { RentalsService } from './rentals.service';

function recoveryService() {
  const service = Object.create(RentalsService.prototype) as RentalsService & {
    hasuraSystemService: { executeQuery: jest.Mock };
    fetchBooking: jest.Mock;
    fetchBookingByBookingNumber: jest.Mock;
    processRentalBookingAuthorization: jest.Mock;
    resumeCompletedSettlement: jest.Mock;
    stripeService: { retrievePaymentIntent: jest.Mock };
    logger: { warn: jest.Mock };
  };
  service.hasuraSystemService = { executeQuery: jest.fn() };
  service.fetchBooking = jest.fn();
  service.fetchBookingByBookingNumber = jest.fn();
  service.processRentalBookingAuthorization = jest.fn().mockResolvedValue(undefined);
  service.resumeCompletedSettlement = jest.fn().mockResolvedValue(undefined);
  service.stripeService = { retrievePaymentIntent: jest.fn() };
  service.logger = { warn: jest.fn() };
  return service;
}

describe('rental settlement and authorization recovery', () => {
  it('resumes completed bookings whose settlement never finished and skips a missing row', async () => {
    const service = recoveryService();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings: [{ id: 'b1' }, { id: 'missing' }, { id: 'b2' }],
    });
    service.fetchBooking.mockImplementation(async (id: string) =>
      id === 'missing' ? null : { id, status: 'completed', actual_end_at: '2026-12-21T18:00:00.000Z' }
    );

    await expect(service.recoverInterruptedSettlements()).resolves.toBe(2);
    expect(service.resumeCompletedSettlement).toHaveBeenCalledTimes(2);
    expect(String(service.hasuraSystemService.executeQuery.mock.calls[0][0])).toContain(
      'InterruptedRentalSettlements'
    );
  });

  it('keeps recovering interrupted settlements after one booking throws', async () => {
    const service = recoveryService();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings: [{ id: 'b1' }, { id: 'b2' }],
    });
    service.fetchBooking.mockImplementation(async (id: string) => ({
      id,
      status: 'completed',
      actual_end_at: '2026-12-21T18:00:00.000Z',
    }));
    service.resumeCompletedSettlement
      .mockRejectedValueOnce(new Error('capture down'))
      .mockResolvedValueOnce(undefined);

    await expect(service.recoverInterruptedSettlements()).resolves.toBe(1);
    expect(service.logger.warn).toHaveBeenCalled();
  });

  it('replays authorized rental holds and skips a blank entity id', async () => {
    const service = recoveryService();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      stripe_payment_transactions: [
        { entity_id: null, amount: 60 },
        { entity_id: 'RB-1', amount: 60 },
      ],
    });

    await expect(service.recoverMissedRentalAuthorizations()).resolves.toBe(1);
    expect(service.processRentalBookingAuthorization).toHaveBeenCalledTimes(1);
    expect(service.processRentalBookingAuthorization).toHaveBeenCalledWith({
      entity_id: 'RB-1',
      amount: 60,
    });
    const query = String(service.hasuraSystemService.executeQuery.mock.calls[0][0]);
    expect(query).toContain('MissedRentalAuthorizations');
    expect(query).toContain('fee:%');
  });

  it('confirms a pending manual hold only after Stripe reports requires_capture', async () => {
    const service = recoveryService();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      stripe_payment_transactions: [
        { entity_id: 'RB-1', amount: 60, currency: 'CAD', stripe_payment_intent_id: 'pi_1' },
        { entity_id: 'RB-2', amount: 40, currency: 'CAD', stripe_payment_intent_id: 'pi_2' },
        { entity_id: 'RB-3', amount: 20, currency: 'CAD', stripe_payment_intent_id: null },
      ],
    });
    service.stripeService.retrievePaymentIntent
      .mockResolvedValueOnce({ status: 'requires_capture' })
      .mockResolvedValueOnce({ status: 'requires_payment_method' });

    await expect(service.recoverPendingRentalAuthorizations()).resolves.toBe(1);
    expect(service.processRentalBookingAuthorization).toHaveBeenCalledTimes(1);
    expect(service.processRentalBookingAuthorization).toHaveBeenCalledWith({
      entity_id: 'RB-1',
      amount: 60,
      currency: 'CAD',
      stripe_payment_intent_id: 'pi_1',
    });
  });

  it('resumes a capture only when the booking is already completed', async () => {
    const service = recoveryService();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      stripe_payment_transactions: [
        { entity_id: 'RB-open' },
        { entity_id: 'RB-done' },
        { entity_id: null },
      ],
    });
    service.fetchBookingByBookingNumber.mockImplementation(async (bookingNumber: string) => {
      if (bookingNumber === 'RB-done') {
        return { id: 'b-done', status: 'completed', booking_number: 'RB-done' };
      }
      return { id: 'b-open', status: 'active', booking_number: 'RB-open' };
    });

    await expect(service.recoverMissedRentalCaptures()).resolves.toBe(1);
    expect(service.resumeCompletedSettlement).toHaveBeenCalledTimes(1);
    expect(service.resumeCompletedSettlement).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'b-done' }),
      expect.objectContaining({ status: 'completed' })
    );
  });
});
