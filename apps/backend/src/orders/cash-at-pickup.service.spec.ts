import { HttpException } from '@nestjs/common';
import { CashAtPickupService } from './cash-at-pickup.service';

describe('CashAtPickupService', () => {
  function makeService() {
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn(),
    };
    return { service: new CashAtPickupService(hasura as never), hasura };
  }

  it('recordNoShowStrike escalates warning -> cooldown_14d -> disabled', async () => {
    const { service, hasura } = makeService();
    hasura.executeMutation.mockResolvedValue({
      insert_client_cash_pickup_strikes_one: {
        id: 'strike-2',
        created_at: '2026-12-24T10:00:00.000Z',
      },
    });
    hasura.executeQuery.mockResolvedValue({
      client_cash_pickup_strikes: [
        { id: 'strike-2', created_at: '2026-12-24T10:00:00.000Z' },
        { id: 'strike-1', created_at: '2026-12-01T10:00:00.000Z' },
      ],
    });

    const result = await service.recordNoShowStrike({
      orderId: 'ord-2',
      userId: 'user-1',
      clientId: 'client-1',
      businessId: 'biz-1',
      businessLocationId: 'loc-1',
      recordedByUserId: 'merchant-1',
    });

    expect(result.strikes90d).toBe(2);
    expect(result.penalty).toBe('cooldown_14d');
    expect(result.cooldownUntil).toBe('2027-01-07T10:00:00.000Z');
  });

  it('applyCompletedOrderForgiveness clears oldest strike after 5 completed cash orders', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery
      .mockResolvedValueOnce({
        active: [
          { id: 'strike-old', created_at: '2026-11-01T10:00:00.000Z' },
          { id: 'strike-new', created_at: '2026-11-15T10:00:00.000Z' },
        ],
        latest_cleared: [],
      })
      .mockResolvedValueOnce({
        orders_aggregate: { aggregate: { count: 5 } },
      });
    hasura.executeMutation.mockResolvedValue({
      update_client_cash_pickup_strikes_by_pk: { id: 'strike-old' },
    });

    const res = await service.applyCompletedOrderForgiveness({
      userId: 'user-1',
      clientId: 'client-1',
    });
    expect(res).toEqual({ forgiven: true, clearedStrikeId: 'strike-old' });
    expect(hasura.executeMutation).toHaveBeenCalledTimes(1);
  });

  it('applyCompletedOrderForgiveness does not clear strike with fewer than 5 completed orders', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery
      .mockResolvedValueOnce({
        active: [{ id: 'strike-1', created_at: '2026-12-01T10:00:00.000Z' }],
        latest_cleared: [],
      })
      .mockResolvedValueOnce({
        orders_aggregate: { aggregate: { count: 4 } },
      });

    const res = await service.applyCompletedOrderForgiveness({
      userId: 'user-1',
      clientId: 'client-1',
    });
    expect(res).toEqual({ forgiven: false });
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('getBuyerReliabilityMap batches all clients in a single query and skips empty arrays', async () => {
    const { service, hasura } = makeService();
    const empty = await service.getBuyerReliabilityMap([]);
    expect(empty.size).toBe(0);
    expect(hasura.executeQuery).not.toHaveBeenCalled();

    hasura.executeQuery.mockResolvedValueOnce({
      completed: [{ client_id: 'c1' }, { client_id: 'c1' }, { client_id: 'c1' }],
      strikes: [{ client_id: 'c2' }],
    });
    const map = await service.getBuyerReliabilityMap(['c1', 'c2', 'c3', 'c1']);
    expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
    expect(map.get('c1')).toEqual({
      completed_orders_count: 3,
      noshow_strikes_90d: 0,
      is_new_buyer: false,
    });
    expect(map.get('c2')).toEqual({
      completed_orders_count: 0,
      noshow_strikes_90d: 1,
      is_new_buyer: false,
    });
    expect(map.get('c3')).toEqual({
      completed_orders_count: 0,
      noshow_strikes_90d: 0,
      is_new_buyer: true,
    });
  });

  it('disputeNoShowStrike accepts within 24h and rejects after 24h', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery.mockResolvedValueOnce({
      client_cash_pickup_strikes: [
        {
          id: 's1',
          created_at: '2026-12-24T00:00:00.000Z',
          disputed_at: null,
          cleared_at: null,
        },
      ],
    });
    hasura.executeMutation.mockResolvedValueOnce({
      update_client_cash_pickup_strikes_by_pk: {
        id: 's1',
        order_id: 'ord-1',
        disputed_at: '2026-12-24T06:00:00.000Z',
        dispute_status: 'pending',
      },
    });
    const ok = await service.disputeNoShowStrike({
      orderId: 'ord-1',
      userId: 'u1',
      notes: 'Store was closed when I arrived.',
      now: new Date('2026-12-24T06:00:00.000Z'),
    });
    expect(ok.success).toBe(true);

    hasura.executeQuery.mockResolvedValueOnce({
      client_cash_pickup_strikes: [
        {
          id: 's2',
          created_at: '2026-12-20T00:00:00.000Z',
          disputed_at: null,
          cleared_at: null,
        },
      ],
    });
    await expect(
      service.disputeNoShowStrike({
        orderId: 'ord-2',
        userId: 'u1',
        notes: 'Too late',
        now: new Date('2026-12-24T06:00:00.000Z'),
      })
    ).rejects.toThrow(HttpException);
  });
});
