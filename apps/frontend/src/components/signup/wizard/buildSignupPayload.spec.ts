import { WORKING_HOURS_PRESET_EVERY_DAY, WORKING_HOURS_PRESET_MON_SAT } from '../../business/location-setup/locationSetupPresets';
import { businessSchema } from '../schemas/signupSchema';
import { buildSignupPayload } from './buildSignupPayload';
import { DEFAULT_SIGNUP_VALUES } from './types';

describe('buildSignupPayload', () => {
  it('strips store_location when business is not selected', () => {
    const payload = buildSignupPayload({
      ...DEFAULT_SIGNUP_VALUES,
      contact: {
        firstName: 'A',
        lastName: 'B',
        email: 'a@b.com',
        phone: '+1234567890',
      },
      personas: ['client'],
      country: 'CM',
      storeLocation: {
        street: 'should not send',
        city: 'Douala',
        region: 'Littoral',
        postalCode: '',
      },
    });
    expect(payload.store_location).toBeUndefined();
    expect(payload.country).toBe('CM');
    expect(payload.personas).toEqual(['client']);
    expect(payload.profile.name).toBeUndefined();
    expect(payload.referral_agent_code).toBeUndefined();
  });

  it('sends a referral code for a client signup', () => {
    const payload = buildSignupPayload({
      ...DEFAULT_SIGNUP_VALUES,
      contact: {
        firstName: 'A',
        lastName: 'B',
        email: 'a@b.com',
        phone: '+1234567890',
      },
      personas: ['client'],
      country: 'CM',
      business: {
        ...DEFAULT_SIGNUP_VALUES.business,
        referralAgentCode: 'ab12cd',
      },
    });
    expect(payload.referral_agent_code).toBe('AB12CD');
    expect(payload.store_location).toBeUndefined();
  });

  it('includes store_location, commission_pricing_mode, and operating_hours when business selected', () => {
    const payload = buildSignupPayload({
      ...DEFAULT_SIGNUP_VALUES,
      contact: {
        firstName: 'Biz',
        lastName: 'Owner',
        email: 'biz@example.com',
        phone: '+15145551234',
      },
      personas: ['business', 'client'],
      business: {
        name: 'Acme',
        mainInterest: 'sell_items',
        referralAgentCode: 'AB12CD',
      },
      isRestaurant: false,
      commissionPricingMode: 'included_in_price',
      workingHoursChoice: 'mon_sat',
      country: 'ca',
      storeLocation: {
        street: '1 Main',
        city: 'Montreal',
        region: 'Quebec',
        postalCode: 'H2X1Y4',
      },
    });
    expect(payload.store_location).toEqual({
      street: '1 Main',
      city: 'Montreal',
      region: 'Quebec',
      postal_code: 'H2X1Y4',
      latitude: undefined,
      longitude: undefined,
      is_restaurant: false,
      commission_pricing_mode: 'included_in_price',
      operating_hours: WORKING_HOURS_PRESET_MON_SAT,
    });
    expect(payload.profile.name).toBe('Acme');
    expect(payload.referral_agent_code).toBe('AB12CD');
    expect(payload.country).toBe('CA');
  });

  it('omits operating_hours when working hours are skipped (Set later)', () => {
    const payload = buildSignupPayload({
      ...DEFAULT_SIGNUP_VALUES,
      contact: {
        firstName: 'Amina',
        lastName: 'Ngono',
        email: 'amina@example.com',
        phone: '+237670000000',
      },
      personas: ['business'],
      business: {
        name: 'Chez Amina',
        mainInterest: 'sell_items',
        referralAgentCode: '',
      },
      isRestaurant: true,
      commissionPricingMode: 'added_to_price',
      workingHoursChoice: 'skip',
      country: 'CM',
      storeLocation: {
        street: '1 Main',
        city: 'Douala',
        region: 'Littoral',
        postalCode: '',
      },
    });
    expect(payload.store_location?.is_restaurant).toBe(true);
    expect(payload.store_location?.commission_pricing_mode).toBe('added_to_price');
    expect(payload.store_location?.operating_hours).toBeUndefined();
  });

  it('sends Every day preset hours when selected', () => {
    const payload = buildSignupPayload({
      ...DEFAULT_SIGNUP_VALUES,
      contact: {
        firstName: 'Amina',
        lastName: 'Ngono',
        email: 'amina@example.com',
        phone: '+237670000000',
      },
      personas: ['business'],
      business: {
        name: 'Chez Amina',
        mainInterest: 'sell_items',
        referralAgentCode: '',
      },
      isRestaurant: true,
      workingHoursChoice: 'every_day',
      country: 'CM',
      storeLocation: {
        street: '1 Main',
        city: 'Douala',
        region: 'Littoral',
        postalCode: '',
      },
    });
    expect(payload.store_location?.operating_hours).toEqual(
      WORKING_HOURS_PRESET_EVERY_DAY
    );
  });

  it('sends the Both focus so the backend stamps the confirmation', () => {
    const payload = buildSignupPayload({
      ...DEFAULT_SIGNUP_VALUES,
      contact: {
        firstName: 'Biz',
        lastName: 'Owner',
        email: 'biz@example.com',
        phone: '+15145551234',
      },
      personas: ['business'],
      business: { name: 'Acme', mainInterest: 'both', referralAgentCode: '' },
      country: 'ca',
    });
    expect(payload.profile.main_interest).toBe('both');
  });

  it('accepts Both in the business schema', () => {
    const ok = businessSchema.safeParse({
      name: 'Acme',
      mainInterest: 'both',
      referralAgentCode: '',
    });
    expect(ok.success).toBe(true);
  });
});
