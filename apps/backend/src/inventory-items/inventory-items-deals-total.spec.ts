jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../addresses/addresses.service', () => ({
  AddressesService: class AddressesService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { InventoryItemsService } from './inventory-items.service';

type Row = Record<string, unknown>;

function row(id: string, itemId = id): Row {
  return {
    id: `inv-${id}`,
    item_id: itemId,
    business_location_id: 'loc-1',
    computed_available_quantity: 5,
    selling_price: 1000,
    is_active: true,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    item: { id: itemId, name: id, item_tags: [] },
    business_location: { id: 'loc-1' },
  };
}

describe('InventoryItemsService deals sort total', () => {
  function createService(rows: Row[], deals: Record<string, unknown>, catalogCount: number) {
    const service = new InventoryItemsService(
      {} as any,
      { getUser: jest.fn().mockRejectedValue(new Error('anonymous')) } as any,
      {} as any,
      {} as any,
      { normalizeSearchQuery: (q: string) => q.trim(), isEmbeddingsSearchEnabled: () => false } as any,
      {} as any
    );
    jest.spyOn(service as any, 'countDistinctCatalogItemIds').mockResolvedValue(catalogCount);
    jest.spyOn(service as any, 'fetchAllCatalogInventoryRows').mockResolvedValue(rows);
    jest
      .spyOn(service as any, 'attachPaymentsEnabledToItemsAsync')
      .mockImplementation(async (items: unknown) => items);
    jest.spyOn(service as any, 'getViewCountsByInventoryIds').mockResolvedValue({});
    jest.spyOn(service as any, 'getActiveDealsByInventoryIds').mockResolvedValue(deals);
    jest
      .spyOn(service as any, 'attachRatingAggregates')
      .mockImplementation(async (items: unknown) => items);
    jest
      .spyOn(service as any, 'attachLikeState')
      .mockImplementation(async (items: unknown) => items);
    jest.spyOn(service as any, 'getRelevanceSignalsFromPastOrders').mockResolvedValue({
      orderedInventoryIds: new Set<string>(),
      orderedItemIds: new Set<string>(),
      orderedBrandIds: new Set<string>(),
      orderedCategoryIds: new Set<number>(),
    });
    jest.spyOn(service as any, 'resolveTopLocationsOrigin').mockResolvedValue(null);
    return service;
  }

  const deal = { discount_type: 'percentage', discount_value: 20, end_at: '2099-01-01T00:00:00.000Z' };
  const catalog = [row('a'), row('b'), row('c'), row('d'), row('e')];

  async function list(service: InventoryItemsService, sort: string, extra: Record<string, unknown> = {}) {
    return (service as any).assembleInventoryListPage({
      where: { _and: [] },
      storeWhere: null,
      includeStoreMatches: false,
      page: 1,
      limit: 2,
      sort,
      food_only: false,
      clientId: null,
      country_code: 'CM',
      query: {},
      ...extra,
    });
  }

  it('counts only items with an active deal for sort=deals', async () => {
    const service = createService(catalog, { 'inv-b': deal, 'inv-d': deal }, 5);
    const result = await list(service, 'deals');
    expect(result.items.map((i: any) => i.item_id).sort()).toEqual(['b', 'd']);
    expect(result.total).toBe(2);
    expect(result.totalPages).toBe(1);
  });

  it('counts a deal item once when it is listed at several stores', async () => {
    const rows = [...catalog, row('b2', 'b')];
    const service = createService(rows, { 'inv-b': deal, 'inv-b2': deal }, 5);
    const result = await list(service, 'deals');
    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  it('returns total 0 on later pages when nothing is on deal', async () => {
    const service = createService(catalog, {}, 5);
    const result = await list(service, 'deals', { page: 2 });
    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.totalPages).toBe(0);
  });

  it('keeps the catalog total for other sorts', async () => {
    const service = createService(catalog, { 'inv-b': deal }, 5);
    const result = await list(service, 'relevance');
    expect(result.total).toBe(5);
    expect(result.totalPages).toBe(3);
  });
});
