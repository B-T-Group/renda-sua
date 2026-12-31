import {
  readBusinessSalesSelection,
  salesCacheKey,
  writeBusinessSalesSelection,
} from './businessOrderSales';

describe('businessOrderSales', () => {
  it('defaults Orders to All and By item to Today', () => {
    expect(readBusinessSalesSelection(new URLSearchParams())).toEqual({
      view: 'orders',
      period: 'all',
      status: 'all',
      bounded: false,
    });
    expect(
      readBusinessSalesSelection(new URLSearchParams('view=items'))
    ).toEqual({
      view: 'items',
      period: 'today',
      status: 'all',
      bounded: true,
    });
  });

  it('does not keep All on the By item view', () => {
    expect(
      readBusinessSalesSelection(new URLSearchParams('view=items&period=all'))
        .period
    ).toBe('today');
    const written = writeBusinessSalesSelection(new URLSearchParams(), {
      view: 'items',
      period: 'all',
    });
    expect(written.get('view')).toBe('items');
    expect(written.get('period')).toBe('today');
  });

  it('drops status when the period is All and keeps other params', () => {
    const written = writeBusinessSalesSelection(
      new URLSearchParams('location=loc-1&status=completed'),
      { view: 'orders', period: 'all', status: 'completed' }
    );
    expect(written.get('location')).toBe('loc-1');
    expect(written.get('period')).toBeNull();
    expect(written.get('status')).toBeNull();
  });

  it('scopes the cache by owner vs delegate and ignores delegate location', () => {
    expect(
      salesCacheKey({
        delegate: false,
        period: 'today',
        status: 'all',
        locationId: 'loc-1',
      })
    ).toBe('owner|today|all|loc-1');
    expect(
      salesCacheKey({
        delegate: true,
        period: 'today',
        status: 'all',
        locationId: 'loc-1',
      })
    ).toBe('delegate|today|all|');
  });
});
