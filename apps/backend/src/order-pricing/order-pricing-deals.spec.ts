import { attachClientPrices } from '../inventory-items/client-price.interceptor';
import { buildNetPricing, clientUnitPrice } from './order-pricing.util';

const pct = (base: number, value: number) => Math.max(0, base - (base * value) / 100);
const fixed = (base: number, value: number) => Math.max(0, base - value);

describe('deals on net-priced orders (flat markup)', () => {
  it('percentage deal: net + commission add up to discounted buyer total', () => {
    const baseBuyer = clientUnitPrice(10, 1200, 'CAD'); // 11.20
    const p = buildNetPricing({
      lines: [{ merchantUnitPrice: 10, quantity: 3, buyerUnitPrice: pct(baseBuyer, 10) }],
      commissionRateBps: 1200,
      promoApplied: false,
      currency: 'CAD',
    });
    // 11.20 * 0.9 = 10.08 * 3 = 30.24
    expect(p.clientItemsSubtotal).toBe(30.24);
    expect(Math.round((p.merchantItemsSubtotal + p.commissionAmount) * 100)).toBe(3024);
    expect(p.merchantItemsSubtotal).toBe(27); // 30.24 / 1.12 = 27.00
    expect(p.commissionAmount).toBe(3.24);
  });

  it('fixed deal in XAF: net + commission add up to discounted buyer total', () => {
    const baseBuyer = clientUnitPrice(2000, 700, 'XAF'); // 2140
    const p = buildNetPricing({
      lines: [{ merchantUnitPrice: 2000, quantity: 2, buyerUnitPrice: fixed(baseBuyer, 300) }],
      commissionRateBps: 700,
      promoApplied: false,
      currency: 'XAF',
    });
    // (2140 - 300) * 2 = 3680
    expect(p.clientItemsSubtotal).toBe(3680);
    expect(p.merchantItemsSubtotal + p.commissionAmount).toBe(3680);
  });

  it('a deal line mixed with a regular line', () => {
    const baseBuyer = clientUnitPrice(10, 1200, 'CAD'); // 11.20
    const p = buildNetPricing({
      lines: [
        { merchantUnitPrice: 20, quantity: 1 }, // 22.40
        { merchantUnitPrice: 10, quantity: 2, buyerUnitPrice: pct(baseBuyer, 10) }, // 20.16
      ],
      commissionRateBps: 1200,
      promoApplied: false,
      currency: 'CAD',
    });
    expect(p.clientItemsSubtotal).toBe(42.56);
    expect(Math.round((p.merchantItemsSubtotal + p.commissionAmount) * 100)).toBe(4256);
  });

  it('inventory API: client_discounted_price is the deal applied to the flat buyer price', () => {
    const row: Record<string, unknown> = {
      selling_price: 25,
      commission_bps: 1200,
      original_price: 25,
      discounted_price: 20,
      deal_discount_type: 'fixed',
      deal_discount_value: 5,
      item: { currency: 'CAD' },
    };
    attachClientPrices(row);
    // 25 * 1.12 = 28.00; fixed -5 = 23.00
    expect(row.client_price).toBe(28);
    expect(row.client_discounted_price).toBe(23);
    const pctRow: Record<string, unknown> = { ...row, deal_discount_type: 'percentage', deal_discount_value: 10 };
    attachClientPrices(pctRow);
    // 28 * 0.9 = 25.20
    expect(pctRow.client_discounted_price).toBe(25.2);
  });
});
