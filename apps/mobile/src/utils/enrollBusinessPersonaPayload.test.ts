import { describe, expect, it } from 'vitest';
import { buildEnrollBusinessPersonaPayload } from './enrollBusinessPersonaPayload';
import { PRESET_EVERY_DAY_HOURS, PRESET_MON_SAT_HOURS } from './locationSetupHelpers';

describe('buildEnrollBusinessPersonaPayload', () => {
  it('includes restaurant, commission model, and preset operating_hours', () => {
    const body = buildEnrollBusinessPersonaPayload({
      businessName: ' Chez Amina ',
      mainInterest: 'sell_items',
      referralAgentCode: 'ab12cd',
      isRestaurant: true,
      commissionPricingMode: 'included_in_price',
      workingHoursMode: 'every_day',
      customHours: PRESET_MON_SAT_HOURS,
    });

    expect(body).toEqual({
      name: 'Chez Amina',
      main_interest: 'sell_items',
      referral_agent_code: 'AB12CD',
      is_restaurant: true,
      commission_pricing_mode: 'included_in_price',
      operating_hours: PRESET_EVERY_DAY_HOURS,
    });
  });

  it('omits operating_hours when skipWorkingHours is true', () => {
    const body = buildEnrollBusinessPersonaPayload({
      businessName: 'Boutique Akwa',
      mainInterest: 'both',
      isRestaurant: false,
      commissionPricingMode: 'added_to_price',
      workingHoursMode: 'mon_sat',
      customHours: PRESET_MON_SAT_HOURS,
      skipWorkingHours: true,
    });

    expect(body.is_restaurant).toBe(false);
    expect(body.commission_pricing_mode).toBe('added_to_price');
    expect(body.operating_hours).toBeUndefined();
    expect(body.referral_agent_code).toBeUndefined();
  });
});
