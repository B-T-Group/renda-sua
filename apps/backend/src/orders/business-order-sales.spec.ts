import { DateTime } from 'luxon';
import {
  parseSalesPeriod,
  parseSalesStatus,
  salesPeriodWindow,
} from './business-order-sales.period';
import { todayWindow } from '../dashboard/dashboard-today.util';
import {
  groupSalesByItem,
  salesLineMerchantRevenue,
  summarizeSales,
  toSalesOrderRow,
  type SalesOrderLike,
} from './business-order-sales.util';
import { BusinessOrderSalesService } from './business-order-sales.service';

const local = (iso: string, zone: string) =>
  DateTime.fromISO(iso).setZone(zone).toFormat('yyyy-MM-dd HH:mm');

describe('salesPeriodWindow', () => {
  // 2026-12-22 23:30 in Douala (UTC+1) = 22:30Z; in Toronto (EST) = 18:30 local.
  const now = new Date('2026-12-22T22:30:00.000Z');

  it.each(['Africa/Douala', 'America/Toronto'])(
    'today equals the dashboard todayWindow in %s',
    (zone) => {
      const w = salesPeriodWindow('today', zone, now);
      const t = todayWindow(zone, now);
      expect(w.startIso).toBe(t.startIso);
      expect(w.endIso).toBe(t.endIso);
      expect(w.zone).toBe(zone);
    }
  );

  it('today in Toronto starts at local midnight', () => {
    const w = salesPeriodWindow('today', 'America/Toronto', now);
    expect(local(w.startIso, 'America/Toronto')).toBe('2026-12-22 00:00');
    expect(local(w.endIso, 'America/Toronto')).toBe('2026-12-23 00:00');
  });

  it('late evening UTC is still the previous day in Toronto', () => {
    // 2026-12-23 02:00Z = 2026-12-22 21:00 Toronto
    const w = salesPeriodWindow(
      'today',
      'America/Toronto',
      new Date('2026-12-23T02:00:00Z')
    );
    expect(local(w.startIso, 'America/Toronto')).toBe('2026-12-22 00:00');
  });

  it.each(['Africa/Douala', 'America/Toronto'])(
    'yesterday is the calendar day before today in %s',
    (zone) => {
      const w = salesPeriodWindow('yesterday', zone, now);
      const today = salesPeriodWindow('today', zone, now);
      expect(local(w.startIso, zone)).toBe('2026-12-21 00:00');
      expect(w.endIso).toBe(today.startIso);
    }
  );

  it.each(['Africa/Douala', 'America/Toronto'])(
    '7d and 30d cover the last 7 / 30 calendar days including today in %s',
    (zone) => {
      const today = salesPeriodWindow('today', zone, now);
      const w7 = salesPeriodWindow('7d', zone, now);
      const w30 = salesPeriodWindow('30d', zone, now);
      expect(local(w7.startIso, zone)).toBe('2026-12-16 00:00');
      expect(local(w30.startIso, zone)).toBe('2026-11-23 00:00');
      expect(w7.endIso).toBe(today.endIso);
      expect(w30.endIso).toBe(today.endIso);
    }
  );

  it('keeps local midnight across the Toronto DST end (Nov 1, 2026)', () => {
    const w = salesPeriodWindow(
      '7d',
      'America/Toronto',
      new Date('2026-11-03T15:00:00Z')
    );
    expect(local(w.startIso, 'America/Toronto')).toBe('2026-10-28 00:00');
    expect(w.startIso).toBe('2026-10-28T04:00:00.000Z'); // EDT
    expect(w.endIso).toBe('2026-11-04T05:00:00.000Z'); // EST
  });

  it('falls back to Africa/Douala for a missing or invalid timezone', () => {
    expect(salesPeriodWindow('today', null, now).zone).toBe('Africa/Douala');
    expect(salesPeriodWindow('today', 'Not/AZone', now).zone).toBe(
      'Africa/Douala'
    );
  });

  it('parses period and status params', () => {
    expect(parseSalesPeriod(undefined)).toBe('today');
    expect(parseSalesPeriod('30d')).toBe('30d');
    expect(parseSalesPeriod('week')).toBeNull();
    expect(parseSalesStatus('')).toBe('all');
    expect(parseSalesStatus('completed')).toBe('completed');
    expect(parseSalesStatus('cancelled')).toBeNull();
  });
});

const net = (over: Partial<SalesOrderLike> = {}): SalesOrderLike => ({
  id: 'o-net',
  order_number: 'RS-1',
  created_at: '2026-12-22T10:00:00Z',
  current_status: 'delivered',
  currency: 'XAF',
  business_location_id: 'loc-1',
  pricing_version: 2,
  subtotal: 1120, // buyer item subtotal = merchant 1000 + 12% commission
  merchant_items_subtotal: 1000,
  item_tax_amount: 50,
  service_fee: 100,
  order_items: [
    {
      id: 'l1',
      item_id: 'pizza',
      item_variant_id: 'large',
      item_name: 'Pizza',
      variant_name: 'Large',
      quantity: 2,
      unit_price: 560,
      total_price: 1120,
      merchant_unit_price: 500,
      item: {
        item_images: [
          { image_url: 'a.jpg', display_url: 'a.webp', image_type: 'main' },
        ],
      },
    },
  ],
  ...over,
});

const legacy = (over: Partial<SalesOrderLike> = {}): SalesOrderLike => ({
  id: 'o-legacy',
  order_number: 'RS-0',
  created_at: '2026-12-22T09:00:00Z',
  current_status: 'preparing',
  currency: 'XAF',
  pricing_version: 1,
  subtotal: 3000,
  merchant_items_subtotal: null,
  item_tax_amount: 0,
  order_items: [
    {
      id: 'l2',
      item_id: 'pizza',
      item_variant_id: 'small',
      item_name: 'Pizza',
      variant_name: 'Small',
      quantity: 3,
      unit_price: 1000,
      total_price: 3000,
    },
  ],
  ...over,
});

describe('business sales amounts (net pricing)', () => {
  it('uses merchant_items_subtotal and keeps item tax separate', () => {
    const row = toSalesOrderRow(net());
    expect(row.merchant_amount).toBe(1000);
    expect(row.item_tax_amount).toBe(50);
    const s = summarizeSales([net(), legacy()]);
    expect(s).toEqual({
      order_count: 2,
      total_items_sold: 5,
      merchant_revenue: 4000,
      item_tax_total: 50,
    });
  });

  it('never counts buyer commission or the client service fee', () => {
    const s = summarizeSales([net()]);
    expect(s.merchant_revenue).toBe(1000); // not 1120, not 1220
    const items = groupSalesByItem([net()], 'XAF');
    expect(items[0].merchant_revenue).toBe(1000); // 500 x 2, not 1120
  });

  it('falls back to subtotal and total_price on legacy orders', () => {
    expect(toSalesOrderRow(legacy()).merchant_amount).toBe(3000);
    expect(salesLineMerchantRevenue(legacy(), legacy().order_items![0])).toBe(
      3000
    );
  });

  it('scales a net line without merchant_unit_price instead of using the buyer price', () => {
    const o = net({
      order_items: [
        {
          id: 'x',
          item_id: 'a',
          item_name: 'A',
          quantity: 2,
          total_price: 1120,
          merchant_unit_price: null,
        },
      ],
    });
    expect(salesLineMerchantRevenue(o, o.order_items![0])).toBe(1000);
  });

  it('row never exposes service fee, commission or buyer totals', () => {
    const row = toSalesOrderRow(net()) as unknown as Record<string, unknown>;
    for (const k of [
      'service_fee',
      'commission_amount',
      'subtotal',
      'total_amount',
      'client_charged_total',
    ]) {
      expect(row[k]).toBeUndefined();
    }
    expect(row.client_name).toBeNull();
  });
});

describe('groupSalesByItem', () => {
  it('groups by item + variant and sorts by revenue then quantity', () => {
    const second = net({
      id: 'o-net-2',
      subtotal: 560,
      merchant_items_subtotal: 500,
      order_items: [
        {
          id: 'l3',
          item_id: 'pizza',
          item_variant_id: 'large',
          item_name: 'Pizza',
          variant_name: 'Large',
          quantity: 1,
          total_price: 560,
          merchant_unit_price: 500,
        },
      ],
    });
    const juice = net({
      id: 'o-juice',
      subtotal: 2240,
      merchant_items_subtotal: 2000,
      order_items: [
        {
          id: 'l4',
          item_id: 'juice',
          item_variant_id: null,
          item_name: 'Juice',
          quantity: 4,
          total_price: 2240,
          merchant_unit_price: 500,
        },
      ],
    });
    const items = groupSalesByItem([net(), second, legacy(), juice], 'XAF');
    expect(
      items.map((i) => [
        i.item_name,
        i.variant_name,
        i.quantity_sold,
        i.order_count,
        i.merchant_revenue,
      ])
    ).toEqual([
      ['Pizza', 'Small', 3, 1, 3000],
      ['Juice', null, 4, 1, 2000],
      ['Pizza', 'Large', 3, 2, 1500],
    ]);
    expect(items[2].thumbnail_url).toBe('a.webp');
    expect(items[0].currency).toBe('XAF');
  });
});

describe('BusinessOrderSalesService', () => {
  const now = new Date('2026-12-22T22:30:00.000Z');
  const BIZ = '11111111-1111-1111-1111-111111111111';
  const LOC = '22222222-2222-2222-2222-222222222222';

  function make(opts: {
    persona?: string;
    businessId?: string | null;
    timezone?: string | null;
    orders?: SalesOrderLike[];
    locationOwner?: string | null;
    ownerTz?: string | null;
  }) {
    const calls: Array<{ q: string; v: any }> = [];
    const hasura = {
      executeQuery: jest.fn(async (q: string, v: any) => {
        calls.push({ q, v });
        if (q.includes('SalesLocationOwner')) {
          return {
            business_locations_by_pk: opts.locationOwner
              ? { business_id: opts.locationOwner }
              : null,
          };
        }
        if (q.includes('BusinessOwnerTimezone')) {
          return {
            businesses_by_pk: { user: { timezone: opts.ownerTz ?? null } },
          };
        }
        return { orders: opts.orders ?? [] };
      }),
    };
    const users = {
      getUser: jest.fn(async () => ({
        timezone: opts.timezone ?? 'Africa/Douala',
        business:
          opts.businessId === null ? undefined : { id: opts.businessId ?? BIZ },
        active_persona: opts.persona ?? 'business',
      })),
      sessionPersonaContext: jest.fn(() => ({})),
    };
    const svc = new BusinessOrderSalesService(hasura as any, users as any);
    return { svc, calls, hasura };
  }

  const salesCall = (calls: Array<{ q: string; v: any }>) =>
    calls.find((c) => c.q.includes('BusinessOrderSales'))!;

  it('defaults to today in the owner timezone and excludes non-sale statuses', async () => {
    const { svc, calls } = make({ orders: [net()] });
    const res = await svc.getForBusinessOwner({}, now);
    const t = todayWindow('Africa/Douala', now);
    expect(res.period).toBe('today');
    expect(res.windowStart).toBe(t.startIso);
    expect(res.windowEnd).toBe(t.endIso);
    const and = salesCall(calls).v.where._and;
    expect(and).toContainEqual({ business_id: { _eq: BIZ } });
    expect(and).toContainEqual({
      created_at: { _gte: t.startIso, _lt: t.endIso },
    });
    expect(and).toContainEqual({
      current_status: {
        _nin: [
          'pending_payment',
          'cancelled',
          'failed',
          'refunded',
          'refund_approved_full',
        ],
      },
    });
    expect(salesCall(calls).q).toContain(
      'order_by: [{ created_at: desc }, { id: desc }]'
    );
    expect(
      calls.filter((c) => c.q.includes('BusinessOrderSales'))
    ).toHaveLength(1);
  });

  it('matches Home salesToday for the same orders', async () => {
    const { svc } = make({
      timezone: 'America/Toronto',
      orders: [net(), legacy()],
    });
    const res = await svc.getForBusinessOwner({ period: 'today' }, now);
    expect(res.summary.merchantRevenue).toBe(4000);
    expect(res.summary.orderCount).toBe(2);
    expect(res.currency).toBe('XAF');
    expect(res.timezone).toBe('America/Toronto');
  });

  it('includes active and completed orders, newest first as returned', async () => {
    const { svc } = make({ orders: [net(), legacy()] });
    const res = await svc.getForBusinessOwner({}, now);
    expect(res.orders.map((o) => o.currentStatus)).toEqual([
      'delivered',
      'preparing',
    ]);
    expect(res.orders[0].merchantAmount).toBe(1000);
  });

  it('filters by an owned location and 404s a foreign one', async () => {
    const ok = make({ locationOwner: BIZ });
    const res = await ok.svc.getForBusinessOwner(
      { location: LOC, period: '7d' },
      now
    );
    expect(res.locationId).toBe(LOC);
    expect(salesCall(ok.calls).v.where._and).toContainEqual({
      business_location_id: { _eq: LOC },
    });

    const bad = make({ locationOwner: 'someone-else' });
    await expect(
      bad.svc.getForBusinessOwner({ businessLocationId: LOC }, now)
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      bad.svc.getForBusinessOwner({ location: 'nope' }, now)
    ).rejects.toMatchObject({ status: 400 });
  });

  it('applies active / completed status filters', async () => {
    const a = make({});
    await a.svc.getForBusinessOwner({ status: 'completed' }, now);
    expect(salesCall(a.calls).v.where._and).toContainEqual({
      current_status: { _in: ['delivered', 'complete'] },
    });
    await expect(
      a.svc.getForBusinessOwner({ status: 'bogus' }, now)
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      a.svc.getForBusinessOwner({ period: 'all' }, now)
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rejects non-business personas', async () => {
    const { svc } = make({ persona: 'client', businessId: null });
    await expect(svc.getForBusinessOwner({}, now)).rejects.toMatchObject({
      status: 403,
    });
  });

  it('delegate scope is limited to the delegation location and uses the owner timezone', async () => {
    const { svc, calls } = make({ ownerTz: 'America/Toronto' });
    const res = await svc.getSales(
      { businessId: BIZ, locationId: LOC },
      { period: 'yesterday' },
      now
    );
    expect(res.timezone).toBe('America/Toronto');
    expect(local(res.windowStart, 'America/Toronto')).toBe('2026-12-21 00:00');
    expect(salesCall(calls).v.where._and).toContainEqual({
      business_location_id: { _eq: LOC },
    });
    expect(salesCall(calls).v.where._and).toContainEqual({
      business_id: { _eq: BIZ },
    });
  });

  it('does not select service fee or commission columns', async () => {
    const { svc, calls } = make({});
    await svc.getForBusinessOwner({}, now);
    const q = salesCall(calls).q;
    expect(q).not.toMatch(/service_fee|commission|total_amount|delivery_fee/);
  });
});
