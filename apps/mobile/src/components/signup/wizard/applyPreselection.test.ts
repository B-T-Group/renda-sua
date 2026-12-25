import { describe, expect, it } from 'vitest';
import { applySignupPreselection } from './applyPreselection';
import { buildSignupPayload } from './buildSignupPayload';
import { createDefaultSignupValues } from './types';

const base = () => createDefaultSignupValues('CM');

describe('applySignupPreselection', () => {
  it('does nothing without a preselected persona and defaults business focus to sell_items', () => {
    const v = base();
    expect(applySignupPreselection(v, undefined)).toBe(v);
    expect(applySignupPreselection(v, {})).toBe(v);
    expect(v.business.mainInterest).toBe('sell_items');
  });

  it('selects the persona only', () => {
    const out = applySignupPreselection(base(), { preselectedPersona: 'agent' });
    expect(out.personas).toEqual(['agent']);
  });

  it('silently preserves rent_items when coming from pre-signup "Rent out" and sends it in payload', () => {
    const out = applySignupPreselection(base(), {
      preselectedPersona: 'business',
      preselectedMainInterest: 'rent_items',
    });
    expect(out.personas).toEqual(['business']);
    expect(out.business.mainInterest).toBe('rent_items');

    const payload = buildSignupPayload({
      values: {
        ...out,
        contact: { ...out.contact, firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' },
        business: { ...out.business, name: 'Rentals Co' },
        storeLocation: { ...out.storeLocation, address_line_1: '123 Main', city: 'Douala', state: 'Littoral' },
      },
      phoneE164: '+237670000000',
    });
    expect(payload.profile.main_interest).toBe('rent_items');
  });

  it('defaults business payload main_interest to sell_items when no rent preselection is given', () => {
    const out = applySignupPreselection(base(), {
      preselectedPersona: 'business',
    });
    expect(out.business.mainInterest).toBe('sell_items');
    const payload = buildSignupPayload({
      values: {
        ...out,
        contact: { ...out.contact, firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' },
        business: { ...out.business, name: 'Shop Co' },
        storeLocation: { ...out.storeLocation, address_line_1: '123 Main', city: 'Douala', state: 'Littoral' },
      },
      phoneE164: '+237670000000',
    });
    expect(payload.profile.main_interest).toBe('sell_items');
  });

  it('ignores a restaurant flag for non-business personas', () => {
    const out = applySignupPreselection(base(), {
      preselectedPersona: 'client',
      preselectedRestaurant: true,
    });
    expect(out.personas).toEqual(['client']);
    expect(out.isRestaurant).toBe(false);
  });

  it('ignores a main interest for non-business personas', () => {
    const v = base();
    const out = applySignupPreselection(v, {
      preselectedPersona: 'client',
      preselectedMainInterest: 'rent_items',
    });
    expect(out.business.mainInterest).toBe(v.business.mainInterest);
  });

  it('marks the first location as a restaurant from the Restaurant pre-signup choice', () => {
    const out = applySignupPreselection(base(), {
      preselectedPersona: 'business',
      preselectedMainInterest: 'sell_items',
      preselectedRestaurant: true,
    });
    expect(out.personas).toEqual(['business']);
    expect(out.business.mainInterest).toBe('sell_items');
    expect(out.isRestaurant).toBe(true);

    const payload = buildSignupPayload({
      values: {
        ...out,
        contact: { ...out.contact, firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' },
        business: { ...out.business, name: 'Chez Amina' },
        storeLocation: { ...out.storeLocation, address_line_1: '123 Main', city: 'Douala', state: 'Littoral' },
      },
      phoneE164: '+237670000000',
    });
    expect(payload.store_location?.is_restaurant).toBe(true);
  });

  it('returns the same object when already applied', () => {
    const once = applySignupPreselection(base(), {
      preselectedPersona: 'business',
      preselectedMainInterest: 'rent_items',
    });
    expect(
      applySignupPreselection(once, { preselectedPersona: 'business', preselectedMainInterest: 'rent_items' })
    ).toBe(once);
  });
});
