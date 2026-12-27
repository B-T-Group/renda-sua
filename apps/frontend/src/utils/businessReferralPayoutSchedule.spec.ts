import en from '../../public/locales/en.json';
import fr from '../../public/locales/fr.json';
import {
  businessReferralPayoutSchedule,
  payoutCountryCode,
  referralEarningsExample,
} from './businessReferralPayoutSchedule';

describe('businessReferralPayoutSchedule', () => {
  it('uses CAD examples for Canada, including a padded or lowercase code', () => {
    for (const code of ['CA', 'ca', ' ca ']) {
      expect(businessReferralPayoutSchedule(code)).toEqual({ currency: 'CAD' });
    }
  });

  it('uses XAF examples for other markets without fixed referral bonuses', () => {
    for (const code of [null, undefined, '', '   ', 'CM', 'GA', 'US']) {
      expect(businessReferralPayoutSchedule(code)).toEqual({ currency: 'XAF' });
    }
  });

  it('shows 10% of Rendasua net profit in the earnings example', () => {
    expect(referralEarningsExample('XAF')).toEqual({
      sale: 20000,
      netProfit: 1400,
      earn: 140,
    });
    expect(referralEarningsExample('CAD')).toEqual({
      sale: 50,
      netProfit: 6,
      earn: 0.6,
    });
  });

  it('prefers the account country over the catalog market', () => {
    expect(payoutCountryCode('CA', 'CM')).toBe('CA');
    expect(payoutCountryCode(' CA ', 'CM')).toBe('CA');
    expect(payoutCountryCode('  ', ' cm ')).toBe('CM');
    expect(payoutCountryCode(null, 'GA')).toBe('GA');
    expect(payoutCountryCode('', '   ')).toBeUndefined();
  });
});

describe('referral commission translations', () => {
  it('describes the net profit commission in English and French', () => {
    expect(en.becomeAgent.earn.referral.body).toContain('10% of Rendasua’s net profit');
    expect(fr.becomeAgent.earn.referral.body).toContain('10\u00a0% du bénéfice net de Rendasua');
    for (const locale of [en, fr]) {
      const copy = JSON.stringify({
        tutorial: locale.agent.earnHome.tutorial,
        business: locale.business.referrals,
      });
      expect(copy).not.toMatch(/one-time bonus|bonus unique|1% of each|1\u00a0% de chaque/i);
    }
  });
});
