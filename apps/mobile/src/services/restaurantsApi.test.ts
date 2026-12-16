import { beforeEach, describe, expect, it, vi } from 'vitest';

const publicApiGet = vi.fn();
vi.mock('./publicApiClient', () => ({ publicApiGet: (...args: unknown[]) => publicApiGet(...args) }));

import {
  __resetRestaurantsCache,
  fetchRestaurantMenu,
  fetchRestaurants,
  peekRestaurantRow,
  peekRestaurantsPage,
  RestaurantNotFoundError,
  restaurantsParams,
} from './restaurantsApi';

const row = { business_location_id: 'loc-1', name: 'Chez Mama Afrika', preview_dishes: [] };

beforeEach(() => {
  __resetRestaurantsCache();
  publicApiGet.mockReset();
});

describe('restaurantsParams', () => {
  it('sends q only from 2 characters, upper-cases the market and rounds the origin', () => {
    expect(
      restaurantsParams({ q: ' n ', countryCode: 'cm', state: 'Centre', origin: { lat: 3.86666, lng: 11.51666 } })
    ).toEqual({
      q: undefined,
      limit: 20,
      offset: undefined,
      country_code: 'CM',
      state: 'Centre',
      origin_lat: '3.867',
      origin_lng: '11.517',
    });
    expect(restaurantsParams({ q: 'ndolé' }).q).toBe('ndolé');
  });
});

describe('fetchRestaurants', () => {
  it('calls GET /restaurants once and serves the cached page after that', async () => {
    publicApiGet.mockResolvedValue({ success: true, data: { restaurants: [row], total: 1, limit: 20, offset: 0 } });
    const q = { countryCode: 'CM', q: 'ndole' };
    const [a, b] = await Promise.all([fetchRestaurants(q), fetchRestaurants(q)]);
    await fetchRestaurants(q);
    expect(publicApiGet).toHaveBeenCalledTimes(1);
    expect(publicApiGet.mock.calls[0][0]).toBe('/restaurants');
    expect(publicApiGet.mock.calls[0][1]).toMatchObject({ q: 'ndole', country_code: 'CM' });
    expect(a).toBe(b);
    expect(peekRestaurantsPage(q)?.total).toBe(1);
    expect(peekRestaurantRow('loc-1')?.name).toBe('Chez Mama Afrika');
  });

  it('refetches when forced', async () => {
    publicApiGet.mockResolvedValue({ success: true, data: { restaurants: [], total: 0, limit: 20, offset: 0 } });
    await fetchRestaurants({});
    await fetchRestaurants({}, { force: true });
    expect(publicApiGet).toHaveBeenCalledTimes(2);
  });

  it('does not cache failures', async () => {
    publicApiGet.mockRejectedValueOnce(new Error('boom'));
    await expect(fetchRestaurants({})).rejects.toThrow('boom');
    publicApiGet.mockResolvedValueOnce({ success: true, data: { restaurants: [], total: 0, limit: 20, offset: 0 } });
    await expect(fetchRestaurants({})).resolves.toMatchObject({ total: 0 });
  });
});

describe('fetchRestaurantMenu', () => {
  it('loads the menu once and keeps its header row', async () => {
    publicApiGet.mockResolvedValue({ success: true, data: { restaurant: row, sections: [] } });
    await fetchRestaurantMenu('loc-1');
    await fetchRestaurantMenu('loc-1');
    expect(publicApiGet).toHaveBeenCalledTimes(1);
    expect(publicApiGet.mock.calls[0][0]).toBe('/restaurants/loc-1/menu');
    expect(peekRestaurantRow('loc-1')).toEqual(row);
  });

  it('turns a 404 into RestaurantNotFoundError', async () => {
    publicApiGet.mockRejectedValue(new Error('HTTP 404'));
    await expect(fetchRestaurantMenu('loc-x')).rejects.toBeInstanceOf(RestaurantNotFoundError);
  });
});
