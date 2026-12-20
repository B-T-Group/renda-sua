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
