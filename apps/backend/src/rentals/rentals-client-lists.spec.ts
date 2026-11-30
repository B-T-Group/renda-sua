import { RentalsService } from './rentals.service';
import {
  GET_CLIENT_RENTAL_BOOKINGS,
  GET_CLIENT_RENTAL_REQUESTS,
} from './rentals-queries';

function harness() {
  const service = Object.create(RentalsService.prototype) as RentalsService & {
    requireClientId: jest.Mock;
    hasuraSystemService: { executeQuery: jest.Mock };
    hasuraUserService: { executeQuery: jest.Mock };
    listingTimeZone: jest.Mock;
  };
  service.requireClientId = jest.fn().mockResolvedValue('client-1');
  service.hasuraSystemService = { executeQuery: jest.fn() };
  service.hasuraUserService = { executeQuery: jest.fn() };
  service.listingTimeZone = jest.fn().mockReturnValue('Africa/Douala');
  return service;
}

describe('client rental lists (NODE-NESTJS-4R / 4Q)', () => {
  it('loads requests with admin GraphQL scoped to the session client', async () => {
    const service = harness();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_requests: [
        {
          id: 'req-1',
          rental_location_listing: { business_location: { address: { country: 'CM' } } },
        },
      ],
    });

    const result = await service.getClientRentalRequests();

    expect(service.hasuraUserService.executeQuery).not.toHaveBeenCalled();
    expect(service.hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      GET_CLIENT_RENTAL_REQUESTS,
      { clientId: 'client-1' }
    );
    expect(result).toEqual([
      expect.objectContaining({ id: 'req-1', listing_timezone: 'Africa/Douala' }),
    ]);
  });

  it('loads bookings with admin GraphQL scoped to the session client', async () => {
    const service = harness();
    service.hasuraSystemService.executeQuery.mockResolvedValue({
      rental_bookings: [{ id: 'bk-1' }],
    });

    const result = await service.getClientRentalBookings();

    expect(service.hasuraUserService.executeQuery).not.toHaveBeenCalled();
    expect(service.hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      GET_CLIENT_RENTAL_BOOKINGS,
      { clientId: 'client-1' }
    );
    expect(result).toEqual([{ id: 'bk-1' }]);
  });

  it('filters client rental GraphQL by client_id', () => {
    expect(GET_CLIENT_RENTAL_REQUESTS).toContain('$clientId: uuid!');
    expect(GET_CLIENT_RENTAL_REQUESTS).toContain(
      'where: { client_id: { _eq: $clientId } }'
    );
    expect(GET_CLIENT_RENTAL_BOOKINGS).toContain('$clientId: uuid!');
    expect(GET_CLIENT_RENTAL_BOOKINGS).toContain(
      'where: { client_id: { _eq: $clientId } }'
    );
  });
});
