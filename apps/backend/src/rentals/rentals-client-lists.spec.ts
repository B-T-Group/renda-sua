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

  it('scopes list queries to the authorized client id', () => {
    expect(Q.GET_CLIENT_RENTAL_BOOKINGS).toContain(
      'where: { client_id: { _eq: $clientId } }'
    );
    expect(Q.GET_CLIENT_RENTAL_REQUESTS).toContain(
      'where: { client_id: { _eq: $clientId } }'
    );
  });
});
