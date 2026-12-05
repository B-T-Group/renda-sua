import {
  emptyLocationAggregate,
  locationChips,
  ordersLocationFromSearch,
  ordersPathForLocation,
  previewStorePathForLocation,
  withLocationFilter,
} from './businessLocationStats';
import enLocale from '../../public/locales/en.json';
import frLocale from '../../public/locales/fr.json';

const busy = {
  ...emptyLocationAggregate('loc-1'),
  openOrderCount: 3,
  lowStockCount: 1,
  pendingRentalRequestCount: 2,
  rentalHandoversToday: 1,
};

describe('locationChips', () => {
  it('returns nothing without stats or when everything is zero', () => {
    expect(locationChips(null, 'sell_items')).toEqual([]);
    expect(locationChips(emptyLocationAggregate('a'), 'both')).toEqual([]);
  });

  it('shows only selling chips for a sell-only business', () => {
    expect(locationChips(busy, 'sell_items').map((c) => c.kind)).toEqual([
      'openOrders',
      'lowStock',
    ]);
  });

  it('shows only rental chips for a rent-only business', () => {
    expect(locationChips(busy, 'rent_items').map((c) => c.kind)).toEqual([
      'pendingRequests',
      'handovers',
    ]);
  });

  it('shows both sets when the business does both', () => {
    expect(locationChips(busy, 'both')).toHaveLength(4);
  });
});

describe('orders location scope', () => {
  it('reads and trims the location query param', () => {
    expect(ordersLocationFromSearch('?location=abc')).toBe('abc');
    expect(ordersLocationFromSearch('location=%20abc%20')).toBe('abc');
    expect(ordersLocationFromSearch('')).toBeNull();
    expect(ordersLocationFromSearch('?location=')).toBeNull();
  });

  it('adds the location to filters only when one is selected', () => {
    expect(withLocationFilter({ status: 'pending' }, 'abc')).toEqual({
      status: 'pending',
      business_location_id: 'abc',
    });
    const filters = { status: 'pending' };
    expect(withLocationFilter(filters, null)).toBe(filters);
    expect(withLocationFilter(filters, '   ')).toBe(filters);
    expect(withLocationFilter(filters, ' loc-1 ')).toEqual({
      status: 'pending',
      business_location_id: 'loc-1',
    });
  });

  it('builds the orders and preview store paths', () => {
    expect(ordersPathForLocation('abc')).toBe('/orders?location=abc');
    expect(previewStorePathForLocation('abc')).toBe('/store/abc?preview=1');
  });
});

describe('locations copy', () => {
  const nb = '\u00a0';
  const fr = (frLocale as any).business.locations;
  const en = (enLocale as any).business.locations;

  it('uses Points de vente in French and does not collide with rentals', () => {
    expect(fr.title).toBe('Points de vente');
    expect(fr.navLabel).toBe('Points de vente');
    expect(en.navLabel).toBe('Locations');
  });

  it('defines matching EN and FR overview keys', () => {
    expect(Object.keys(fr.overview).sort()).toEqual(
      Object.keys(en.overview).sort()
    );
    expect(Object.keys(fr.overview.chip).sort()).toEqual(
      Object.keys(en.overview.chip).sort()
    );
  });

  it('keeps French typography rules', () => {
    const all = JSON.stringify(fr.overview);
    expect(all).not.toMatch(/[A-Za-zé] [:?!]/);
    expect(all).not.toContain("'");
    expect(fr.overview.views7d).toContain(`7${nb}jours`);
  });
});
