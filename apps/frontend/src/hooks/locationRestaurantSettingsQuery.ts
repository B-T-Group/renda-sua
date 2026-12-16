export interface LocationRestaurantSettings {
  is_restaurant: boolean;
  cuisine_label: string | null;
}

const LOCATION_RESTAURANT_SETTINGS = `
  query LocationRestaurantSettings($id: uuid!) {
    business_locations_by_pk(id: $id) {
      id
      is_restaurant
      cuisine_label
    }
  }
`;

/**
 * Reads is_restaurant / cuisine_label for one location. GET /business-items/locations
 * does not return these columns yet, so this is one small Hasura read by primary key.
 */
export async function readLocationRestaurantSettings(
  client: { request: <T>(q: string, v?: Record<string, unknown>) => Promise<T> },
  locationId: string
): Promise<LocationRestaurantSettings | null> {
  const data = await client.request<{
    business_locations_by_pk: { is_restaurant?: boolean | null; cuisine_label?: string | null } | null;
  }>(LOCATION_RESTAURANT_SETTINGS, { id: locationId });
  const row = data?.business_locations_by_pk;
  if (!row) return null;
  return {
    is_restaurant: row.is_restaurant === true,
    cuisine_label: row.cuisine_label ?? null,
  };
}

