import { splitBusinessNetByLocation } from './location-net-shares.util';

describe('splitBusinessNetByLocation', () => {
  it('keeps a single-location order on the stamped location', () => {
    expect(
      splitBusinessNetByLocation(
        [
          { merchant: 1000, locationId: 'loc-a' },
          { merchant: 500, locationId: 'loc-a' },
        ],
        1605,
        'loc-a',
        'XAF'
      )
    ).toEqual([{ locationId: 'loc-a', amount: 1605 }]);
  });

  it('splits a mixed-location net by each store merchant total', () => {
    expect(
      splitBusinessNetByLocation(
        [
          { merchant: 10000, locationId: 'shop' },
          { merchant: 10000, locationId: 'resto' },
        ],
        20000,
        'resto',
        'XAF'
      )
    ).toEqual([
      { locationId: 'shop', amount: 10000 },
      { locationId: 'resto', amount: 10000 },
    ]);
  });

  it('gives the last location the rounding remainder', () => {
    const shares = splitBusinessNetByLocation(
      [
        { merchant: 1, locationId: 'loc-a' },
        { merchant: 1, locationId: 'loc-b' },
        { merchant: 1, locationId: 'loc-c' },
      ],
      10,
      'loc-a',
      'CAD'
    );
    expect(shares.reduce((sum, row) => sum + row.amount, 0)).toBe(10);
  });
});
