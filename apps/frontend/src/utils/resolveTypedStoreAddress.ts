import { environment } from '../config/environment';
import {
  findMatchedCityName,
  findMatchedStateNameForCountry,
} from './locationAddressMatch';
import {
  AddressCooldownError,
  parseAddressRetryAfter,
  withAddressCooldown,
} from './addressRateLimit';
import { getCountryStateCity } from './countryStateCityLoader';

export interface ResolvedStoreAddress {
  street: string;
  region: string;
  city: string;
  postalCode: string;
  country: string;
}

interface PlaceDetailsResult {
  formatted_address?: string;
  address_line_1?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country_code?: string;
}

/**
 * Resolves an address the user typed without picking a suggestion:
 * top Places prediction for the typed text (restricted to the signup country),
 * then its place details, aligned to the state/city dropdown values.
 * Returns null when nothing usable was found.
 */
function fetchAddress(path: string, url: string): Promise<Response> {
  return withAddressCooldown(path, async () => {
    const res = await fetch(url);
    if (res.status === 429) {
      throw new AddressCooldownError(
        parseAddressRetryAfter(
          res.headers?.get('Retry-After'),
          res.headers?.get('Retry-After-short')
        )
      );
    }
    return res;
  });
}

export async function resolveTypedStoreAddress(
  text: string,
  country: string
): Promise<ResolvedStoreAddress | null> {
  const query = text.trim();
  if (query.length < 3) return null;
  const cc = (country || '').trim().toUpperCase();
  try {
    const q = new URLSearchParams({ input: query });
    if (cc) q.set('country', cc);
    const predRes = await fetchAddress(
      '/google/places-autocomplete',
      `${environment.apiUrl}/google/places-autocomplete?${q.toString()}`
    );
    const pred = (await predRes.json()) as {
      success?: boolean;
      predictions?: Array<{ place_id: string }>;
    };
    const placeId = pred?.predictions?.[0]?.place_id;
    if (!placeId) return null;
    const detRes = await fetchAddress(
      '/google/place-details',
      `${environment.apiUrl}/google/place-details?place_id=${encodeURIComponent(
        placeId
      )}`
    );
    const det = (await detRes.json()) as {
      success?: boolean;
      result?: PlaceDetailsResult;
    };
    if (!det?.success || !det.result) return null;
    const r = det.result;
    const placeCountry = (r.country_code || '').trim().toUpperCase();
    if (cc && placeCountry && placeCountry !== cc) return null;
    const targetCountry = cc || placeCountry;
    const stateName = targetCountry
      ? await findMatchedStateNameForCountry(r.state, targetCountry)
      : (r.state || '').trim();
    const { State } = await getCountryStateCity();
    const stateIso =
      targetCountry && stateName
        ? State.getStatesOfCountry(targetCountry).find(
            (s) => s.name === stateName
          )?.isoCode || ''
        : '';
    const cityName =
      targetCountry && stateIso
        ? await findMatchedCityName(r.city, targetCountry, stateIso)
        : (r.city || '').trim();
    if (!stateName || !cityName) return null;
    const street =
      (r.address_line_1 || '').trim() ||
      (r.formatted_address || '').split(',')[0]?.trim() ||
      query;
    return {
      street,
      region: stateName,
      city: cityName,
      postalCode: (r.postal_code || '').trim(),
      country: targetCountry,
    };
  } catch {
    return null;
  }
}
