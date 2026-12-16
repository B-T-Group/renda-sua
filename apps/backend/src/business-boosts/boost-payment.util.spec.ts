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
});
