import { approvedForInterest, resolveCatalogHealth } from './catalogHealth';

const agg = (o: Record<string, number>) => o as never;

describe('catalog health for each focus', () => {
  const a = agg({ approvedItemCount: 4, approvedRentalCount: 7, itemCount: 5, rentalItemCount: 8 });

  it('counts items for sell, rentals for rent, and both together for both', () => {
    expect(approvedForInterest(a, 'sell_items')).toBe(4);
    expect(approvedForInterest(a, 'rent_items')).toBe(7);
    expect(approvedForInterest(a, 'both')).toBe(11);
  });

  it('does not ask a Both business for a first item when it has rentals only', () => {
    const rentalsOnly = agg({ approvedItemCount: 0, approvedRentalCount: 3 });
    expect(resolveCatalogHealth(rentalsOnly, 'both').primary).toBe('add_product');
    expect(resolveCatalogHealth(rentalsOnly, 'sell_items').primary).toBe('first_item');
  });

  it('falls back to totals on older aggregates payloads', () => {
    expect(approvedForInterest(agg({ itemCount: 2, rentalItemCount: 3 }), 'both')).toBe(5);
  });
});
