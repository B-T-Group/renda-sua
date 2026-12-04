import { OrdersService } from './orders.service';

describe('OrdersService.normalizeFilters business_location_id', () => {
  const svc: any = Object.create(OrdersService.prototype);

  it('turns a location id string into a Hasura _eq filter', () => {
    expect(svc.normalizeFilters({ business_location_id: 'loc-1' })).toEqual({
      business_location_id: { _eq: 'loc-1' },
    });
  });

  it('keeps other filters alongside the location', () => {
    expect(
      svc.normalizeFilters({ business_location_id: 'loc-1', status: 'pending' })
    ).toEqual({
      business_location_id: { _eq: 'loc-1' },
      current_status: { _eq: 'pending' },
    });
  });

  it('leaves an explicit Hasura expression untouched', () => {
    expect(
      svc.normalizeFilters({ business_location_id: { _eq: 'loc-2' } })
    ).toEqual({ business_location_id: { _eq: 'loc-2' } });
  });
});
