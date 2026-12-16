import { InventoryItemsService } from './inventory-items.service';

/** Cooked food lives only in the Food section (2026-12-16). */
describe('InventoryItemsService restaurant lane (additive)', () => {
  function serviceWith(seedItem: Record<string, unknown>) {
    let similarWhere: Record<string, unknown> | undefined;
    const hasura = {
      executeQuery: jest.fn().mockImplementation(async (query: string, vars: any) => {
        if (query.includes('GetItemTags')) {
          return {
            business_inventory_by_pk: {
              item_id: 'item-1',
              item: { export_available: false, item_tags: [{ tag_id: 'tag-1' }], ...seedItem },
            },
          };
        }
        if (query.includes('GetSimilarInventoryItems')) {
          similarWhere = vars.where;
          return { business_inventory: [] };
        }
        return {};
      }),
    };
    const service = new InventoryItemsService(
      hasura as any,
      { getUser: jest.fn().mockRejectedValue(new Error('anonymous')) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    return { service, similar: () => JSON.stringify(similarWhere) };
  }

  it('similar items for a Shop item exclude cooked food', async () => {
    const { service, similar } = serviceWith({ is_cooked_food: false });
    await service.getSimilarInventoryItems('inv-1');
    expect(similar()).toContain('"_not":{"_or":[{"item":{"is_cooked_food":{"_eq":true}}}');
    expect(similar()).toContain('Restaurant & Cooked Food');
  });

  it('similar items for a cooked dish keep the previous filter (no exclusion)', async () => {
    const { service, similar } = serviceWith({
      is_cooked_food: false,
      item_sub_category: { item_category: { name: 'Restaurant & Cooked Food' } },
    });
    await service.getSimilarInventoryItems('inv-1');
    expect(similar()).not.toContain('"_not"');
  });

  it('resolveFoodLaneScope with a location id uses store-page rules: food lane, no caller geo', async () => {
    const { service } = serviceWith({});
    const scope = await service.resolveFoodLaneScope({
      business_location_id: '11111111-1111-4111-8111-111111111111',
      country_code: 'CA',
    });
    const json = JSON.stringify(scope?.where);
    expect(json).toContain('"business_location_id":{"_eq":"11111111-1111-4111-8111-111111111111"}');
    expect(json).toContain('"name":{"_eq":"Restaurant & Cooked Food"}');
    expect(json).toContain('"is_storefront_visible":{"_eq":true}');
    expect(json).toContain('"moderation_status":{"_eq":"approved"}');
    expect(json).not.toContain('"country":{"_eq":"CA"}');
    expect(scope?.origin).toBeNull();
  });

  it('resolveLocationShopLaneWhere is the store-page Shop lane for one location (cooked food excluded)', async () => {
    const { service } = serviceWith({});
    const where = await service.resolveLocationShopLaneWhere('11111111-1111-4111-8111-111111111111');
    const json = JSON.stringify(where);
    expect(json).toContain('"business_location_id":{"_eq":"11111111-1111-4111-8111-111111111111"}');
    expect(json).toContain('"_not":{"_or":[{"item":{"is_cooked_food":{"_eq":true}}}');
    expect(json).toContain('"is_storefront_visible":{"_eq":true}');
    expect(json).toContain('"moderation_status":{"_eq":"approved"}');
    await expect(service.resolveLocationShopLaneWhere('  ')).resolves.toBeNull();
  });
});
