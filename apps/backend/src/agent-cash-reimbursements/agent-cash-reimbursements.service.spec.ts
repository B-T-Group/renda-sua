import { AgentCashReimbursementsService } from './agent-cash-reimbursements.service';

type Row = Record<string, any>;

function harness(initial: Partial<Row> = {}) {
  const rows = new Map<string, Row>();
  const base: Row = {
    id: 'r-1',
    order_id: 'order-1',
    agent_id: 'agent-1',
    agent_user_id: 'agent-user-1',
    amount: 5000,
    currency: 'XAF',
    country_code: 'CM',
    status: 'pending',
    notes: null,
    reviewed_at: null,
    rejection_reason: null,
    created_at: '2027-01-01T19:00:00Z',
    updated_at: '2027-01-01T19:00:00Z',
    ...initial,
  };
  rows.set(base.id, base);
  const credits: string[] = [];
  const hasura = {
    executeQuery: jest.fn(async (q: string, vars: any) => {
      if (q.includes('AgentCashReimbursementByOrder')) {
        return { agent_cash_reimbursements: [...rows.values()].filter((r) => r.order_id === vars.orderId) };
      }
      if (q.includes('AdminAgentCashReimbursement(')) {
        return { agent_cash_reimbursements_by_pk: rows.get(vars.id) ?? null };
      }
      if (q.includes('AdminAgentCashReimbursements(')) {
        return {
          agent_cash_reimbursements: [...rows.values()],
          agent_cash_reimbursements_aggregate: { aggregate: { count: rows.size } },
        };
      }
      if (q.includes('AgentIdForUser')) {
        return { agents: vars.userId === 'agent-user-1' ? [{ id: 'agent-1' }] : vars.userId === 'agent-user-2' ? [{ id: 'agent-2' }] : [] };
      }
      if (q.includes('AgentCashReimbursementsForAgent')) {
        return { agent_cash_reimbursements: [...rows.values()].filter((r) => r.agent_id === vars.agentId) };
      }
      throw new Error('Unexpected query ' + q);
    }),
    executeMutation: jest.fn(async (q: string, vars: any) => {
      const row = [...rows.values()].find((r) => r.id === vars.args?.id);
      if (q.includes('approve_agent_cash_reimbursement')) {
        if (!row) throw new Error('agent_cash_reimbursement_not_found');
        if (row.status === 'rejected') throw new Error('agent_cash_reimbursement_not_pending');
        if (row.status === 'pending') {
          row.status = 'approved';
          credits.push(row.order_id);
        }
        return { approve_agent_cash_reimbursement: [{ ...row }] };
      }
      if (q.includes('reject_agent_cash_reimbursement')) {
        if (!row) throw new Error('agent_cash_reimbursement_not_found');
        if (row.status === 'approved') throw new Error('agent_cash_reimbursement_not_pending');
        if (row.status === 'pending') {
          row.status = 'rejected';
          row.rejection_reason = vars.args.reason;
        }
        return { reject_agent_cash_reimbursement: [{ ...row }] };
      }
      if (q.includes('RequestFailedCashDeliveryReimbursement')) {
        const existing = [...rows.values()].find((r) => r.order_id === vars.args.order_id);
        if (existing) return { request_failed_cash_delivery_reimbursement: [{ ...existing }] };
        const created = { ...base, id: 'r-new', order_id: vars.args.order_id, status: 'pending' };
        rows.set(created.id, created);
        return { request_failed_cash_delivery_reimbursement: [created] };
      }
      throw new Error('Unexpected mutation ' + q);
    }),
  };
  const notifications = {
    notifyAdminsAgentCashReimbursementPending: jest.fn().mockResolvedValue(undefined),
    notifyAgentCashReimbursementStatus: jest.fn().mockResolvedValue(undefined),
  };
  const service = new AgentCashReimbursementsService(hasura as any, notifications as any);
  return { rows, credits, hasura, notifications, service, base };
}

const cmScope = { all: false, countries: ['CM'], states: [] } as any;
const gaScope = { all: false, countries: ['GA'], states: [] } as any;

describe('Agent cash reimbursement approval', () => {
  it('approves a pending reimbursement once and notifies the agent', async () => {
    const h = harness();
    const res = await h.service.approve('admin-1', 'r-1', { all: true } as any);
    expect(res.status).toBe('approved');
    const again = await h.service.approve('admin-1', 'r-1', { all: true } as any);
    expect(again.status).toBe('approved');
    expect(h.credits).toEqual(['order-1']);
    expect(h.notifications.notifyAgentCashReimbursementStatus).toHaveBeenCalledTimes(1);
    expect(h.notifications.notifyAgentCashReimbursementStatus).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'agent-user-1', status: 'approved', amount: 5000 })
    );
  });

  it('rejects with a reason, credits nothing, and tells the agent why', async () => {
    const h = harness();
    const res = await h.service.reject('admin-1', 'r-1', '  Receipt missing ', cmScope);
    expect(res.status).toBe('rejected');
    expect(h.credits).toEqual([]);
    expect(h.notifications.notifyAgentCashReimbursementStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'rejected', reason: 'Receipt missing' })
    );
    await expect(h.service.approve('admin-1', 'r-1', cmScope)).rejects.toMatchObject({
      response: { error: 'INVALID_STATUS' },
    });
    expect(h.credits).toEqual([]);
  });

  it('requires a rejection reason', async () => {
    const h = harness();
    await expect(h.service.reject('admin-1', 'r-1', ' ', cmScope)).rejects.toMatchObject({
      response: { error: 'REJECTION_REASON_REQUIRED' },
    });
    expect(h.rows.get('r-1')!.status).toBe('pending');
  });

  it('hides reimbursements outside a country-scoped admin scope', async () => {
    const h = harness();
    await expect(h.service.approve('admin-ga', 'r-1', gaScope)).rejects.toMatchObject({
      response: { error: 'REIMBURSEMENT_NOT_FOUND' },
    });
    await expect(h.service.reject('admin-ga', 'r-1', 'Not ours', gaScope)).rejects.toMatchObject({
      response: { error: 'REIMBURSEMENT_NOT_FOUND' },
    });
    expect(h.rows.get('r-1')!.status).toBe('pending');
    await h.service.listForAdmin({ scope: gaScope });
    const where = h.hasura.executeQuery.mock.calls.at(-1)![1].where;
    expect(where._and).toEqual([{ country_code: { _in: ['GA'] } }]);
  });

  it('maps a lost approve/reject race to a conflict', async () => {
    const h = harness();
    h.hasura.executeMutation.mockRejectedValueOnce(new Error('agent_cash_reimbursement_not_pending'));
    await expect(h.service.approve('admin-1', 'r-1', cmScope)).rejects.toMatchObject({
      response: { error: 'INVALID_STATUS' },
    });
    expect(h.notifications.notifyAgentCashReimbursementStatus).not.toHaveBeenCalled();
  });

  it('maps already-credited and settled ledger errors without notifying the agent', async () => {
    const credited = harness();
    credited.hasura.executeMutation.mockRejectedValueOnce(
      new Error('agent_cash_reimbursement_already_credited')
    );
    await expect(
      credited.service.approve('admin-1', 'r-1', cmScope)
    ).rejects.toMatchObject({ response: { error: 'ALREADY_CREDITED' } });

    const legacy = harness();
    legacy.hasura.executeMutation.mockRejectedValueOnce(
      new Error('cash_delivery_refusal_legacy_ledger_requires_review')
    );
    await expect(
      legacy.service.approve('admin-1', 'r-1', cmScope)
    ).rejects.toMatchObject({
      response: { error: 'LEGACY_LEDGER_REQUIRES_REVIEW' },
    });

    const settled = harness();
    settled.hasura.executeMutation.mockRejectedValueOnce(
      new Error('cash_delivery_refusal_already_settled')
    );
    await expect(
      settled.service.approve('admin-1', 'r-1', cmScope)
    ).rejects.toMatchObject({ response: { error: 'ORDER_ALREADY_SETTLED' } });
    expect(credited.notifications.notifyAgentCashReimbursementStatus).not.toHaveBeenCalled();
    expect(legacy.notifications.notifyAgentCashReimbursementStatus).not.toHaveBeenCalled();
    expect(settled.notifications.notifyAgentCashReimbursementStatus).not.toHaveBeenCalled();
  });

  it('alerts admins only when a pending reimbursement is newly opened', async () => {
    const h = harness();
    h.rows.clear();
    const params = { orderId: 'order-9', agentId: 'agent-1', merchantCashPaid: 5000, recordedByUserId: 'agent-user-1' };
    const first = await h.service.requestForFailedOrder(params);
    expect(first.status).toBe('pending');
    await h.service.requestForFailedOrder(params);
    expect(h.notifications.notifyAdminsAgentCashReimbursementPending).toHaveBeenCalledTimes(1);
  });

  it('lets an agent see only their own reimbursement for an order', async () => {
    const h = harness({ status: 'rejected', rejection_reason: 'Receipt missing' });
    await expect(h.service.getForAgentUserOrder('agent-user-1', 'order-1')).resolves.toMatchObject({
      status: 'rejected',
      rejection_reason: 'Receipt missing',
      amount: 5000,
    });
    await expect(h.service.getForAgentUserOrder('agent-user-2', 'order-1')).resolves.toBeNull();
    await expect(h.service.listForAgentUser('client-user')).rejects.toMatchObject({
      response: { error: 'AGENT_ONLY' },
    });
  });
});
