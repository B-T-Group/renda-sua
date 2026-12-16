import { OrderReassignmentService } from './order-reassignment.service';

const FUTURE_GATE = '2026-12-05T07:30:00.000Z';
const PAST_GATE = '2026-11-10T07:00:00.000Z';

function buildLeave(
  opts: {
    dropRows?: number;
    holdReleased?: boolean;
    hold?: { id: string; agent_hold_amount: number } | null;
    revert?: boolean;
    assignedAgentId?: string;
    userId?: string | null;
    missingOrder?: boolean;
    realStranded?: boolean;
    dispatchMode?: string | null;
    dispatchReadyAt?: string | null;
  } = {}
) {
  const mutations: Array<{ q: string; v: Record<string, unknown> }> = [];
  const hasura = {
    executeQuery: jest.fn(async (q: string) => {
      if (q.includes('ReassignOrder')) {
        if (opts.missingOrder) return { orders_by_pk: null };
        return {
          orders_by_pk: {
            id: 'o1',
            order_number: 'ORD-1',
            current_status: 'assigned_to_agent',
            assigned_agent_id: opts.assignedAgentId ?? 'a1',
            currency: 'XAF',
            reassignment_count: 1,
            business_id: 'b1',
            dispatch_mode: opts.dispatchMode ?? null,
            dispatch_ready_at: opts.dispatchReadyAt ?? null,
            client: { user_id: 'c1', user: { preferred_language: 'en' } },
            business: { user_id: 'bu1', name: 'Chez Mama', user: { preferred_language: 'fr' } },
            assigned_agent: {
              id: opts.assignedAgentId ?? 'a1',
              user_id: opts.userId === undefined ? 'u1' : opts.userId,
              user: { preferred_language: 'en', first_name: 'Paul' },
            },
          },
        };
      }
      return {};
    }),
    executeMutation: jest.fn(async (q: string, v: Record<string, unknown>) => {
      mutations.push({ q, v });
      if (q.includes('LeaveDedicatedDrop')) {
        return { update_orders: { affected_rows: opts.dropRows ?? 1 } };
      }
      if (q.includes('CancelOutstandingDedicatedOffers')) {
        return { update_order_offers: { affected_rows: 2 } };
      }
      return { update_orders: { affected_rows: 1 } };
    }),
  };
  const orderEvents = { recordEvent: jest.fn(async () => undefined), recordEventStrict: jest.fn(async () => undefined) };
  const notifications = {
    sendDedicatedOrderNotice: jest.fn(async () => undefined),
    sendPushNotificationByUserId: jest.fn(async () => undefined),
  };
  const designatedFirst = {
    offerAtReady: jest.fn(async () => ({ kind: 'offered' })),
  };
  const service = new OrderReassignmentService(
    hasura as never,
    orderEvents as never,
    notifications as never,
    {} as never,
    {} as never,
    undefined,
    undefined,
    designatedFirst as never
  );
  const s = service as unknown as {
    releaseHoldDetailed: (order: unknown) => Promise<{ released: boolean; hold: unknown }>;
    revertSystemDrop: (order: unknown) => Promise<boolean>;
    recordDroppedAgentExclusion: (...a: unknown[]) => Promise<void>;
    clearLeftoverDesignatedStamps: (id: string) => Promise<void>;
    insertAgentHistory: (...a: unknown[]) => Promise<void>;
    notifyParties: (...a: unknown[]) => Promise<void>;
    redispatch: (id: string) => Promise<void>;
    recordStrandedHold: (...a: unknown[]) => Promise<void>;
  };
  s.releaseHoldDetailed = jest.fn(async () => ({
    released: opts.holdReleased ?? true,
    hold: opts.hold === undefined ? null : opts.hold,
  }));
  s.revertSystemDrop = jest.fn(async () => opts.revert ?? true);
  s.recordDroppedAgentExclusion = jest.fn(async () => undefined);
  s.clearLeftoverDesignatedStamps = jest.fn(async () => undefined);
  s.insertAgentHistory = jest.fn(async () => undefined);
  s.notifyParties = jest.fn(async () => undefined);
  s.redispatch = jest.fn(async () => undefined);
  if (!opts.realStranded) s.recordStrandedHold = jest.fn(async () => undefined);
  return { service, s, mutations, hasura, orderEvents, designatedFirst };
}

describe('OrderReassignmentService.releaseForDedicatedLeave', () => {
  it('drops the order without bumping reassignment_count, excludes the agent, and redispatches', async () => {
    const t = buildLeave();
    const out = await t.service.releaseForDedicatedLeave('o1', 'a1');
    expect(out).toEqual({ success: true, message: 'Order released for reassignment' });
    const drop = t.mutations.find((m) => m.q.includes('LeaveDedicatedDrop'));
    expect(drop?.q).not.toContain('reassignment_count');
    expect(drop?.q).not.toContain('dispatch_ready_at');
    expect(drop?.v).toEqual({ id: 'o1', agentId: 'a1' });
    expect(t.s.recordDroppedAgentExclusion).toHaveBeenCalledWith('o1', 'a1', 'u1');
    expect(t.s.clearLeftoverDesignatedStamps).toHaveBeenCalledWith('o1');
    expect(t.s.notifyParties).toHaveBeenCalled();
    expect(t.s.redispatch).toHaveBeenCalledWith('o1');
    expect(t.designatedFirst.offerAtReady).not.toHaveBeenCalled();
    expect(t.orderEvents.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { reason: 'dedicated_leave' } })
    );
  });

  it('keeps the designated-first gate and re-offers remaining dedicated agents', async () => {
    const t = buildLeave({ dispatchMode: 'designated_first', dispatchReadyAt: FUTURE_GATE });
    const out = await t.service.releaseForDedicatedLeave('o1', 'a1');
    expect(out).toEqual({ success: true, message: 'Order released for reassignment' });
    const drop = t.mutations.find((m) => m.q.includes('LeaveDedicatedDrop'));
    expect(drop?.q).not.toContain('dispatch_ready_at');
    expect(t.designatedFirst.offerAtReady).toHaveBeenCalledWith('o1', expect.any(Date));
    expect(t.s.redispatch).not.toHaveBeenCalled();
  });

  it('opens nearby round 1 when the designated-first gate has already passed', async () => {
    const t = buildLeave({ dispatchMode: 'designated_first', dispatchReadyAt: PAST_GATE });
    await t.service.releaseForDedicatedLeave('o1', 'a1');
    expect(t.s.redispatch).toHaveBeenCalledWith('o1');
    expect(t.designatedFirst.offerAtReady).not.toHaveBeenCalled();
  });

  it('opens nearby round 1 when a designated-first gate is missing or not a time', async () => {
    for (const dispatchReadyAt of [null, '', 'not-a-date']) {
      const t = buildLeave({ dispatchMode: 'designated_first', dispatchReadyAt });
      await t.service.releaseForDedicatedLeave('o1', 'a1');
      expect(t.s.redispatch).toHaveBeenCalledWith('o1');
      expect(t.designatedFirst.offerAtReady).not.toHaveBeenCalled();
    }
  });

  it('redispatches at the exact gate and re-offers one millisecond before it', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-01T10:00:00.000Z'));
    try {
      const atGate = buildLeave({
        dispatchMode: 'designated_first',
        dispatchReadyAt: '2026-12-01T10:00:00.000Z',
      });
      await atGate.service.releaseForDedicatedLeave('o1', 'a1');
      expect(atGate.s.redispatch).toHaveBeenCalledWith('o1');
      expect(atGate.designatedFirst.offerAtReady).not.toHaveBeenCalled();

      const before = buildLeave({
        dispatchMode: 'designated_first',
        dispatchReadyAt: '2026-12-01T10:00:00.001Z',
      });
      await before.service.releaseForDedicatedLeave('o1', 'a1');
      expect(before.designatedFirst.offerAtReady).toHaveBeenCalledWith(
        'o1',
        expect.any(Date)
      );
      expect(before.s.redispatch).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not hold a future gate for any mode other than designated_first', async () => {
    for (const dispatchMode of [null, 'designated', 'nearby']) {
      const t = buildLeave({ dispatchMode, dispatchReadyAt: FUTURE_GATE });
      await t.service.releaseForDedicatedLeave('o1', 'a1');
      expect(t.s.redispatch).toHaveBeenCalledWith('o1');
      expect(t.designatedFirst.offerAtReady).not.toHaveBeenCalled();
    }
  });

  it('refuses when the CAS drop does not apply (already picked up or reassigned)', async () => {
    const t = buildLeave({ dropRows: 0 });
    const out = await t.service.releaseForDedicatedLeave('o1', 'a1');
    expect(out).toMatchObject({ success: false, refusal: 'release_failed' });
    expect(t.s.redispatch).not.toHaveBeenCalled();
    expect(t.designatedFirst.offerAtReady).not.toHaveBeenCalled();
  });

  it('refuses an order that is missing or assigned to someone else before dropping it', async () => {
    const missing = buildLeave({ missingOrder: true });
    await expect(missing.service.releaseForDedicatedLeave('o1', 'a1')).resolves.toMatchObject({
      success: false,
      refusal: 'not_assigned',
    });
    expect(missing.hasura.executeMutation).not.toHaveBeenCalled();

    const other = buildLeave({ assignedAgentId: 'a2' });
    await expect(other.service.releaseForDedicatedLeave('o1', 'a1')).resolves.toMatchObject({
      success: false,
      refusal: 'not_assigned',
    });
    expect(other.hasura.executeMutation).not.toHaveBeenCalled();
    expect(other.s.redispatch).not.toHaveBeenCalled();
  });

  it('still redispatches when the leaving agent has no user id', async () => {
    const t = buildLeave({ userId: null });
    await expect(t.service.releaseForDedicatedLeave('o1', 'a1')).resolves.toMatchObject({
      success: true,
    });
    expect(t.s.recordDroppedAgentExclusion).not.toHaveBeenCalled();
    expect(t.s.insertAgentHistory).not.toHaveBeenCalled();
    expect(t.s.clearLeftoverDesignatedStamps).toHaveBeenCalledWith('o1');
    expect(t.s.redispatch).toHaveBeenCalledWith('o1');
  });

  it('puts the order back when the hold cannot be released', async () => {
    const t = buildLeave({
      holdReleased: false,
      hold: { id: 'h1', agent_hold_amount: 2500 },
      revert: true,
    });
    await expect(t.service.releaseForDedicatedLeave('o1', 'a1')).resolves.toMatchObject({
      success: false,
      refusal: 'release_failed',
    });
    expect(t.s.revertSystemDrop).toHaveBeenCalled();
    expect(t.s.recordStrandedHold).not.toHaveBeenCalled();
    expect(t.s.recordDroppedAgentExclusion).not.toHaveBeenCalled();
    expect(t.s.redispatch).not.toHaveBeenCalled();
  });

  it('records a stranded hold only when money was withheld and the order could not be restored', async () => {
    const stranded = buildLeave({
      holdReleased: false,
      hold: { id: 'h1', agent_hold_amount: 2500 },
      revert: false,
      realStranded: true,
    });
    await expect(stranded.service.releaseForDedicatedLeave('o1', 'a1')).resolves.toMatchObject({
      success: false,
      refusal: 'release_failed',
    });
    expect(stranded.orderEvents.recordEventStrict).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'o1',
        eventType: 'agent_hold_stranded',
        payload: expect.objectContaining({
          amount: 2500,
          currency: 'XAF',
          path: 'dedicated_release',
          holdId: 'h1',
        }),
      })
    );
    expect(stranded.s.redispatch).not.toHaveBeenCalled();

    const zero = buildLeave({
      holdReleased: false,
      hold: { id: 'h0', agent_hold_amount: 0 },
      revert: false,
      realStranded: true,
    });
    await expect(zero.service.releaseForDedicatedLeave('o1', 'a1')).resolves.toMatchObject({
      refusal: 'release_failed',
    });
    expect(zero.orderEvents.recordEventStrict).not.toHaveBeenCalled();

    const negative = buildLeave({
      holdReleased: false,
      hold: { id: 'h-neg', agent_hold_amount: -5 },
      revert: false,
      realStranded: true,
    });
    await expect(negative.service.releaseForDedicatedLeave('o1', 'a1')).resolves.toMatchObject({
      refusal: 'release_failed',
    });
    expect(negative.orderEvents.recordEventStrict).not.toHaveBeenCalled();

    const eventDown = buildLeave({
      holdReleased: false,
      hold: { id: 'h1', agent_hold_amount: 2500 },
      revert: false,
      realStranded: true,
    });
    eventDown.orderEvents.recordEventStrict.mockRejectedValueOnce('event down');
    await expect(eventDown.service.releaseForDedicatedLeave('o1', 'a1')).resolves.toMatchObject({
      success: false,
      refusal: 'release_failed',
    });
  });
});

describe('OrderReassignmentService.cancelOutstandingDedicatedOffers', () => {
  it('cancels offered dedicated rows at the store', async () => {
    const t = buildLeave();
    const out = await t.service.cancelOutstandingDedicatedOffers('a1', 'loc-1', new Date('2026-11-29T12:00:00Z'));
    expect(out).toEqual({ cancelled: 2 });
    const m = t.mutations.find((x) => x.q.includes('CancelOutstandingDedicatedOffers'));
    expect(m?.v).toMatchObject({ agentId: 'a1', locationId: 'loc-1' });
    expect(m?.q).toContain('status: "cancelled"');
  });

  it('reports zero cancelled offers when the write fails or returns no rows', async () => {
    const t = buildLeave();
    t.hasura.executeMutation.mockRejectedValueOnce(new Error('offers down'));
    await expect(t.service.cancelOutstandingDedicatedOffers('a1', 'loc-1')).resolves.toEqual({
      cancelled: 0,
    });
    t.hasura.executeMutation.mockRejectedValueOnce('socket hang up');
    await expect(t.service.cancelOutstandingDedicatedOffers('a1', 'loc-1')).resolves.toEqual({
      cancelled: 0,
    });
    t.hasura.executeMutation.mockResolvedValueOnce({ update_order_offers: null } as never);
    await expect(t.service.cancelOutstandingDedicatedOffers('a1', 'loc-1')).resolves.toEqual({
      cancelled: 0,
    });
  });
});
