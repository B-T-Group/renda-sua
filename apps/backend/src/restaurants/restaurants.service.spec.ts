import {
  RESTAURANT_DIRECTORY_GQL,
  RESTAURANT_MENU_GQL,
  RESTAURANT_PAGE_DETAILS_GQL,
  RestaurantsService,
} from './restaurants.service';

const LOC_A = '11111111-1111-4111-8111-111111111111';
const LOC_B = '22222222-2222-4222-8222-222222222222';
const FOOD_WHERE = { marker: 'food-lane' };
const SHOP_WHERE = { marker: 'shop-lane' };

function location(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    business_id: `biz-${id.slice(0, 1)}`,
    name: `Resto ${id.slice(0, 1)}`,
    logo_url: null,
    cuisine_label: 'Cameroonian',
    is_restaurant: true,
    hours_confirmed: true,
    is_active: true,
    operating_hours: {
      monday: { open: '08:00', close: '20:00' },
      tuesday: { open: '08:00', close: '20:00' },
      wednesday: { open: '08:00', close: '20:00' },
      thursday: { open: '08:00', close: '20:00' },
      friday: { open: '08:00', close: '20:00' },
      saturday: { open: '08:00', close: '20:00' },
      sunday: { open: '08:00', close: '20:00' },
    },
    business: {
      name: 'Biz',
      is_verified: true,
      can_accept_orders: true,
      is_storefront_visible: true,
      reliability_tier: 'ok',
    },
    address: { city: 'Douala', state: 'Littoral', country: 'CM', latitude: 4, longitude: 9 },
    ...over,
  };
}

function dishRow(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    item_id: `item-${id}`,
    selling_price: 1000,
    commission_bps: 1000,
    item: {
      name: `Dish ${id}`,
      currency: 'XAF',
      is_cooked_food: true,
      pay_at_pickup_enabled: false,
      item_sub_category: { id: 'sub-1', name: 'Mains' },
    },
    ...over,
  };
}

function setup(responses: { directory?: any[]; page?: any[]; menu?: any }) {
  const hasura = {
    executeQuery: jest.fn().mockImplementation(async (query: string) => {
      if (query === RESTAURANT_DIRECTORY_GQL) return { business_locations: responses.directory ?? [] };
      if (query === RESTAURANT_PAGE_DETAILS_GQL) return { business_locations: responses.page ?? [] };
      if (query === RESTAURANT_MENU_GQL) return responses.menu ?? {};
      throw new Error('unexpected query');
    }),
  };
  const inventory = {
    resolveFoodLaneScope: jest
      .fn()
      .mockResolvedValue({ where: FOOD_WHERE, origin: null, region: null }),
    resolveLocationShopLaneWhere: jest.fn().mockResolvedValue(SHOP_WHERE),
    distanceWithinShopperRegion: jest.fn().mockReturnValue(null),
    activeDealsForInventoryIds: jest.fn().mockResolvedValue({}),
  };
  const cache = {
    getGeneration: jest.fn().mockResolvedValue(7),
    getOrCompute: jest.fn().mockImplementation(async (_k: string, compute: () => any) => compute()),
  };
  const delivery = { getTimezone: jest.fn().mockResolvedValue('Africa/Douala') };
  const service = new RestaurantsService(
    hasura as any,
    inventory as any,
    cache as any,
    delivery as any
  );
  return { service, hasura, inventory, cache, delivery };
}

describe('RestaurantsService.listRestaurants', () => {
  it('lists restaurants in the market with bounded preview dishes and buyer prices', async () => {
    const { service, hasura, inventory } = setup({
      directory: [location(LOC_A), location(LOC_B, { name: 'Another' })],
      page: [
        {
          id: LOC_A,
          dishes: [dishRow('d1', { item: { ...dishRow('d1').item, pay_at_pickup_enabled: true } })],
          pickup_item: [{ id: 'd1' }],
          dish_count: { aggregate: { count: 9 } },
        },
        { id: LOC_B, dishes: [dishRow('d2')], pickup_item: [], dish_count: { aggregate: { count: 1 } } },
      ],
    });

    const page = await service.listRestaurants({ country_code: 'cm', q: ' ndolé ' });

    expect(inventory.resolveFoodLaneScope).toHaveBeenCalledWith(
      expect.objectContaining({ country_code: 'CM' })
    );
    const [, dirVars] = hasura.executeQuery.mock.calls[0];
    expect(dirVars.limit).toBe(500);
    expect(JSON.stringify(dirVars.where)).toContain('"is_restaurant":{"_eq":true}');
    expect(JSON.stringify(dirVars.where)).toContain('%ndolé%');
    // One query for the whole page (no N+1), preview limit 4.
    const pageCalls = hasura.executeQuery.mock.calls.filter((c) => c[0] === RESTAURANT_PAGE_DETAILS_GQL);
    expect(pageCalls).toHaveLength(1);
    expect(pageCalls[0][1]).toMatchObject({ ids: [LOC_B, LOC_A], n: 4, w: FOOD_WHERE });
    expect(inventory.activeDealsForInventoryIds).toHaveBeenCalledTimes(1);

    expect(page.total).toBe(2);
    const a = page.restaurants.find((r) => r.business_location_id === LOC_A)!;
    expect(a.cuisine_label).toBe('Cameroonian');
    expect(a.dish_count).toBe(9);
    expect(a.order_modes).toEqual({ delivery: true, pickup: true, eat_in: true });
    expect(a.preview_dishes[0].client_price).toBeGreaterThan(1000);
    expect(JSON.stringify(page)).not.toContain('selling_price');
    expect(JSON.stringify(page)).not.toContain('commission_bps');
    const b = page.restaurants.find((r) => r.business_location_id === LOC_B)!;
    expect(b.order_modes).toEqual({ delivery: true, pickup: false, eat_in: false });
  });

  it('drops demoted businesses and pages after ranking', async () => {
    const { service, hasura } = setup({
      directory: [
        location(LOC_A, { business: { ...location(LOC_A).business, reliability_tier: 'suspend' } }),
        location(LOC_B),
      ],
      page: [],
    });
    const page = await service.listRestaurants({ country_code: 'CM', limit: '1', offset: '0' });
    expect(page.total).toBe(1);
    expect(page.restaurants.map((r) => r.business_location_id)).toEqual([LOC_B]);
    const pageCall = hasura.executeQuery.mock.calls.find((c) => c[0] === RESTAURANT_PAGE_DETAILS_GQL);
    expect(pageCall?.[1].ids).toEqual([LOC_B]);
  });

  it('returns an empty page for an unsupported market without querying locations', async () => {
    const { service, hasura, inventory } = setup({});
    inventory.resolveFoodLaneScope.mockResolvedValue(null);
    const page = await service.listRestaurants({ country_code: 'ZZ' });
    expect(page).toEqual({ restaurants: [], total: 0, limit: 20, offset: 0 });
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });

  it('caches by market only when there is no device origin', async () => {
    const { service, cache } = setup({ directory: [] });
    await service.listRestaurants({ country_code: 'CM' });
    expect(cache.getOrCompute).toHaveBeenCalledWith(
      'restaurants:v1:g7:CM:::20:0',
      expect.any(Function),
      { ttlSeconds: 60 }
    );
    cache.getOrCompute.mockClear();
    await service.listRestaurants({ country_code: 'CM', origin_lat: 4, origin_lng: 9 });
    await service.listRestaurants({});
    expect(cache.getOrCompute).not.toHaveBeenCalled();
  });
});

describe('RestaurantsService.getMenu', () => {
  it('returns the header and dishes grouped by subcategory with store-page rules', async () => {
    const { service, hasura, inventory } = setup({
      menu: {
        business_locations_by_pk: location(LOC_A),
        business_inventory: [
          dishRow('d1', { item: { ...dishRow('d1').item, item_sub_category: { id: 's2', name: 'Grill' } } }),
          dishRow('d2'),
          dishRow('d3', { item: { ...dishRow('d3').item, item_sub_category: null } }),
        ],
      },
    });
    const menu = await service.getMenu(LOC_A);
    expect(inventory.resolveFoodLaneScope).toHaveBeenCalledWith(
      expect.objectContaining({ business_location_id: LOC_A })
    );
    const [, vars] = hasura.executeQuery.mock.calls[0];
    expect(vars).toMatchObject({ id: LOC_A, w: FOOD_WHERE, limit: 300, drinkLimit: 100 });
    expect(JSON.stringify(vars.wDrinks)).toContain('"marker":"shop-lane"');
    expect(JSON.stringify(vars.wDrinks)).toContain('_iregex');
    expect(menu?.restaurant.dish_count).toBe(3);
    // 'Mains' and 'Grill' are aliases of the fixed Main Dishes and Grills & BBQ sections.
    expect(menu?.sections.map((s) => s.name)).toEqual(['Main Dishes', 'Grills & BBQ', null]);
    expect(JSON.stringify(menu)).not.toContain('selling_price');
  });

  it('adds shop drinks and alcohol (kept in their categories) as Drinks & Juices and Alcohol sections', async () => {
    const shopRow = (id: string, cat: string, sub: string) =>
      dishRow(id, {
        item: {
          ...dishRow(id).item,
          name: `Shop ${id}`,
          is_cooked_food: false,
          item_sub_category: { id: `sub-${id}`, name: sub, item_category: { name: cat } },
        },
      });
    const { service, inventory } = setup({
      menu: {
        business_locations_by_pk: location(LOC_A),
        business_inventory: [
          dishRow('d1', { item: { ...dishRow('d1').item, item_sub_category: { id: 's3', name: 'Main Dishes' } } }),
        ],
        drinks: [
          shopRow('w1', 'Beverages', 'Wine'),
          shopRow('c1', 'Boissons', 'Sodas'),
          shopRow('x1', 'Cuisine', 'Accessoires de boisson'),
        ],
      },
    });
    const menu = await service.getMenu(LOC_A);
    expect(menu?.sections.map((s) => s.key)).toEqual(['mains', 'drinks', 'alcohol']);
    expect(menu?.sections[2].dishes.map((d) => d.inventory_item_id)).toEqual(['w1']);
    expect(menu?.sections[2].dishes[0].is_alcohol).toBe(true);
    expect(menu?.sections[1].dishes.map((d) => d.inventory_item_id)).toEqual(['c1']);
    expect(menu?.restaurant.dish_count).toBe(1);
    expect(inventory.activeDealsForInventoryIds).toHaveBeenCalledWith(['d1', 'w1', 'c1', 'x1']);
  });

  it.each([
    ['not a uuid', 'abc', {}],
    ['hidden storefront', LOC_A, { business_locations_by_pk: location(LOC_A, { business: { ...location(LOC_A).business, is_storefront_visible: false } }), business_inventory: [dishRow('d1')] }],
    ['inactive location', LOC_A, { business_locations_by_pk: location(LOC_A, { is_active: false }), business_inventory: [dishRow('d1')] }],
    ['no dishes', LOC_A, { business_locations_by_pk: location(LOC_A), business_inventory: [] }],
  ])('returns null for %s', async (_label, id, menu) => {
    const { service } = setup({ menu });
    await expect(service.getMenu(id as string)).resolves.toBeNull();
  });
});
