jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import { HttpStatus } from '@nestjs/common';
import { RentalsService } from './rentals.service';
import * as Q from './rentals-queries';

function harness() {
  const service = Object.create(RentalsService.prototype) as RentalsService & {
    requireClientId: jest.Mock;
    hasuraSystemService: { executeQuery: jest.Mock };
    hasuraUserService: { getUser: jest.Mock; executeQuery: jest.Mock };
    listingTimeZone: jest.Mock;
    attachAcceptStartPreview: jest.Mock;
    attachStartOpens: jest.Mock;
    attachMerchantEarnings: jest.Mock;
  };
  service.requireClientId = jest.fn().mockResolvedValue('client-1');
  service.hasuraSystemService = { executeQuery: jest.fn() };
  service.hasuraUserService = {
    getUser: jest.fn(),
    executeQuery: jest.fn().mockRejectedValue(
      new Error("field 'rental_bookings' not found in type: 'query_root'")
    ),
  };
  service.listingTimeZone = jest.fn().mockReturnValue('Africa/Douala');
  service.attachAcceptStartPreview = jest.fn().mockResolvedValue(undefined);
  service.attachStartOpens = jest.fn();
  service.attachMerchantEarnings = jest.fn().mockResolvedValue(undefined);
  return service;
}

const clientUser = {
  active_persona: 'client',
  client: { id: 'client-1' },
  business: { id: 'biz-1' },
};

describe('client rental lists (stale JWT Hasura role)', () => {
  it('loads bookings by client_id via system Hasura, not the user JWT', async () => {
    const service = harness();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings: [{ id: 'b1' }],
    });

    const rows = await service.getClientRentalBookings();

    expect(rows).toEqual([{ id: 'b1' }]);
    expect(service.hasuraUserService.executeQuery).not.toHaveBeenCalled();
    expect(service.hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      Q.GET_CLIENT_RENTAL_BOOKINGS,
      { clientId: 'client-1' }
    );
  });

  it('loads requests by client_id via system Hasura, not the user JWT', async () => {
    const service = harness();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_requests: [
        { id: 'r1', rental_location_listing: { id: 'listing-1' } },
      ],
    });

    const rows = await service.getClientRentalRequests();

    expect(rows[0].id).toBe('r1');
    expect(rows[0].listing_timezone).toBe('Africa/Douala');
    expect(service.hasuraUserService.executeQuery).not.toHaveBeenCalled();
    expect(service.hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      Q.GET_CLIENT_RENTAL_REQUESTS,
      { clientId: 'client-1' }
    );
  });

  it('returns a client-owned booking without user-scoped GraphQL', async () => {
    const service = harness();
    service.hasuraUserService.getUser.mockResolvedValue(clientUser);
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings_by_pk: {
        id: 'b1',
        client_id: 'client-1',
        business_id: 'biz-other',
      },
    });

    const booking = await service.getBookingDetailForViewer('b1');

    expect(booking.id).toBe('b1');
    expect(service.hasuraUserService.executeQuery).not.toHaveBeenCalled();
    expect(service.attachAcceptStartPreview).toHaveBeenCalled();
  });

  it('hides a booking the session cannot view', async () => {
    const service = harness();
    service.hasuraUserService.getUser.mockResolvedValue({
      active_persona: 'agent',
      client: { id: 'client-1' },
      agent: { id: 'agent-1' },
    });
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings_by_pk: {
        id: 'b1',
        client_id: 'client-1',
        business_id: 'biz-1',
      },
    });

    await expect(service.getBookingDetailForViewer('b1')).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
    expect(service.hasuraUserService.executeQuery).not.toHaveBeenCalled();
  });

  it('hides another client booking and a missing booking', async () => {
    const service = harness();
    service.hasuraUserService.getUser.mockResolvedValue({
      active_persona: 'client',
      client: { id: 'client-2' },
    });
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings_by_pk: {
        id: 'b1',
        client_id: 'client-1',
        business_id: 'biz-1',
      },
    });

    await expect(service.getBookingDetailForViewer('b1')).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
    expect(service.attachAcceptStartPreview).not.toHaveBeenCalled();

    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings_by_pk: null,
    });
    await expect(service.getBookingDetailForViewer('missing')).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
    expect(service.attachMerchantEarnings).not.toHaveBeenCalled();
  });

  it('lets the owning business open the booking without the renter preview', async () => {
    const service = harness();
    const user = {
      active_persona: 'business',
      business: { id: 'biz-1' },
      client: { id: 'client-other' },
    };
    service.hasuraUserService.getUser.mockResolvedValue(user);
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings_by_pk: {
        id: 'b1',
        client_id: 'client-1',
        business_id: 'biz-1',
      },
    });

    const booking = await service.getBookingDetailForViewer('b1');

    expect(booking.id).toBe('b1');
    expect(service.attachAcceptStartPreview).not.toHaveBeenCalled();
    expect(service.attachMerchantEarnings).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'b1' }),
      user
    );
  });

  it('hides a booking from a different business', async () => {
    const service = harness();
    service.hasuraUserService.getUser.mockResolvedValue({
      active_persona: 'business',
      business: { id: 'biz-2' },
    });
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings_by_pk: {
        id: 'b1',
        client_id: 'client-1',
        business_id: 'biz-1',
      },
    });

    await expect(service.getBookingDetailForViewer('b1')).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
    expect(service.attachAcceptStartPreview).not.toHaveBeenCalled();
  });

  it('does not query bookings when the caller is not an active client', async () => {
    const service = harness();
    service.requireClientId.mockRejectedValue(new Error('Client profile required'));

    await expect(service.getClientRentalBookings()).rejects.toThrow(
      'Client profile required'
    );
    await expect(service.getClientRentalRequests()).rejects.toThrow(
      'Client profile required'
    );
    expect(service.hasuraSystemService.executeQuery).not.toHaveBeenCalled();
  });

  it('returns an empty list when Hasura omits the rows', async () => {
    const service = harness();
    service.requireClientId.mockResolvedValue('client-9');
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings: null,
    });

    await expect(service.getClientRentalBookings()).resolves.toEqual([]);
    expect(service.hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      Q.GET_CLIENT_RENTAL_BOOKINGS,
      { clientId: 'client-9' }
    );

    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_requests: null,
    });
    await expect(service.getClientRentalRequests()).resolves.toEqual([]);
  });

  it('scopes list queries to the authorized client id', () => {
    expect(Q.GET_CLIENT_RENTAL_BOOKINGS).toContain(
      'where: { client_id: { _eq: $clientId } }'
    );
    expect(Q.GET_CLIENT_RENTAL_REQUESTS).toContain(
      'where: { client_id: { _eq: $clientId } }'
    );
  });
});
