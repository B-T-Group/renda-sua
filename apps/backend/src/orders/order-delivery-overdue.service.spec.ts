jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { OrderDeliveryOverdueService } from './order-delivery-overdue.service';

const H = 60 * 60 * 1000;

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    order_number: 'R1',
    current_status: 'out_for_delivery',
    pickup_by: '2026-08-01T12:00:00.000Z',
    promised_fulfill_by: null,
    delivery_overdue_at: null,
    delivery_overdue_notices_sent: 0,
    delivery_overdue_escalated_at: null,
    delivery_address: { country: 'CA' },
    client: { user_id: 'c1', user: { preferred_language: 'en', timezone: 'UTC' } },
    business: { user_id: 'b1', user: { preferred_language: 'fr' } },
    assigned_agent: { user_id: 'a1', user: { preferred_language: 'en' } },
    ...overrides,
  };
}

describe('OrderDeliveryOverdueService', () => {
  let hasura: { executeQuery: jest.Mock; executeMutation: jest.Mock };
  let notifications: { sendDeliveryOverdueNotices: jest.Mock; notifyOpsOrderRisk: jest.Mock };
  let incidents: { raise: jest.Mock };
  let riskContext: { load: jest.Mock };
  let events: { recordEvent: jest.Mock };
  let config: { get: jest.Mock };
  let service: OrderDeliveryOverdueService;
  let candidates: unknown[];
  let open: unknown[];
  let affected: Record<string, number>;

  beforeEach(() => {
    candidates = [];
    open = [];
    affected = {};
    hasura = {
      executeQuery: jest.fn((q: string) =>
        Promise.resolve({
          orders: String(q).includes('DeliveryOverdueCandidates') ? candidates : open,
        })
      ),
      executeMutation: jest.fn((m: string) => {
        const name = /mutation (\w+)/.exec(String(m))?.[1] ?? '';
        return Promise.resolve({ update_orders: { affected_rows: affected[name] ?? 1 } });
      }),
    };
    notifications = {
      sendDeliveryOverdueNotices: jest.fn().mockResolvedValue(2),
      notifyOpsOrderRisk: jest.fn().mockResolvedValue(undefined),
    };
    incidents = {
      raise: jest.fn().mockResolvedValue({ incident: { id: 'inc1' }, isNew: true, escalated: false }),
    };
    riskContext = { load: jest.fn().mockResolvedValue(null) };
    events = { recordEvent: jest.fn().mockResolvedValue(undefined) };
    config = { get: jest.fn().mockReturnValue({ cleanupEnabled: true, cleanupGraceHours: 24 }) };
    service = new OrderDeliveryOverdueService(
      hasura as any,
      notifications as any,
      { getTimezone: jest.fn().mockResolvedValue('UTC') } as any,
      incidents as any,
      riskContext as any,
      events as any,
      config as any
    );
  });

  const mutations = (name: string) =>
    hasura.executeMutation.mock.calls.filter((c) => String(c[0]).includes(name));

  it('skips when cleanup is disabled', async () => {
    config.get.mockReturnValue({ cleanupEnabled: false });
    expect(await service.runSweep(new Date())).toEqual(expect.objectContaining({ skipped: true }));
    expect(hasura.executeQuery).not.toHaveBeenCalled();
  });

  it('marks a stale in-delivery order overdue once by CAS, never changing the status', async () => {
    candidates = [order()];
    const now = new Date('2026-08-03T13:00:00.000Z');
    const res = await service.runSweep(now);
    expect(res.marked).toBe(1);
    const [mark] = mutations('MarkDeliveryOverdue');
    expect(String(mark[0])).toMatch(/delivery_overdue_at: \{ _is_null: true \}/);
    expect(mark[1]).toEqual(
      expect.objectContaining({ id: 'o1', statuses: ['picked_up', 'in_transit', 'out_for_delivery'] })
    );
    expect(
      hasura.executeMutation.mock.calls.some((c) => /current_status:\s*(failed|\$)/.test(String(c[0])) && String(c[0]).includes('_set: { current_status'))
    ).toBe(false);
    expect(events.recordEvent).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'delivery_overdue_marked' }));
  });

  it('does not mark when the window + grace has not elapsed', async () => {
    candidates = [order({ pickup_by: '2026-08-03T00:00:00.000Z' })];
    const res = await service.runSweep(new Date('2026-08-03T13:00:00.000Z'));
    expect(res.marked).toBe(0);
    expect(mutations('MarkDeliveryOverdue')).toHaveLength(0);
  });

  it('a lost mark CAS (agent delivered meanwhile) records nothing', async () => {
    candidates = [order()];
    affected.MarkDeliveryOverdue = 0;
    const res = await service.runSweep(new Date('2026-08-03T13:00:00.000Z'));
    expect(res.marked).toBe(0);
    expect(events.recordEvent).not.toHaveBeenCalled();
  });

  it('first notice: claims, pushes agent + business + client, alerts ops (warning)', async () => {
    const now = new Date('2026-08-03T13:00:00.000Z');
    open = [order({ delivery_overdue_at: new Date(now.getTime() - H).toISOString() })];
    const res = await service.runSweep(now);
    expect(res.notices).toBe(1);
    expect(mutations('ClaimDeliveryOverdueNotice')[0][1]).toEqual(expect.objectContaining({ from: 0, to: 1 }));
    const call = notifications.sendDeliveryOverdueNotices.mock.calls[0][0];
    expect(call.stage).toBe('initial');
    expect(call.recipients.map((r: { persona: string }) => r.persona)).toEqual(['agent', 'business', 'client']);
    expect(incidents.raise).toHaveBeenCalledWith('o1', expect.objectContaining({ riskType: 'delivery_delayed', severity: 'warning' }));
    expect(notifications.notifyOpsOrderRisk).toHaveBeenCalledWith(expect.objectContaining({ incidentId: 'inc1' }));
  });

  it('daily reminder goes to agent + business only, no ops alert', async () => {
    const now = new Date('2026-08-04T13:00:00.000Z');
    open = [order({ delivery_overdue_at: new Date(now.getTime() - 25 * H).toISOString(), delivery_overdue_notices_sent: 1 })];
    await service.runSweep(now);
    const call = notifications.sendDeliveryOverdueNotices.mock.calls[0][0];
    expect(call.stage).toBe('reminder');
    expect(call.recipients.map((r: { persona: string }) => r.persona)).toEqual(['agent', 'business']);
    expect(incidents.raise).not.toHaveBeenCalled();
  });

  it('a lost notice claim (other instance) sends nothing', async () => {
    const now = new Date('2026-08-03T13:00:00.000Z');
    open = [order({ delivery_overdue_at: new Date(now.getTime() - H).toISOString() })];
    affected.ClaimDeliveryOverdueNotice = 0;
    const res = await service.runSweep(now);
    expect(res.notices).toBe(0);
    expect(notifications.sendDeliveryOverdueNotices).not.toHaveBeenCalled();
  });

  it('gives the claim back when the push throws so the next sweep retries', async () => {
    const now = new Date('2026-08-03T13:00:00.000Z');
    open = [order({ delivery_overdue_at: new Date(now.getTime() - H).toISOString() })];
    notifications.sendDeliveryOverdueNotices.mockRejectedValueOnce(new Error('push down'));
    const res = await service.runSweep(now);
    expect(res.notices).toBe(0);
    const claims = mutations('ClaimDeliveryOverdueNotice').map((c) => [c[1].from, c[1].to]);
    expect(claims).toEqual([[0, 1], [1, 0]]);
  });

  it('sends nothing at night in the order timezone', async () => {
    const now = new Date('2026-08-03T23:00:00.000Z');
    open = [order({ delivery_overdue_at: new Date(now.getTime() - H).toISOString() })];
    const res = await service.runSweep(now);
    expect(res.notices).toBe(0);
    expect(notifications.sendDeliveryOverdueNotices).not.toHaveBeenCalled();
  });

  it('escalates once at 72 h: ops critical + client update', async () => {
    const now = new Date('2026-08-06T13:00:00.000Z');
    open = [order({ delivery_overdue_at: new Date(now.getTime() - 73 * H).toISOString(), delivery_overdue_notices_sent: 3 })];
    const res = await service.runSweep(now);
    expect(res.escalated).toBe(1);
    expect(String(mutations('ClaimDeliveryOverdueEscalation')[0][0])).toMatch(/delivery_overdue_escalated_at: \{ _is_null: true \}/);
    expect(incidents.raise).toHaveBeenCalledWith('o1', expect.objectContaining({ severity: 'critical' }));
    const call = notifications.sendDeliveryOverdueNotices.mock.calls[0][0];
    expect(call.stage).toBe('escalated');
    expect(call.recipients.map((r: { persona: string }) => r.persona)).toEqual(['client']);
  });

  it('a lost escalation CAS sends nothing', async () => {
    const now = new Date('2026-08-06T13:00:00.000Z');
    open = [order({ delivery_overdue_at: new Date(now.getTime() - 73 * H).toISOString(), delivery_overdue_notices_sent: 3 })];
    affected.ClaimDeliveryOverdueEscalation = 0;
    const res = await service.runSweep(now);
    expect(res.escalated).toBe(0);
    expect(incidents.raise).not.toHaveBeenCalled();
    expect(notifications.sendDeliveryOverdueNotices).not.toHaveBeenCalled();
  });

  it('one failing order does not stop the sweep', async () => {
    const now = new Date('2026-08-03T13:00:00.000Z');
    const due = new Date(now.getTime() - H).toISOString();
    open = [order({ id: 'bad', delivery_overdue_at: due }), order({ id: 'good', delivery_overdue_at: due })];
    notifications.sendDeliveryOverdueNotices.mockRejectedValueOnce(new Error('boom'));
    const res = await service.runSweep(now);
    expect(res.notices).toBe(1);
  });
});
