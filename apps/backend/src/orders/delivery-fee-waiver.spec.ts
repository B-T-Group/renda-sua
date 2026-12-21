jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { OrdersService } from './orders.service';
import { CommissionConfigService } from '../commissions/commission-config.service';
import { CommissionsService } from '../commissions/commissions.service';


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

type LocationRow = { is_restaurant: boolean | null; country: string | null };
type RateRow = {
  config_key: string;
  country_code: string | null;
  number_value: number;
};

/**
 * Real CommissionsService + CommissionConfigService over a fake Hasura, so the
 * waiver exercises actual location, market and DB-override rate resolution.
 */
function createHarness(
  isRestaurant: boolean | null = false,
  options: {
    /** Country of the default ordered location `loc-1`. */
    locationCountry?: string | null;
    locations?: Record<string, LocationRow>;
    rates?: RateRow[];
    /** Restaurant flag of the business primary active location (null-location fallback). */
    primaryRestaurant?: boolean | null;
  } = {}
) {
  const locations: Record<string, LocationRow> = {
    'loc-1': {
      is_restaurant: isRestaurant,
      country: options.locationCountry === undefined ? 'GA' : options.locationCountry,
    },
    'restaurant-loc': { is_restaurant: true, country: 'GA' },
    'shop-loc': { is_restaurant: false, country: 'GA' },
    'canada-shop-loc': { is_restaurant: false, country: 'CA' },
    ...options.locations,
  };
  const executeQuery = jest.fn(async (query: string, vars?: any) => {
    if (query.includes('GetCommissionRateConfigs')) {
      return { application_configurations: options.rates ?? [] };
    }
    if (query.includes('GetBusinessLocationCommissionContext')) {
      const loc = locations[vars?.id];
      return {
        business_locations_by_pk: loc
          ? {
              is_restaurant: loc.is_restaurant,
              address: { country: loc.country },
              business: {
                id: 'biz-1',
                business_locations: [],
                business_addresses: [],
              },
            }
          : null,
      };
    }
    if (query.includes('BusinessPrimaryLocationRestaurant')) {
      return {
        businesses_by_pk: {
          business_locations: [
            {
              is_restaurant:
                options.primaryRestaurant === undefined
                  ? isRestaurant
                  : options.primaryRestaurant,
            },
          ],
        },
      };
    }
    return { application_configurations: [] };
  });
  const commissionConfig = new CommissionConfigService({ executeQuery } as never);
  const commissions = new CommissionsService(
    {} as never,
    { executeQuery } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    undefined,
    undefined,
    commissionConfig
  );
  const resolveDeliveryWaiverCommission = jest.spyOn(
    commissions,
    'resolveDeliveryWaiverCommission'
  );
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
    commissionsService: commissions,
    deliveryConfigService,
    logger: { error: jest.fn(), warn: jest.fn(), log: jest.fn() },
  });
  return {
    service,
    executeQuery,
    resolveDeliveryWaiverCommission,
    deliveryConfigService,
  };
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
    const { service, resolveDeliveryWaiverCommission, deliveryConfigService } =
      createHarness(false);
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'Gabon' }),
      'biz-1',
      160000
    );

    expect(deliveryConfigService.getMaxDeliveryFee).toHaveBeenCalledWith('GA');
    expect(resolveDeliveryWaiverCommission).toHaveBeenCalledWith(
      expect.objectContaining({ businessLocationId: 'loc-1', businessId: 'biz-1' })
    );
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

  it('resolves the ordered restaurant location rate, not the primary shop rate', async () => {
    // Primary location is a shop; the ordered location is a restaurant.
    const { service, executeQuery } = createHarness(false, {
      primaryRestaurant: false,
    });
    // 200000 XAF at the 5% restaurant rate earns ~9524, below 10000.
    // The primary shop rate (7%) would count ~13084 and waive the fee.
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'GA', businessLocationId: 'restaurant-loc' }),
      'biz-1',
      200000
    );

    expect(executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('GetBusinessLocationCommissionContext'),
      { id: 'restaurant-loc' }
    );
    expect(result.deliveryFeeWaived).toBe(false);
    expect(result.deliveryFee).toBe(800);
  });

  it('resolves the ordered shop location rate, not a restaurant primary location', async () => {
    const { service } = createHarness(true, { primaryRestaurant: true });
    // 200000 XAF at the 7% shop rate earns ~13084, above 10000.
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'GA', businessLocationId: 'shop-loc' }),
      'biz-1',
      200000
    );

    expect(result.deliveryFeeWaived).toBe(true);
    expect(result.deliveryFee).toBe(0);
  });

  it('waives a restaurant order once its own 5% commission meets the threshold', async () => {
    const { service } = createHarness(false);
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'GA', businessLocationId: 'restaurant-loc' }),
      'biz-1',
      210000
    );

    expect(result.deliveryFeeWaived).toBe(true);
    expect(result.deliveryFee).toBe(0);
  });

  it('respects DB-configured overrides for the ordered location', async () => {
    // DB sets the Gabon shop rate to 3%: 200000 earns ~5825, below 10000,
    // where the 7% default (~13084) would waive the fee.
    const lowShop = createHarness(false, {
      rates: [
        { config_key: 'item_commission_percentage', country_code: 'GA', number_value: 3 },
      ],
    });
    const kept = await lowShop.service.applyDeliveryWaiver(
      feeInfo({ country: 'GA', businessLocationId: 'shop-loc' }),
      'biz-1',
      200000
    );
    expect(kept.deliveryFeeWaived).toBe(false);
    expect(kept.deliveryFee).toBe(800);

    // DB sets the restaurant rate to 8%: 150000 earns ~11111, above 10000,
    // where the 5% default (~7143) would keep the fee.
    const highRestaurant = createHarness(false, {
      rates: [
        { config_key: 'restaurant_commission_percentage', country_code: null, number_value: 8 },
      ],
    });
    const waived = await highRestaurant.service.applyDeliveryWaiver(
      feeInfo({ country: 'GA', businessLocationId: 'restaurant-loc' }),
      'biz-1',
      150000
    );
    expect(waived.deliveryFeeWaived).toBe(true);
    expect(waived.deliveryFee).toBe(0);
  });

  it('does not query the unused agent delivery-commission configs', async () => {
    const { service, executeQuery } = createHarness(false);
    await service.applyDeliveryWaiver(
      feeInfo({ country: 'GA' }),
      'biz-1',
      160000
    );

    const queries = executeQuery.mock.calls.map(([q]) => String(q));
    expect(queries.some((q) => q.includes('GetBusinessLocationCommissionContext'))).toBe(true);
    expect(queries.some((q) => q.includes('GetDeliveryCommissionConfigs'))).toBe(false);
  });

  it('reuses the checkout commission resolved for the same location', async () => {
    const { service, executeQuery, resolveDeliveryWaiverCommission } =
      createHarness(false);
    // Checkout snapshotted 12% for loc-1: 100000 earns ~10714, above 10000,
    // while the location's current 7% (~6542) would keep the fee.
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'GA', businessLocationId: 'loc-1' }),
      'biz-1',
      100000,
      { commissionRateBps: 1200, promoApplied: false }
    );

    expect(resolveDeliveryWaiverCommission).toHaveBeenCalledWith(
      expect.objectContaining({
        businessLocationId: 'loc-1',
        resolvedCheckoutCommission: { commissionRateBps: 1200, promoApplied: false },
      })
    );
    const queries = executeQuery.mock.calls.map(([q]) => String(q));
    expect(queries.some((q) => q.includes('GetBusinessLocationCommissionContext'))).toBe(false);
    expect(result.deliveryFeeWaived).toBe(true);
    expect(result.deliveryFee).toBe(0);
  });

  describe('missing ordered location falls back to the market rate', () => {
    it('keeps the Africa shop rate (7%), not the 12% null-country default', async () => {
      const { service, executeQuery } = createHarness(false, {
        primaryRestaurant: false,
      });
      // 100000 XAF at 7% earns ~6542 (fee kept); at 12% ~10714 (fee waived).
      const result = await service.applyDeliveryWaiver(
        feeInfo({ country: 'Cameroon', businessLocationId: undefined }),
        'biz-1',
        100000
      );

      expect(executeQuery).toHaveBeenCalledWith(
        expect.stringContaining('BusinessPrimaryLocationRestaurant'),
        { id: 'biz-1' }
      );
      expect(result.deliveryFeeWaived).toBe(false);
      expect(result.deliveryFee).toBe(800);
    });

    it('uses the Canada shop rate (12%) for a Canada delivery', async () => {
      const { service } = createHarness(false, { primaryRestaurant: false });
      const result = await service.applyDeliveryWaiver(
        feeInfo({ country: 'Canada', businessLocationId: undefined }),
        'biz-1',
        100000
      );

      expect(result.deliveryFeeWaived).toBe(true);
      expect(result.deliveryFee).toBe(0);
    });

    it('uses the 5% restaurant rate when the primary location is a restaurant', async () => {
      const { service } = createHarness(false, { primaryRestaurant: true });
      // 160000 XAF at 5% earns ~7619 (fee kept); at the 7% shop rate ~10467 (waived).
      const result = await service.applyDeliveryWaiver(
        feeInfo({ country: 'Gabon', businessLocationId: undefined }),
        'biz-1',
        160000
      );

      expect(result.deliveryFeeWaived).toBe(false);
      expect(result.deliveryFee).toBe(800);
    });

    it('ignores a checkout commission that was not resolved for a known location', async () => {
      const { service } = createHarness(false, { primaryRestaurant: false });
      const result = await service.applyDeliveryWaiver(
        feeInfo({ country: 'Cameroon', businessLocationId: undefined }),
        'biz-1',
        100000,
        { commissionRateBps: 1200, promoApplied: false }
      );

      expect(result.deliveryFeeWaived).toBe(false);
      expect(result.deliveryFee).toBe(800);
    });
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
    const { service, resolveDeliveryWaiverCommission } = createHarness();
    const missingBusiness = await service.applyDeliveryWaiver(feeInfo(), undefined, 80000);
    const zeroSubtotal = await service.applyDeliveryWaiver(feeInfo(), 'biz-1', 0);

    expect(missingBusiness.deliveryFeeWaived).toBe(false);
    expect(zeroSubtotal.deliveryFeeWaived).toBe(false);
    expect(resolveDeliveryWaiverCommission).not.toHaveBeenCalled();
  });

  it('waives a 100000 Canada shop cart at 12% and keeps the fee for the same Africa cart at 7%', async () => {
    const canada = createHarness(false, { locationCountry: 'CA' });
    const waived = await canada.service.applyDeliveryWaiver(
      feeInfo({ country: 'Canada', businessLocationId: 'canada-shop-loc' }),
      'biz-1',
      100000
    );
    expect(canada.deliveryConfigService.getMaxDeliveryFee).toHaveBeenCalledWith('CA');
    expect(waived.deliveryFeeWaived).toBe(true);
    expect(waived.deliveryFee).toBe(0);

    const africa = createHarness(false);
    const kept = await africa.service.applyDeliveryWaiver(
      feeInfo({ country: 'Cameroon' }),
      'biz-1',
      100000
    );
    expect(africa.deliveryConfigService.getMaxDeliveryFee).toHaveBeenCalledWith('CM');
    expect(kept.deliveryFeeWaived).toBe(false);
    expect(kept.deliveryFee).toBe(800);
  });

  it('treats a null restaurant flag as a shop rate', async () => {
    const { service } = createHarness(null);
    const result = await service.applyDeliveryWaiver(
      feeInfo({ country: 'Gabon' }),
      'biz-1',
      160000
    );
    expect(result.deliveryFeeWaived).toBe(true);
    expect(result.deliveryFee).toBe(0);
  });

  it('waives a restaurant cart only once the 5% flat commission meets the threshold', async () => {
    const below = createHarness(true);
    const kept = await below.service.applyDeliveryWaiver(
      feeInfo({ country: 'Gabon' }),
      'biz-1',
      209999
    );
    expect(kept.deliveryFeeWaived).toBe(false);
    expect(kept.deliveryFee).toBe(800);

    const above = createHarness(true);
    const waived = await above.service.applyDeliveryWaiver(
      feeInfo({ country: 'Gabon' }),
      'biz-1',
      210000
    );
    expect(waived.deliveryFeeWaived).toBe(true);
    expect(waived.deliveryFee).toBe(0);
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
