import {
  getItemCommissionBps,
  getItemCommissionPercent,
  listingCommissionBpsFor,
} from './business-account-type';
import {
  buildNetPricing,
  clientUnitPrice,
  COMMISSION_FORMULA,
} from '../order-pricing/order-pricing.util';

describe('flat item & restaurant commissions across all fulfillment types', () => {
  it('uses flat markup formula', () => {
    expect(COMMISSION_FORMULA).toBe('flat');
  });

  it.each(['CM', 'GA', 'TG', 'BJ', 'CI', 'CG', 'CD', 'Cameroon'])(
    'Africa market %s: 7% for non-restaurant items, 5% for restaurants across all fulfillment types',
    (country) => {
      for (const fulfillment of ['delivery', 'shipping', 'pickup', 'eat_in'] as const) {
        expect(getItemCommissionPercent({ country, isRestaurant: false, fulfillment })).toBe(7);
        expect(getItemCommissionBps({ country, isRestaurant: false, fulfillment })).toBe(700);
        expect(getItemCommissionPercent({ country, isRestaurant: true, fulfillment })).toBe(5);
        expect(getItemCommissionBps({ country, isRestaurant: true, fulfillment })).toBe(500);
      }
    }
  );

  it.each(['CA', 'Canada', 'US', null])(
    'Canada / default %s: 12% for non-restaurant items, 5% for restaurants across all fulfillment types',
    (country) => {
      for (const fulfillment of ['delivery', 'shipping', 'pickup', 'eat_in'] as const) {
        expect(getItemCommissionPercent({ country, isRestaurant: false, fulfillment })).toBe(12);
        expect(getItemCommissionBps({ country, isRestaurant: false, fulfillment })).toBe(1200);
        expect(getItemCommissionPercent({ country, isRestaurant: true, fulfillment })).toBe(5);
        expect(getItemCommissionBps({ country, isRestaurant: true, fulfillment })).toBe(500);
      }
    }
  );

  it('computes flat buyer prices cleanly for XAF and CAD', () => {
    // 2500 XAF restaurant meal at 5% flat = 2500 + 125 = 2625 XAF
    expect(clientUnitPrice(2500, 500, 'XAF')).toBe(2625);
    // 1000 XAF item in CM at 7% flat = 1000 + 70 = 1070 XAF
    expect(clientUnitPrice(1000, 700, 'XAF')).toBe(1070);
    // 10.00 CAD item at 12% flat = 10.00 + 1.20 = 11.20 CAD
    expect(clientUnitPrice(10, 1200, 'CAD')).toBe(11.2);
    // 10.00 CAD restaurant meal at 5% flat = 10.00 + 0.50 = 10.50 CAD
    expect(clientUnitPrice(10, 500, 'CAD')).toBe(10.5);
  });

  it('preflight and order creation agree for every fulfillment type', () => {
    for (const bps of [500, 700, 1200]) {
      for (const fulfillment of ['delivery', 'pickup', 'eat_in', 'shipping'] as const) {
        const preflightBps = listingCommissionBpsFor(bps, fulfillment);
        const preflightUnit = clientUnitPrice(2000, preflightBps, 'XAF');
        const orderPricing = buildNetPricing({
          lines: [{ merchantUnitPrice: 2000, quantity: 2 }],
          commissionRateBps: bps,
          promoApplied: false,
          currency: 'XAF',
        });
        expect(orderPricing.lines[0].clientUnitPrice).toBe(preflightUnit);
        expect(orderPricing.merchantItemsSubtotal).toBe(4000);
        expect(orderPricing.commissionAmount).toBe(Math.round((2000 * bps) / 10000) * 2);
      }
    }
  });
});
