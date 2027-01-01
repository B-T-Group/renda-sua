import { api } from './apiClient';
import {
  isAddressRateLimited,
  withAddressCooldown,
} from './addressRateLimit';
import { publicApiGet } from './publicApiClient';
import type { GeocodeApiResult, PlacePrediction } from '../types/googleMapsApi';

/** One unauthenticated reverse-geocode request for signup before account creation. */
export async function reverseGeocodePublic(lat: number, lng: number): Promise<GeocodeApiResult | null> {
  const res = await withAddressCooldown('/google/geocode', () =>
    publicApiGet<{ success: boolean; result?: GeocodeApiResult }>(
      '/google/geocode',
      { lat, lng }
    )
  );
  return res?.success && res.result ? res.result : null;
}

export async function reverseGeocode(lat: number, lng: number): Promise<GeocodeApiResult | null> {
  const path = `/google/geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`;
  // Try authenticated first (faster path for logged-in users); fall back to public for signup.
  try {
    const res = await withAddressCooldown(path, () =>
      api.get<{
        success: boolean;
        result?: GeocodeApiResult;
        error?: string;
      }>(path)
    );
    if (res?.success && res.result) return res.result;
  } catch (error) {
    // Do not repeat a rate-limited lookup through the public endpoint.
    if (isAddressRateLimited(error)) throw error;
    // Fall through to public path
  }
  const res = await withAddressCooldown(path, () =>
    publicApiGet<{ success: boolean; result?: GeocodeApiResult; error?: string }>(path)
  );
  if (!res?.success || !res.result) return null;
  return res.result;
}

export async function fetchPlacePredictions(input: string, country?: string, anonymous = false): Promise<PlacePrediction[]> {
  const q = new URLSearchParams({ input: input.trim() });
  if (country && country.trim().length === 2) {
    q.set('country', country.trim().toUpperCase());
  }
  const path = `/google/places-autocomplete?${q.toString()}`;
  const res = await withAddressCooldown(path, () =>
    anonymous
      ? publicApiGet<{ success: boolean; predictions?: PlacePrediction[] }>(path)
      : api.get<{
          success: boolean;
          predictions?: PlacePrediction[];
        }>(path)
  );
  if (!res?.success || !Array.isArray(res.predictions)) return [];
  return res.predictions;
}

export async function fetchPlaceDetails(placeId: string, anonymous = false): Promise<GeocodeApiResult | null> {
  const path = `/google/place-details?place_id=${encodeURIComponent(placeId)}`;
  const res = await withAddressCooldown(path, () =>
    anonymous
      ? publicApiGet<{ success: boolean; result?: GeocodeApiResult; error?: string }>(path)
      : api.get<{
          success: boolean;
          result?: GeocodeApiResult;
          error?: string;
        }>(path)
  );
  if (!res?.success || !res.result) return null;
  return res.result;
}
