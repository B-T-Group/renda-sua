import { HttpException, HttpStatus } from '@nestjs/common';
import {
  DashboardLocationAggregatesService,
  OPEN_ORDER_STATUSES,
} from './dashboard-location-aggregates.service';

const agg = (n: number, subtotal?: number) => ({
  aggregate: {
    count: n,
    ...(subtotal === undefined ? {} : { sum: { subtotal } }),
  },
});

describe('DashboardLocationAggregatesService', () => {
  let service: DashboardLocationAggregatesService;
  let hasuraUserService: { getUser: jest.Mock };
  let executeQuery: jest.Mock;

  const business = (extra: Record<string, unknown> = {}) => ({
    id: 'u1',
    user_type_id: 'business',
    active_persona: 'business',
    business: { id: 'biz-1' },
    timezone: 'Africa/Douala',
    ...extra,
  });

  beforeEach(() => {
    hasuraUserService = { getUser: jest.fn().mockResolvedValue(business()) };
    executeQuery = jest.fn();
    service = new DashboardLocationAggregatesService(
      hasuraUserService as any,
      { executeQuery } as any
    );
  });

  it('rejects callers without an active business persona', async () => {
    hasuraUserService.getUser.mockResolvedValue({
      id: 'u2',
      user_type_id: 'client',
      active_persona: 'client',
      client: { id: 'c1' },
    });
    await expect(service.getLocationAggregates()).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
    await expect(service.getLocationAggregates()).rejects.toBeInstanceOf(
      HttpException
    );
    expect(executeQuery).not.toHaveBeenCalled();
  });

  it('returns an empty list when the business has no locations', async () => {
    executeQuery.mockResolvedValueOnce({ business_locations: [] });
    const out = await service.getLocationAggregates();
    expect(out.locations).toEqual([]);
    expect(out.salesWindowDays).toBe(30);
    expect(executeQuery).toHaveBeenCalledTimes(1);
  });

  it('scopes every query to the caller business and its own location ids', async () => {
    executeQuery.mockImplementation(async (query: string, vars: any) => {
      if (query.includes('DashboardLocationIds')) {
        expect(vars).toEqual({ businessId: 'biz-1' });
        return { business_locations: [{ id: 'loc-a' }, { id: 'loc-b' }] };
      }
      if (query.includes('DashboardLocationLowStock')) {
        expect(vars).toEqual({ ids: ['loc-a', 'loc-b'] });
        return { business_inventory: [] };
      }
      expect(vars.businessId).toBe('biz-1');
      expect(vars.l0).toBe('loc-a');
      expect(vars.l1).toBe('loc-b');
      expect(vars.l2).toBeUndefined();
      return {};
    });
    await service.getLocationAggregates();
    expect(executeQuery).toHaveBeenCalledTimes(3);
  });

  it('maps aggregates per location, in location order', async () => {
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('DashboardLocationIds')) {
        return { business_locations: [{ id: 'loc-a' }, { id: 'loc-b' }] };
      }
      if (query.includes('DashboardLocationLowStock')) {
        return {
          business_inventory: [
            // out of stock
            {
              business_location_id: 'loc-a',
              computed_available_quantity: 0,
              reorder_point: 0,
            },
            // at the reorder point
            {
              business_location_id: 'loc-a',
              computed_available_quantity: 3,
              reorder_point: 3,
            },
            // healthy, above its reorder point
            {
              business_location_id: 'loc-a',
              computed_available_quantity: 9,
              reorder_point: 3,
            },
            // negative available counts as out of stock
            {
              business_location_id: 'loc-b',
              computed_available_quantity: -1,
              reorder_point: null,
            },
          ],
        };
      }
      return {
        items_0: agg(42),
        s30_0: agg(28, 186000),
        std_0: agg(6, '24500'),
        open_0: agg(3),
        views_0: agg(124),
        listings_0: agg(6),
        reqs_0: agg(2),
        active_0: agg(3),
        hand_0: agg(1),
        items_1: agg(7),
        s30_1: agg(0),
      };
    });

    const out = await service.getLocationAggregates();
    expect(out.locations).toEqual([
      {
        locationId: 'loc-a',
        itemCount: 42,
        sales30dAmount: 186000,
        sales30dCount: 28,
        salesTodayAmount: 24500,
        salesTodayCount: 6,
        openOrderCount: 3,
        lowStockCount: 2,
        views7d: 124,
        rentalListingCount: 6,
        pendingRentalRequestCount: 2,
        activeRentalCount: 3,
        rentalHandoversToday: 1,
      },
      {
        locationId: 'loc-b',
        itemCount: 7,
        sales30dAmount: 0,
        sales30dCount: 0,
        salesTodayAmount: 0,
        salesTodayCount: 0,
        openOrderCount: 0,
        lowStockCount: 1,
        views7d: 0,
        rentalListingCount: 0,
        pendingRentalRequestCount: 0,
        activeRentalCount: 0,
        rentalHandoversToday: 0,
      },
    ]);
  });

  it('excludes unpaid, cancelled, failed and refunded orders from sales, like Home', async () => {
    executeQuery.mockImplementation(async (query: string, vars: any) => {
      if (query.includes('DashboardLocationIds')) {
        return { business_locations: [{ id: 'loc-a' }] };
      }
      if (query.includes('DashboardLocationLowStock'))
        return { business_inventory: [] };
      expect(vars.nonSale).toEqual([
        'pending_payment',
        'cancelled',
        'failed',
        'refunded',
        'refund_approved_full',
      ]);
      expect(vars.open).toEqual([...OPEN_ORDER_STATUSES]);
      expect(vars.pickup).toBe('pickup');
      expect(vars.pendingRequest).toBe('pending');
      expect(query).toContain('count(columns: [item_id], distinct: true)');
      // Hasura types orders.fulfillment_method as an enum, not text.
      expect(query).toContain('$pickup: order_fulfillment_method_enum!');
      return {};
    });
    await service.getLocationAggregates();
  });

  it('computes a 30 day window ending at the end of the owner’s today', async () => {
    executeQuery.mockImplementation(async (query: string, vars: any) => {
      if (query.includes('DashboardLocationIds')) {
        return { business_locations: [{ id: 'loc-a' }] };
      }
      if (query.includes('DashboardLocationLowStock'))
        return { business_inventory: [] };
      // Douala is UTC+1, no DST. Now = 2026-12-04T15:00Z → local day starts 2026-12-03T23:00Z.
      expect(vars.startToday).toBe('2026-12-03T23:00:00.000Z');
      expect(vars.end).toBe('2026-12-04T23:00:00.000Z');
      expect(vars.start30).toBe('2026-11-04T23:00:00.000Z');
      expect(vars.since7).toBe('2026-11-27T15:00:00.000Z');
      return {};
    });
    const out = await service.getLocationAggregates(
      new Date('2026-12-04T15:00:00Z')
    );
    expect(out.salesWindowStart).toBe('2026-11-04T23:00:00.000Z');
  });

  it('reads decimal sale totals and turns null or junk aggregates into 0', async () => {
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('DashboardLocationIds')) {
        return { business_locations: [{ id: 'loc-a' }] };
      }
      if (query.includes('DashboardLocationLowStock')) {
        return { business_inventory: [] };
      }
      return {
        s30_0: { aggregate: { count: '2', sum: { subtotal: '186000.50' } } },
        std_0: { aggregate: { count: null, sum: { subtotal: null } } },
        items_0: { aggregate: { count: 'nope' } },
      };
    });
    const out = await service.getLocationAggregates();
    expect(out.locations[0]).toMatchObject({
      sales30dAmount: 186000.5,
      sales30dCount: 2,
      salesTodayAmount: 0,
      salesTodayCount: 0,
      itemCount: 0,
    });

  });
  it('adds net-priced orders at the business price (merchant_items_subtotal)', async () => {
    executeQuery.mockImplementation(async (query: string) => {
      if (query.includes('DashboardLocationIds')) {
        return { business_locations: [{ id: 'loc-a' }] };
      }
      if (query.includes('DashboardLocationLowStock')) {
        return { business_inventory: [] };
      }
      return {
        s30_0: { aggregate: { count: 2, sum: { subtotal: '1000' } } },
        s30n_0: {
          aggregate: { count: 1, sum: { merchant_items_subtotal: '350.25' } },
        },
        std_0: { aggregate: { count: 1, sum: { subtotal: '400' } } },
        stdn_0: {
          aggregate: { count: 1, sum: { merchant_items_subtotal: '150.10' } },
        },
      };
    });
    const out = await service.getLocationAggregates();
    expect(out.locations[0]).toMatchObject({
      sales30dAmount: 1350.25,
      sales30dCount: 3,
      salesTodayAmount: 550.1,
      salesTodayCount: 2,
    });
    const statsQuery = String(
      executeQuery.mock.calls.find((c) => String(c[0]).includes('s30n_0'))?.[0]
    );
    expect(statsQuery).toContain('pricing_version: { _gte: 2 }');
  });
});
