import {
  boostFeeAmount,
  cadToMinorUnits,
  publicBoostQuote,
  quoteBoostPackage,
} from './business-boost-pricing';

const pkg = {
  id: 'boost_3d',
  name_en: 'Starter, 3 days',
  name_fr: 'Découverte, 3 jours',
  xaf_price: 10000,
  cad_price: '23.00',
  cad_ad_spend: '23.00',
  duration_days: 3,
};

describe('boost pricing', () => {
  it('adds the 20 % fee on top of the XAF budget (10,000 + 2,000 = 12,000)', () => {
    const q = quoteBoostPackage(pkg, 'XAF', 20);
    expect(q).toMatchObject({ ad_budget_amount: 10000, fee_amount: 2000, total_amount: 12000, meta_spend_cad: 23 });
  });

  it('prices CAD from the CAD budget, rounded to cents', () => {
    const q = quoteBoostPackage({ ...pkg, cad_price: 57 }, 'CAD', 20);
    expect(q).toMatchObject({ ad_budget_amount: 57, fee_amount: 11.4, total_amount: 68.4 });
  });

  it('rounds XAF fees to whole francs', () => {
    expect(boostFeeAmount(10001, 20, 'XAF')).toBe(2000);
    expect(boostFeeAmount(10003, 20, 'XAF')).toBe(2001);
  });

  it('rejects bad inputs', () => {
    expect(() => boostFeeAmount(0, 20, 'XAF')).toThrow();
    expect(() => boostFeeAmount(100, 120, 'XAF')).toThrow();
    expect(() => quoteBoostPackage({ ...pkg, cad_ad_spend: 0 }, 'XAF', 20)).toThrow();
  });

  it('hides fee % and Meta spend from the business-facing quote', () => {
    const pub = publicBoostQuote(quoteBoostPackage(pkg, 'XAF', 20));
    expect(pub).not.toHaveProperty('fee_percent');
    expect(pub).not.toHaveProperty('meta_spend_cad');
    expect(pub).toMatchObject({ ad_budget_amount: 10000, fee_amount: 2000, total_amount: 12000 });
  });

  it('converts CAD to Meta minor units', () => {
    expect(cadToMinorUnits(23)).toBe(2300);
    expect(cadToMinorUnits(57.47)).toBe(5747);
  });
});
