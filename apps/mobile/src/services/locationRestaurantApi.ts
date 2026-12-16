/**
 * Owner-only restaurant settings of a business location (is_restaurant, cuisine_label).
 *
 * Read through Hasura with the business role: its select permission only returns the
 * owner's own locations, so a delegate gets null and never sees the restaurant controls.
 * Written through PATCH /business-items/locations/:id (owner-only on the server too).
 * A small shared cache keeps the settings screen and the add-item prompt on one request.
 */
import { gql } from '@apollo/client';
import { getClient } from './apolloClient';
import { businessApi } from './businessApi';
import { normalizeCuisineLabel } from '../utils/restaurants';

export interface LocationRestaurantSettings {
  is_restaurant: boolean;
  cuisine_label: string | null;
}

const GET_LOCATION_RESTAURANT = gql`
  query LocationRestaurant($id: uuid!) {
    business_locations_by_pk(id: $id) {
      id
      is_restaurant
      cuisine_label
    }
  }
`;

const cache = new Map<string, Promise<LocationRestaurantSettings | null>>();

export function fetchLocationRestaurant(
  locationId: string,
  opts: { force?: boolean } = {}
): Promise<LocationRestaurantSettings | null> {
  const id = locationId.trim();
  if (!id) return Promise.resolve(null);
  const hit = cache.get(id);
  if (hit && !opts.force) return hit;
  const pending = getClient()
    .query<{
      business_locations_by_pk: { id: string; is_restaurant: boolean | null; cuisine_label: string | null } | null;
    }>({ query: GET_LOCATION_RESTAURANT, variables: { id }, fetchPolicy: 'network-only' })
    .then((res) => {
      const row = res.data?.business_locations_by_pk;
      if (!row) return null;
      return { is_restaurant: row.is_restaurant === true, cuisine_label: row.cuisine_label ?? null };
    })
    .catch((e: unknown) => {
      cache.delete(id);
      throw e;
    });
  cache.set(id, pending);
  return pending;
}

export async function saveLocationRestaurant(
  locationId: string,
  next: { is_restaurant?: boolean; cuisine_label?: string | null }
): Promise<LocationRestaurantSettings> {
  const body: { is_restaurant?: boolean; cuisine_label?: string | null } = {};
  if (next.is_restaurant !== undefined) body.is_restaurant = next.is_restaurant;
  // A blank cuisine clears it on the server.
  if (next.cuisine_label !== undefined) body.cuisine_label = normalizeCuisineLabel(next.cuisine_label) ?? '';
  const res = await businessApi.locations.update(locationId, body);
  if (res && res.success === false) throw new Error('Failed to save');
  const prev = await (cache.get(locationId) ?? Promise.resolve(null)).catch(() => null);
  const row = res?.data?.business_location;
  const saved: LocationRestaurantSettings = {
    is_restaurant: row?.is_restaurant ?? next.is_restaurant ?? prev?.is_restaurant ?? false,
    cuisine_label:
      row && row.cuisine_label !== undefined
        ? row.cuisine_label ?? null
        : next.cuisine_label !== undefined
          ? normalizeCuisineLabel(next.cuisine_label)
          : prev?.cuisine_label ?? null,
  };
  cache.set(locationId, Promise.resolve(saved));
  return saved;
}

/** Tests only. */
export function __resetLocationRestaurantCache(): void {
  cache.clear();
}
