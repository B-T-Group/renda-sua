import * as Q from './rentals-queries';
import { RentalsService } from './rentals.service';

interface RentalsServiceHarness {
  createRentalRequest: RentalsService['createRentalRequest'];
  hasuraUserService: { getUser: jest.Mock };
  hasuraSystemService: { executeMutation: jest.Mock };
  fetchListing: jest.Mock;
  assertListingBookable: jest.Mock;
  validateRentalRequestWindowsPlan: jest.Mock;
  emailBusinessNewRentalRequest: jest.Mock;
  inspectionFlags: { isEnabled: jest.Mock; optInEnabled: jest.Mock };
}

describe('RentalsService.createRentalRequest', () => {
  it('persists the min/max request envelope with selection windows', async () => {
    const executeMutation = jest.fn().mockResolvedValue({
      insert_rental_requests_one: { id: 'request-1' },
    });
    const service = Object.create(
      RentalsService.prototype
    ) as RentalsServiceHarness;
    service.hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({
        user_type_id: 'client', active_persona: 'client',
        client: { id: 'client-1' },
      }),
    };
    service.hasuraSystemService = { executeMutation };
    service.fetchListing = jest.fn().mockResolvedValue({
      id: 'listing-1',
      units_available: 3,
    });
    service.assertListingBookable = jest.fn();
    service.validateRentalRequestWindowsPlan = jest.fn();
    service.emailBusinessNewRentalRequest = jest.fn();
    service.inspectionFlags = {
      isEnabled: jest.fn().mockResolvedValue(false),
      optInEnabled: jest.fn().mockResolvedValue(false),
    };

    const result = await service.createRentalRequest({
      rentalLocationListingId: 'listing-1',
      unitsRequested: 2,
      windows: [
        {
          requestedStartAt: '2026-08-20T15:00:00.000Z',
          requestedEndAt: '2026-08-20T18:00:00.000Z',
          billing: 'hourly',
        },
        {
          requestedStartAt: '2026-08-20T10:00:00.000Z',
          requestedEndAt: '2026-08-20T12:00:00.000Z',
          billing: 'hourly',
        },
      ],
    });

    expect(executeMutation).toHaveBeenCalledWith(Q.INSERT_RENTAL_REQUEST, {
      object: {
        client_id: 'client-1',
        rental_location_listing_id: 'listing-1',
        requested_start_at: '2026-08-20T10:00:00.000Z',
        requested_end_at: '2026-08-20T18:00:00.000Z',
        rental_selection_windows: [
          {
            start_at: '2026-08-20T15:00:00.000Z',
            end_at: '2026-08-20T18:00:00.000Z',
          },
          {
            start_at: '2026-08-20T10:00:00.000Z',
            end_at: '2026-08-20T12:00:00.000Z',
          },
        ],
        status: 'pending',
        units_requested: 2,
        client_request_note: null,
        inspection_policy_version: null,
        quoted_total: null,
        rental_pricing_snapshot: null,
        // 10:00 Douala wall clock is 09:00Z: respond_by caps at the real start.
        respond_by: '2026-08-20T09:00:00.000Z',
      },
    });
    expect(result).toEqual({ success: true, requestId: 'request-1', inspection_policy_version: null });
  });

  it('rejects an unfit card window at create time when the guard is on', async () => {
    const service = Object.create(RentalsService.prototype) as RentalsServiceHarness & {
      inspectionFlags: { cardWindowGuardEnabled: jest.Mock; isEnabled: jest.Mock; optInEnabled: jest.Mock };
      cardWindow: { forCountry: jest.Mock };
      rejectUnfitCardRequest: RentalsService['rejectUnfitCardRequest'];
    };
    service.hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({
        user_type_id: 'client', active_persona: 'client', client: { id: 'client-1' },
      }),
    };
    service.hasuraSystemService = { executeMutation: jest.fn() };
    service.fetchListing = jest.fn().mockResolvedValue({
      id: 'listing-1',
      units_available: 1,
      business_location: { address: { country: 'CA' } },
    });
    service.assertListingBookable = jest.fn();
    service.validateRentalRequestWindowsPlan = jest.fn();
    service.emailBusinessNewRentalRequest = jest.fn();
    service.inspectionFlags = {
      cardWindowGuardEnabled: jest.fn().mockResolvedValue(true),
      optInEnabled: jest.fn().mockResolvedValue(false),
    };
    service.cardWindow = {
      forCountry: jest.fn().mockResolvedValue({
        payment_rail: 'stripe',
        momo_available: false,
        inspection_enabled: true,
        latest_card_end_at: '2026-11-15T19:00:00.000Z',
        card_auth_window_days: 6,
        stripe_review_hours: 72,
        timezone: 'America/Toronto',
      }),
    };
    await expect(service.createRentalRequest({
      rentalLocationListingId: 'listing-1',
      windows: [{
        requestedStartAt: '2026-11-17T08:00:00.000Z',
        requestedEndAt: '2026-11-18T01:00:00.000Z',
        billing: 'all_day',
        calendarDate: '2026-11-17',
      }],
    })).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({
        code: 'RENTAL_INSPECTION_STRIPE_WINDOW',
        latest_card_end_at: '2026-11-15T19:00:00.000Z',
        timezone: 'America/Toronto',
        payment_rail: 'stripe',
      }),
    });
    expect(service.hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('does not reject when charge at pickup clears latest_card_end_at', async () => {
    const executeMutation = jest.fn().mockResolvedValue({
      insert_rental_requests_one: { id: 'request-pickup' },
    });
    const service = Object.create(RentalsService.prototype) as RentalsServiceHarness & {
      inspectionFlags: { cardWindowGuardEnabled: jest.Mock; isEnabled: jest.Mock; optInEnabled: jest.Mock };
      cardWindow: { forCountry: jest.Mock };
    };
    service.hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({
        user_type_id: 'client', active_persona: 'client', client: { id: 'client-1' },
      }),
    };
    service.hasuraSystemService = { executeMutation };
    service.fetchListing = jest.fn().mockResolvedValue({
      id: 'listing-1',
      units_available: 1,
      base_price_per_day: 10,
      base_price_per_hour: 1,
      business_location: { address: { country: 'CA' } },
    });
    service.assertListingBookable = jest.fn();
    service.validateRentalRequestWindowsPlan = jest.fn();
    service.emailBusinessNewRentalRequest = jest.fn();
    service.inspectionFlags = {
      cardWindowGuardEnabled: jest.fn().mockResolvedValue(true),
      isEnabled: jest.fn().mockResolvedValue(false),
      optInEnabled: jest.fn().mockResolvedValue(false),
    };
    service.cardWindow = {
      forCountry: jest.fn().mockResolvedValue({
        mode: 'charge_at_pickup',
        payment_rail: 'stripe',
        momo_available: false,
        inspection_enabled: true,
        latest_card_end_at: null,
        card_auth_window_days: 6,
        stripe_review_hours: 72,
        timezone: 'America/Toronto',
      }),
    };
    const result = await service.createRentalRequest({
      rentalLocationListingId: 'listing-1',
      requestedStartAt: '2026-11-17T08:00:00.000Z',
      requestedEndAt: '2026-11-20T01:00:00.000Z',
    });
    expect(result.requestId).toBe('request-pickup');
    expect(executeMutation).toHaveBeenCalled();
  });

  it('does not reject at create time while the guard flag is off', async () => {
    const executeMutation = jest.fn().mockResolvedValue({
      insert_rental_requests_one: { id: 'request-2' },
    });
    const service = Object.create(RentalsService.prototype) as RentalsServiceHarness & {
      inspectionFlags: { cardWindowGuardEnabled: jest.Mock; isEnabled: jest.Mock; optInEnabled: jest.Mock };
    };
    service.hasuraUserService = {
      getUser: jest.fn().mockResolvedValue({
        user_type_id: 'client', active_persona: 'client', client: { id: 'client-1' },
      }),
    };
    service.hasuraSystemService = { executeMutation };
    service.fetchListing = jest.fn().mockResolvedValue({
      id: 'listing-1',
      units_available: 1,
      base_price_per_day: 10,
      base_price_per_hour: 1,
    });
    service.assertListingBookable = jest.fn();
    service.validateRentalRequestWindowsPlan = jest.fn();
    service.emailBusinessNewRentalRequest = jest.fn();
    service.inspectionFlags = {
      cardWindowGuardEnabled: jest.fn().mockResolvedValue(false),
      isEnabled: jest.fn().mockResolvedValue(false),
      optInEnabled: jest.fn().mockResolvedValue(false),
    };
    const result = await service.createRentalRequest({
      rentalLocationListingId: 'listing-1',
      requestedStartAt: '2026-11-17T08:00:00.000Z',
      requestedEndAt: '2026-11-20T01:00:00.000Z',
    });
    expect(result.requestId).toBe('request-2');
    expect(service.inspectionFlags.cardWindowGuardEnabled).toHaveBeenCalled();
  });
});

function pilotCreateHarness(opts: {
  country: string;
  rail: 'stripe' | 'mobile_money';
  stripeOpen?: boolean;
  unitsAvailable?: number;
  deposit?: number;
}) {
  const executeMutation = jest.fn().mockResolvedValue({
    insert_rental_requests_one: { id: 'request-pilot' },
  });
  const service = Object.create(RentalsService.prototype) as RentalsServiceHarness & {
    inspectionFlags: {
      v1PilotEnabled: jest.Mock;
      stripeV1Enabled: jest.Mock;
      isEnabled: jest.Mock;
      optInEnabled: jest.Mock;
    };
    paymentRoutingService: { resolveRailForCountry: jest.Mock };
  };
  service.hasuraUserService = {
    getUser: jest.fn().mockResolvedValue({
      user_type_id: 'client',
      active_persona: 'client',
      client: { id: 'client-1' },
    }),
  };
  service.hasuraSystemService = { executeMutation };
  service.fetchListing = jest.fn().mockResolvedValue({
    id: 'listing-1',
    units_available: opts.unitsAvailable ?? 2,
    base_price_per_day: 40,
    base_price_per_hour: 10,
    security_deposit_amount: opts.deposit ?? 80,
    rental_item: { currency: opts.rail === 'stripe' ? 'CAD' : 'XAF' },
    business_location: { address: { country: opts.country } },
  });
  service.assertListingBookable = jest.fn();
  service.validateRentalRequestWindowsPlan = jest.fn();
  service.emailBusinessNewRentalRequest = jest.fn();
  service.inspectionFlags = {
    v1PilotEnabled: jest.fn().mockResolvedValue(true),
    stripeV1Enabled: jest.fn().mockResolvedValue(opts.stripeOpen === true),
    isEnabled: jest.fn().mockResolvedValue(false),
    optInEnabled: jest.fn().mockResolvedValue(false),
  };
  service.paymentRoutingService = {
    resolveRailForCountry: jest.fn().mockResolvedValue(opts.rail),
  };
  return { service, executeMutation };
}

describe('RentalsService.createRentalRequest v1 pilot gates', () => {
  const oneDay = {
    rentalLocationListingId: 'listing-1',
    requestedStartAt: '2026-12-21T10:00:00.000Z',
    requestedEndAt: '2026-12-22T10:00:00.000Z',
  };

  it('rejects a second unit while the listing country is in the pilot', async () => {
    const { service, executeMutation } = pilotCreateHarness({
      country: 'CM',
      rail: 'mobile_money',
    });
    await expect(
      service.createRentalRequest({ ...oneDay, unitsRequested: 2 })
    ).rejects.toMatchObject({
      status: 400,
      message: 'Pilot rentals allow one unit per booking',
    });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('rejects a gapped multi-window stay while the pilot is on', async () => {
    const { service, executeMutation } = pilotCreateHarness({
      country: 'CM',
      rail: 'mobile_money',
    });
    await expect(
      service.createRentalRequest({
        rentalLocationListingId: 'listing-1',
        windows: [
          {
            requestedStartAt: '2026-12-21T10:00:00.000Z',
            requestedEndAt: '2026-12-21T12:00:00.000Z',
            billing: 'hourly',
          },
          {
            requestedStartAt: '2026-12-21T15:00:00.000Z',
            requestedEndAt: '2026-12-21T18:00:00.000Z',
            billing: 'hourly',
          },
        ],
      })
    ).rejects.toMatchObject({
      status: 400,
      message: 'Pilot rentals allow one continuous period',
    });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('closes new Stripe requests while the pilot is on and Stripe v1 is off', async () => {
    const { service, executeMutation } = pilotCreateHarness({
      country: 'CA',
      rail: 'stripe',
      stripeOpen: false,
    });
    await expect(service.createRentalRequest(oneDay)).rejects.toMatchObject({
      status: 400,
      message: 'Card rentals are not open for new bookings yet',
    });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('still accepts a Mobile Money request and stores a zero deposit', async () => {
    const { service, executeMutation } = pilotCreateHarness({
      country: 'CM',
      rail: 'mobile_money',
      stripeOpen: false,
      deposit: 80,
    });
    const result = await service.createRentalRequest(oneDay);
    expect(result.requestId).toBe('request-pilot');
    expect(executeMutation.mock.calls[0][1].object.rental_pricing_snapshot).toEqual(
      expect.objectContaining({ securityDeposit: 0 })
    );
    expect(executeMutation.mock.calls[0][1].object.inspection_policy_version).toBeNull();
  });

  it('rejects a Stripe pilot rental longer than the six-day pickup hold', async () => {
    const { service, executeMutation } = pilotCreateHarness({
      country: 'CA',
      rail: 'stripe',
      stripeOpen: true,
    });
    await expect(
      service.createRentalRequest({
        rentalLocationListingId: 'listing-1',
        requestedStartAt: '2026-12-21T10:00:00.000Z',
        requestedEndAt: '2026-12-28T10:00:00.000Z',
      })
    ).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({
        code: 'RENTAL_STRIPE_BOOKING_WINDOW_EXCEEDED',
      }),
    });
    expect(executeMutation).not.toHaveBeenCalled();
  });
});
