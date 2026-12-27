import { readFileSync } from 'fs';
import { join } from 'path';
import {
  computeReferralCommission,
  computeRendasuaNetProfit,
} from './rendasua-net-profit';
import { defaultCommissionGrid } from './representative-commission-grid.service';

describe('Rendasua net profit referral commission', () => {
  it.each([
    [7, 700, 70],
    [12, 1200, 120],
    [5, 500, 50],
  ])(
    'pays ten percent of Rendasua commission at rate %s with no deductions today',
    (rate, net, commission) => {
      const itemCommission = (10000 * rate) / 100;
      expect(
        computeRendasuaNetProfit({ itemCommission, currency: 'CAD' })
      ).toBe(net);
      expect(
        computeReferralCommission({ itemCommission, currency: 'CAD' })
      ).toBe(commission);
    }
  );

  it('deducts future transaction costs before taking 10%', () => {
    expect(
      computeRendasuaNetProfit({
        itemCommission: 70,
        deductibleCosts: 20,
        currency: 'CAD',
      })
    ).toBe(50);
    expect(
      computeReferralCommission({
        itemCommission: 70,
        deductibleCosts: 20,
        currency: 'CAD',
      })
    ).toBe(5);
    expect(
      computeReferralCommission({
        itemCommission: 7000,
        deductibleCosts: 1500,
        currency: 'XAF',
      })
    ).toBe(550);
  });

  it.each([70, 100])(
    'floors net profit and commission at zero when costs are %s',
    (cost) => {
      expect(
        computeRendasuaNetProfit({
          itemCommission: 70,
          deductibleCosts: cost,
          currency: 'CAD',
        })
      ).toBe(0);
      expect(
        computeReferralCommission({
          itemCommission: 70,
          deductibleCosts: cost,
          currency: 'CAD',
        })
      ).toBe(0);
    }
  );

  it('rounds to the currency minor unit', () => {
    expect(
      computeRendasuaNetProfit({
        itemCommission: 10.126,
        deductibleCosts: 1.001,
        currency: 'CAD',
      })
    ).toBe(9.13);
    expect(
      computeRendasuaNetProfit({
        itemCommission: 1000.6,
        deductibleCosts: 100.2,
        currency: 'XAF',
      })
    ).toBe(900);
    expect(
      computeReferralCommission({ itemCommission: 12.35, currency: 'USD' })
    ).toBe(1.24);
    expect(
      computeReferralCommission({ itemCommission: 1005, currency: 'XOF' })
    ).toBe(101);
  });

  it('does not create commission from negative or invalid item commission', () => {
    for (const itemCommission of [
      -10,
      0,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect(
        computeRendasuaNetProfit({ itemCommission, currency: 'CAD' })
      ).toBe(0);
      expect(
        computeReferralCommission({ itemCommission, currency: 'CAD' })
      ).toBe(0);
    }
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid deductible costs (%s)',
    (deductibleCosts) => {
      expect(() =>
        computeRendasuaNetProfit({
          itemCommission: 100,
          deductibleCosts,
          currency: 'CAD',
        })
      ).toThrow('Deductible referral costs');
    }
  );

  it.each(['XAF', 'CAD', 'XOF', 'CDF', 'EUR'])(
    'defaults %s to a flat ten percent without premiums and keeps the holdback',
    (currency) => {
      expect(defaultCommissionGrid(currency)).toEqual(
        expect.objectContaining({
          basePercent: 10,
          capPercent: 10,
          holdPercent: 10,
          holdDays: 90,
          activationAmount: 0,
          fastStartAmount: 0,
          quarterlyAmount: 0,
          courierAmount: 0,
          ambassadorAmount: 0,
          tiers: [],
        })
      );
    }
  );

  it('migrates configuration without changing holdbacks or historical payout records', () => {
    const sql = readFileSync(
      join(
        __dirname,
        '../../../hasura/migrations/Rendasua/20261227211500_referral_flat_net_profit/up.sql'
      ),
      'utf8'
    ).replace(/--.*$/gm, '');
    expect(sql).toContain("'business_referral_payout_enabled'");
    expect(sql).toContain('base_percent = 10');
    expect(sql).toContain('cap_percent = 10');
    expect(sql).toContain(
      'DELETE FROM public.representative_commission_grid_tiers'
    );
    expect(sql).not.toMatch(/hold_percent|hold_days/);
    expect(sql).not.toMatch(
      /representative_commission_(statements|accruals|premiums|holds)|public\.business_referral_payouts|representative_compensation_events/
    );
  });
});
