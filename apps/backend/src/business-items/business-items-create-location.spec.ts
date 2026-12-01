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
import {
  LOCATION_ADDRESS_IN_USE_CODE,
  LOCATION_ADDRESS_IN_USE_MESSAGE,
} from './business-location-address.util';

describe('BusinessItemsService.createBusinessLocation', () => {
  const businessId = 'biz-1';
  const addressId = 'addr-1';

  const createService = () => {
    const hasuraSystemService = {
      verifyBusinessAddressOwnership: jest.fn().mockResolvedValue(true),
      executeQuery: jest.fn().mockResolvedValue({ business_locations: [] }),
      executeMutation: jest.fn().mockResolvedValue({
        insert_business_locations_one: { id: 'loc-new', name: 'Akwa' },
      }),
      ensureAccountForBusinessLocation: jest.fn().mockResolvedValue(undefined),
    };
    const merchantLifecycleService = {
      recompute: jest.fn(),
    };
    const service = new BusinessItemsService(
      {} as any,
      hasuraSystemService as any,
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
        noteDeleted: jest.fn(),
      } as any
    );
    return { service, hasuraSystemService };
  };

  const uniquenessError = {
    message:
      'Uniqueness violation. duplicate key value violates unique constraint "business_locations_address_id_unique_idx"',
    response: {
      errors: [
        {
          message:
            'Uniqueness violation. duplicate key value violates unique constraint "business_locations_address_id_unique_idx"',
        },
      ],
    },
  };

  async function expectAddressInUse(run: () => Promise<unknown>) {
    try {
      await run();
      throw new Error('expected LOCATION_ADDRESS_IN_USE');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
      expect(error.getResponse()).toMatchObject({
        success: false,
        error: LOCATION_ADDRESS_IN_USE_CODE,
        message: LOCATION_ADDRESS_IN_USE_MESSAGE,
      });
    }
  }

  it('creates a location when the owned address is still free', async () => {
    const { service, hasuraSystemService } = createService();
    const location = await service.createBusinessLocation(businessId, {
      name: 'Akwa',
      address_id: addressId,
    });
    expect(location).toEqual({ id: 'loc-new', name: 'Akwa' });
    expect(hasuraSystemService.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('insert_business_locations_one'),
      expect.objectContaining({ businessId, addressId, name: 'Akwa' })
    );
    expect(hasuraSystemService.ensureAccountForBusinessLocation).toHaveBeenCalledWith(
      'loc-new'
    );
  });

  it('rejects an address_id already bound to a location with HTTP 409', async () => {
    const { service, hasuraSystemService } = createService();
    hasuraSystemService.executeQuery.mockResolvedValue({
      business_locations: [{ id: 'loc-existing' }],
    });
    await expectAddressInUse(() =>
      service.createBusinessLocation(businessId, {
        name: 'Second store',
        address_id: addressId,
      })
    );
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('maps a concurrent unique-index race to HTTP 409', async () => {
    const { service, hasuraSystemService } = createService();
    hasuraSystemService.executeMutation.mockRejectedValue(uniquenessError);
    await expectAddressInUse(() =>
      service.createBusinessLocation(businessId, {
        name: 'Second store',
        address_id: addressId,
      })
    );
  });
});
