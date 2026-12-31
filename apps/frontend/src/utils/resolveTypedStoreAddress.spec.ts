import { resolveTypedStoreAddress } from './resolveTypedStoreAddress';

jest.mock('../config/environment', () => ({
  environment: { apiUrl: 'https://api.test' },
}));

jest.mock('./locationAddressMatch', () => ({
  findMatchedStateNameForCountry: jest.fn(async (state: string) => state),
  findMatchedCityName: jest.fn(async (city: string) => city),
}));

jest.mock('./countryStateCityLoader', () => ({
  getCountryStateCity: jest.fn(async () => ({
    State: {
      getStatesOfCountry: () => [{ name: 'Ontario', isoCode: 'ON' }],
    },
  })),
}));

describe('resolveTypedStoreAddress', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('returns null for a query shorter than 3 characters without calling Places', async () => {
    await expect(resolveTypedStoreAddress('ab', 'CA')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns null when Places has no prediction', async () => {
    fetchMock.mockResolvedValueOnce({
      json: async () => ({ success: true, predictions: [] }),
    });
    await expect(
      resolveTypedStoreAddress('123 Example', 'CA')
    ).resolves.toBeNull();
  });

  it('rejects a resolved place whose country does not match signup', async () => {
    fetchMock
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          predictions: [{ place_id: 'place-1' }],
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          result: {
            country_code: 'CM',
            state: 'Littoral',
            city: 'Douala',
            address_line_1: '1 Rue Test',
          },
        }),
      });

    await expect(
      resolveTypedStoreAddress('1 Rue Test', 'CA')
    ).resolves.toBeNull();
  });

  it('aligns a typed address to the signup country dropdown values', async () => {
    fetchMock
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          predictions: [{ place_id: 'place-1' }],
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          success: true,
          result: {
            country_code: 'CA',
            state: 'Ontario',
            city: 'Toronto',
            postal_code: 'M5V 2T6',
            address_line_1: '123 Example St',
          },
        }),
      });

    await expect(
      resolveTypedStoreAddress('123 Example', 'ca')
    ).resolves.toEqual({
      street: '123 Example St',
      region: 'Ontario',
      city: 'Toronto',
      postalCode: 'M5V 2T6',
      country: 'CA',
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain('country=CA');
  });
});
