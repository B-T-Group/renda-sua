import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';
import {
  isRestaurantFromIntent,
  mainInterestFromIntent,
  parseSignupIntent,
  personasFromIntent,
} from '../wizard/types';
import { SIGNUP_INTENT_CHOICES, choiceForIntent, signupPathForChoice } from './signupIntentChoices';

const byId = (id: string) => SIGNUP_INTENT_CHOICES.find((c) => c.id === id)!;

describe('signup intent choices', () => {
  it('offers Buy or rent, Sell, Restaurant, Rent out, Agent in that order', () => {
    expect(SIGNUP_INTENT_CHOICES.map((c) => c.id)).toEqual([
      'buy',
      'sell',
      'restaurant',
      'rent',
      'agent',
    ]);
  });

  it('maps each choice to the role the wizard will preselect', () => {
    expect(personasFromIntent(byId('buy').intent)).toEqual(['client']);
    expect(personasFromIntent(byId('sell').intent)).toEqual(['business']);
    expect(personasFromIntent(byId('restaurant').intent)).toEqual(['business']);
    expect(personasFromIntent(byId('rent').intent)).toEqual(['business']);
    expect(personasFromIntent(byId('agent').intent)).toEqual(['agent']);
    for (const c of SIGNUP_INTENT_CHOICES) {
      expect(personasFromIntent(c.intent)[0]).toBe(c.persona);
    }
  });

  it('Rent means renting out items; Sell and Restaurant mean selling items', () => {
    expect(mainInterestFromIntent(byId('rent').intent)).toBe('rent_items');
    expect(mainInterestFromIntent(byId('sell').intent)).toBe('sell_items');
    expect(mainInterestFromIntent(byId('restaurant').intent)).toBe('sell_items');
    expect(byId('rent').track).toBe('rent');
    expect(byId('restaurant').track).toBe('business');
  });

  it('builds the signup link the wizard already understands', () => {
    expect(signupPathForChoice(byId('agent'))).toBe('/signup?intent=agent');
    expect(signupPathForChoice(byId('rent'))).toBe('/signup?intent=business_rent');
    expect(signupPathForChoice(byId('restaurant'))).toBe(
      '/signup?intent=business_restaurant'
    );
  });

  it('has copy in English and French, with the agreed Agent subtext', () => {
    const lookup = (d: any, k: string) => k.split('.').reduce((n, p) => n?.[p], d);
    for (const c of SIGNUP_INTENT_CHOICES) {
      for (const [k, def] of [[c.titleKey, c.titleDefault], [c.subtitleKey, c.subtitleDefault]]) {
        expect(lookup(en, k)).toBe(def);
        expect(typeof lookup(fr, k)).toBe('string');
      }
    }
    expect(en.signupIntent.agentSubtitle).toBe('Delivery and business agent');
    expect(fr.signupIntent.agentSubtitle).toBe('Livraison et agent d’affaires');
    expect(fr.signupIntent.title.endsWith('\u00a0?')).toBe(true);
    expect(JSON.stringify(fr.signupIntent)).not.toContain("'");
  });
});

  it('resolves a landing ?intent= to the matching choice and slide track', () => {
    expect(choiceForIntent('agent')?.id).toBe('agent');
    expect(choiceForIntent('business_rent')?.track).toBe('rent');
    expect(choiceForIntent('business_sell')?.track).toBe('business');
    expect(choiceForIntent('business_restaurant')?.id).toBe('restaurant');
    expect(choiceForIntent('client')?.id).toBe('buy');
    expect(choiceForIntent(null)).toBeNull();
  });

  it('accepts only known signup intents and marks restaurant only for business_restaurant', () => {
    expect(parseSignupIntent('business_restaurant')).toBe('business_restaurant');
    expect(parseSignupIntent('restaurant')).toBeNull();
    expect(parseSignupIntent('business')).toBeNull();
    expect(isRestaurantFromIntent('business_restaurant')).toBe(true);
    expect(isRestaurantFromIntent('business_sell')).toBe(false);
    expect(isRestaurantFromIntent(null)).toBe(false);
  });
