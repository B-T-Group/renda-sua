import { extendDays, paymentMatchesBoost, unspentBudgetRefund } from './boost-payment.util';

describe('boost payment util', () => {
  it('refunds only the unspent share of the ad budget (fee kept), rounded down', () => {
    expect(unspentBudgetRefund({ adBudget: 10000, currency: 'XAF', metaBudgetCad: 23, metaSpentCad: 11.5 })).toBe(5000);
    expect(unspentBudgetRefund({ adBudget: 10000, currency: 'XAF', metaBudgetCad: 23, metaSpentCad: 7 })).toBe(6956);
    expect(unspentBudgetRefund({ adBudget: 23, currency: 'CAD', metaBudgetCad: 23, metaSpentCad: 0.01 })).toBe(22.99);
  });

  it('never refunds more than the budget or less than zero', () => {
    expect(unspentBudgetRefund({ adBudget: 10000, currency: 'XAF', metaBudgetCad: 23, metaSpentCad: -5 })).toBe(10000);
    expect(unspentBudgetRefund({ adBudget: 10000, currency: 'XAF', metaBudgetCad: 23, metaSpentCad: 30 })).toBe(0);
    expect(unspentBudgetRefund({ adBudget: 10000, currency: 'XAF', metaBudgetCad: 0, metaSpentCad: 0 })).toBe(0);
  });

  it('extends proportionally to what is left, between 1 day and the original run', () => {
    expect(extendDays(7, 57, 28.5)).toBe(4);
    expect(extendDays(7, 57, 56.9)).toBe(1);
    expect(extendDays(7, 57, 0)).toBe(7);
  });

  it('matches payments on exact amount and currency', () => {
    expect(paymentMatchesBoost({ amount: 12000, currency: 'xaf', total: 12000, boostCurrency: 'XAF' })).toBe(true);
    expect(paymentMatchesBoost({ amount: 11999, currency: 'XAF', total: 12000, boostCurrency: 'XAF' })).toBe(false);
    expect(paymentMatchesBoost({ amount: 27.6, currency: 'CAD', total: 27.6, boostCurrency: 'XAF' })).toBe(false);
  });

  describe('exact rounding (no floating-point shortfall)', () => {
    it('refunds 10,000 XAF on a 50,000 XAF budget with 92 of 115 CAD spent', () => {
      expect(unspentBudgetRefund({ adBudget: 50000, currency: 'XAF', metaBudgetCad: 115, metaSpentCad: 92 })).toBe(10000);
    });

    it('refunds the full ad budget when nothing was spent (fee kept)', () => {
      expect(unspentBudgetRefund({ adBudget: 50000, currency: 'XAF', metaBudgetCad: 115, metaSpentCad: 0 })).toBe(50000);
      expect(unspentBudgetRefund({ adBudget: 115, currency: 'CAD', metaBudgetCad: 115, metaSpentCad: 0 })).toBe(115);
    });

    it('refunds nothing when the whole budget was spent', () => {
      expect(unspentBudgetRefund({ adBudget: 50000, currency: 'XAF', metaBudgetCad: 115, metaSpentCad: 115 })).toBe(0);
      expect(unspentBudgetRefund({ adBudget: 115, currency: 'CAD', metaBudgetCad: 115, metaSpentCad: 115 })).toBe(0);
    });

    it('handles uneven splits and rounds down, never up', () => {
      // 25,000 * 38 / 57 = 16,666.67 -> 16,666
      expect(unspentBudgetRefund({ adBudget: 25000, currency: 'XAF', metaBudgetCad: 57, metaSpentCad: 19 })).toBe(16666);
      // 10,000 * 46 / 69 = 6,666.67 -> 6,666
      expect(unspentBudgetRefund({ adBudget: 10000, currency: 'XAF', metaBudgetCad: 69, metaSpentCad: 23 })).toBe(6666);
      // 25,000 * 7 / 57 = 3,070.18 -> 3,070
      expect(unspentBudgetRefund({ adBudget: 25000, currency: 'XAF', metaBudgetCad: 57, metaSpentCad: 50 })).toBe(3070);
      // CAD: 115 * 23 / 115 = 23 exactly; 57 * 7 / 57 = 7 exactly
      expect(unspentBudgetRefund({ adBudget: 115, currency: 'CAD', metaBudgetCad: 115, metaSpentCad: 92 })).toBe(23);
      expect(unspentBudgetRefund({ adBudget: 57, currency: 'CAD', metaBudgetCad: 57, metaSpentCad: 50 })).toBe(7);
      // CAD: 23 * (23 - 7.77) / 23 = 15.23 exactly; 57 * (57 - 12.34) / 57 = 44.66 exactly
      expect(unspentBudgetRefund({ adBudget: 23, currency: 'CAD', metaBudgetCad: 23, metaSpentCad: 7.77 })).toBe(15.23);
      expect(unspentBudgetRefund({ adBudget: 57, currency: 'CAD', metaBudgetCad: 57, metaSpentCad: 12.34 })).toBe(44.66);
      // CAD uneven: 57 * 1 / 3 = 19 exactly; 115 * 2 / 3 = 76.666.. -> 76.66
      expect(unspentBudgetRefund({ adBudget: 57, currency: 'CAD', metaBudgetCad: 57, metaSpentCad: 38 })).toBe(19);
      expect(unspentBudgetRefund({ adBudget: 115, currency: 'CAD', metaBudgetCad: 115, metaSpentCad: 38.34 })).toBe(76.66);
    });

    it('never refunds more than the exact unspent share, and loses less than one unit', () => {
      const cases = [
        [50000, 115, 92],
        [25000, 57, 19],
        [10000, 23, 7],
        [10000, 23, 0.01],
        [115, 115, 33.33],
        [57, 57, 12.34],
      ] as const;
      for (const [budget, cad, spent] of cases) {
        for (const currency of ['XAF', 'CAD'] as const) {
          const adBudget = currency === 'XAF' ? budget : cad;
          const refund = unspentBudgetRefund({ adBudget, currency, metaBudgetCad: cad, metaSpentCad: spent });
          const exact = (adBudget * (Math.round(cad * 100) - Math.round(spent * 100))) / Math.round(cad * 100);
          expect(refund).toBeLessThanOrEqual(exact + 1e-9);
          const unit = currency === 'XAF' ? 1 : 0.01;
          expect(exact - refund).toBeLessThan(unit + 1e-9);
        }
      }
    });
  });
});
