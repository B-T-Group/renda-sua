jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { OrdersService } from './orders.service';

type FeeInfo = {
  deliveryFee: number;
  method: 'distance_based';
  currency: string;
  country: string;
  baseDeliveryFee: number;
  perKmDeliveryFee: number;
  isFirstOrderClient: boolean;
  firstOrderDeliveryFeePromo: boolean;
  firstOrderBaseDeliveryDiscountAmount: number;
  baseDeliveryFeeBeforeDiscount: number;
  distance?: number;
  businessLocationId?: string;
};

function feeInfo(overrides: Partial<FeeInfo> = {}): FeeInfo {
  return {
    deliveryFee: 800,
    method: 'distance_based',
    currency: 'XAF',
    country: 'CM',
    baseDeliveryFee: 400,
    perKmDeliveryFee: 300,
    isFirstOrderClient: true,
    firstOrderDeliveryFeePromo: true,
    firstOrderBaseDeliveryDiscountAmount: 100,
    baseDeliveryFeeBeforeDiscount: 500,
    distance: 4,
    businessLocationId: 'loc-1',
    ...overrides,
  };
}

function createHarness(isRestaurant = false) {
  const executeQuery = jest.fn();
  const resolveCheckoutCommission = jest.fn().mockResolvedValue({
    commissionRateBps: isRestaurant ? 500 : 700,
    promoApplied: false,
  });
  const deliveryConfigService = {
    getFreeDeliveryCommissionThreshold: jest.fn().mockResolvedValue(10000),
    getNormalDeliveryBaseFee: jest.fn().mockResolvedValue(500),
    getFastDeliveryBaseFee: jest.fn().mockResolvedValue(1500),
    getPerKmDeliveryFee: jest.fn().mockResolvedValue(100),
    getMaxPerKmDeliveryFee: jest.fn().mockResolvedValue(1500),
    getMaxDeliveryFee: jest.fn().mockResolvedValue(1000),
  };
  const service = Object.create(OrdersService.prototype) as OrdersService;
  Object.assign(service, {
    hasuraSystemService: { executeQuery },
    commissionsService: { resolveCheckoutCommission },
    deliveryConfigService,
    logger: { error: jest.fn(), warn: jest.fn(), log: jest.fn() },
  });
  return { service, executeQuery, resolveCheckoutCommission, deliveryConfigService };
}

describe('applyDeliveryWaiver', () => {
  it('leaves the fee in place when distance or country is missing', async () => {
    const { service, deliveryConfigService } = createHarness();
    const result = await service.applyDeliveryWaiver(
      feeInfo({ distance: undefined, country: '' }),
      'biz-1',
      80000
    );

    expect(result.deliveryFeeWaived).toBe(false);
    expect(result.deliveryFee).toBe(800);
    expect(result.firstOrderDeliveryFeePromo).toBe(true);
    expect(deliveryConfigService.getMaxDeliveryFee).not.toHaveBeenCalled();
  });

  it('charges 0 inside the range when commission meets the threshold', async () => {
    const { service, resolveCheckoutCommission, deliveryConfigService } =
      createHarness(false);
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'Gabon' }),
      'biz-1',
      160000
    );

    expect(deliveryConfigService.getMaxDeliveryFee).toHaveBeenCalledWith('GA');
    expect(resolveCheckoutCommission).toHaveBeenCalledWith({
      businessLocationId: 'loc-1',
      businessId: 'biz-1',
      fulfillment: 'delivery',
    });
    expect(result).toMatchObject({
      deliveryFee: 0,
      deliveryFeeBeforeWaiver: 800,
      baseDeliveryFee: 500,
      firstOrderDeliveryFeePromo: false,
      firstOrderBaseDeliveryDiscountAmount: 0,
      deliveryFeeWaived: true,
    });
  });

  it('keeps the fee when flat-markup commission is still below the threshold', async () => {
    const { service } = createHarness(false);
    // 150000 XAF at 7% flat markup earns ~9813 XAF, not 10500. Gross-up math
    // used to waive delivery here even though commission was under 10000.
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'Gabon' }),
      'biz-1',
      150000
    );

    expect(result.deliveryFeeWaived).toBe(false);
    expect(result.deliveryFee).toBe(800);
  });

  it('keeps the fee when a lower plan misses the threshold', async () => {
    const { service } = createHarness(true);
    const result = await service.applyDeliveryWaiver(feeInfo(), 'biz-1', 80000);

    expect(result.deliveryFeeWaived).toBe(false);
    expect(result.deliveryFee).toBe(800);
    expect(result.firstOrderDeliveryFeePromo).toBe(true);
  });

  it('uses the ordered location restaurant rate, not the primary shop rate', async () => {
    const { service, resolveCheckoutCommission } = createHarness(true);
    // 200000 XAF at the 5% restaurant rate earns ~9524, below 10000.
    // The primary shop rate (7%) would count ~13084 and waive the fee.
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'GA', businessLocationId: 'restaurant-loc' }),
      'biz-1',
      200000
    );

    expect(resolveCheckoutCommission).toHaveBeenCalledWith({
      businessLocationId: 'restaurant-loc',
      businessId: 'biz-1',
      fulfillment: 'delivery',
    });
    expect(result.deliveryFeeWaived).toBe(false);
    expect(result.deliveryFee).toBe(800);
  });

  it('waives a restaurant order once its own 5% commission meets the threshold', async () => {
    const { service } = createHarness(true);
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'GA', businessLocationId: 'restaurant-loc' }),
      'biz-1',
      210000
    );

    expect(result.deliveryFeeWaived).toBe(true);
    expect(result.deliveryFee).toBe(0);
  });

  it('keeps the fee beyond the deduced distance even when commission is high', async () => {
    const { service } = createHarness(false);
    const result = await service.applyDeliveryWaiver(
      feeInfo({ distance: 6 }),
      'biz-1',
      200000
    );

    expect(result.deliveryFeeWaived).toBe(false);
    expect(result.deliveryFee).toBe(800);
  });

  it('does not look up a business when the subtotal cannot earn commission', async () => {
    const { service, resolveCheckoutCommission } = createHarness();
    const missingBusiness = await service.applyDeliveryWaiver(feeInfo(), undefined, 80000);
    const zeroSubtotal = await service.applyDeliveryWaiver(feeInfo(), 'biz-1', 0);

    expect(missingBusiness.deliveryFeeWaived).toBe(false);
    expect(zeroSubtotal.deliveryFeeWaived).toBe(false);
    expect(resolveCheckoutCommission).not.toHaveBeenCalled();
  });
});

describe('calculateTieredDeliveryFee', () => {
  it('trims the per-km slice to the country total cap', async () => {
    const { service, deliveryConfigService } = createHarness();
    const fee = await (service as any).calculateTieredDeliveryFee(8, 'Cameroon', false);

    expect(deliveryConfigService.getNormalDeliveryBaseFee).toHaveBeenCalledWith('CM');
    expect(deliveryConfigService.getFastDeliveryBaseFee).not.toHaveBeenCalled();
    expect(fee).toEqual({ baseFee: 500, perKmFee: 500, totalFee: 1000 });
  });

  it('uses the fast base and still will not exceed the total cap', async () => {
    const { service, deliveryConfigService } = createHarness();
    const fee = await (service as any).calculateTieredDeliveryFee(8, 'CM', true);

    expect(fee).toEqual({ baseFee: 1000, perKmFee: 0, totalFee: 1000 });
  });

  it('uses the hardcoded fallback when country config lookup fails', async () => {
    const { service, deliveryConfigService } = createHarness();
    deliveryConfigService.getNormalDeliveryBaseFee.mockRejectedValueOnce(
      new Error('hasura down')
    );

    const fee = await (service as any).calculateTieredDeliveryFee(20, 'CM', false);

    expect(fee).toEqual({ baseFee: 1000, perKmFee: 1500, totalFee: 2500 });
  });
});

describe('quoteDeliveryFeeForCheckout', () => {
  it('returns the order fee then applies the waiver for the seller group', async () => {
    const { service } = createHarness();
    const info = feeInfo();
    const waived = { ...info, deliveryFee: 0, deliveryFeeWaived: true };
    const calc = jest
      .spyOn(service, 'calculateItemDeliveryFee')
      .mockResolvedValue(info as never);
    const waiver = jest
      .spyOn(service, 'applyDeliveryWaiver')
      .mockResolvedValue(waived as never);

    const result = await service.quoteDeliveryFeeForCheckout({
      businessInventoryId: 'inv-1',
      addressId: 'addr-1',
      requiresFastDelivery: true,
      businessId: 'biz-1',
      subtotal: 5000,
    });

    expect(calc).toHaveBeenCalledWith('inv-1', 'addr-1', true);
    expect(waiver).toHaveBeenCalledWith(info, 'biz-1', 5000);
    expect(result).toBe(waived);
  });
});

describe('Canada tiered delivery fee (base 2, fast base 8, 1 per km, max per-km 15, no total cap)', () => {
  function canadaService() {
    const { service, deliveryConfigService } = createHarness();
    deliveryConfigService.getNormalDeliveryBaseFee.mockResolvedValue(2);
    deliveryConfigService.getFastDeliveryBaseFee.mockResolvedValue(8);
    deliveryConfigService.getPerKmDeliveryFee.mockResolvedValue(1);
    deliveryConfigService.getMaxPerKmDeliveryFee.mockResolvedValue(15);
    deliveryConfigService.getMaxDeliveryFee.mockResolvedValue(0);
    return service as unknown as {
      calculateTieredDeliveryFee(
        km: number,
        country: string,
        fast: boolean
      ): Promise<{ baseFee: number; perKmFee: number; totalFee: number }>;
    };
  }

  it.each([
    [3, false, 5],
    [8, true, 16],
    [15, false, 17],
    [40, false, 17],
    [40, true, 23],
  ])('%i km fast=%s costs %i CAD', async (km, fast, total) => {
    const result = await canadaService().calculateTieredDeliveryFee(km, 'CA', fast);
    expect(result.totalFee).toBe(total);
  });
});

describe('calculateItemDeliveryFee flat fallback (distance lookup failed): fast replaces normal, never adds', () => {
  function fallbackService(opts: { fastEnabled?: boolean; firstOrder?: boolean } = {}) {
    const { service, deliveryConfigService } = createHarness();
    Object.assign(deliveryConfigService, {
      getNormalDeliveryBaseFee: jest.fn().mockResolvedValue(2),
      getFastDeliveryBaseFee: jest.fn().mockResolvedValue(8),
      isFastDeliveryEnabled: jest.fn().mockResolvedValue(opts.fastEnabled ?? true),
    });
    const address = (id: string) => ({
      id,
      address_line_1: '1 Main St',
      city: 'Toronto',
      state: 'ON',
      country: 'CA',
      postal_code: 'M1M1M1',
    });
    Object.assign(service, {
      hasuraUserService: {
        getUser: jest.fn().mockResolvedValue({
          id: 'u1',
          client: { id: 'c1' },
          addresses: [{ id: 'addr-1', is_primary: true, is_active: true }],
        }),
      },
      addressesService: {
        getAddressesByIds: jest.fn().mockImplementation(async (ids: string[]) => ids.map(address)),
      },
      googleDistanceService: {
        getDistanceMatrixWithCaching: jest.fn().mockRejectedValue(new Error('google down')),
      },
    });
    jest.spyOn(service as never, 'clientHasAnyOrders').mockResolvedValue(!(opts.firstOrder ?? false) as never);
    jest.spyOn(service as never, 'getItemDetails').mockResolvedValue({
      selling_price: 10,
      item: { currency: 'CAD' },
      business_location: { id: 'loc-1', address_id: 'biz-addr', business_id: 'biz-1' },
    } as never);
    return service;
  }

  it('normal delivery: the normal base only', async () => {
    const info = await fallbackService().calculateItemDeliveryFee('inv-1', 'addr-1', false);
    expect(info.method).toBe('flat_fee');
    expect(info.deliveryFee).toBe(2);
  });

  it('fast delivery: the fast base REPLACES the normal base (8, not 2 + 8)', async () => {
    const info = await fallbackService().calculateItemDeliveryFee('inv-1', 'addr-1', true);
    expect(info.method).toBe('flat_fee');
    expect(info.deliveryFee).toBe(8);
    expect(info.baseDeliveryFee).toBe(8);
    expect(info.perKmDeliveryFee).toBe(0);
  });

  it('fast delivery disabled for the country: falls back to the normal base', async () => {
    const info = await fallbackService({ fastEnabled: false }).calculateItemDeliveryFee('inv-1', 'addr-1', true);
    expect(info.deliveryFee).toBe(2);
  });

  it('the fallback fee equals the fee the distance path would charge at 0 km', async () => {
    const service = fallbackService();
    const flat = await service.calculateItemDeliveryFee('inv-1', 'addr-1', true);
    const tiered = await (service as unknown as {
      calculateTieredDeliveryFee(km: number, c: string, fast: boolean): Promise<{ totalFee: number }>;
    }).calculateTieredDeliveryFee(0, 'CA', true);
    expect(flat.deliveryFee).toBe(tiered.totalFee);
  });

  it.each([0, -3])(
    'a non-positive fast base (%s) keeps the normal base',
    async (fee) => {
      const service = fallbackService();
      const config = (service as unknown as {
        deliveryConfigService: { getFastDeliveryBaseFee: jest.Mock };
      }).deliveryConfigService;
      config.getFastDeliveryBaseFee.mockResolvedValue(fee);
      const info = await service.calculateItemDeliveryFee('inv-1', 'addr-1', true);
      expect(info.deliveryFee).toBe(2);
      expect(info.baseDeliveryFee).toBe(2);
    }
  );

  it('a first order halves the fast base (4), not the normal base and not both', async () => {
    const info = await fallbackService({ firstOrder: true }).calculateItemDeliveryFee(
      'inv-1',
      'addr-1',
      true
    );
    expect(info.deliveryFee).toBe(4);
    expect(info.baseDeliveryFee).toBe(4);
    expect(info.perKmDeliveryFee).toBe(0);
    expect(info.firstOrderDeliveryFeePromo).toBe(true);
    expect(info.firstOrderBaseDeliveryDiscountAmount).toBe(4);
    expect(info.isFirstOrderClient).toBe(true);
  });

  it('a fast-config outage keeps the normal base', async () => {
    const service = fallbackService();
    const config = (service as unknown as {
      deliveryConfigService: { isFastDeliveryEnabled: jest.Mock };
    }).deliveryConfigService;
    config.isFastDeliveryEnabled.mockRejectedValue(new Error('config down'));
    const info = await service.calculateItemDeliveryFee('inv-1', 'addr-1', true);
    expect(info.deliveryFee).toBe(2);
    expect(info.method).toBe('flat_fee');
  });
});
