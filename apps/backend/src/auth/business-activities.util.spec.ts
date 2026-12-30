import {
  activitiesFromSignupIntent,
  isRestaurantOnly,
  mainInterestFromActivities,
  normalizeBusinessActivities,
  normalizeSignupIntent,
} from './business-activities.util';

describe('business activities', () => {
  it('normalizes arrays and comma strings, drops unknown values and duplicates', () => {
    expect(
      normalizeBusinessActivities(['rentals', 'store', 'store', 'x'])
    ).toEqual(['store', 'rentals']);
    expect(normalizeBusinessActivities('Restaurant, rentals')).toEqual([
      'restaurant',
      'rentals',
    ]);
    expect(normalizeBusinessActivities('nope')).toBeUndefined();
    expect(normalizeBusinessActivities(undefined)).toBeUndefined();
    expect(normalizeBusinessActivities([])).toBeUndefined();
  });

  it('maps activities to existing main_interest values', () => {
    expect(mainInterestFromActivities(['store'])).toBe('sell_items');
    expect(mainInterestFromActivities(['restaurant'])).toBe('sell_items');
    expect(mainInterestFromActivities(['store', 'restaurant'])).toBe(
      'sell_items'
    );
    expect(mainInterestFromActivities(['rentals'])).toBe('rent_items');
    expect(mainInterestFromActivities(['store', 'rentals'])).toBe('both');
    expect(mainInterestFromActivities(['restaurant', 'rentals'])).toBe('both');
    expect(mainInterestFromActivities(['store', 'restaurant', 'rentals'])).toBe(
      'both'
    );
  });

  it('flags restaurant-only selections', () => {
    expect(isRestaurantOnly(['restaurant'])).toBe(true);
    expect(isRestaurantOnly(['restaurant', 'rentals'])).toBe(false);
    expect(isRestaurantOnly(undefined)).toBe(false);
  });

  it('resolves the restaurant alias and other short aliases', () => {
    expect(normalizeSignupIntent('restaurant')).toBe('business_restaurant');
    expect(normalizeSignupIntent(' Restaurant ')).toBe('business_restaurant');
    expect(normalizeSignupIntent('buy')).toBe('client');
    expect(normalizeSignupIntent('deliver')).toBe('agent');
    expect(normalizeSignupIntent('business_rent')).toBe('business_rent');
    expect(normalizeSignupIntent('')).toBeUndefined();
  });

  it('derives activities from business intents', () => {
    expect(activitiesFromSignupIntent('restaurant')).toEqual(['restaurant']);
    expect(activitiesFromSignupIntent('business_restaurant')).toEqual([
      'restaurant',
    ]);
    expect(activitiesFromSignupIntent('business_rent')).toEqual(['rentals']);
    expect(activitiesFromSignupIntent('business_sell')).toEqual(['store']);
    expect(activitiesFromSignupIntent('agent')).toBeUndefined();
  });
});
