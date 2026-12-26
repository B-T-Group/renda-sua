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
import { BusinessItemsController } from './business-items.controller';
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

  it('maps a nested-only unique-index race to HTTP 409', async () => {
    const { service, hasuraSystemService } = createService();
    hasuraSystemService.executeMutation.mockRejectedValue({
      message: 'GraphQL Error (Code: 200)',
      response: {
        errors: [
          {
            message:
              'duplicate key value violates unique constraint "business_locations_address_id_unique_idx"',
          },
        ],
      },
    });
    await expectAddressInUse(() =>
      service.createBusinessLocation(businessId, {
        name: 'Second store',
        address_id: addressId,
      })
    );
    expect(
      hasuraSystemService.ensureAccountForBusinessLocation
    ).not.toHaveBeenCalled();
  });

  it('rethrows a location insert failure that is not this address index', async () => {
    const { service, hasuraSystemService } = createService();
    const boom = new Error('connection reset');
    hasuraSystemService.executeMutation.mockRejectedValue(boom);
    await expect(
      service.createBusinessLocation(businessId, {
        name: 'Akwa',
        address_id: addressId,
      })
    ).rejects.toBe(boom);
  });

  it('returns 500 when the insert writes no location row', async () => {
    const { service, hasuraSystemService } = createService();
    hasuraSystemService.executeMutation.mockResolvedValue({
      insert_business_locations_one: null,
    });
    try {
      await service.createBusinessLocation(businessId, {
        name: 'Akwa',
        address_id: addressId,
      });
      throw new Error('expected create to fail');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(error.getResponse()).toMatchObject({
        success: false,
        error: 'Failed to create business location',
      });
    }
    expect(
      hasuraSystemService.ensureAccountForBusinessLocation
    ).not.toHaveBeenCalled();
  });

  it('rejects sending both a new address and an address id', async () => {
    const { service, hasuraSystemService } = createService();
    try {
      await service.createBusinessLocation(businessId, {
        name: 'Akwa',
        address_id: addressId,
        address: {
          address_line_1: '1 Main',
          city: 'Douala',
          state: 'LT',
          postal_code: '00000',
        },
      });
      throw new Error('expected create to fail');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(error.getResponse()).toMatchObject({
        error: 'Send either address or address_id, not both.',
      });
    }
    expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects a location with neither address nor address id', async () => {
    const { service, hasuraSystemService } = createService();
    try {
      await service.createBusinessLocation(businessId, { name: 'Akwa' });
      throw new Error('expected create to fail');
    } catch (error: any) {
      expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(error.getResponse()).toMatchObject({
        error: 'Either address or address_id is required.',
      });
    }
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('rejects an address id the business does not own before looking up locations', async () => {
    const { service, hasuraSystemService } = createService();
    hasuraSystemService.verifyBusinessAddressOwnership.mockResolvedValue(false);
    try {
      await service.createBusinessLocation(businessId, {
        name: 'Akwa',
        address_id: addressId,
      });
      throw new Error('expected create to fail');
    } catch (error: any) {
      expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(error.getResponse()).toMatchObject({
        error: 'Invalid address_id for this business.',
      });
    }
    expect(hasuraSystemService.executeQuery).not.toHaveBeenCalled();
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('validates commission_pricing_mode and operating_hours BEFORE creating an address row', async () => {
    const { service, hasuraSystemService } = createService();
    (hasuraSystemService as any).getBusinessPrimaryAddressCountry = jest
      .fn()
      .mockResolvedValue('CM');

    await expect(
      service.createBusinessLocation(businessId, {
        name: 'Akwa',
        address: {
          address_line_1: '1 Main',
          city: 'Douala',
          state: 'LT',
          postal_code: '',
        },
        commission_pricing_mode: 'bogus_mode' as any,
      })
    ).rejects.toThrow(HttpException);

    await expect(
      service.createBusinessLocation(businessId, {
        name: 'Akwa',
        address: {
          address_line_1: '1 Main',
          city: 'Douala',
          state: 'LT',
          postal_code: '',
        },
        is_restaurant: true,
        operating_hours: { monday: { closed: true } },
      })
    ).rejects.toThrow(HttpException);

    expect(
      (hasuraSystemService as any).getBusinessPrimaryAddressCountry
    ).not.toHaveBeenCalled();
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('atomically persists is_restaurant, commission_pricing_mode, operating_hours, and hours_confirmed=true', async () => {
    const { service, hasuraSystemService } = createService();
    const hours = {
      monday: { closed: false, open: '8:00', close: '21:00' },
      sunday: { closed: true },
    };
    hasuraSystemService.executeMutation.mockResolvedValue({
      insert_business_locations_one: {
        id: 'loc-new',
        name: 'Chez Amina',
        is_restaurant: true,
        commission_pricing_mode: 'included_in_price',
        operating_hours: {
          monday: { closed: false, open: '08:00', close: '21:00' },
          sunday: { closed: true },
        },
        hours_confirmed: true,
      },
    });

    const location = await service.createBusinessLocation(businessId, {
      name: 'Chez Amina',
      address_id: addressId,
      is_restaurant: true,
      commission_pricing_mode: 'included_in_price',
      operating_hours: hours,
    });

    expect(location.is_restaurant).toBe(true);
    expect(location.commission_pricing_mode).toBe('included_in_price');
    expect(location.hours_confirmed).toBe(true);
    const [mutation, vars] = hasuraSystemService.executeMutation.mock.calls[0];
    expect(mutation).toContain('is_restaurant: $isRestaurant');
    expect(mutation).toContain(
      'commission_pricing_mode: $commissionPricingMode'
    );
    expect(mutation).toContain('operating_hours: $operatingHours');
    expect(mutation).toContain('hours_confirmed: $hoursConfirmed');
    expect(vars).toMatchObject({
      isRestaurant: true,
      commissionPricingMode: 'included_in_price',
      operatingHours: {
        monday: { closed: false, open: '08:00', close: '21:00' },
        sunday: { closed: true },
      },
      hoursConfirmed: true,
    });
  });

  it('omits optional setup columns when not provided so DB defaults apply', async () => {
    const { service, hasuraSystemService } = createService();
    await service.createBusinessLocation(businessId, {
      name: 'Akwa',
      address_id: addressId,
    });
    const [mutation, vars] = hasuraSystemService.executeMutation.mock.calls[0];
    expect(mutation).not.toContain('is_restaurant: $isRestaurant');
    expect(mutation).not.toContain(
      'commission_pricing_mode: $commissionPricingMode'
    );
    expect(mutation).not.toContain('operating_hours: $operatingHours');
    expect(mutation).not.toContain('hours_confirmed: $hoursConfirmed');
    expect(vars.isRestaurant).toBeUndefined();
    expect(vars.commissionPricingMode).toBeUndefined();
    expect(vars.operatingHours).toBeUndefined();
    expect(vars.hoursConfirmed).toBeUndefined();
  });
});

describe('BusinessItemsController.createLocation owner-only enforcement', () => {
  it('rejects delegates setting is_restaurant or commission_pricing_mode before calling service', async () => {
    const accessService = {
      resolveAccess: jest.fn().mockResolvedValue({
        targetBusinessId: 'biz-1',
        isOwnBusiness: false,
        isPlatformAdmin: false,
      }),
      assertOwnBusiness: jest.fn((ctx: { isOwnBusiness: boolean }, field: string) => {
        if (!ctx.isOwnBusiness) {
          throw new HttpException(
            { success: false, error: `Only owner can set ${field}` },
            HttpStatus.FORBIDDEN
          );
        }
      }),
    };
    const businessItemsService = {
      createBusinessLocation: jest.fn(),
    };
    const controller = new BusinessItemsController(
      {} as any,
      businessItemsService as any,
      {} as any,
      accessService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    await expect(
      controller.createLocation('biz-1', {
        name: 'Branch',
        address_id: 'addr-1',
        is_restaurant: true,
      })
    ).rejects.toThrow(HttpException);
    expect(accessService.assertOwnBusiness).toHaveBeenCalledWith(
      expect.anything(),
      'is_restaurant'
    );

    await expect(
      controller.createLocation('biz-1', {
        name: 'Branch',
        address_id: 'addr-1',
        commission_pricing_mode: 'included_in_price',
      })
    ).rejects.toThrow(HttpException);
    expect(accessService.assertOwnBusiness).toHaveBeenCalledWith(
      expect.anything(),
      'commission_pricing_mode'
    );
    expect(businessItemsService.createBusinessLocation).not.toHaveBeenCalled();
  });
});
