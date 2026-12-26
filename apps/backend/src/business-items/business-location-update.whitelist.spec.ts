jest.mock('../business-images/business-images.service', () => ({
  BusinessImagesService: class BusinessImagesService {},
}));
jest.mock('../item-ai-review/item-ai-review.service', () => ({
  ItemAiReviewService: class ItemAiReviewService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { HttpException } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { BusinessItemsAccessService } from './business-items-access.service';
import { BusinessItemsController } from './business-items.controller';
import { BusinessItemsService } from './business-items.service';
import {
  UpdateBusinessLocationDto,
  OWNER_ONLY_BUSINESS_LOCATION_FIELDS,
  UPDATABLE_BUSINESS_LOCATION_FIELDS,
} from './dto/update-business-location.dto';

const BUSINESS_ID = 'business-1';
const LOCATION_ID = '8a1f0c5e-1111-4222-8333-444455556666';

describe('PATCH business-items/locations/:locationId whitelist (UAT S-9)', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  const validate = (body: unknown) =>
    pipe.transform(body, {
      type: 'body',
      metatype: UpdateBusinessLocationDto,
    }) as Promise<UpdateBusinessLocationDto>;

  it('strips business_id, address_id, id and any unknown column before the controller sees them', async () => {
    const dto = await validate({
      name: 'Main store',
      business_id: 'other-business',
      address_id: 'other-address',
      id: 'other-id',
      created_at: '2020-01-01',
      rendasua_item_commission_percentage: 0,
      user_id: 'x',
    });
    expect(dto).toEqual({ name: 'Main store' });
    expect(Object.keys(dto)).not.toEqual(
      expect.arrayContaining(['business_id'])
    );
  });

  it('keeps every field the web and mobile clients send', async () => {
    const body = {
      name: 'Main store',
      phone: '+237600000000',
      order_alert_phone: null,
      mobile_payment_phone_id: '8a1f0c5e-1111-4222-8333-444455556666',
      email: 'a@b.co',
      location_type: 'pickup_point',
      is_active: true,
      is_primary: false,
      auto_withdraw_commissions: true,
      logo_url: '',
      pay_at_confirm: true,
      rental_pickup_window_hours: 3,
      rental_return_buffer_hours: 0,
      is_restaurant: true,
      cuisine_label: 'Cameroonian',
    };
    await expect(validate(body)).resolves.toEqual(body);
  });

  it('keeps the Cash at Pickup location settings, including a null cap to clear it', async () => {
    const body = { allow_cash_at_pickup: false, max_cash_order_amount: 100 };
    await expect(validate(body)).resolves.toEqual(body);
    await expect(validate({ allow_cash_at_pickup: true, max_cash_order_amount: null })).resolves.toEqual({
      allow_cash_at_pickup: true,
      max_cash_order_amount: null,
    });
  });

  it('lists allow_cash_at_pickup and max_cash_order_amount in the service allow-list', () => {
    expect(UPDATABLE_BUSINESS_LOCATION_FIELDS).toEqual(
      expect.arrayContaining(['allow_cash_at_pickup', 'max_cash_order_amount'])
    );
  });

  it('trims cuisine_label and turns blank into null', async () => {
    await expect(validate({ cuisine_label: '  Grill  ' })).resolves.toEqual({ cuisine_label: 'Grill' });
    await expect(validate({ cuisine_label: '   ' })).resolves.toEqual({ cuisine_label: null });
    await expect(validate({ cuisine_label: null })).resolves.toEqual({ cuisine_label: null });
  });

  it('accepts null rental buffer fields to reset them to the business default', async () => {
    const body = { rental_pickup_window_hours: null, rental_return_buffer_hours: null };
    await expect(validate(body)).resolves.toEqual(body);
  });

  it.each([
    { is_active: 'yes' },
    { pay_at_confirm: 'true' },
    { rental_pickup_window_hours: 0 },
    { rental_pickup_window_hours: 25 },
    { rental_return_buffer_hours: -1 },
    { rental_return_buffer_hours: 1.5 },
    { location_type: 'castle' },
    { mobile_payment_phone_id: 'not-a-uuid' },
    { name: 123 },
    { is_restaurant: 'yes' },
    { cuisine_label: 'x'.repeat(61) },
    { cuisine_label: 42 },
  ])('rejects invalid values %p', async (body) => {
    await expect(validate(body)).rejects.toBeInstanceOf(Error);
  });
});

describe('BusinessItemsService.updateBusinessLocation allow-list (UAT S-9)', () => {
  function setup() {
    const hasuraUserService = {
      executeQuery: jest.fn().mockResolvedValue({
        business_locations_by_pk: { id: LOCATION_ID, business_id: BUSINESS_ID },
      }),
      executeMutation: jest.fn(),
    };
    const hasuraSystemService = {
      executeMutation: jest.fn().mockResolvedValue({
        update_business_locations_by_pk: { id: LOCATION_ID },
      }),
    };
    const catalogCache = {
      incrementGeneration: jest.fn().mockResolvedValue(2),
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
      catalogCache as any,
      { assertResubmitAllowed: jest.fn(), noteResubmitted: jest.fn(), noteDeleted: jest.fn().mockResolvedValue(undefined) } as any
    );
    return { service, hasuraUserService, hasuraSystemService, catalogCache };
  }

  function setupWithPayoutRelease() {
    const releaseHeldPayoutsForLinkedPhone = jest.fn().mockResolvedValue(undefined);
    const hasuraUserService = {
      executeQuery: jest.fn().mockResolvedValue({
        business_locations_by_pk: { id: LOCATION_ID, business_id: BUSINESS_ID },
      }),
      executeMutation: jest.fn(),
    };
    const hasuraSystemService = {
      executeMutation: jest.fn().mockResolvedValue({
        update_business_locations_by_pk: { id: LOCATION_ID },
      }),
      executeQuery: jest.fn().mockImplementation(async (q: string) => {
        if (q.includes('BizUser')) {
          return { businesses_by_pk: { user_id: 'user-1' } };
        }
        if (q.includes('RegPhone')) {
          return {
            user_mobile_payment_phones: [
              { id: 'phone-1', phone_e164: '+237677123456' },
            ],
          };
        }
        return {};
      }),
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
      { assertResubmitAllowed: jest.fn(), noteResubmitted: jest.fn(), noteDeleted: jest.fn().mockResolvedValue(undefined) } as any,
      { releaseHeldPayoutsForLinkedPhone } as any
    );
    return { service, hasuraSystemService, releaseHeldPayoutsForLinkedPhone };
  }

  it('never forwards business_id / address_id / id even if the caller passes them (defence in depth)', async () => {
    const { service, hasuraSystemService } = setup();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      name: 'Renamed',
      is_active: false,
      business_id: 'attacker-business',
      address_id: 'attacker-address',
      id: 'attacker-id',
      rendasua_item_commission_percentage: 0,
      pay_at_confirm: true,
    } as any);

    const [, vars] = hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.id).toBe(LOCATION_ID);
    expect(vars.data).toEqual({
      name: 'Renamed',
      is_active: false,
      pay_at_confirm: true,
    });
  });

  it('saves Cash at Pickup settings (allow_cash_at_pickup and max_cash_order_amount)', async () => {
    const { service, hasuraSystemService } = setup();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      allow_cash_at_pickup: false,
      max_cash_order_amount: 100,
    });
    const [mutation, vars] = hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.data).toEqual({ allow_cash_at_pickup: false, max_cash_order_amount: 100 });
    expect(mutation).toContain('allow_cash_at_pickup');
    expect(mutation).toContain('max_cash_order_amount');
  });

  it('clears the Cash at Pickup cap when max_cash_order_amount is null', async () => {
    const { service, hasuraSystemService } = setup();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      allow_cash_at_pickup: true,
      max_cash_order_amount: null,
    });
    const [, vars] = hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.data).toEqual({ allow_cash_at_pickup: true, max_cash_order_amount: null });
  });

  it('still normalises blank alert phone / logo and keeps null clears', async () => {
    const { service, hasuraSystemService } = setup();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      order_alert_phone: '   ',
      logo_url: '',
    });
    const [, vars] = hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.data).toEqual({ order_alert_phone: null, logo_url: null });
  });

  it('bumps the catalog cache when pay_at_confirm changes, including an explicit false', async () => {
    const { service, catalogCache } = setup();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      pay_at_confirm: false,
    });
    await Promise.resolve();
    expect(catalogCache.incrementGeneration).toHaveBeenCalledWith('global');
  });

  it('saves restaurant settings, trims the cuisine and bumps the catalog cache', async () => {
    const { service, hasuraSystemService, catalogCache } = setup();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      is_restaurant: false,
      cuisine_label: '  Grill  ',
    });
    await Promise.resolve();
    const [mutation, vars] = hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.data).toEqual({ is_restaurant: false, cuisine_label: 'Grill' });
    expect(mutation).toContain('is_restaurant');
    expect(mutation).toContain('cuisine_label');
    expect(catalogCache.incrementGeneration).toHaveBeenCalledWith('global');
  });

  it('does not bump the catalog cache for a name-only edit', async () => {
    const { service, catalogCache } = setup();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      name: 'Renamed',
    });
    await Promise.resolve();
    expect(catalogCache.incrementGeneration).not.toHaveBeenCalled();
  });

  it('still saves the location when catalog cache invalidation fails', async () => {
    const { service, catalogCache } = setup();
    catalogCache.incrementGeneration.mockRejectedValue(new Error('redis down'));
    await expect(
      service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
        pay_at_confirm: true,
      })
    ).resolves.toEqual({ id: LOCATION_ID });
    await Promise.resolve();
    expect(catalogCache.incrementGeneration).toHaveBeenCalledWith('global');
  });

  it('#631: explicit false payout and pay-at-confirm go through the system client only', async () => {
    const { service, hasuraSystemService, hasuraUserService } = setup();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      auto_withdraw_commissions: false,
      pay_at_confirm: false,
      rendasua_item_commission_percentage: 0,
    } as any);
    expect(hasuraUserService.executeMutation).not.toHaveBeenCalled();
    const [, vars] = hasuraSystemService.executeMutation.mock.calls[0];
    expect(vars.id).toBe(LOCATION_ID);
    expect(vars.data).toEqual({
      auto_withdraw_commissions: false,
      pay_at_confirm: false,
    });
  });

  it('refuses a location of another business and writes nothing', async () => {
    const { service, hasuraUserService, hasuraSystemService } = setup();
    hasuraUserService.executeQuery.mockResolvedValue({
      business_locations_by_pk: { id: LOCATION_ID, business_id: 'someone-else' },
    });
    await expect(
      service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, { name: 'x' })
    ).rejects.toBeInstanceOf(HttpException);
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('releases held MoMo payouts after a verified phone is linked', async () => {
    const { service, releaseHeldPayoutsForLinkedPhone } = setupWithPayoutRelease();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      mobile_payment_phone_id: 'phone-1',
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(releaseHeldPayoutsForLinkedPhone).toHaveBeenCalledWith(
      'user-1',
      'phone-1'
    );
  });

  it('does not release payouts when the location phone is cleared', async () => {
    const { service, releaseHeldPayoutsForLinkedPhone } = setupWithPayoutRelease();
    await service.updateBusinessLocation(BUSINESS_ID, LOCATION_ID, {
      mobile_payment_phone_id: null,
    });
    await Promise.resolve();
    expect(releaseHeldPayoutsForLinkedPhone).not.toHaveBeenCalled();
  });
});

describe('BusinessItemsController.patchLocation pay_at_confirm stays owner-only', () => {
  const makeController = (isOwnBusiness: boolean) => {
    const access = new (BusinessItemsAccessService as any)();
    access.resolveAccess = jest.fn().mockResolvedValue({
      targetBusinessId: BUSINESS_ID,
      isPlatformAdmin: !isOwnBusiness,
      isOwnBusiness,
      ownBusinessId: isOwnBusiness ? BUSINESS_ID : 'other',
    });
    const items = {
      updateBusinessLocation: jest.fn().mockResolvedValue({ id: LOCATION_ID }),
    };
    const controller = new (BusinessItemsController as any)(
      {},
      items,
      {},
      access,
      {},
      {},
      {}
    ) as BusinessItemsController;
    return { controller, items };
  };

  it('rejects a non-owner (platform admin) flipping pay_at_confirm', async () => {
    const { controller, items } = makeController(false);
    await expect(
      controller.patchLocation(LOCATION_ID, BUSINESS_ID, {
        pay_at_confirm: true,
      })
    ).rejects.toBeInstanceOf(HttpException);
    expect(items.updateBusinessLocation).not.toHaveBeenCalled();
  });

  it('lets the owner flip pay_at_confirm and passes only the DTO through', async () => {
    const { controller, items } = makeController(true);
    await controller.patchLocation(LOCATION_ID, undefined, {
      pay_at_confirm: true,
    });
    expect(items.updateBusinessLocation).toHaveBeenCalledWith(
      BUSINESS_ID,
      LOCATION_ID,
      { pay_at_confirm: true }
    );
  });

  it.each([{ is_restaurant: true }, { is_restaurant: false }, { cuisine_label: 'Grill' }, { cuisine_label: null }])(
    'rejects a non-owner changing restaurant settings %p',
    async (body) => {
      const { controller, items } = makeController(false);
      await expect(controller.patchLocation(LOCATION_ID, BUSINESS_ID, body)).rejects.toBeInstanceOf(
        HttpException
      );
      expect(items.updateBusinessLocation).not.toHaveBeenCalled();
    }
  );

  it('lets the owner mark the location as a restaurant with a cuisine', async () => {
    const { controller, items } = makeController(true);
    await controller.patchLocation(LOCATION_ID, undefined, {
      is_restaurant: true,
      cuisine_label: 'Cameroonian',
    });
    expect(items.updateBusinessLocation).toHaveBeenCalledWith(BUSINESS_ID, LOCATION_ID, {
      is_restaurant: true,
      cuisine_label: 'Cameroonian',
    });
  });

  it('rejects a non-owner changing commission_pricing_mode', async () => {
    const { controller, items } = makeController(false);
    await expect(
      controller.patchLocation(LOCATION_ID, BUSINESS_ID, {
        commission_pricing_mode: 'included_in_price',
      })
    ).rejects.toBeInstanceOf(HttpException);
    expect(items.updateBusinessLocation).not.toHaveBeenCalled();
  });

  it('lets the owner switch commission_pricing_mode and validates allowed values', async () => {
    expect(OWNER_ONLY_BUSINESS_LOCATION_FIELDS).toContain('commission_pricing_mode');
    expect(UPDATABLE_BUSINESS_LOCATION_FIELDS).toContain('commission_pricing_mode');
    const { controller, items } = makeController(true);
    await controller.patchLocation(LOCATION_ID, undefined, {
      commission_pricing_mode: 'included_in_price',
    });
    expect(items.updateBusinessLocation).toHaveBeenCalledWith(BUSINESS_ID, LOCATION_ID, {
      commission_pricing_mode: 'included_in_price',
    });
  });
});

