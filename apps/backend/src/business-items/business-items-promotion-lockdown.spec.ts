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

describe('BusinessItemsService.updateInventoryItem promotion lockdown', () => {
  const businessId = 'biz-1';
  const inventoryId = 'inv-1';

  const createService = () => {
    const hasuraUserService = {
      executeQuery: jest.fn().mockResolvedValue({
        business_inventory_by_pk: {
          id: inventoryId,
          item_id: 'item-1',
          business_location_id: 'loc-1',
          business_location: { business_id: businessId },
          item: { export_available: false, is_cooked_food: false },
        },
      }),
      executeMutation: jest.fn().mockResolvedValue({
        update_business_inventory_by_pk: {
          id: inventoryId,
          item_id: 'item-1',
          business_location_id: 'loc-1',
        },
      }),
    };
    const service = new BusinessItemsService(
      hasuraUserService as any,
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
      { incrementGeneration: jest.fn().mockResolvedValue(1) } as any,
      { assertResubmitAllowed: jest.fn(), noteResubmitted: jest.fn(), noteDeleted: jest.fn().mockResolvedValue(undefined) } as any
    );
    jest.spyOn(service as any, 'triggerLifecycleRecompute').mockImplementation(() => undefined);
    return { service, hasuraUserService };
  };

  const sentUpdates = (hasuraUserService: { executeMutation: jest.Mock }) =>
    hasuraUserService.executeMutation.mock.calls[0][1].updates;

  it('drops promotion from a business inventory update but keeps price and stock', async () => {
    const { service, hasuraUserService } = createService();
    await service.updateInventoryItem(businessId, inventoryId, {
      selling_price: 1500,
      quantity: 4,
      promotion: { promoted: true, sponsored: true },
    });
    expect(sentUpdates(hasuraUserService)).toEqual({ selling_price: 1500, quantity: 4 });
  });

  it('drops promotion even when the merchant tries to clear it', async () => {
    const { service, hasuraUserService } = createService();
    await service.updateInventoryItem(businessId, inventoryId, {
      is_active: false,
      promotion: null,
    });
    expect(sentUpdates(hasuraUserService)).toEqual({ is_active: false });
  });

  it('passes ordinary merchant updates through unchanged', async () => {
    const { service, hasuraUserService } = createService();
    await service.updateInventoryItem(businessId, inventoryId, {
      selling_price: 900,
      is_active: true,
    });
    expect(sentUpdates(hasuraUserService)).toEqual({ selling_price: 900, is_active: true });
  });
});
