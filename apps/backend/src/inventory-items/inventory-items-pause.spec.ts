jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: jest.fn(),
}));
import { InventoryItemsService } from './inventory-items.service';

describe('InventoryItemsService.getInventoryItemById pause state', () => {
  const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  async function load(
    businessPause: Record<string, unknown> = {},
    locationPause: Record<string, unknown> = {}
  ) {
    const row = {
      id: '11111111-1111-4111-8111-111111111111',
      business_location_id: 'loc-1',
      is_active: true,
      selling_price: 1000,
      item: {
        name: 'Shoes',
        moderation_status: 'approved',
        pay_at_pickup_enabled: false,
      },
      business_location: {
        id: 'loc-1',
        business_id: 'biz-1',
        is_active: true,
        accepting_orders: true,
        paused_until: null,
        ...locationPause,
        business: {
          id: 'biz-1',
          name: 'RANA SHOP',
          is_storefront_visible: true,
          accepting_orders: true,
          paused_until: null,
          ...businessPause,
        },
      },
    };
    const executeQuery = jest
      .fn()
      .mockResolvedValue({ business_inventory_by_pk: row });
    const service: any = new InventoryItemsService(
      { executeQuery } as any,
      { getUserId: () => null } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    service.resolveOwnerPreview = jest.fn().mockResolvedValue(false);
    service.attachPaymentsEnabledToItemsAsync = jest.fn(
      async (items: any[]) => items
    );
    service.getViewCountsByInventoryIds = jest.fn().mockResolvedValue({});
    service.getActiveDealsByInventoryIds = jest.fn().mockResolvedValue({});
    service.attachLikeState = jest.fn(async (items: any[]) => items);
    service.attachFoodAvailability = jest.fn((items: any[]) => items);
    const result = await service.getInventoryItemById(row.id);
    return { result, executeQuery };
  }

  const cases: Array<
    [string, Record<string, unknown>, Record<string, unknown>, boolean]
  > = [
    ['open store', {}, {}, false],
    ['indefinite business pause', { accepting_orders: false }, {}, true],
    ['indefinite location pause', {}, { accepting_orders: false }, true],
    [
      'future business pause',
      { accepting_orders: false, paused_until: future },
      {},
      true,
    ],
    [
      'expired business pause',
      { accepting_orders: false, paused_until: past },
      {},
      false,
    ],
    [
      'future location pause',
      {},
      { accepting_orders: false, paused_until: future },
      true,
    ],
    [
      'expired location pause',
      {},
      { accepting_orders: false, paused_until: past },
      false,
    ],
    [
      'expired business pause with active location pause',
      { accepting_orders: false, paused_until: past },
      { accepting_orders: false },
      true,
    ],
  ];

  it.each(cases)(
    '%s',
    async (_name, businessPause, locationPause, expected) => {
      const { result, executeQuery } = await load(businessPause, locationPause);
      expect(result.orders_paused).toBe(expected);
      expect(executeQuery).toHaveBeenCalledTimes(1);
      const query: string = executeQuery.mock.calls[0][0];
      expect(query).toContain('query GetInventoryItem');
      expect(query.match(/paused_until/g)).toHaveLength(2);
      expect(JSON.stringify(result)).not.toContain('paused_until');
      expect(JSON.stringify(result)).not.toContain('accepting_orders');
      expect(result.business_location.business.name).toBe('RANA SHOP');
    }
  );
});
