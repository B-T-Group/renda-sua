jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { OrdersService } from './orders.service';

type AnyOrder = Record<string, any>;

function baseOrder(over: AnyOrder = {}): AnyOrder {
  return {
    id: 'o1',
    order_number: 'ORD-1',
    current_status: 'preparing',
    eat_in: true,
    eat_in_unavailable: false,
    table_label: 'T4',
    client_arrived_at: null,
    business_location_id: 'loc1',
    client_id: 'client-1',
    client: { user_id: 'client-user', user: { first_name: 'Jean', last_name: 'Dupont' } },
    business: { user_id: 'biz-user', user: { preferred_language: 'fr' } },
    ...over,
  };
}

/**
 * A tiny in-memory orders row behind the two slim queries/mutations, so the
 * tests exercise the real conditional-update logic (state, repeats, races).
 */
function createService(order: AnyOrder | null, userId = 'client-user', clientId = 'client-1') {
  const row = order ? { ...order } : null;
  const executeQuery = jest.fn(async () => ({ orders_by_pk: row ? { ...row } : null }));
  const executeMutation = jest.fn(async (m: string, vars: any) => {
    if (!row) return { update_orders: { affected_rows: 0 } };
    const arriving = m.includes('MarkClientArrived');
    const matches =
      row.id === vars.id &&
      (arriving ? row.client_arrived_at == null : row.client_arrived_at != null) &&
      vars.statuses.includes(row.current_status);
    if (!matches) return { update_orders: { affected_rows: 0 } };
    row.client_arrived_at = arriving ? vars.at : null;
    return { update_orders: { affected_rows: 1 } };
  });
  const sendClientArrivedNotices = jest.fn(async () => undefined);
  const service = Object.create(OrdersService.prototype) as any;
  service.hasuraSystemService = { executeQuery, executeMutation };
  service.hasuraUserService = {
    getUser: jest.fn(async () => ({ id: userId, client: { id: clientId } })),
  };
  service.notificationsService = { sendClientArrivedNotices };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  return { service, row, executeQuery, executeMutation, sendClientArrivedNotices };
}

const errorCode = (e: any): string | undefined => e?.getResponse?.()?.error;
const status = (e: any): number | undefined => e?.getStatus?.();

async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as any;
  }
  throw new Error('expected a rejection');
}

describe('OrdersService.markClientArrived', () => {
  it('marks the client arrived and notifies the business once, naming the table', async () => {
    const { service, row, sendClientArrivedNotices } = createService(baseOrder());
    const res = await service.markClientArrived('o1');
    expect(res).toMatchObject({ success: true, order_id: 'o1', changed: true });
    expect(typeof res.client_arrived_at).toBe('string');
    expect(row!.client_arrived_at).toBe(res.client_arrived_at);
    expect(sendClientArrivedNotices).toHaveBeenCalledTimes(1);
    expect(sendClientArrivedNotices).toHaveBeenCalledWith({
      orderId: 'o1',
      orderNumber: 'ORD-1',
      arrivedAt: res.client_arrived_at,
      table: 'T4',
      clientFirstName: 'Jean',
      clientLastName: 'Dupont',
      businessUserId: 'biz-user',
      businessLocationId: 'loc1',
      businessPreferredLanguage: 'fr',
    });
  });

  it('works while confirmed, preparing and ready', async () => {
    for (const s of ['confirmed', 'preparing', 'ready_for_pickup']) {
      const { service } = createService(baseOrder({ current_status: s }));
      await expect(service.markClientArrived('o1')).resolves.toMatchObject({ changed: true });
    }
  });

  it('works without a table (the notice just leaves it out)', async () => {
    const { service, sendClientArrivedNotices } = createService(baseOrder({ table_label: null }));
    await service.markClientArrived('o1');
    expect(sendClientArrivedNotices).toHaveBeenCalledWith(
      expect.objectContaining({ table: null })
    );
  });

  it('is idempotent: a repeat changes nothing and sends no second notice', async () => {
    const { service, executeMutation, sendClientArrivedNotices } = createService(baseOrder());
    const first = await service.markClientArrived('o1');
    const second = await service.markClientArrived('o1');
    expect(second).toMatchObject({
      success: true,
      changed: false,
      client_arrived_at: first.client_arrived_at,
    });
    expect(executeMutation).toHaveBeenCalledTimes(1);
    expect(sendClientArrivedNotices).toHaveBeenCalledTimes(1);
  });

  it('a double tap that loses the race still answers ok and sends nothing', async () => {
    const { service, row, executeMutation, sendClientArrivedNotices } = createService(baseOrder());
    // The first read sees "not arrived", but another request wins before our update.
    const real = service.hasuraSystemService.executeQuery;
    let reads = 0;
    service.hasuraSystemService.executeQuery = jest.fn(async (...a: any[]) => {
      reads += 1;
      const out = await real(...a);
      if (reads === 1) row!.client_arrived_at = '2026-12-09T20:00:00.000Z';
      return out;
    });
    const res = await service.markClientArrived('o1');
    expect(res).toMatchObject({ success: true, changed: false });
    expect(res.client_arrived_at).toBe('2026-12-09T20:00:00.000Z');
    expect(executeMutation).toHaveBeenCalledTimes(1);
    expect(sendClientArrivedNotices).not.toHaveBeenCalled();
  });

  it('refuses another client\'s order with 403 and changes nothing', async () => {
    const { service, row, executeMutation, sendClientArrivedNotices } = createService(
      baseOrder(),
      'someone-else',
      'client-2'
    );
    const e = await failure(service.markClientArrived('o1'));
    expect(status(e)).toBe(403);
    expect(row!.client_arrived_at).toBeNull();
    expect(executeMutation).not.toHaveBeenCalled();
    expect(sendClientArrivedNotices).not.toHaveBeenCalled();
  });

  it('refuses the business owner acting on the order', async () => {
    const { service } = createService(baseOrder(), 'biz-user', 'biz-client');
    expect(status(await failure(service.markClientArrived('o1')))).toBe(403);
  });

  it('refuses an order that is not eat-in', async () => {
    const { service, executeMutation, sendClientArrivedNotices } = createService(
      baseOrder({ eat_in: false })
    );
    const e = await failure(service.markClientArrived('o1'));
    expect(errorCode(e)).toBe('ARRIVED_NOT_EAT_IN');
    expect(status(e)).toBe(400);
    expect(executeMutation).not.toHaveBeenCalled();
    expect(sendClientArrivedNotices).not.toHaveBeenCalled();
  });

  it('refuses when the kitchen said there is no table', async () => {
    const { service } = createService(baseOrder({ eat_in_unavailable: true }));
    expect(errorCode(await failure(service.markClientArrived('o1')))).toBe(
      'ARRIVED_EAT_IN_UNAVAILABLE'
    );
  });

  it('refuses a completed, cancelled or not-yet-confirmed order', async () => {
    for (const s of ['complete', 'delivered', 'cancelled', 'failed', 'refunded', 'pending', 'pending_payment']) {
      const { service, executeMutation, sendClientArrivedNotices } = createService(
        baseOrder({ current_status: s })
      );
      expect(errorCode(await failure(service.markClientArrived('o1')))).toBe(
        'ARRIVED_ORDER_NOT_ACTIVE'
      );
      expect(executeMutation).not.toHaveBeenCalled();
      expect(sendClientArrivedNotices).not.toHaveBeenCalled();
    }
  });

  it('refuses when the order completes between the read and the update', async () => {
    const { service, row } = createService(baseOrder());
    const real = service.hasuraSystemService.executeQuery;
    let reads = 0;
    service.hasuraSystemService.executeQuery = jest.fn(async (...a: any[]) => {
      reads += 1;
      const out = await real(...a);
      if (reads === 1) row!.current_status = 'complete';
      return out;
    });
    expect(errorCode(await failure(service.markClientArrived('o1')))).toBe(
      'ARRIVED_ORDER_NOT_ACTIVE'
    );
  });

  it('answers 404 for an unknown order', async () => {
    const { service } = createService(null);
    expect(status(await failure(service.markClientArrived('nope')))).toBe(404);
  });

  it('only ever writes client_arrived_at (payment and status are untouched)', async () => {
    const { service, executeMutation } = createService(baseOrder());
    await service.markClientArrived('o1');
    const [mutation] = executeMutation.mock.calls[0] as unknown as [string];
    expect(mutation).toContain('_set: { client_arrived_at: $at }');
    expect(mutation).not.toMatch(/payment|current_status:\s*\$|total_amount/);
  });

  it('types $statuses as [order_status!]! for current_status._in', async () => {
    const { service, executeMutation } = createService(baseOrder());
    await service.markClientArrived('o1');
    const [mutation] = executeMutation.mock.calls[0] as unknown as [string];
    expect(mutation).toContain('$statuses: [order_status!]!');
    expect(mutation).not.toContain('$statuses: [String!]!');
  });
});

describe('OrdersService.undoClientArrived', () => {
  it('clears the arrival and sends no notice', async () => {
    const { service, row, sendClientArrivedNotices } = createService(
      baseOrder({ client_arrived_at: '2026-12-09T20:00:00.000Z' })
    );
    const res = await service.undoClientArrived('o1');
    expect(res).toEqual({
      success: true,
      order_id: 'o1',
      client_arrived_at: null,
      changed: true,
    });
    expect(row!.client_arrived_at).toBeNull();
    expect(sendClientArrivedNotices).not.toHaveBeenCalled();
  });

  it('is idempotent: undoing when not arrived changes nothing', async () => {
    const { service, executeMutation } = createService(baseOrder());
    const res = await service.undoClientArrived('o1');
    expect(res).toMatchObject({ success: true, changed: false, client_arrived_at: null });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('a second undo after the first is a no-op', async () => {
    const { service, executeMutation } = createService(
      baseOrder({ client_arrived_at: '2026-12-09T20:00:00.000Z' })
    );
    await service.undoClientArrived('o1');
    const again = await service.undoClientArrived('o1');
    expect(again.changed).toBe(false);
    expect(executeMutation).toHaveBeenCalledTimes(1);
  });

  it('arriving again after an undo notifies again (new arrival time)', async () => {
    const { service, sendClientArrivedNotices } = createService(baseOrder());
    await service.markClientArrived('o1');
    await service.undoClientArrived('o1');
    await service.markClientArrived('o1');
    expect(sendClientArrivedNotices).toHaveBeenCalledTimes(2);
  });

  it('refuses another client\'s order with 403 and leaves the arrival alone', async () => {
    const { service, row } = createService(
      baseOrder({ client_arrived_at: '2026-12-09T20:00:00.000Z' }),
      'someone-else',
      'client-2'
    );
    expect(status(await failure(service.undoClientArrived('o1')))).toBe(403);
    expect(row!.client_arrived_at).toBe('2026-12-09T20:00:00.000Z');
  });

  it('refuses a non-eat-in order and a finished order', async () => {
    const a = createService(baseOrder({ eat_in: false }));
    expect(errorCode(await failure(a.service.undoClientArrived('o1')))).toBe('ARRIVED_NOT_EAT_IN');
    const b = createService(
      baseOrder({ current_status: 'complete', client_arrived_at: '2026-12-09T20:00:00.000Z' })
    );
    expect(errorCode(await failure(b.service.undoClientArrived('o1')))).toBe(
      'ARRIVED_ORDER_NOT_ACTIVE'
    );
    expect(b.row!.client_arrived_at).toBe('2026-12-09T20:00:00.000Z');
  });

  it('types $statuses as [order_status!]! for current_status._in', async () => {
    const { service, executeMutation } = createService(
      baseOrder({ client_arrived_at: '2026-12-09T20:00:00.000Z' })
    );
    await service.undoClientArrived('o1');
    const [mutation] = executeMutation.mock.calls[0] as unknown as [string];
    expect(mutation).toContain('$statuses: [order_status!]!');
    expect(mutation).not.toContain('$statuses: [String!]!');
  });
});
