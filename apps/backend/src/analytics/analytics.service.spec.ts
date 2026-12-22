import { HttpException } from '@nestjs/common';
import { AnalyticsService, analyticsDateBounds } from './analytics.service';

describe('analyticsDateBounds', () => {
  it('returns undefined when no dates are given', () => {
    expect(analyticsDateBounds()).toBeUndefined();
    expect(analyticsDateBounds('', '')).toBeUndefined();
  });

  it('covers whole UTC days for date-only values', () => {
    expect(analyticsDateBounds('2026-12-01', '2026-12-07')).toEqual({
      _gte: '2026-12-01T00:00:00.000Z',
      _lte: '2026-12-07T23:59:59.999Z',
    });
  });

  it('uses full ISO timestamps as given and allows one-sided ranges', () => {
    expect(analyticsDateBounds('2026-12-01T05:00:00.000Z')).toEqual({
      _gte: '2026-12-01T05:00:00.000Z',
    });
    expect(analyticsDateBounds(undefined, '2026-12-07T10:00:00-05:00')).toEqual(
      {
        _lte: '2026-12-07T15:00:00.000Z',
      }
    );
  });

  it('rejects invalid or reversed ranges with 400', () => {
    expect(() => analyticsDateBounds('yesterday')).toThrow(HttpException);
    expect(() => analyticsDateBounds('2026-13-40')).toThrow(HttpException);
    expect(() => analyticsDateBounds('2026-12-08', '2026-12-07')).toThrow(
      HttpException
    );
  });
});

describe('AnalyticsService.getBusinessAnalytics', () => {
  function make(lines: any[], delivered: any[] = []) {
    const calls: Array<{ q: string; v: any }> = [];
    const hasura = {
      executeQuery: jest.fn(async (q: string, v: any) => {
        calls.push({ q, v });
        if (q.includes('GetTopItems')) return { order_items: lines };
        if (q.includes('GetRevenueByPeriod')) return { orders: delivered };
        if (q.includes('query GetRevenue(')) {
          return {
            orders_aggregate: {
              aggregate: { count: delivered.length },
              nodes: delivered,
            },
          };
        }
        if (q.includes('GetOrderCountByStatus'))
          return { orders_aggregate: { nodes: [] } };
        return { orders_aggregate: { aggregate: { count: 0 } } };
      }),
    };
    return { svc: new AnalyticsService(hasura as any), calls };
  }

  const netOrder = {
    id: 'o1',
    currency: 'XAF',
    pricing_version: 2,
    subtotal: 1120,
    merchant_items_subtotal: 1000,
  };

  it('passes startDate / endDate to every query', async () => {
    const { svc, calls } = make([]);
    await svc.getBusinessAnalytics('b1', '2026-12-01', '2026-12-07');
    expect(calls).toHaveLength(6);
    for (const c of calls) {
      expect(c.v.created).toEqual({
        _gte: '2026-12-01T00:00:00.000Z',
        _lte: '2026-12-07T23:59:59.999Z',
      });
      expect(c.q).toContain('created_at: $created');
    }
  });

  it('does not bound queries when no dates are given', async () => {
    const { svc, calls } = make([]);
    await svc.getBusinessAnalytics('b1');
    for (const c of calls) expect(c.v.created).toEqual({});
  });

  it('returns 400 for an invalid date', async () => {
    const { svc } = make([]);
    await expect(svc.getBusinessAnalytics('b1', 'nope')).rejects.toMatchObject({
      status: 400,
    });
  });

  it('groups every line (no 10-line cap), at merchant prices, in the real currency', async () => {
    const lines = Array.from({ length: 15 }, () => ({
      item_id: 'pizza',
      item_variant_id: null,
      item_name: 'Pizza',
      variant_name: null,
      quantity: 1,
      total_price: 1120,
      unit_price: 1120,
      merchant_unit_price: 1000,
      order: netOrder,
    }));
    lines.push({
      item_id: 'soda',
      item_variant_id: null,
      item_name: 'Soda',
      variant_name: null,
      quantity: 2,
      total_price: 1000,
      unit_price: 500,
      merchant_unit_price: null as any,
      order: {
        id: 'o2',
        currency: 'XAF',
        pricing_version: 1,
        subtotal: 1000,
        merchant_items_subtotal: null as any,
      },
    });
    const { svc, calls } = make(lines, [netOrder]);
    const res = await svc.getBusinessAnalytics('b1');
    const top = calls.find((c) => c.q.includes('GetTopItems'))!;
    expect(top.q).not.toMatch(/limit:\s*\d/);
    expect(res.topItems).toEqual([
      { itemName: 'Pizza', quantity: 15, totalRevenue: 15000 },
      { itemName: 'Soda', quantity: 2, totalRevenue: 1000 },
    ]);
    expect(res.currency).toBe('XAF');
    expect(res.totalRevenue).toBe(1000);
  });

  it('returns null currency when there are no orders', async () => {
    const { svc } = make([]);
    expect((await svc.getBusinessAnalytics('b1')).currency).toBeNull();
  });
});
