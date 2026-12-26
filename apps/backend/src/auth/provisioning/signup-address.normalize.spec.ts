import {
  normalizeSignupAddress,
} from './signup-address.normalize';

describe('normalizeSignupAddress', () => {
  it('prefers store_location + country over legacy address', () => {
    const result = normalizeSignupAddress({
      country: 'ca',
      store_location: {
        street: '1 Main',
        city: 'Montreal',
        region: 'Quebec',
        postal_code: 'H2X1Y4',
      },
      address: {
        address_line_1: 'old',
        country: 'CM',
        city: 'Douala',
        state: 'Littoral',
      },
    });
    expect(result).toEqual({
      address_line_1: '1 Main',
      country: 'CA',
      city: 'Montreal',
      state: 'Quebec',
      postal_code: 'H2X1Y4',
      latitude: undefined,
      longitude: undefined,
      countryOnly: false,
      is_restaurant: false,
    });
  });

  it('keeps is_restaurant true from store_location', () => {
    expect(
      normalizeSignupAddress({
        country: 'CM',
        store_location: {
          street: '1 Main',
          city: 'Douala',
          region: 'Littoral',
          is_restaurant: true,
        },
      })
    ).toEqual(
      expect.objectContaining({
        is_restaurant: true,
        countryOnly: false,
      })
    );
  });

  it.each([false, undefined, 'true', 1] as const)(
    'does not mark a restaurant unless is_restaurant is boolean true (%p)',
    (is_restaurant) => {
      expect(
        normalizeSignupAddress({
          country: 'CM',
          store_location: {
            street: '1 Main',
            city: 'Douala',
            region: 'Littoral',
            is_restaurant: is_restaurant as unknown as boolean,
          },
        })
      ).toEqual(expect.objectContaining({ is_restaurant: false }));
    }
  );

  it('does not mark a restaurant from a legacy address', () => {
    const result = normalizeSignupAddress({
      address: {
        address_line_1: '1 Main',
        country: 'CM',
        city: 'Douala',
        state: 'Littoral',
      },
    });
    expect(result?.countryOnly).toBe(false);
    expect(result?.is_restaurant).toBeUndefined();
  });

  it('maps legacy address and detects country-only', () => {
    expect(
      normalizeSignupAddress({
        address: {
          address_line_1: '',
          country: 'cm',
          city: '',
          state: '',
        },
      })
    ).toEqual(
      expect.objectContaining({
        country: 'CM',
        countryOnly: true,
      })
    );
  });

  it('builds country-only from country field alone', () => {
    expect(normalizeSignupAddress({ country: 'GA' })).toEqual({
      address_line_1: '',
      country: 'GA',
      city: '',
      state: '',
      postal_code: '',
      countryOnly: true,
    });
  });

  it('returns undefined when store_location is present without country', () => {
    expect(
      normalizeSignupAddress({
        store_location: {
          street: '1 Main',
          city: 'Montreal',
          region: 'Quebec',
        },
      })
    ).toBeUndefined();
  });

  it('uses legacy address.country when store_location has no top-level country', () => {
    expect(
      normalizeSignupAddress({
        store_location: {
          street: '1 Main',
          city: 'Montreal',
          region: 'Quebec',
          postal_code: 'H2X1Y4',
        },
        address: {
          address_line_1: '',
          country: 'ca',
          city: '',
          state: '',
        },
      })
    ).toEqual(
      expect.objectContaining({
        address_line_1: '1 Main',
        country: 'CA',
        city: 'Montreal',
        state: 'Quebec',
        postal_code: 'H2X1Y4',
        countryOnly: false,
      })
    );
  });

  it('returns undefined when nothing provided', () => {
    expect(normalizeSignupAddress({})).toBeUndefined();
  });
});
