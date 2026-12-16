import {
  buildNetPricing,
  clientUnitPrice,
  COMMISSION_FORMULA,
  merchantNetFromLegacyPrice,
} from './order-pricing.util';
import { itemSubtotalAfterDiscounts } from '../orders/fee-percent.util';

/**
 * Samuel 2026-12-12: gross-up. After the price migration (old -> net = old x (1 - r)) the
 * buyer price must come back to exactly the old price, not even 1 minor unit off.
 */
describe('net price migration round trip (gross-up)', () => {
  const cases: Array<{ currency: string; bps: number[]; minor: number; max: number }> = [
    { currency: 'XAF', bps: [700, 1200, 1500], minor: 1, max: 60000 },
    { currency: 'CAD', bps: [1200, 1500, 2000], minor: 0.01, max: 300 },
  ];

  it('uses the gross-up formula', () => {
    expect(COMMISSION_FORMULA).toBe('gross_up');
  });

  for (const { currency, bps: rates, minor, max } of cases) {
    for (const bps of rates) {
      it(`${currency} at ${bps / 100}%: every old price round-trips exactly`, () => {
        let drifted = 0;
        let mismatches = 0;
        const steps = Math.round(max / minor);
        for (let i = 1; i <= steps; i += 1) {
          const old = Number((i * minor).toFixed(currency === 'XAF' ? 0 : 2));
          const net = merchantNetFromLegacyPrice(old, bps, currency);
          const anchored = clientUnitPrice(net, bps, currency, {
            legacy_client_price: old,
            legacy_commission_bps: bps,
          });
          if (anchored !== old) mismatches += 1;
          const plain = clientUnitPrice(net, bps, currency);
          const diffMinor = Math.round(Math.abs(plain - old) / minor);
          expect(diffMinor).toBeLessThanOrEqual(1);
          if (diffMinor) drifted += 1;
        }
        expect(mismatches).toBe(0);
        // The formula alone drifts on some prices; that is why the anchor exists.
        expect(drifted).toBeGreaterThan(0);
      });
    }
  }

  it('a basket total is unchanged to the minor unit; the fee base is the merchant price', () => {
    const olds = [1999, 2501, 750]; // XAF
    const bps = 1200;
    const pricing = buildNetPricing({
      lines: olds.map((old, i) => ({
        merchantUnitPrice: merchantNetFromLegacyPrice(old, bps, 'XAF'),
        quantity: i + 1,
        anchor: { legacy_client_price: old, legacy_commission_bps: bps },
      })),
      commissionRateBps: bps,
      promoApplied: false,
      currency: 'XAF',
    });
    expect(pricing.clientItemsSubtotal).toBe(1999 + 2501 * 2 + 750 * 3);
    expect(pricing.clientItemsSubtotal).toBe(
      pricing.merchantItemsSubtotal + pricing.commissionAmount
    );
    // 30% cancellation / failed-delivery fee base = merchant price (D4).
    expect(
      itemSubtotalAfterDiscounts({
        subtotal: pricing.clientItemsSubtotal,
        pricing_version: 2,
        merchant_items_subtotal: pricing.merchantItemsSubtotal,
      } as never)
    ).toBe(pricing.merchantItemsSubtotal);
  });

  it('the anchor is dropped when the rate changes, under a launch promo, or for CAD cents', () => {
    const anchor = { legacy_client_price: 10.01, legacy_commission_bps: 1200 };
    const net = merchantNetFromLegacyPrice(10.01, 1200, 'CAD');
    expect(clientUnitPrice(net, 1200, 'CAD', anchor)).toBe(10.01);
    expect(clientUnitPrice(net, 1500, 'CAD', anchor)).toBe(clientUnitPrice(net, 1500, 'CAD'));
    const promo = buildNetPricing({
      lines: [{ merchantUnitPrice: net, quantity: 1, anchor }],
      commissionRateBps: 1200,
      promoApplied: true,
      currency: 'CAD',
    });
    expect(promo.clientItemsSubtotal).toBe(net);
  });
});
