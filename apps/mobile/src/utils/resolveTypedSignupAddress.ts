import { withAddressCooldown } from '../services/addressRateLimit';
import { publicApiGet } from '../services/publicApiClient';
import type { GeocodeApiResult, PlacePrediction } from '../types/googleMapsApi';
import { alignGeocodeToCscFields } from './addressRegionMatch';
import type { DeliveryAddressFormValue } from '../components/forms/DeliveryAddressForm';

/**
 * Resolves an address typed during signup without picking a suggestion:
 * top Places prediction for the typed text, then its place details.
 * Returns the updated address, or null when nothing usable was found.
 */
export async function resolveTypedSignupAddress(
  value: DeliveryAddressFormValue
): Promise<DeliveryAddressFormValue | null> {
  const text = value.address_line_1.trim();
  if (text.length < 3) return null;
  const country = (value.country || '').trim().toUpperCase();
  try {
    const pred = await withAddressCooldown('/google/places-autocomplete', () => publicApiGet<{
      success: boolean;
      predictions?: PlacePrediction[];
    }>('/google/places-autocomplete', {
      input: text,
      ...(country.length === 2 ? { country } : {}),
    }));
    const placeId = pred?.predictions?.[0]?.place_id;
    if (!placeId) return null;
    const det = await withAddressCooldown('/google/place-details', () => publicApiGet<{ success: boolean; result?: GeocodeApiResult }>(
      '/google/place-details',
      { place_id: placeId }
    ));
    if (!det?.success || !det.result) return null;
    const result = det.result;
    const aligned = await alignGeocodeToCscFields(result);
    if (country && aligned.country && aligned.country !== country) return null;
    const next: DeliveryAddressFormValue = {
      ...value,
      address_line_1:
        result.address_line_1 || result.formatted_address || value.address_line_1,
      country: value.country || aligned.country,
      state: aligned.state || value.state,
      city: aligned.city || value.city,
      postal_code: result.postal_code || value.postal_code,
    };
    if (!next.state || !next.city.trim()) return null;
    return next;
  } catch {
    return null;
  }
}
