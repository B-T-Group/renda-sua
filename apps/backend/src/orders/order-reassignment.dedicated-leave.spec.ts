import { OrderReassignmentService } from './order-reassignment.service';

function buildLeave(opts: { dropRows?: number; holdReleased?: boolean } = {}) {
  const mutations: Array<{ q: string; v: Record<string, unknown> }> = [];
  const hasura = {
    executeQuery: jest.fn(async (q: string) => {
      if (q.includes('ReassignOrder')) {
        return {
          orders_by_pk: {
            id: 'o1',
            order_number: 'ORD-1',
            current_status: 'assigned_to_agent',
            assigned_agent_id: 'a1',
            currency: 'XAF',
            reassignment_count: 1,
            business_id: 'b1',
            client: { user_id: 'c1', user: { preferred_language: 'en' } },
            business: { user_id: 'bu1', name: 'Chez Mama', user: { preferred_language: 'fr' } },
            assigned_agent: { id: 'a1', user_id: 'u1', user: { preferred_language: 'en', first_name: 'Paul' } },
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
  const service = new OrderReassignmentService(
    hasura as never,
    orderEvents as never,
    notifications as never,
    {} as never,
    {} as never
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
  s.releaseHoldDetailed = jest.fn(async () => ({ released: opts.holdReleased ?? true, hold: null }));
  s.revertSystemDrop = jest.fn(async () => true);
  s.recordDroppedAgentExclusion = jest.fn(async () => undefined);
  s.clearLeftoverDesignatedStamps = jest.fn(async () => undefined);
  s.insertAgentHistory = jest.fn(async () => undefined);
  s.notifyParties = jest.fn(async () => undefined);
  s.redispatch = jest.fn(async () => undefined);
  s.recordStrandedHold = jest.fn(async () => undefined);
  return { service, s, mutations, hasura, orderEvents };
}

describe('OrderReassignmentService.releaseForDedicatedLeave', () => {
  it('drops the order without bumping reassignment_count, excludes the agent, and redispatches', async () => {
    const t = buildLeave();
    const out = await t.service.releaseForDedicatedLeave('o1', 'a1');
    expect(out).toEqual({ success: true, message: 'Order released for reassignment' });
    const drop = t.mutations.find((m) => m.q.includes('LeaveDedicatedDrop'));
    expect(drop?.q).not.toContain('reassignment_count');
    expect(drop?.v).toEqual({ id: 'o1', agentId: 'a1' });
    expect(t.s.recordDroppedAgentExclusion).toHaveBeenCalledWith('o1', 'a1', 'u1');
    expect(t.s.clearLeftoverDesignatedStamps).toHaveBeenCalledWith('o1');
    expect(t.s.notifyParties).toHaveBeenCalled();
    expect(t.s.redispatch).toHaveBeenCalledWith('o1');
    expect(t.orderEvents.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { reason: 'dedicated_leave' } })
    );
  });

  it('refuses when the CAS drop does not apply (already picked up or reassigned)', async () => {
    const t = buildLeave({ dropRows: 0 });
    const out = await t.service.releaseForDedicatedLeave('o1', 'a1');
    expect(out).toMatchObject({ success: false, refusal: 'release_failed' });
    expect(t.s.redispatch).not.toHaveBeenCalled();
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
});
