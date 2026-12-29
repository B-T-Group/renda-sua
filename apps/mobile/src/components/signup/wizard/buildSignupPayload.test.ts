import { describe, expect, it } from 'vitest';
import { buildSignupPayload } from './buildSignupPayload';
import {
  createDefaultSignupValues,
  legacyUserTypeFromPersonas,
} from './types';

describe('legacyUserTypeFromPersonas', () => {
  it('prefers agent over business over client', () => {
    expect(legacyUserTypeFromPersonas(['client', 'business', 'agent'])).toBe(
      'agent'
    );
    expect(legacyUserTypeFromPersonas(['client', 'business'])).toBe('business');
    expect(legacyUserTypeFromPersonas(['client'])).toBe('client');
  });
});

describe('buildSignupPayload', () => {
  it('sends country without store_location for client-only', () => {
    const values = createDefaultSignupValues('CM');
    values.contact.firstName = 'Ada';
    values.contact.lastName = 'Lovelace';
    values.contact.email = 'ada@example.com';
    values.personas = ['client'];

    const payload = buildSignupPayload({
      values,
      phoneE164: '+237600000000',
    });

    expect(payload.country).toBe('CM');
    expect(payload.store_location).toBeUndefined();
    expect(payload.address).toBeUndefined();
    expect(payload.personas).toEqual(['client']);
    expect(payload.user_type_id).toBe('client');
    expect(payload.profile).toEqual({
      name: undefined,
      main_interest: undefined,
      vehicle_type_id: undefined,
      agent_focus: undefined,
    });
  });

  it('includes vehicle_type_id for agent without store_location', () => {
    const values = createDefaultSignupValues('GA');
    values.contact.firstName = 'A';
    values.contact.lastName = 'B';
    values.contact.email = 'a@b.com';
    values.personas = ['agent'];

    const payload = buildSignupPayload({ values, phoneE164: null });
    expect(payload.profile.vehicle_type_id).toBe('other');
    expect(payload.profile.agent_focus).toBe('both');
    expect(payload.store_location).toBeUndefined();
    expect(payload.country).toBe('GA');
  });

  it('includes store_location and referral for business', () => {
    const values = createDefaultSignupValues('CA');
    values.contact.firstName = 'Biz';
    values.contact.lastName = 'Owner';
    values.contact.email = 'biz@example.com';
    values.personas = ['business'];
    values.business.name = 'Acme';
    values.business.mainInterest = 'rent_items';
    values.business.referralAgentCode = 'abc123';
    values.storeLocation = {
      address_line_1: '1 Main St',
      address_line_2: '',
      city: 'Toronto',
      state: 'ON',
      postal_code: 'M5V1A1',
      country: 'CA',
      latitude: 43.6,
      longitude: -79.4,
    };

    const payload = buildSignupPayload({
      values,
      phoneE164: '+14165550100',
    });

    expect(payload.user_type_id).toBe('business');
    expect(payload.profile.name).toBe('Acme');
    expect(payload.profile.main_interest).toBe('rent_items');
    expect(payload.store_location).toMatchObject({
      street: '1 Main St',
      city: 'Toronto',
      region: 'ON',
      postal_code: 'M5V1A1',
      latitude: 43.6,
      longitude: -79.4,
      commission_pricing_mode: 'included_in_price',
    });
    expect(payload.store_location?.operating_hours).toBeDefined();
    expect(payload.referral_agent_code).toBe('ABC123');
    expect(payload.address).toBeUndefined();
    expect(payload.store_location?.is_restaurant).toBeUndefined();
  });

  it('sends is_restaurant on store_location for restaurant signup', () => {
    const values = createDefaultSignupValues('CM');
    values.contact.firstName = 'Amina';
    values.contact.lastName = 'Ngono';
    values.contact.email = 'amina@example.com';
    values.personas = ['business'];
    values.business.name = 'Chez Amina';
    values.isRestaurant = true;
    values.storeLocation = {
      address_line_1: '1 Main',
      address_line_2: '',
      city: 'Douala',
      state: 'Littoral',
      postal_code: '',
      country: 'CM',
    };
    const payload = buildSignupPayload({ values, phoneE164: '+237670000000' });
    expect(payload.profile.main_interest).toBe('sell_items');
    expect(payload.store_location?.is_restaurant).toBe(true);
  });

  it('sends the Both focus so the backend stamps the confirmation', () => {
    const values = createDefaultSignupValues('CA');
    values.contact.firstName = 'Biz';
    values.contact.lastName = 'Owner';
    values.contact.email = 'biz@example.com';
    values.personas = ['business'];
    values.business.name = 'Acme';
    values.business.mainInterest = 'both';
    const payload = buildSignupPayload({ values, phoneE164: '+14165550100' });
    expect(payload.profile.main_interest).toBe('both');
  });

  it('includes referral for agent signup without store_location', () => {
    const values = createDefaultSignupValues('CM');
    values.contact.firstName = 'A';
    values.contact.lastName = 'B';
    values.contact.email = 'a@b.com';
    values.personas = ['agent'];
    values.business.referralAgentCode = 'xy99zz';

    const payload = buildSignupPayload({ values, phoneE164: null });
    expect(payload.profile.vehicle_type_id).toBe('other');
    expect(payload.store_location).toBeUndefined();
    expect(payload.referral_agent_code).toBe('XY99ZZ');
  });

  it('handles multi-persona client+business', () => {
    const values = createDefaultSignupValues('US');
    values.contact.firstName = 'M';
    values.contact.lastName = 'P';
    values.contact.email = 'm@p.com';
    values.personas = ['client', 'business'];
    values.business.name = 'Shop';
    values.storeLocation = {
      address_line_1: '2 Oak',
      address_line_2: '',
      city: 'Austin',
      state: 'TX',
      postal_code: '78701',
      country: 'US',
    };

    const payload = buildSignupPayload({ values, phoneE164: null });
    expect(payload.personas).toEqual(['client', 'business']);
    expect(payload.user_type_id).toBe('business');
    expect(payload.store_location?.street).toBe('2 Oak');
  });

  it('sends commission_pricing_mode and omits operating_hours when skipWorkingHours is true', () => {
    const values = createDefaultSignupValues('CM');
    values.contact.firstName = 'Awa';
    values.contact.lastName = 'Mbarga';
    values.contact.email = 'awa@example.com';
    values.personas = ['business'];
    values.business.name = 'Maison Awa';
    values.isRestaurant = false;
    values.commissionPricingMode = 'included_in_price';
    values.storeLocation = {
      address_line_1: 'Rue Joss',
      address_line_2: '',
      city: 'Douala',
      state: 'Littoral',
      postal_code: '',
      country: 'CM',
    };

    const payload = buildSignupPayload({
      values,
      phoneE164: '+237670000000',
      skipWorkingHours: true,
    });

    expect(payload.store_location?.is_restaurant).toBe(false);
    expect(payload.store_location?.commission_pricing_mode).toBe('included_in_price');
    expect(payload.store_location?.operating_hours).toBeUndefined();
  });
});
