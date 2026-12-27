import { Logger } from '@nestjs/common';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { DashboardService } from './dashboard.service';

describe('DashboardService boost eligibility', () => {
  let service: DashboardService;
  let hasuraUserService: { getUser: jest.Mock };
  let hasuraSystemService: { executeQuery: jest.Mock };

  const emptyAggregates = {
    items_aggregate: { aggregate: { count: 0 } },
    rental_location_listings_aggregate: { aggregate: { count: 0 } },
    orders_aggregate: { aggregate: { count: 0 } },
    failed_deliveries_aggregate: { aggregate: { count: 0 } },
  };

  beforeEach(() => {
    hasuraUserService = { getUser: jest.fn() };
    hasuraSystemService = {
      executeQuery: jest.fn().mockResolvedValue(emptyAggregates),
    };
    service = new DashboardService(
      hasuraUserService as any,
      hasuraSystemService as any,
      {} as any,
      { hasPermission: jest.fn().mockResolvedValue(false) } as any,
      {
        listPendingForBusiness: jest
          .fn()
          .mockResolvedValue({ incoming: [], outgoing: [] }),
      } as any,
      {
        pendingSummary: jest.fn().mockResolvedValue({ count: 0, firstJob: null }),
      } as any,
      { resolveRailForUser: jest.fn().mockResolvedValue('mobile_money') } as any,
      { isPayoutReady: jest.fn().mockResolvedValue(false) } as any,
      { getOpenOrders: jest.fn().mockResolvedValue({ orders: [] }) } as any
    );
  });
  function setup(fail = false) {
    jest.spyOn(service as any, 'canViewPlatformStats').mockResolvedValue(false);
    hasuraUserService.getUser.mockResolvedValue({
      id: 'u1',
      user_type_id: 'business', active_persona: 'business',
      business: { id: 'biz-1' },
    });
    (service as any).paymentRouting = new PaymentRoutingService(
      hasuraSystemService as any,
      { get: () => ({ enabledCountries: ['CA'] }) } as any
    );
    hasuraSystemService.executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('query BoostEligibility')) {
        if (fail) throw new Error('eligibility unavailable');
        return {
          businesses_by_pk: { id: 'biz-1', user: { country: 'CA' }, business_locations: [] },
          items_aggregate: { aggregate: { count: 5 } },
          supported_payment_systems: [{ name: 'stripe', country: 'CA' }],
          orders: [],
          business_boosts: [],
        };
      }
      return emptyAggregates;
    });
  }

  it('returns boost eligibility and the promotion suggestion with the dashboard', async () => {
    setup();
    const result = await service.getAggregates();
    expect(result.boostEligibility).toMatchObject({
      eligible: true,
      itemCount: 5,
      country: 'CA',
      suggestPromoteNoRecentSales: true,
    });
  });

  it('keeps the dashboard available and hides boosts when eligibility cannot load', async () => {
    setup(true);
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      const result = await service.getAggregates();
      expect(result.boostEligibility).toBeNull();
    } finally {
      warn.mockRestore();
    }
  });
});
