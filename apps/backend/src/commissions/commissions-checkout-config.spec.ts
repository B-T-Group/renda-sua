import { CommissionConfigService } from './commission-config.service';
import { CommissionsService } from './commissions.service';

describe('resolveCheckoutCommission uses configured location rates', () => {
  const deliveryConfigs = {
    application_configurations: [
      { config_key: 'unverified_agent_base_delivery_commission', number_value: 80 },
    ],
  };

  const makeService = (opts: {
    location?: Record<string, unknown> | null;
    rates?: Array<Record<string, unknown>>;
  }) => {
    const hasura = {
      executeQuery: jest.fn(async (q: string) => {
        if (String(q).includes('GetCommissionRateConfigs')) {
          return { application_configurations: opts.rates ?? [] };
        }
        if (String(q).includes('GetBusinessLocationCommissionContext')) {
          return { business_locations_by_pk: opts.location ?? null };
        }
        return deliveryConfigs;
      }),
    };
    const commissionConfig = new CommissionConfigService(hasura as any);
    const service = new CommissionsService(
      {} as any,
      hasura as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { promoAvailableForBusiness: jest.fn() } as any,
      undefined,
      undefined,
      commissionConfig
    );
    return { service, hasura };
  };

  it('charges the DB country item rate, not the retired 0% promo', async () => {
    const { service } = makeService({
      location: {
        is_restaurant: false,
        address: { country: 'CM' },
        business: { id: 'biz-1', business_locations: [], business_addresses: [] },
      },
      rates: [
        { config_key: 'item_commission_percentage', country_code: 'CM', number_value: 9 },
        { config_key: 'restaurant_commission_percentage', country_code: null, number_value: 5 },
      ],
    });

    await expect(
      service.resolveCheckoutCommission({
        businessLocationId: 'loc-1',
        businessId: 'biz-1',
        fulfillment: 'pickup',
      })
    ).resolves.toEqual({ commissionRateBps: 900, promoApplied: false });
  });

  it('charges the configured restaurant rate for a restaurant location', async () => {
    const { service } = makeService({
      location: {
        is_restaurant: true,
        address: { country: 'CA' },
        business: { id: 'biz-2', business_locations: [], business_addresses: [] },
      },
      rates: [
        { config_key: 'item_commission_percentage', country_code: 'CA', number_value: 12 },
        { config_key: 'restaurant_commission_percentage', country_code: 'CA', number_value: 4 },
      ],
    });

    await expect(
      service.resolveCheckoutCommission({
        businessLocationId: 'loc-2',
        businessId: 'biz-2',
        fulfillment: 'eat_in',
      })
    ).resolves.toEqual({ commissionRateBps: 400, promoApplied: false });
  });

  it('falls back to another active location country when the order location has none', async () => {
    const { service } = makeService({
      location: {
        is_restaurant: false,
        address: { country: null },
        business: {
          id: 'biz-1',
          business_locations: [{ address: { country: 'CM' } }],
          business_addresses: [{ address: { country: 'CA' } }],
        },
      },
    });

    await expect(
      service.resolveCheckoutCommission({
        businessLocationId: 'loc-1',
        businessId: 'biz-1',
      })
    ).resolves.toEqual({ commissionRateBps: 700, promoApplied: false });
  });

  it('falls back to the business address country when no location country exists', async () => {
    const { service } = makeService({
      location: {
        is_restaurant: false,
        address: null,
        business: {
          id: 'biz-1',
          business_locations: [{ address: { country: null } }],
          business_addresses: [{ address: { country: 'Cameroon' } }],
        },
      },
    });

    await expect(
      service.resolveCheckoutCommission({
        businessLocationId: 'loc-1',
        businessId: 'biz-1',
      })
    ).resolves.toEqual({ commissionRateBps: 700, promoApplied: false });
  });

  it('uses the default 12% item rate when no location id is given', async () => {
    const { service } = makeService({});

    await expect(
      service.resolveCheckoutCommission({
        businessLocationId: null,
        businessId: 'biz-1',
      })
    ).resolves.toEqual({ commissionRateBps: 1200, promoApplied: false });
  });
});

describe('checkout and waiver commission lookups', () => {
  const makeService = (opts: {
    locations?: Record<string, Record<string, unknown>>;
    primaryRestaurant?: boolean | null;
    rates?: Array<Record<string, unknown>>;
  }) => {
    const hasura = {
      executeQuery: jest.fn(async (q: string, vars?: any) => {
        if (String(q).includes('GetCommissionRateConfigs')) {
          return { application_configurations: opts.rates ?? [] };
        }
        if (String(q).includes('GetBusinessLocationCommissionContext')) {
          return { business_locations_by_pk: opts.locations?.[vars?.id] ?? null };
        }
        if (String(q).includes('BusinessPrimaryLocationRestaurant')) {
          return {
            businesses_by_pk: {
              business_locations: [{ is_restaurant: opts.primaryRestaurant ?? false }],
            },
          };
        }
        return { application_configurations: [] };
      }),
    };
    const service = new CommissionsService(
      {} as any,
      hasura as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { promoAvailableForBusiness: jest.fn() } as any,
      undefined,
      undefined,
      new CommissionConfigService(hasura as any)
    );
    const queries = () => hasura.executeQuery.mock.calls.map(([q]) => String(q));
    return { service, queries };
  };

  const shop = (country: string) => ({
    is_restaurant: false,
    address: { country },
    business: { id: 'biz-1', business_locations: [], business_addresses: [] },
  });

  it('resolveCheckoutCommission reads the location once and skips agent delivery configs', async () => {
    const { service, queries } = makeService({ locations: { 'loc-cm': shop('CM') } });

    await expect(
      service.resolveCheckoutCommission({ businessLocationId: 'loc-cm', businessId: 'biz-1' })
    ).resolves.toEqual({ commissionRateBps: 700, promoApplied: false });
    expect(queries().filter((q) => q.includes('GetBusinessLocationCommissionContext'))).toHaveLength(1);
    expect(queries().some((q) => q.includes('GetDeliveryCommissionConfigs'))).toBe(false);
  });

  it('getCommissionConfigs still returns the agent delivery commissions', async () => {
    const { service, queries } = makeService({ locations: { 'loc-ca': shop('CA') } });

    await expect(service.getCommissionConfigs('loc-ca')).resolves.toMatchObject({
      rendasuaItemCommissionPercentage: 12,
      verifiedAgentBaseDeliveryCommission: 80,
    });
    expect(queries().some((q) => q.includes('GetDeliveryCommissionConfigs'))).toBe(true);
  });

  it('waiver resolves distinct rates per ordered location', async () => {
    const { service } = makeService({
      locations: {
        'loc-cm': shop('CM'),
        'loc-ca': shop('CA'),
        'loc-resto': { ...shop('GA'), is_restaurant: true },
      },
    });

    await expect(
      service.resolveDeliveryWaiverCommission({ businessLocationId: 'loc-cm', businessId: 'biz-1', countryCode: 'CM' })
    ).resolves.toEqual({ commissionRateBps: 700, promoApplied: false });
    await expect(
      service.resolveDeliveryWaiverCommission({ businessLocationId: 'loc-ca', businessId: 'biz-1', countryCode: 'CA' })
    ).resolves.toEqual({ commissionRateBps: 1200, promoApplied: false });
    await expect(
      service.resolveDeliveryWaiverCommission({ businessLocationId: 'loc-resto', businessId: 'biz-1', countryCode: 'GA' })
    ).resolves.toEqual({ commissionRateBps: 500, promoApplied: false });
  });

  it('waiver reuses the checkout commission only for a known location', async () => {
    const { service, queries } = makeService({ locations: { 'loc-cm': shop('CM') } });
    const resolved = { commissionRateBps: 650, promoApplied: false };

    await expect(
      service.resolveDeliveryWaiverCommission({
        businessLocationId: 'loc-cm',
        businessId: 'biz-1',
        countryCode: 'CM',
        resolvedCheckoutCommission: resolved,
      })
    ).resolves.toBe(resolved);
    expect(queries()).toHaveLength(0);

    await expect(
      service.resolveDeliveryWaiverCommission({
        businessLocationId: null,
        businessId: 'biz-1',
        countryCode: 'CM',
        resolvedCheckoutCommission: { commissionRateBps: 1200, promoApplied: false },
      })
    ).resolves.toEqual({ commissionRateBps: 700, promoApplied: false });
  });

  it('waiver without a location uses the delivery country market rate', async () => {
    const africa = makeService({ primaryRestaurant: false });
    await expect(
      africa.service.resolveDeliveryWaiverCommission({ businessLocationId: null, businessId: 'biz-1', countryCode: 'GA' })
    ).resolves.toEqual({ commissionRateBps: 700, promoApplied: false });

    const canada = makeService({ primaryRestaurant: false });
    await expect(
      canada.service.resolveDeliveryWaiverCommission({ businessLocationId: null, businessId: 'biz-1', countryCode: 'CA' })
    ).resolves.toEqual({ commissionRateBps: 1200, promoApplied: false });

    const restaurant = makeService({ primaryRestaurant: true });
    await expect(
      restaurant.service.resolveDeliveryWaiverCommission({ businessLocationId: null, businessId: 'biz-1', countryCode: 'CM' })
    ).resolves.toEqual({ commissionRateBps: 500, promoApplied: false });
  });

  it('waiver without a location respects DB-configured country overrides', async () => {
    const { service } = makeService({
      primaryRestaurant: false,
      rates: [{ config_key: 'item_commission_percentage', country_code: 'GA', number_value: 9 }],
    });
    await expect(
      service.resolveDeliveryWaiverCommission({ businessLocationId: null, businessId: 'biz-1', countryCode: 'GA' })
    ).resolves.toEqual({ commissionRateBps: 900, promoApplied: false });
  });
});
