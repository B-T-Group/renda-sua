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

  it('trims a padded location id so it still matches that location', () => {
    expect(svc.normalizeFilters({ business_location_id: ' loc-1 ' })).toEqual({
      business_location_id: { _eq: 'loc-1' },
    });
  });

  it('drops a blank location id so the list stays all locations', () => {
    expect(
      svc.normalizeFilters({ business_location_id: '   ', status: 'pending' })
    ).toEqual({ current_status: { _eq: 'pending' } });
    expect(svc.normalizeFilters({ business_location_id: '' })).toEqual({});
    const searched = svc.normalizeFilters({
      search: 'ada',
      business_location_id: '  ',
    });
    expect(JSON.stringify(searched)).not.toContain('business_location_id');
    expect(searched._or).toEqual(
      expect.arrayContaining([{ order_number: { _ilike: '%ada%' } }])
    );
  });
});
