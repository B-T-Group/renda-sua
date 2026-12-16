import {
  legacyBusinessItemsFromRate,
  withBusinessItemsAmount,
} from './business-items-amount.util';

const deps = (payouts: Array<{ order_id: string; amount: number | string }> = [], pct = 12) => {
  const fetchBusinessPayouts = jest.fn(async () => payouts);
  const itemCommissionPercent = jest.fn(async () => pct);
  return { fetchBusinessPayouts, itemCommissionPercent };
};

describe('withBusinessItemsAmount', () => {
  it('uses the real payout for a legacy order (order 50935049: 39.20 CAD -> 34.50 CAD)', async () => {
    const d = deps([{ order_id: 'o1', amount: '34.50' }]);
    const [out] = await withBusinessItemsAmount(
      [{ id: 'o1', pricing_version: 1, subtotal: 39.2, currency: 'CAD', business_location_id: 'l1' }],
      d
    );
    expect(out.business_items_amount).toBe(34.5);
    expect(d.itemCommissionPercent).not.toHaveBeenCalled();
  });

  it('keeps the launch-promo 0% payout as paid', async () => {
    const [out] = await withBusinessItemsAmount(
      [{ id: 'o1', pricing_version: 1, subtotal: 12500, currency: 'XAF' }],
      deps([{ order_id: 'o1', amount: 12500 }])
    );
    expect(out.business_items_amount).toBe(12500);
  });

  it('estimates with the payout split when the order has not been paid out yet', async () => {
    const d = deps([], 12);
    const [out] = await withBusinessItemsAmount(
      [{ id: 'o2', pricing_version: 1, subtotal: '39.20', currency: 'CAD', business_location_id: 'l1' }],
      d
    );
    expect(out.business_items_amount).toBe(34.5);
  });

  it('asks the rate once per location and rounds XAF to whole francs', async () => {
    const d = deps([], 7);
    const out = await withBusinessItemsAmount(
      [
        { id: 'a', pricing_version: 1, subtotal: 12500, currency: 'XAF', business_location_id: 'l1' },
        { id: 'b', pricing_version: 1, subtotal: 6500, currency: 'XAF', business_location_id: 'l1' },
      ],
      d
    );
    expect(d.itemCommissionPercent).toHaveBeenCalledTimes(1);
    expect(out.map((o) => o.business_items_amount)).toEqual([11625, 6045]);
  });

  it('leaves net-priced orders alone and skips the payout query when none are legacy', async () => {
    const d = deps();
    const orders = [{ id: 'n', pricing_version: 2, subtotal: 44, currency: 'CAD' }];
    const out = await withBusinessItemsAmount(orders, d);
    expect(out).toBe(orders);
    expect(d.fetchBusinessPayouts).not.toHaveBeenCalled();
  });

  it('never reads or returns the service fee', async () => {
    const [out] = await withBusinessItemsAmount(
      [{ id: 'o1', pricing_version: 1, subtotal: 39.2, currency: 'CAD', ...{ service_fee: 0.99 } }],
      deps([{ order_id: 'o1', amount: 34.5 }])
    );
    expect(out.business_items_amount).toBe(34.5);
  });
});

describe('legacyBusinessItemsFromRate', () => {
  it('matches the payout split half-up', () => {
    expect(legacyBusinessItemsFromRate(39.2, 12, 'CAD')).toBe(34.5);
    expect(legacyBusinessItemsFromRate(34, 12, 'CAD')).toBe(29.92);
    expect(legacyBusinessItemsFromRate(0, 12, 'CAD')).toBe(0);
  });
});
