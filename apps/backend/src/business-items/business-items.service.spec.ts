jest.mock('../business-images/business-images.service', () => ({
  BusinessImagesService: class BusinessImagesService {},
}));
jest.mock('../item-ai-review/item-ai-review.service', () => ({
  ItemAiReviewService: class ItemAiReviewService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { BusinessItemsService } from './business-items.service';
import type { CsvItemRowDto } from './dto/csv-upload.dto';

describe('BusinessItemsService CSV upload', () => {
  const businessId = 'business-1';
  const userId = 'user-1';
  const row: CsvItemRowDto = {
    name: 'Approved item',
    description: 'Updated description',
    price: 25,
    currency: 'USD',
    sku: 'SKU-1',
    business_location_name: 'Main Store',
    quantity: 10,
    reserved_quantity: 0,
    reorder_point: 2,
    reorder_quantity: 5,
    unit_cost: 12,
    selling_price: 25,
  };

  const createService = (existingItem: {
    is_active: boolean;
    moderation_status: string;
  }) => {
    const hasuraUserService = {
      executeQuery: jest.fn((query: string) => {
        if (query.includes('query GetItems')) {
          return Promise.resolve({
            items: [
              {
                id: 'item-1',
                name: row.name,
                sku: row.sku,
                is_active: existingItem.is_active,
                moderation_status: existingItem.moderation_status,
                business_inventories: [],
              },
            ],
          });
        }
        if (query.includes('query GetBusinessInventory')) {
          return Promise.resolve({ business_inventory: [] });
        }
        if (query.includes('query GetItemSubCategoryIds')) {
          return Promise.resolve({ item_sub_categories: [] });
        }
        return Promise.resolve({});
      }),
      executeMutation: jest.fn(() => Promise.resolve({})),
    };
    const hasuraSystemService = {
      resolveBusinessCurrency: jest.fn().mockResolvedValue('CAD'),
      executeQuery: jest.fn((query: string) => {
        if (query.includes('query GetBusinessLocations')) {
          return Promise.resolve({
            business_locations: [{ id: 'location-1', name: 'Main Store' }],
          });
        }
        // The catalog list is read with admin rights (see BusinessItemsService.getItems).
        if (query.includes('query GetItems')) {
          return Promise.resolve({
            items: [
              {
                id: 'item-1',
                name: row.name,
                sku: row.sku,
                is_active: existingItem.is_active,
                moderation_status: existingItem.moderation_status,
                business_inventories: [],
              },
            ],
          });
        }
        return Promise.resolve({
          items_by_pk: {
            id: 'item-1',
            business_id: businessId,
            moderation_status: existingItem.moderation_status,
            name: row.name,
            description: row.description,
            status: 'active',
            price: row.price,
          },
        });
      }),
      executeMutation: jest.fn().mockResolvedValue({
        update_items: {
          affected_rows: 1,
          returning: [{ id: 'item-1', moderation_status: 'pending' }],
        },
      }),
    };
    const itemsService = {
      updateItem: jest.fn().mockResolvedValue({ id: 'item-1' }),
    };
    const itemAiReviewService = {
      requestReview: jest.fn(),
      resubmitIfRejected: jest.fn(),
    };
    const paymentRoutingService = {
      resolveRailForBusiness: jest.fn().mockResolvedValue('mobile_money'),
    };
    const merchantLifecycleService = { recompute: jest.fn() };
    const categoriesService = {
      listCategoryTree: jest.fn().mockResolvedValue([]),
    };

    const service = new BusinessItemsService(
      hasuraUserService as any,
      hasuraSystemService as any,
      {} as any,
      {} as any,
      itemsService as any,
      itemAiReviewService as any,
      paymentRoutingService as any,
      merchantLifecycleService as any,
      {} as any,
      {} as any,
      categoriesService as any,
      { autoAssignCollectionsIfFit: jest.fn() } as any,
      { incrementGeneration: jest.fn() } as any,
      { assertResubmitAllowed: jest.fn(), noteResubmitted: jest.fn(), noteDeleted: jest.fn().mockResolvedValue(undefined) } as any
    );

    return {
      service,
      hasuraSystemService,
      itemsService,
      itemAiReviewService,
    };
  };

  it('keeps approved active items active when updating them by CSV', async () => {
    const { service, itemsService, hasuraSystemService, itemAiReviewService } =
      createService({ is_active: true, moderation_status: 'approved' });

    await service.processCsvRows(businessId, userId, [row]);

    expect(itemsService.updateItem).toHaveBeenCalledWith(
      businessId,
      'item-1',
      expect.objectContaining({ is_active: true, currency: 'CAD' })
    );
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    expect(itemAiReviewService.requestReview).not.toHaveBeenCalled();
  });

  it('keeps draft items inactive when updating them by CSV', async () => {
    const { service, itemsService, itemAiReviewService } = createService({
      is_active: true,
      moderation_status: 'draft',
    });

    await service.processCsvRows(businessId, userId, [row]);

    expect(itemsService.updateItem).toHaveBeenCalledWith(
      businessId,
      'item-1',
      expect.objectContaining({ is_active: false })
    );
    expect(itemAiReviewService.requestReview).toHaveBeenCalledWith('item-1');
  });
});

describe('BusinessItemsService quickPublishBusinessItem', () => {
  const businessId = 'business-1';
  const itemId = 'item-1';
  const locationId = 'location-1';

  function createQuickPublishService(moderationStatus: string) {
    const updateInventoryItem = jest.fn();
    const createInventoryItem = jest.fn().mockResolvedValue({ id: 'inv-new' });
    const hasuraUserService = {
      executeQuery: jest.fn(async (query: string) => {
        if (query.includes('FindInventory') || query.includes('business_inventory')) {
          return { business_inventory: [{ id: 'inv-existing' }] };
        }
        return {};
      }),
      executeMutation: jest.fn(),
    };
    const hasuraSystemService = {
      executeQuery: jest.fn(async (query: string) => {
        if (query.includes('items_by_pk') || query.includes('GET_ITEM')) {
          return {
            items_by_pk: {
              id: itemId,
              business_id: businessId,
              price: 25,
              moderation_status: moderationStatus,
              name: 'Item',
              description: null,
              status: 'active',
            },
          };
        }
        return {};
      }),
      executeMutation: jest.fn(),
      resolveBusinessCurrency: jest.fn().mockResolvedValue('CAD'),
    };
    const service = new BusinessItemsService(
      hasuraUserService as any,
      hasuraSystemService as any,
      {} as any,
      {} as any,
      { updateItem: jest.fn() } as any,
      { requestReview: jest.fn() } as any,
      {} as any,
      { recompute: jest.fn() } as any,
      {} as any,
      {} as any,
      { listCategoryTree: jest.fn().mockResolvedValue([]) } as any,
      { autoAssignCollectionsIfFit: jest.fn() } as any,
      { incrementGeneration: jest.fn() } as any,
      { assertResubmitAllowed: jest.fn(), noteResubmitted: jest.fn(), noteDeleted: jest.fn().mockResolvedValue(undefined) } as any
    );
    (service as any).updateInventoryItem = updateInventoryItem;
    (service as any).createInventoryItem = createInventoryItem;
    return { service, updateInventoryItem, createInventoryItem };
  }

  it('does not overwrite existing inventory on already-submitted re-publish', async () => {
    const { service, updateInventoryItem, createInventoryItem } =
      createQuickPublishService('approved');

    const result = await service.quickPublishBusinessItem(businessId, itemId, {
      locationId,
      quantity: 1,
      sellingPrice: 9.99,
    });

    expect(result.inventory.id).toBe('inv-existing');
    expect(updateInventoryItem).not.toHaveBeenCalled();
    expect(createInventoryItem).not.toHaveBeenCalled();
  });

  it('creates inventory when missing on first draft publish', async () => {
    const { service, updateInventoryItem, createInventoryItem } =
      createQuickPublishService('draft');
    const hasuraUserService = (service as any).hasuraUserService;
    hasuraUserService.executeQuery.mockResolvedValue({ business_inventory: [] });
    const hasuraSystemService = (service as any).hasuraSystemService;
    hasuraSystemService.executeMutation.mockResolvedValue({
      update_items: {
        affected_rows: 1,
        returning: [{ id: itemId, moderation_status: 'pending' }],
      },
    });

    const result = await service.quickPublishBusinessItem(businessId, itemId, {
      locationId,
      quantity: 5,
      sellingPrice: 20,
    });

    expect(result.inventory.id).toBe('inv-new');
    expect(createInventoryItem).toHaveBeenCalled();
    expect(updateInventoryItem).not.toHaveBeenCalled();
  });

  it('updates existing inventory on first draft publish', async () => {
    const { service, updateInventoryItem, createInventoryItem } =
      createQuickPublishService('draft');
    const hasuraSystemService = (service as any).hasuraSystemService;
    hasuraSystemService.executeMutation.mockResolvedValue({
      update_items: {
        affected_rows: 1,
        returning: [{ id: itemId, moderation_status: 'pending' }],
      },
    });

    const result = await service.quickPublishBusinessItem(businessId, itemId, {
      locationId,
      quantity: 5,
      sellingPrice: 20,
    });

    expect(result.inventory.id).toBe('inv-existing');
    expect(updateInventoryItem).toHaveBeenCalledWith(businessId, 'inv-existing', {
      quantity: 5,
      unit_cost: 20,
      selling_price: 20,
      is_active: true,
    });
    expect(createInventoryItem).not.toHaveBeenCalled();
  });

  it('allows interest-only quick-publish without a shopper price', async () => {
    const { service, createInventoryItem } =
      createQuickPublishService('draft');
    const hasuraUserService = (service as any).hasuraUserService;
    hasuraUserService.executeQuery.mockResolvedValue({
      business_inventory: [],
    });
    const hasuraSystemService = (service as any).hasuraSystemService;
    hasuraSystemService.executeQuery.mockResolvedValue({
      items_by_pk: {
        id: itemId,
        business_id: businessId,
        price: null,
        export_available: true,
        moderation_status: 'draft',
        name: 'Quote part',
        description: null,
        status: 'active',
      },
    });
    hasuraSystemService.executeMutation.mockResolvedValue({
      update_items: {
        affected_rows: 1,
        returning: [{ id: itemId, moderation_status: 'pending' }],
      },
    });

    const result = await service.quickPublishBusinessItem(businessId, itemId, {
      locationId,
    });

    expect(result.inventory.id).toBe('inv-new');
    expect(createInventoryItem).toHaveBeenCalled();
  });

  it('rejects zero-price quick-publish unless the item is interest-only', async () => {
    const { service, createInventoryItem } =
      createQuickPublishService('draft');
    const hasuraSystemService = (service as any).hasuraSystemService;
    hasuraSystemService.executeQuery.mockResolvedValue({
      items_by_pk: {
        id: itemId,
        business_id: businessId,
        price: 0,
        export_available: false,
        moderation_status: 'draft',
        name: 'Priced item',
        description: null,
        status: 'active',
      },
    });

    await expect(
      service.quickPublishBusinessItem(businessId, itemId, { locationId })
    ).rejects.toMatchObject({
      status: 400,
      response: { error: 'PRICE_REQUIRED' },
    });
    expect(createInventoryItem).not.toHaveBeenCalled();
  });
});

describe('BusinessItemsService getBusinessLocations', () => {
  it('reads locations via system Hasura so order_alert_phone is selectable', async () => {
    const hasuraUserService = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };
    const hasuraSystemService = {
      executeQuery: jest.fn().mockResolvedValue({
        business_locations: [
          { id: 'loc-1', name: 'Store', order_alert_phone: '+15550001111' },
        ],
      }),
      executeMutation: jest.fn(),
    };
    const service = new BusinessItemsService(
      hasuraUserService as any,
      hasuraSystemService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { recompute: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { incrementGeneration: jest.fn() } as any,
      { assertResubmitAllowed: jest.fn(), noteResubmitted: jest.fn(), noteDeleted: jest.fn().mockResolvedValue(undefined) } as any
    );

    const locations = await service.getBusinessLocations('biz-1');

    expect(hasuraUserService.executeQuery).not.toHaveBeenCalled();
    expect(hasuraSystemService.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('order_alert_phone'),
      { businessId: 'biz-1' }
    );
    expect(locations).toEqual([
      { id: 'loc-1', name: 'Store', order_alert_phone: '+15550001111' },
    ]);
  });
});

describe('BusinessItemsService cooked-food inventory writes', () => {
  const inventoryRow = (categoryName: string | null) => ({
    id: 'inv-1',
    item_id: 'item-1',
    business_location_id: 'loc-1',
    business_location: { business_id: 'biz-1' },
    item: {
      export_available: false,
      item_sub_category: categoryName
        ? { item_category: { name: categoryName } }
        : null,
    },
  });

  function createWriter(categoryName: string | null) {
    const executeQuery = jest.fn().mockResolvedValue({
      business_inventory_by_pk: inventoryRow(categoryName),
    });
    const executeMutation = jest.fn().mockResolvedValue({
      update_business_inventory_by_pk: {
        id: 'inv-1',
        item_id: 'item-1',
        business_location_id: 'loc-1',
      },
    });
    const service = new BusinessItemsService(
      { executeQuery, executeMutation } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { recompute: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { incrementGeneration: jest.fn().mockResolvedValue(undefined) } as any,
      { assertResubmitAllowed: jest.fn(), noteResubmitted: jest.fn(), noteDeleted: jest.fn().mockResolvedValue(undefined) } as any
    );
    return { service, executeMutation };
  }

  const updates = {
    quantity: 40,
    reserved_quantity: 3,
    selling_price: 1500,
    is_active: true,
  };

  it('forces cooked-food quantity to the sentinel and clears reserved', async () => {
    const { service, executeMutation } = createWriter('Restaurant & Cooked Food');

    await service.updateInventoryItem('biz-1', 'inv-1', updates);

    expect(executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('UpdateInventoryItem'),
      {
        itemId: 'inv-1',
        updates: {
          quantity: 1,
          reserved_quantity: 0,
          selling_price: 1500,
          is_active: true,
        },
      }
    );
  });

  it('keeps the quantity a merchant sets on retail inventory', async () => {
    const { service, executeMutation } = createWriter('Retail & Shopping');

    await service.updateInventoryItem('biz-1', 'inv-1', updates);

    expect(executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('UpdateInventoryItem'),
      { itemId: 'inv-1', updates }
    );
  });
});
