jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { MerchantEngagementService } from './merchant-engagement.service';

function serviceWith(result: unknown) {
  const executeQuery = jest.fn(async () => result);
  const service = Object.create(MerchantEngagementService.prototype) as any;
  service.hasuraSystem = { executeQuery };
  return { service, executeQuery };
}

const emptyAggregates = {
  approved: { aggregate: { count: 0 } },
  pending: { aggregate: { count: 0 } },
  rejected: { aggregate: { count: 0 } },
  approved_rentals: { aggregate: { count: 0 } },
  pending_rentals: { aggregate: { count: 0 } },
  rejected_rentals: { aggregate: { count: 0 } },
  latest_item: [],
  latest_rental: [],
  cleanup: { aggregate: { count: 0 } },
  views: { aggregate: { count: 0 } },
  orders: { aggregate: { count: 0 } },
  approved_reels: { aggregate: { count: 0 } },
  top_inventory: [],
  activated: [],
};

describe('engagement catalog signals', () => {
  it('counts only active sale items and non-deleted rental parents', async () => {
    const { service, executeQuery } = serviceWith(emptyAggregates);
    await service.loadCatalogSignals('biz-1');
    const query = String(executeQuery.mock.calls[0][0]);
    const pending = query.slice(
      query.indexOf('pending: items_aggregate'),
      query.indexOf('rejected: items_aggregate')
    );
    const rejected = query.slice(
      query.indexOf('rejected: items_aggregate'),
      query.indexOf('pending_rentals:')
    );
    const pendingRentals = query.slice(
      query.indexOf('pending_rentals:'),
      query.indexOf('rejected_rentals:')
    );
    const rejectedRentals = query.slice(
      query.indexOf('rejected_rentals:'),
      query.indexOf('latest_item:')
    );
    expect(pending).toContain('status: { _eq: active }');
    expect(rejected).toContain('status: { _eq: active }');
    expect(rejected).toContain('moderation_status: { _eq: rejected }');
    expect(pendingRentals).toContain(
      'rental_item: { deleted_at: { _is_null: true } }'
    );
    expect(rejectedRentals).toContain(
      'rental_item: { deleted_at: { _is_null: true } }'
    );
    expect(executeQuery.mock.calls[0][1]).toEqual({ businessId: 'biz-1' });
  });

  it('adds sale and rental declines, including a numeric string', () => {
    const service = Object.create(MerchantEngagementService.prototype) as any;
    const mapped = service.mapCatalogSignals({
      rejected: { aggregate: { count: '2' } },
      rejected_rentals: { aggregate: { count: null } },
      pending: { aggregate: { count: 1 } },
      pending_rentals: { aggregate: { count: '3' } },
      latest_item: [{ created_at: '2026-12-01T00:00:00.000Z' }],
      latest_rental: [{ created_at: '2026-12-06T00:00:00.000Z' }],
    });
    expect(mapped.rejectedItemCount).toBe(2);
    expect(mapped.pendingItemCount).toBe(4);
    expect(mapped.lastCatalogItemAt).toBe('2026-12-06T00:00:00.000Z');
  });

  it('keeps a real decline count when the rental aggregate is missing', () => {
    const service = Object.create(MerchantEngagementService.prototype) as any;
    const mapped = service.mapCatalogSignals({
      rejected: { aggregate: { count: 2 } },
    });
    expect(mapped.rejectedItemCount).toBe(2);
    expect(mapped.pendingItemCount).toBe(0);
    expect(mapped.approvedItemCount).toBe(0);
    expect(mapped.lastCatalogItemAt).toBeNull();
  });
});
