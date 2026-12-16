import { attachClientPrices } from '../inventory-items/client-price.interceptor';
import { buildNetPricing, clientUnitPrice, merchantNetFromLegacyPrice } from './order-pricing.util';

/**
 * Decision 2026-12-12: deals behave exactly as before net pricing for buyers. The deal is
 * applied to the buyer price (client_price) as today; merchant net and commission come from
 * the discounted buyer price. Buyer discount and total drift by 0 minor units.
 */
const pct = (base: number, value: number) => Math.max(0, base - (base * value) / 100);
const fixed = (base: number, value: number) => Math.max(0, base - value);
/** What checkout charged before net pricing: unrounded sum, rounded once. */
const todayTotal = (lines: Array<{ unit: number; qty: number }>, factor: number) =>
  Math.round(lines.reduce((s, l) => s + l.unit * l.qty, 0) * factor) / factor;

function price(lines: Array<{ old: number; qty: number; deal: (b: number) => number }>, bps: number, currency: string) {
  return buildNetPricing({
    lines: lines.map((l) => {
      const net = merchantNetFromLegacyPrice(l.old, bps, currency);
      const anchor = { legacy_client_price: l.old, legacy_commission_bps: bps };
      return {
        merchantUnitPrice: net,
        quantity: l.qty,
        anchor,
        buyerUnitPrice: l.deal(clientUnitPrice(net, bps, currency, anchor)),
      };
    }),
    commissionRateBps: bps,
    promoApplied: false,
    currency,
  });
}

describe('deals on net-priced orders', () => {
  it('percentage deal: same buyer total as today, net + commission add up', () => {
    const p = price([{ old: 9.99, qty: 3, deal: (b) => pct(b, 10) }], 1200, 'CAD');
    expect(p.clientItemsSubtotal).toBe(todayTotal([{ unit: pct(9.99, 10), qty: 3 }], 100)); // 26.97
    expect(p.clientItemsSubtotal).toBe(26.97);
    expect(Math.round((p.merchantItemsSubtotal + p.commissionAmount) * 100)).toBe(2697);
    expect(p.merchantItemsSubtotal).toBe(23.73); // 26.97 x 0.88
  });

  it('fixed deal in XAF: buyer gets exactly the same discount as today', () => {
    const p = price([{ old: 2500, qty: 2, deal: (b) => fixed(b, 300) }], 700, 'XAF');
    expect(p.clientItemsSubtotal).toBe(4400);
    expect(p.merchantItemsSubtotal).toBe(4092); // 4400 x 0.93
    expect(p.commissionAmount).toBe(308);
  });

  it('per-line rounding never moves the buyer total; the cent is Rendasua\'s', () => {
    const lines = [
      { old: 0.15, qty: 1, deal: (b: number) => pct(b, 10) },
      { old: 0.15, qty: 1, deal: (b: number) => pct(b, 10) },
    ];
    const p = price(lines, 1200, 'CAD');
    expect(p.clientItemsSubtotal).toBe(0.27); // today: 0.135 + 0.135 = 0.27
    expect(Math.round((p.merchantItemsSubtotal + p.commissionAmount) * 100)).toBe(27);
  });

  it('a deal line mixed with a regular line', () => {
    const p = price(
      [
        { old: 19.99, qty: 1, deal: (b) => b },
        { old: 12.5, qty: 2, deal: (b) => pct(b, 15) },
      ],
      1500,
      'CAD'
    );
    expect(p.clientItemsSubtotal).toBe(todayTotal([{ unit: 19.99, qty: 1 }, { unit: pct(12.5, 15), qty: 2 }], 100));
  });

  it('inventory API: client_discounted_price is the deal applied to the buyer price', () => {
    const net = merchantNetFromLegacyPrice(25, 1200, 'CAD');
    const row: Record<string, unknown> = {
      selling_price: net,
      commission_bps: 1200,
      legacy_client_price: 25,
      legacy_commission_bps: 1200,
      original_price: net,
      discounted_price: net - 5,
      deal_discount_type: 'fixed',
      deal_discount_value: 5,
      item: { currency: 'CAD' },
    };
    attachClientPrices(row);
    expect(row.client_price).toBe(25);
    expect(row.client_discounted_price).toBe(20);
    const pctRow: Record<string, unknown> = { ...row, deal_discount_type: 'percentage', deal_discount_value: 10 };
    attachClientPrices(pctRow);
    expect(pctRow.client_discounted_price).toBe(22.5);
  });
});
