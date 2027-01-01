import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PreSignupAddressStep from './PreSignupAddressStep';
import type { PresignupStoreLocation } from './presignupStorage';

const mockGetCurrentLocation = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: 'en' },
  }),
}));
jest.mock('../../../hooks/useCurrentLocation', () => ({
  useCurrentLocation: () => ({ getCurrentLocation: mockGetCurrentLocation }),
}));
const mockCsc = {
  State: { getStatesOfCountry: () => [] },
  City: { getCitiesOfState: () => [] },
};
jest.mock('../../../hooks/useCountryStateCity', () => ({
  useCountryStateCity: () => ({ module: mockCsc }),
}));
jest.mock('../../../utils/countryStateCityLoader', () => ({
  getCountryStateCity: async () => mockCsc,
}));
jest.mock('../../../utils/locationAddressMatch', () => ({
  findCountryCodeFromGeocodeName: async () => '',
  findMatchedStateNameForCountry: async (_c: string, s: string) => s,
  findMatchedCityName: async (_c: string, _s: string, c: string) => c,
}));

const address = {
  formatted_address: '100 Queen Street West, Toronto, ON M5H 2N2, Canada',
  address_line_1: '100 Queen Street West',
  city: 'Toronto',
  state: 'Ontario',
  postal_code: 'M5H 2N2',
  country: 'Canada',
  country_code: 'CA',
  latitude: 43.6534,
  longitude: -79.3839,
};

describe('PreSignupAddressStep', () => {
  let latest: PresignupStoreLocation | null;

  function Harness({ country }: { country: string }) {
    const [value, setValue] = useState<PresignupStoreLocation | null>(null);
    return (
      <PreSignupAddressStep
        country={country}
        value={value}
        onChange={(next) => {
          latest = next;
          setValue(next);
        }}
      />
    );
  }

  beforeEach(() => {
    latest = null;
    mockGetCurrentLocation.mockReset();
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      let body: unknown = { success: true };
      if (url.includes('/locations/supported-countries')) {
        body = {
          countries: [
            { code: 'CA', marketRegion: 'other', postalCodeRequired: true },
            { code: 'CM', marketRegion: 'africa', postalCodeRequired: false },
          ],
        };
      } else if (url.includes('/google/places-autocomplete')) {
        body = {
          success: true,
          predictions: [
            { place_id: 'p1', description: address.formatted_address },
          ],
        };
      } else if (url.includes('/google/place-details')) {
        body = { success: true, result: address };
      }
      return { ok: true, json: async () => body } as Response;
    }) as jest.Mock;
  });

  const autocompleteCalls = () =>
    (global.fetch as jest.Mock).mock.calls.filter(([url]) =>
      String(url).includes('/google/places-autocomplete')
    );

  it('debounces suggestions, fills the address and coordinates, and clears coordinates on edit', async () => {
    render(<Harness country="CA" />);
    const input = screen.getByTestId('presignup-store-street');
    fireEvent.change(input, { target: { value: '100' } });
    fireEvent.change(input, { target: { value: '100 Q' } });
    fireEvent.change(input, { target: { value: '100 Queen' } });
    fireEvent.click(await screen.findByText(address.formatted_address));

    await waitFor(() =>
      expect(latest).toEqual({
        street: '100 Queen Street West',
        city: 'Toronto',
        region: 'Ontario',
        postal_code: 'M5H 2N2',
        latitude: 43.6534,
        longitude: -79.3839,
      })
    );
    expect(autocompleteCalls()).toHaveLength(1);
    expect(screen.getByTestId('presignup-store-postal')).toBeTruthy();

    fireEvent.change(screen.getByTestId('presignup-store-street'), {
      target: { value: 'Another street' },
    });
    expect(latest.latitude).toBeUndefined();
    expect(latest.longitude).toBeUndefined();
  });

  it('fills the current location and hides postal code in Cameroon', async () => {
    mockGetCurrentLocation.mockResolvedValue({
      latitude: 4.0511,
      longitude: 9.7061,
      street: 'Rue Joss',
      address: 'Rue Joss, Douala',
      city: 'Douala',
      state: 'Littoral',
      countryCode: 'CM',
    });
    render(<Harness country="CM" />);
    fireEvent.click(screen.getByText('Use my current location'));
    await waitFor(() => expect(latest?.street).toBe('Rue Joss'));
    expect(latest?.latitude).toBe(4.0511);
    expect(latest?.longitude).toBe(9.7061);
    expect(screen.queryByTestId('presignup-store-postal')).toBeNull();
  });

  it('allows manual entry when location permission is denied', async () => {
    mockGetCurrentLocation.mockRejectedValue(
      new Error('Location permission denied')
    );
    render(<Harness country="CM" />);
    fireEvent.click(screen.getByText('Use my current location'));
    expect(
      await screen.findByText(
        'Location access is off. You can enter your address manually.'
      )
    ).toBeTruthy();
    fireEvent.change(screen.getByTestId('presignup-store-street'), {
      target: { value: 'Rue 1' },
    });
    expect(latest?.street).toBe('Rue 1');
    expect(screen.getByTestId('presignup-store-city')).toBeTruthy();
  });
it('pauses suggestions after a rate limit and keeps manual entry available', async () => {
    const original = global.fetch as jest.Mock;
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/google/places-autocomplete')) {
        return {
          ok: false,
          status: 429,
          headers: { get: (name: string) => (name === 'Retry-After' ? '30' : null) },
          json: async () => ({ message: 'Too many requests' }),
        } as unknown as Response;
      }
      return original(input);
    }) as jest.Mock;

    try {
      render(<Harness country="CA" />);
      const input = screen.getByTestId('presignup-store-street');
      fireEvent.change(input, { target: { value: '100 Queen' } });
      expect(
        await screen.findByText(
          'Address suggestions are temporarily unavailable. You can enter your address manually.'
        )
      ).toBeTruthy();
      expect(screen.queryByText(address.formatted_address)).toBeNull();
      expect(screen.getByTestId('presignup-store-city')).toBeTruthy();

      fireEvent.change(input, { target: { value: '200 King Street' } });
      fireEvent.change(screen.getByTestId('presignup-store-city'), {
        target: { value: 'Toronto' },
      });
      await new Promise((resolve) => setTimeout(resolve, 450));
      expect(autocompleteCalls()).toHaveLength(1);
      expect(latest?.street).toBe('200 King Street');
      expect(latest?.city).toBe('Toronto');

      clock.mockReturnValue(now + 31000);
      global.fetch = original;
      fireEvent.change(input, { target: { value: '100 Queen Street' } });
      expect(await screen.findByText(address.formatted_address)).toBeTruthy();
    } finally {
      clock.mockRestore();
    }
  });
});
