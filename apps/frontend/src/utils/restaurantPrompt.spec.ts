import {
  isCookedFoodItem,
  markRestaurantPromptSeen,
  maybePromptRestaurantAfterCookedFoodAdd,
  resetRestaurantPromptMemory,
  subscribeRestaurantPrompt,
  type RestaurantPromptRequest,
} from './restaurantPrompt';

function client(opts: { isRestaurant?: boolean | null; item?: unknown; fail?: boolean }) {
  return {
    request: jest.fn(async (q: string) => {
      if (opts.fail) throw new Error('network');
      if (q.includes('ItemCookedFoodFlag')) return { items_by_pk: opts.item ?? null };
      return {
        business_locations_by_pk:
          opts.isRestaurant === null ? null : { is_restaurant: opts.isRestaurant ?? false, cuisine_label: null },
      };
    }),
  };
}

describe('restaurant prompt after adding cooked food', () => {
  let seen: RestaurantPromptRequest[];
  let unsubscribe: () => void;

  beforeEach(() => {
    window.localStorage.clear();
    resetRestaurantPromptMemory();
    seen = [];
    unsubscribe = subscribeRestaurantPrompt((r) => seen.push(r));
  });
  afterEach(() => unsubscribe());

  it('recognizes cooked food by flag or by the Restaurant & Cooked Food category', () => {
    expect(isCookedFoodItem({ is_cooked_food: true })).toBe(true);
    expect(isCookedFoodItem({ item_sub_category: { item_category: { name: 'Restaurant & Cooked Food' } } })).toBe(true);
    expect(isCookedFoodItem({ item_sub_category: { item_category: { name: 'Food & Beverages' } } })).toBe(false);
    expect(isCookedFoodItem(null)).toBe(false);
  });

  it('prompts the owner when a cooked dish is added to a location that is not a restaurant', async () => {
    const c = client({ isRestaurant: false });
    const result = await maybePromptRestaurantAfterCookedFoodAdd({
      client: c,
      locationId: 'loc-1',
      locationName: 'Mama',
      item: { is_cooked_food: true },
      isOwner: true,
    });
    expect(result).toBe('prompted');
    expect(seen).toEqual([{ locationId: 'loc-1', locationName: 'Mama' }]);
    // Nothing is marked automatically: only reads were made.
    expect(c.request).toHaveBeenCalledTimes(1);
  });

  it('looks up the item when the caller only knows the item id', async () => {
    const c = client({ isRestaurant: false, item: { is_cooked_food: true } });
    await maybePromptRestaurantAfterCookedFoodAdd({ client: c, locationId: 'loc-1', itemId: 'item-1', isOwner: true });
    expect(seen).toHaveLength(1);
  });

  it('does not prompt for items that are not cooked food', async () => {
    const c = client({ isRestaurant: false });
    const result = await maybePromptRestaurantAfterCookedFoodAdd({
      client: c,
      locationId: 'loc-1',
      item: { is_cooked_food: false, item_sub_category: { item_category: { name: 'Electronics' } } },
      isOwner: true,
    });
    expect(result).toBe('skipped');
    expect(c.request).not.toHaveBeenCalled();
  });

  it('does not prompt when the location is already a restaurant', async () => {
    await maybePromptRestaurantAfterCookedFoodAdd({
      client: client({ isRestaurant: true }),
      locationId: 'loc-1',
      item: { is_cooked_food: true },
      isOwner: true,
    });
    expect(seen).toHaveLength(0);
  });

  it('does not prompt delegates or admins viewing another business', async () => {
    const c = client({ isRestaurant: false });
    await maybePromptRestaurantAfterCookedFoodAdd({ client: c, locationId: 'loc-1', item: { is_cooked_food: true }, isOwner: false });
    expect(c.request).not.toHaveBeenCalled();
    expect(seen).toHaveLength(0);
  });

  it('asks only once per location', async () => {
    const c = client({ isRestaurant: false });
    await maybePromptRestaurantAfterCookedFoodAdd({ client: c, locationId: 'loc-1', item: { is_cooked_food: true }, isOwner: true });
    markRestaurantPromptSeen('loc-1');
    await maybePromptRestaurantAfterCookedFoodAdd({ client: c, locationId: 'loc-1', item: { is_cooked_food: true }, isOwner: true });
    await maybePromptRestaurantAfterCookedFoodAdd({ client: c, locationId: 'loc-2', item: { is_cooked_food: true }, isOwner: true });
    expect(seen.map((r) => r.locationId)).toEqual(['loc-1', 'loc-2']);
  });

  it('never throws when the read fails', async () => {
    await expect(
      maybePromptRestaurantAfterCookedFoodAdd({
        client: client({ fail: true }),
        locationId: 'loc-1',
        item: { is_cooked_food: true },
        isOwner: true,
      })
    ).resolves.toBe('skipped');
  });
});
