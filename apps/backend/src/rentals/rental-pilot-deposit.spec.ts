import { RentalsService } from './rentals.service';

describe('pilot rental deposit stamp', () => {
  const cadRequest = {
    id: 'request-1',
    units_requested: 1,
    rental_location_listing: {
      business_location: { address: { country: 'CA' } },
      security_deposit_amount: 320,
      rental_item: { currency: 'CAD' },
    },
    rental_pricing_snapshot: {
      version: 4,
      currency: 'CAD',
      total: 80,
      unitsBooked: 1,
      securityDeposit: 320,
      lines: [],
      computedAt: '2026-12-22T00:00:00.000Z',
    },
  };

  function harness(pilotOn: boolean) {
    const executeMutation = jest.fn().mockResolvedValue({
      update_rental_requests_by_pk: { id: 'request-1' },
    });
    const service = Object.create(RentalsService.prototype) as any;
    service.inspectionFlags = { v1PilotEnabled: jest.fn().mockResolvedValue(pilotOn) };
    service.hasuraSystemService = { executeMutation };
    service.fetchRequest = jest.fn().mockResolvedValue(cadRequest);
    return { service, executeMutation };
  }

  it('zeros a leftover CAD listing deposit on the accepted snapshot', async () => {
    const { service } = harness(true);
    const stamped = await service.stampPilotBookingSnapshot(cadRequest, cadRequest.rental_pricing_snapshot);
    expect(stamped.securityDeposit).toBe(0);
    expect(stamped.total).toBe(80);
  });

  it('keeps the listing deposit when the pilot is off', async () => {
    const { service } = harness(false);
    const stamped = await service.stampPilotBookingSnapshot(cadRequest, cadRequest.rental_pricing_snapshot);
    expect(stamped.securityDeposit).toBe(320);
  });

  it('clears a request snapshot deposit after a pilot edit rewrite', async () => {
    const { service, executeMutation } = harness(true);
    await service.clearPilotRequestDeposit('request-1', cadRequest);
    expect(executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('ClearPilotRequestDeposit'),
      expect.objectContaining({
        id: 'request-1',
        snapshot: expect.objectContaining({ securityDeposit: 0, total: 80 }),
      })
    );
  });
});
