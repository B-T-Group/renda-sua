import { CommissionsService } from './commissions.service';

describe('CommissionsService retired launch promo behavior', () => {
  it('never applies 0% launch promo in resolveCheckoutCommission', async () => {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        application_configurations: [],
        business_locations_by_pk: {
          is_restaurant: false,
          address: { country: 'CM' },
          business: { id: 'biz-1', business_locations: [], business_addresses: [] },
        },
      }),
    };
    const launchPromo = {
      promoAvailableForBusiness: jest.fn().mockResolvedValue(true),
      consumePromoOrder: jest.fn().mockResolvedValue(true),
    };
    const service = new CommissionsService(
      {} as any,
      hasura as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      launchPromo as any
    );

    const res = await service.resolveCheckoutCommission({
      businessLocationId: 'loc-1',
      businessId: 'biz-1',
      fulfillment: 'delivery',
    });

    expect(res).toEqual({ commissionRateBps: 700, promoApplied: false });
    expect(launchPromo.promoAvailableForBusiness).not.toHaveBeenCalled();
  });

  it('resolves 5% (500 bps) for restaurant locations regardless of country or fulfillment', async () => {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        application_configurations: [],
        business_locations_by_pk: {
          is_restaurant: true,
          address: { country: 'CA' },
          business: { id: 'biz-2', business_locations: [], business_addresses: [] },
        },
      }),
    };
    const service = new CommissionsService(
      {} as any,
      hasura as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );

    const res = await service.resolveCheckoutCommission({
      businessLocationId: 'loc-2',
      businessId: 'biz-2',
      fulfillment: 'eat_in',
    });

    expect(res).toEqual({ commissionRateBps: 500, promoApplied: false });
  });
});
