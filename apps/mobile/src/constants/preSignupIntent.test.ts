import { describe, expect, it } from 'vitest';
import { preSignupPlan } from './preSignupIntent';

describe('preSignupPlan', () => {
  it('maps Buy to the client role and slides', () => {
    expect(preSignupPlan('buy')).toMatchObject({ persona: 'client', track: 'client' });
    expect(preSignupPlan('buy')?.signup.preselectedPersona).toBe('client');
  });

  it('maps Sell to business selling', () => {
    const plan = preSignupPlan('sell');
    expect(plan).toMatchObject({ persona: 'business', track: 'business' });
    expect(plan?.signup).toMatchObject({ preselectedPersona: 'business', preselectedMainInterest: 'sell_items' });
  });

  it('maps Restaurant to a selling business with the first location marked as a restaurant', () => {
    const plan = preSignupPlan('restaurant');
    expect(plan).toMatchObject({ persona: 'business', track: 'business' });
    expect(plan?.signup).toMatchObject({
      preselectedPersona: 'business',
      preselectedMainInterest: 'sell_items',
      preselectedRestaurant: true,
    });
  });

  it('maps Rent to business renting out with its own slides', () => {
    const plan = preSignupPlan('rent');
    expect(plan).toMatchObject({ persona: 'business', track: 'rent' });
    expect(plan?.signup).toMatchObject({ preselectedPersona: 'business', preselectedMainInterest: 'rent_items' });
  });

  it('maps Agent to the agent role', () => {
    expect(preSignupPlan('deliver')).toMatchObject({ persona: 'agent', track: 'agent' });
    expect(preSignupPlan('deliver')?.signup.preselectedPersona).toBe('agent');
  });

  it('sends every signup from onboarding and never for Explore', () => {
    for (const i of ['buy', 'sell', 'restaurant', 'rent', 'deliver'] as const) {
      expect(preSignupPlan(i)?.signup.source).toBe('onboarding');
    }
    expect(preSignupPlan('explore')).toBeNull();
  });
});
