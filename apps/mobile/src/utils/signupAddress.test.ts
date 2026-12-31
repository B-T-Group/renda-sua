import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hideSignupPostalCode, signupAddressCopy } from './signupAddress';
import {
  fetchPlaceDetails,
  fetchPlacePredictions,
  reverseGeocodePublic,
} from '../services/googleMapsApi';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  publicGet: vi.fn(),
}));

vi.mock('../services/apiClient', () => ({ api: { get: mocks.get } }));
vi.mock('../services/publicApiClient', () => ({ publicApiGet: mocks.publicGet }));

describe('pre-signup address lookup', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.publicGet.mockReset();
  });

  it('hides postal codes according to country configuration and keeps Canada', () => {
    for (const code of ['CM', 'GA', 'CD', 'CI', 'SN']) {
      expect(
        hideSignupPostalCode(code, {
          marketRegion: 'africa',
          postalCodeRequired: false,
        })
      ).toBe(true);
      expect(hideSignupPostalCode(code)).toBe(true);
    }
    expect(
      hideSignupPostalCode('CA', {
        marketRegion: 'other',
        postalCodeRequired: true,
      })
    ).toBe(false);
    expect(hideSignupPostalCode('ca')).toBe(false);
    expect(
      hideSignupPostalCode('CM', {
        marketRegion: 'africa',
        postalCodeRequired: true,
      })
    ).toBe(false);
    expect(
      hideSignupPostalCode('XX', {
        marketRegion: 'africa',
        postalCodeRequired: false,
      })
    ).toBe(true);
  });

  it('uses only public endpoints for anonymous autocomplete, details and reverse geocoding', async () => {
    const result = {
      formatted_address: '100 Queen Street West, Toronto',
      address_line_1: '100 Queen Street West',
      city: 'Toronto',
      state: 'Ontario',
      country: 'Canada',
      country_code: 'CA',
      postal_code: 'M5H 2N2',
      latitude: 43.6534,
      longitude: -79.3839,
    };
    mocks.publicGet
      .mockResolvedValueOnce({
        success: true,
        predictions: [{ place_id: 'p1', description: '100 Queen Street West' }],
      })
      .mockResolvedValueOnce({ success: true, result })
      .mockResolvedValueOnce({ success: true, result });

    await expect(
      fetchPlacePredictions('100 Queen', 'ca', true)
    ).resolves.toHaveLength(1);
    await expect(fetchPlaceDetails('p1', true)).resolves.toEqual(result);
    await expect(reverseGeocodePublic(43.6534, -79.3839)).resolves.toEqual(
      result
    );

    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.publicGet).toHaveBeenCalledTimes(3);
    expect(mocks.publicGet.mock.calls[0][0]).toContain('country=CA');
    expect(mocks.publicGet.mock.calls[1][0]).toBe(
      '/google/place-details?place_id=p1'
    );
    expect(mocks.publicGet.mock.calls[2]).toEqual([
      '/google/geocode',
      { lat: 43.6534, lng: -79.3839 },
    ]);
  });

  it('provides a non-blocking manual fallback message', () => {
    expect(signupAddressCopy(true).denied).toContain(
      'saisir votre adresse manuellement'
    );
    expect(signupAddressCopy(false).denied).toContain('manually');
  });
});
