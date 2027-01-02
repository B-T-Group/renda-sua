import { describe, expect, it } from 'vitest';
import {
  buildQuickOfferSuggestions,
  computeDiscountPercent,
  formatHoldCountdown,
  formatNegotiationPrice,
  isNegotiatedPriceActive,
  parseAndValidateOfferAmount,
} from './priceNegotiation';

describe('priceNegotiation utils', () => {
  it('builds rounded quick suggestions for zero-decimal and 2-decimal currencies', () => {
    const xaf = buildQuickOfferSuggestions(30000, 'XAF');
    expect(xaf).toEqual([
      { percentOff: 10, label: '-10%', amount: 27000 },
      { percentOff: 20, label: '-20%', amount: 24000 },
      { percentOff: 25, label: '-25%', amount: 22500 },
    ]);

    const cad = buildQuickOfferSuggestions(49.99, 'CAD', [10, 20]);
    expect(cad[0].amount).toBe(44.99);
    expect(cad[1].amount).toBe(39.99);
  });

  it('rejects empty, non-positive, and above-listed offer amounts', () => {
    expect(parseAndValidateOfferAmount('', 30000, 'XAF')).toEqual({
      valid: false,
      reason: 'empty',
    });
    expect(parseAndValidateOfferAmount('0', 30000, 'XAF')).toEqual({
      valid: false,
      reason: 'non_positive',
    });
    expect(parseAndValidateOfferAmount('32,000', 30000, 'XAF')).toEqual({
      valid: false,
      reason: 'exceeds_listed',
    });
    expect(parseAndValidateOfferAmount('22 500', 30000, 'XAF')).toEqual({
      valid: true,
      amount: 22500,
    });
  });

  it('computes discount percent and formats 24h countdown accurately', () => {
    expect(computeDiscountPercent(22500, 30000)).toBe(25);
    expect(computeDiscountPercent(30000, 30000)).toBeNull();

    const now = Date.parse('2027-01-02T10:00:00.000Z');
    const exp = '2027-01-03T09:59:42.000Z';
    expect(formatHoldCountdown(exp, now)).toBe('23:59:42');
    expect(formatHoldCountdown('2027-01-02T09:00:00.000Z', now)).toBeNull();
    expect(isNegotiatedPriceActive({ status: 'active', expiresAt: exp }, now)).toBe(true);
    expect(isNegotiatedPriceActive({ status: 'consumed', expiresAt: exp }, now)).toBe(false);
  });

  it('formats zero-decimal and decimal prices cleanly', () => {
    expect(formatNegotiationPrice(24000, 'XAF', 'en')).toBe('24,000 XAF');
    expect(formatNegotiationPrice(24.5, 'CAD', 'en')).toBe('24.50 CAD');
  });
});
