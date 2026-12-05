jest.mock('../business-images/business-images.service', () => ({
  BusinessImagesService: class BusinessImagesService {},
}));
jest.mock('../item-ai-review/item-ai-review.service', () => ({
  ItemAiReviewService: class ItemAiReviewService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { HttpException, HttpStatus } from '@nestjs/common';
import { BusinessItemsService } from './business-items.service';

describe('BusinessItemsService.deleteInventoryItem', () => {
  const businessId = 'biz-1';
  const locationId = 'loc-1';
  const itemId = 'item-1';
  const parentId = 'p-akwa';
  const smallId = 's-akwa';
  const largeId = 'l-akwa';

  const createService = () => {
    const hasuraUserService = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    const merchantLifecycleService = { recompute: jest.fn() };
    const service = new BusinessItemsService(
      hasuraUserService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      merchantLifecycleService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { incrementGeneration: jest.fn() } as any,
      {
        assertResubmitAllowed: jest.fn(),
        noteResubmitted: jest.fn(),
        noteDeleted: jest.fn().mockResolvedValue(undefined),
      } as any
    );
    return { service, hasuraUserService, merchantLifecycleService };
  };

  const row = (id: string, variantId: string | null, extra: Record<string, unknown> = {}) => ({
    id,
    item_id: itemId,
    item_variant_id: variantId,
    business_location_id: locationId,
    reserved_quantity: 0,
    business_location: { business_id: businessId },
    order_items: [],
    ...extra,
  });

  it('deletes an option row by itself', async () => {
    const { service, hasuraUserService } = createService();
    hasuraUserService.executeQuery.mockResolvedValue({
      business_inventory_by_pk: row(smallId, 'v-small'),
    });

    await service.deleteInventoryItem(businessId, smallId);

    expect(hasuraUserService.executeQuery).toHaveBeenCalledTimes(1);
    expect(hasuraUserService.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('delete_business_inventory(where: { id: { _in: $ids } })'),
      { ids: [smallId] }
    );
  });

  it('deletes every row at the location when the Default row is removed', async () => {
    const { service, hasuraUserService } = createService();
    hasuraUserService.executeQuery.mockImplementation((query: string) => {
      if (String(query).includes('GetInventoryForDelete')) {
        return Promise.resolve({ business_inventory_by_pk: row(parentId, null) });
      }
      return Promise.resolve({
        business_inventory: [
          row(parentId, null),
          row(smallId, 'v-small'),
          row(largeId, 'v-large'),
        ],
      });
    });

    await service.deleteInventoryItem(businessId, parentId);

    expect(hasuraUserService.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('_in: $ids'),
      { ids: [parentId, smallId, largeId] }
    );
  });

  it('leaves every row in place when the Default row has past orders', async () => {
    const { service, hasuraUserService } = createService();
    hasuraUserService.executeQuery.mockImplementation((query: string) => {
      if (String(query).includes('GetInventoryForDelete')) {
        return Promise.resolve({
          business_inventory_by_pk: row(parentId, null, {
            order_items: [{ id: 'oi-1' }],
          }),
        });
      }
      return Promise.resolve({
        business_inventory: [
          row(parentId, null, { order_items: [{ id: 'oi-1' }] }),
          row(smallId, 'v-small'),
        ],
      });
    });

    try {
      await service.deleteInventoryItem(businessId, parentId);
      fail('expected conflict');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
    }
    expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
  });

  it('leaves every row in place when an option row is reserved', async () => {
    const { service, hasuraUserService } = createService();
    hasuraUserService.executeQuery.mockImplementation((query: string) => {
      if (String(query).includes('GetInventoryForDelete')) {
        return Promise.resolve({ business_inventory_by_pk: row(parentId, null) });
      }
      return Promise.resolve({
        business_inventory: [
          row(parentId, null),
          row(smallId, 'v-small', { reserved_quantity: 2 }),
        ],
      });
    });

    try {
      await service.deleteInventoryItem(businessId, parentId);
      fail('expected conflict');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
    }
    expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
  });

  it('returns 404 when the row belongs to another business', async () => {
    const { service, hasuraUserService } = createService();
    hasuraUserService.executeQuery.mockResolvedValue({
      business_inventory_by_pk: row(parentId, null, {
        business_location: { business_id: 'other' },
      }),
    });

    try {
      await service.deleteInventoryItem(businessId, parentId);
      fail('expected not found');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
    }
    expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
  });
});
