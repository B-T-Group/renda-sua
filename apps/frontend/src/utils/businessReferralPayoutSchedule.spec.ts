import {
  businessReferralPayoutSchedule,
  payoutCountryCode,
} from './businessReferralPayoutSchedule';

const CAD = {
  currency: 'CAD',
  catalog10Amount: 25,
  catalogSelfAmount: 25,
  catalog10MinSaleTotal: 0,
  salePercent: 1,
};

describe('businessReferralPayoutSchedule', () => {
  it('uses CAD amounts only for Canada, including a padded or lowercase code', () => {
    expect(businessReferralPayoutSchedule('CA')).toEqual(CAD);
    expect(businessReferralPayoutSchedule('ca')).toEqual(CAD);
    expect(businessReferralPayoutSchedule(' Ca ')).toEqual(CAD);
  });

  it('uses XAF amounts for Cameroon, Gabon, the US, and anything that is not CA', () => {
    for (const code of [
      null,
      undefined,
      '',
      '   ',
      'CM',
      'cm',
      'GA',
      'US',
      'canada',
    ]) {
      const schedule = businessReferralPayoutSchedule(code);
      expect(schedule.currency).toBe('XAF');
      expect(schedule.catalog10Amount).toBe(7500);
      expect(schedule.catalogSelfAmount).toBe(5000);
      expect(schedule.catalog10MinSaleTotal).toBe(2500);
      expect(schedule.salePercent).toBe(1);
    }
  });

  it('prefers the account country and ignores blank whitespace', () => {
    expect(payoutCountryCode(' CA ', 'CM')).toBe('CA');
    expect(payoutCountryCode('  ', ' cm ')).toBe('CM');
    expect(payoutCountryCode(null, 'GA')).toBe('GA');
    expect(payoutCountryCode('', '   ')).toBeUndefined();
    expect(payoutCountryCode(null, null)).toBeUndefined();
  });
});
