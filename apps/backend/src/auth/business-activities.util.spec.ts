import { buildSchema, parse, validate } from 'graphql';
import {
  activitiesFromSignupIntent,
  isRestaurantOnly,
  mainInterestFromActivities,
  normalizeBusinessActivities,
  normalizeSignupIntent,
  saveBusinessSignupActivities,
  hasDualLocationActivities,
  resolveActivityLocationSpecs,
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

describe('saveBusinessSignupActivities', () => {
  // Hasura exposes PostgreSQL text[] as [String!] in businesses_set_input.
  const schema = buildSchema(
    `
    scalar uuid
    input businesses_pk_columns_input {
      id: uuid!
    }
    input businesses_set_input {
      signup_activities: [String!]
    }
    type businesses {
      id: uuid!
    }
    type Query {
      businesses_by_pk(id: uuid!): businesses
    }
    type Mutation {
      update_businesses_by_pk(
        pk_columns: businesses_pk_columns_input!
        _set: businesses_set_input
      ): businesses
    }
    `
  );

  it('sends a mutation whose variable types are valid for the Hasura schema', async () => {
    const executeMutation = jest.fn().mockResolvedValue({
      update_businesses_by_pk: { id: 'business-1' },
    });
    const onError = jest.fn();

    await saveBusinessSignupActivities(
      { executeMutation },
      'business-1',
      ['store', 'restaurant'],
      onError
    );

    expect(executeMutation).toHaveBeenCalledTimes(1);
    const [mutation, variables] = executeMutation.mock.calls[0];
    expect(validate(schema, parse(mutation)).map((e) => e.message)).toEqual([]);
    expect(variables).toEqual({
      id: 'business-1',
      activities: ['store', 'restaurant'],
    });
    expect(onError).not.toHaveBeenCalled();
  });
});

describe('resolveActivityLocationSpecs', () => {
  it('detects dual-location activities (restaurant + store or rentals)', () => {
    expect(hasDualLocationActivities(['store', 'restaurant'])).toBe(true);
    expect(hasDualLocationActivities(['restaurant', 'rentals'])).toBe(true);
    expect(hasDualLocationActivities(['store', 'restaurant', 'rentals'])).toBe(true);
    expect(hasDualLocationActivities(['store', 'rentals'])).toBe(false);
    expect(hasDualLocationActivities(['restaurant'])).toBe(false);
    expect(hasDualLocationActivities(['store'])).toBe(false);
  });

  it('returns 1 store, 1 restaurant, or 2 locations (store + restaurant)', () => {
    expect(resolveActivityLocationSpecs(['store'])).toEqual([
      { isRestaurant: false, isPrimary: true },
    ]);
    expect(resolveActivityLocationSpecs(['rentals'])).toEqual([
      { isRestaurant: false, isPrimary: true },
    ]);
    expect(resolveActivityLocationSpecs(['store', 'rentals'])).toEqual([
      { isRestaurant: false, isPrimary: true },
    ]);
    expect(resolveActivityLocationSpecs(['restaurant'])).toEqual([
      { isRestaurant: true, isPrimary: true },
    ]);
    expect(resolveActivityLocationSpecs(['store', 'restaurant'])).toEqual([
      { isRestaurant: false, isPrimary: true },
      { isRestaurant: true, isPrimary: false },
    ]);
    expect(resolveActivityLocationSpecs(['restaurant', 'rentals'])).toEqual([
      { isRestaurant: false, isPrimary: true },
      { isRestaurant: true, isPrimary: false },
    ]);
  });
});
