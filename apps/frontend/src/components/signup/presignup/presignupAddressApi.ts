import { environment } from '../../../config/environment';
import {
  AddressCooldownError,
  parseAddressRetryAfter,
  withAddressCooldown,
} from '../../../utils/addressRateLimit';
import { isAfricanMarketCountry } from '../../../constants/marketCountries';

export interface SignupPlacePrediction {
  place_id: string;
  description: string;
}

export interface SignupPlaceAddress {
  formatted_address: string;
  address_line_1?: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  country_code?: string;
  latitude?: number;
  longitude?: number;
}

export interface SignupPostalCountry {
  code: string;
  postalCodeRequired?: boolean;
  marketRegion?: 'africa' | 'other';
}

async function getPublic<T>(
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal
): Promise<T> {
  return withAddressCooldown(path, async () => {
    const query = new URLSearchParams(params).toString();
    const base = environment.apiUrl.replace(/\/$/, '');
    const res = await fetch(base + path + (query ? '?' + query : ''), {
      headers: { Accept: 'application/json', 'X-Client-Platform': 'web' },
      signal,
    });
    if (res.status === 429) {
      throw new AddressCooldownError(
        parseAddressRetryAfter(
          res.headers?.get('Retry-After'),
          res.headers?.get('Retry-After-short')
        )
      );
    }
    if (!res.ok) throw new Error('Address lookup failed');
    return (await res.json()) as T;
  });
}

export async function fetchSignupPredictions(
  input: string,
  country: string,
  signal?: AbortSignal
): Promise<SignupPlacePrediction[]> {
  const params: Record<string, string> = { input: input.trim().slice(0, 255) };
  if (country.trim().length === 2)
    params.country = country.trim().toUpperCase();
  const res = await getPublic<{
    success: boolean;
    predictions?: SignupPlacePrediction[];
  }>('/google/places-autocomplete', params, signal);
  return res.success && Array.isArray(res.predictions) ? res.predictions : [];
}

export async function fetchSignupPlace(
  placeId: string,
  signal?: AbortSignal
): Promise<SignupPlaceAddress | null> {
  const res = await getPublic<{
    success: boolean;
    result?: SignupPlaceAddress;
  }>('/google/place-details', { place_id: placeId }, signal);
  return res.success && res.result ? res.result : null;
}

let countriesPromise: Promise<SignupPostalCountry[]> | null = null;

export function getSignupPostalCountries(): Promise<SignupPostalCountry[]> {
  if (!countriesPromise) {
    countriesPromise = getPublic<{ countries?: SignupPostalCountry[] }>(
      '/locations/supported-countries',
      {}
    )
      .then((res) => res.countries ?? [])
      .catch((err) => {
        countriesPromise = null;
        throw err;
      });
  }
  return countriesPromise;
}

export function hideSignupPostalCode(
  country: string | null | undefined,
  countries: SignupPostalCountry[] = []
): boolean {
  const code = (country || '').trim().toUpperCase();
  const config = countries.find((c) => c.code?.toUpperCase() === code);
  if (code === 'CA' || config?.postalCodeRequired) return false;
  if (config?.marketRegion) return config.marketRegion === 'africa';
  return isAfricanMarketCountry(code);
}
