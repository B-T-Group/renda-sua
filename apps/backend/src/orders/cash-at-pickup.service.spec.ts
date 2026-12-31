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

  it('getBuyerCashStanding maps Hasura counts into the strike ladder', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery.mockResolvedValue({
      client_cash_pickup_strikes: [
        { id: 's2', created_at: '2026-12-20T12:00:00.000Z' },
        { id: 's1', created_at: '2026-12-01T12:00:00.000Z' },
      ],
      open_orders: { aggregate: { count: 1 } },
      completed_orders: { aggregate: { count: 4 } },
    });

    const standing = await service.getBuyerCashStanding({
      userId: 'user-1',
      clientId: 'client-1',
      hasVerifiedPhone: true,
      now: new Date('2026-12-24T12:00:00.000Z'),
    });

    expect(standing.eligible).toBe(false);
    expect(standing.blockerCode).toBe('CASH_PICKUP_COOLDOWN');
    expect(standing.openCashOrdersCount).toBe(1);
    expect(standing.completedCashOrdersCount).toBe(4);
    expect(hasura.executeQuery.mock.calls[0][1]).toMatchObject({
      userId: 'user-1',
      clientId: 'client-1',
      paymentMethod: 'cash_at_pickup',
    });
  });

  it('recordNoShowStrike records a first strike as a warning', async () => {
    const { service, hasura } = makeService();
    hasura.executeMutation.mockResolvedValue({
      insert_client_cash_pickup_strikes_one: {
        id: 'strike-1',
        created_at: '2026-12-24T10:00:00.000Z',
      },
    });
    hasura.executeQuery.mockResolvedValue({
      client_cash_pickup_strikes: [
        { id: 'strike-1', created_at: '2026-12-24T10:00:00.000Z' },
      ],
    });

    const result = await service.recordNoShowStrike({
      orderId: 'ord-1',
      userId: 'user-1',
      clientId: 'client-1',
      businessId: 'biz-1',
      businessLocationId: 'loc-1',
      recordedByUserId: 'merchant-1',
      notes: '  never arrived  ',
    });

    expect(result).toEqual({
      strikeId: 'strike-1',
      strikes90d: 1,
      penalty: 'warning',
      cooldownUntil: null,
    });
    expect(hasura.executeMutation.mock.calls[0][1].object.notes).toBe(
      'never arrived'
    );
  });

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

  it('applyCompletedOrderForgiveness counts completions after the last forgiveness, not the older strike', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery
      .mockResolvedValueOnce({
        active: [
          { id: 'strike-old', created_at: '2026-11-01T10:00:00.000Z' },
          { id: 'strike-new', created_at: '2026-11-10T10:00:00.000Z' },
        ],
        latest_cleared: [{ cleared_at: '2026-12-01T10:00:00.000Z' }],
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
    expect(hasura.executeQuery.mock.calls[1][1].since).toBe(
      '2026-12-01T10:00:00.000Z'
    );
  });

  it('applyCompletedOrderForgiveness is a no-op when no active strikes remain', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery.mockResolvedValueOnce({
      active: [],
      latest_cleared: [],
    });
    await expect(
      service.applyCompletedOrderForgiveness({
        userId: 'user-1',
        clientId: 'client-1',
      })
    ).resolves.toEqual({ forgiven: false });
    expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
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

  it('disputeNoShowStrike rejects blank notes, missing, cleared, and already disputed strikes', async () => {
    const { service, hasura } = makeService();
    await expect(
      service.disputeNoShowStrike({
        orderId: 'ord-1',
        userId: 'u1',
        notes: '   ',
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(hasura.executeQuery).not.toHaveBeenCalled();

    hasura.executeQuery.mockResolvedValueOnce({
      client_cash_pickup_strikes: [],
    });
    await expect(
      service.disputeNoShowStrike({
        orderId: 'missing',
        userId: 'u1',
        notes: 'I was there',
      })
    ).rejects.toMatchObject({ status: 404 });

    hasura.executeQuery.mockResolvedValueOnce({
      client_cash_pickup_strikes: [
        {
          id: 's-cleared',
          created_at: '2026-12-24T00:00:00.000Z',
          disputed_at: null,
          cleared_at: '2026-12-24T01:00:00.000Z',
        },
      ],
    });
    await expect(
      service.disputeNoShowStrike({
        orderId: 'ord-cleared',
        userId: 'u1',
        notes: 'Already forgiven',
        now: new Date('2026-12-24T06:00:00.000Z'),
      })
    ).rejects.toMatchObject({ status: 400 });

    hasura.executeQuery.mockResolvedValueOnce({
      client_cash_pickup_strikes: [
        {
          id: 's-dup',
          created_at: '2026-12-24T00:00:00.000Z',
          disputed_at: '2026-12-24T02:00:00.000Z',
          cleared_at: null,
        },
      ],
    });
    await expect(
      service.disputeNoShowStrike({
        orderId: 'ord-dup',
        userId: 'u1',
        notes: 'Second try',
        now: new Date('2026-12-24T06:00:00.000Z'),
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('loadCashPickupNoshowClock prefers country grace and stays closed without ready history', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery
      .mockResolvedValueOnce({
        application_configurations: [
          { country_code: null, number_value: 45 },
          { country_code: 'CM', number_value: 30 },
        ],
      })
      .mockResolvedValueOnce({ order_status_history: [] });

    const clock = await service.loadCashPickupNoshowClock({
      id: 'ord-1',
      fulfillment_method: 'pickup',
      business_location: {
        is_restaurant: true,
        address: { country: 'cm' },
      },
    });
    expect(clock.graceMinutes).toBe(30);
    expect(clock.canCancel).toBe(false);
    expect(clock.readyAt).toBeNull();
    expect(hasura.executeQuery.mock.calls[0][1]).toMatchObject({
      key: 'cash_pickup_noshow_grace_minutes_food',
      country: 'CM',
    });
  });

  it('loadCashPickupNoshowClock falls back when configured grace is out of range', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery
      .mockResolvedValueOnce({
        application_configurations: [{ country_code: null, number_value: 5 }],
      })
      .mockResolvedValueOnce({
        order_status_history: [{ created_at: '2026-12-24T12:00:00.000Z' }],
      });

    const clock = await service.loadCashPickupNoshowClock({
      id: 'ord-retail',
      fulfillment_method: 'pickup',
      business_location: { is_restaurant: false, address: { country: 'CM' } },
      order_items: [{ is_cooked_food: false }],
    });
    expect(clock.graceMinutes).toBe(120);
  });

  it('loadStaleExpireHours accepts 2..168 and otherwise returns 24', async () => {
    const { service, hasura } = makeService();
    hasura.executeQuery.mockResolvedValueOnce({
      application_configurations: [{ number_value: 48 }],
    });
    await expect(service.loadStaleExpireHours()).resolves.toBe(48);

    hasura.executeQuery.mockResolvedValueOnce({
      application_configurations: [{ number_value: 1 }],
    });
    await expect(service.loadStaleExpireHours()).resolves.toBe(24);

    hasura.executeQuery.mockResolvedValueOnce({
      application_configurations: [{ number_value: 200 }],
    });
    await expect(service.loadStaleExpireHours()).resolves.toBe(24);

    hasura.executeQuery.mockRejectedValueOnce(new Error('hasura down'));
    await expect(service.loadStaleExpireHours()).resolves.toBe(24);
  });
});
