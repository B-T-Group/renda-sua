jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { OrdersService } from './orders.service';

type AnyOrder = Record<string, any>;

function baseOrder(over: AnyOrder = {}): AnyOrder {
  return {
    id: 'o1',
    order_number: 'ORD-1',
    business_id: 'b1',
    current_status: 'confirmed',
    fulfillment_method: 'pickup',
    fulfillment_timing: 'asap',
    eat_in: true,
    eat_in_unavailable: false,
    table_label: null,
    delivery_time_windows: [],
    client: { user_id: 'client-user', user: { preferred_language: 'fr' } },
    business: { user_id: 'biz-user', name: 'Chez Mama Ngo' },
    ...over,
  };
}

type TableRow = {
  id: string;
  business_location_id: string;
  name: string;
  archived_at: string | null;
};

const LOC = '11111111-1111-4111-8111-111111111111';
const OTHER_LOC = '22222222-2222-4222-8222-222222222222';
const T5 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';

function createService(order: AnyOrder, tables: TableRow[] = []) {
  const calls: string[] = [];
  const executeMutation = jest.fn(async (_m: string, vars: any) => {
    calls.push(vars.tableId ? `table:${vars.table}#${vars.tableId}` : `table:${vars.table}`);
    return {};
  });
  // Stands in for the two table lookups (by id, and by name at a location).
  const executeQuery = jest.fn(async (q: string, vars: any) => {
    if (q.includes('business_location_tables_by_pk')) {
      return { business_location_tables_by_pk: tables.find((t) => t.id === vars.id) ?? null };
    }
    const pattern = String(vars.name).replace(/\\(.)/g, '$1').toLowerCase();
    return {
      business_location_tables: tables.filter(
        (t) =>
          t.business_location_id === vars.locationId &&
          !t.archived_at &&
          t.name.toLowerCase() === pattern
      ),
    };
  });
  const sendOrderTablePush = jest.fn(async () => undefined);
  const service = Object.create(OrdersService.prototype) as any;
  service.hasuraSystemService = { executeMutation, executeQuery };
  service.notificationsService = { sendOrderTablePush };
  service.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn() };
  service.requireBusinessOrderAccess = jest.fn(async () => 'biz-user');
  service.getOrderDetails = jest.fn(async () => ({ ...order }));
  return { service, executeMutation, executeQuery, sendOrderTablePush, calls };
}

function errorCode(e: any): string | undefined {
  return e?.getResponse?.()?.error;
}

describe('OrdersService.assignOrderTable', () => {
  it('assigns a table and notifies the client once', async () => {
    const { service, executeMutation, sendOrderTablePush } = createService(baseOrder());
    const res = await service.assignOrderTable('o1', '  T 4 ');
    expect(res).toMatchObject({ success: true, table_label: 'T 4', changed: true });
    expect(executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('table_label: $table'),
      { id: 'o1', table: 'T 4', tableId: null }
    );
    expect(sendOrderTablePush).toHaveBeenCalledWith(
      expect.objectContaining({
        clientUserId: 'client-user',
        table: 'T 4',
        changed: false,
        businessName: 'Chez Mama Ngo',
        preferredLanguage: 'fr',
      })
    );
  });

  it('sends a "changed" push when the table changes', async () => {
    const { service, sendOrderTablePush } = createService(
      baseOrder({ table_label: 'T4', current_status: 'preparing' })
    );
    await service.assignOrderTable('o1', 'T6');
    expect(sendOrderTablePush).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'T6', changed: true, previousTable: 'T4' })
    );
  });

  it('is silent and writes nothing when the value is unchanged', async () => {
    const { service, executeMutation, sendOrderTablePush } = createService(
      baseOrder({ table_label: 'T4' })
    );
    const res = await service.assignOrderTable('o1', 'T4 ');
    expect(res.changed).toBe(false);
    expect(executeMutation).not.toHaveBeenCalled();
    expect(sendOrderTablePush).not.toHaveBeenCalled();
  });

  it('clears the table without notifying', async () => {
    const { service, executeMutation, sendOrderTablePush } = createService(
      baseOrder({ table_label: 'T4', current_status: 'ready_for_pickup' })
    );
    const res = await service.assignOrderTable('o1', '');
    expect(res.table_label).toBeNull();
    expect(executeMutation).toHaveBeenCalledWith(expect.any(String), { id: 'o1', table: null, tableId: null });
    expect(sendOrderTablePush).not.toHaveBeenCalled();
  });

  it.each([
    [{ eat_in: false }, 'TABLE_NOT_EAT_IN'],
    [{ eat_in_unavailable: true }, 'TABLE_EAT_IN_UNAVAILABLE'],
    [{ current_status: 'complete' }, 'TABLE_ORDER_NOT_EDITABLE'],
    [{ current_status: 'cancelled' }, 'TABLE_ORDER_NOT_EDITABLE'],
    [{ current_status: 'pending' }, 'TABLE_ORDER_NOT_EDITABLE'],
  ])('rejects %p with %s', async (over, code) => {
    const { service, executeMutation } = createService(baseOrder(over));
    const err = await service.assignOrderTable('o1', 'T4').catch((e: any) => e);
    expect(errorCode(err)).toBe(code);
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('rejects a table longer than 40 characters', async () => {
    const { service } = createService(baseOrder());
    const err = await service.assignOrderTable('o1', 'x'.repeat(41)).catch((e: any) => e);
    expect(errorCode(err)).toBe('TABLE_LABEL_TOO_LONG');
  });

  it('passes the delegate actor to the access check', async () => {
    const { service } = createService(baseOrder());
    const actor = { userId: 'd1', businessId: 'b1', locationId: 'l1' };
    await service.assignOrderTable('o1', 'T1', actor);
    expect(service.requireBusinessOrderAccess).toHaveBeenCalledWith(
      'o1',
      expect.any(String),
      expect.any(String),
      actor
    );
  });
});

describe('OrdersService.confirmOrder with a table', () => {
  function confirmService(order: AnyOrder) {
    const ctx = createService(order);
    const s = ctx.service;
    s.orderAcceptanceService = {
      assertConfirmableAcceptance: jest.fn(),
      markAccepted: jest.fn(async () => undefined),
    };
    s.assertMerchantConfirmPhoneReady = jest.fn(async () => undefined);
    s.resolveOrderDeliveryTimezone = jest.fn(async () => 'Africa/Douala');
    s.cookedFoodPickupFlow = {
      isCookedFoodAsapReadyInCohort: () => false,
      isPayAfterMerchantConfirm: () => false,
    };
    s.confirmPendingOrderStatus = jest.fn(async () => {
      ctx.calls.push('status:confirmed');
      return { order: { ...order, current_status: 'confirmed' }, alreadyConfirmed: false };
    });
    s.fulfillmentPromiseService = { persistForOrder: jest.fn(async () => undefined) };
    s.createStatusHistoryEntry = jest.fn(async () => undefined);
    s.orderMarkReadyService = { scheduleAfterConfirm: jest.fn(async () => undefined) };
    return ctx;
  }

  it('writes the table before the status flip so the confirm push carries it', async () => {
    const { service, calls, sendOrderTablePush } = confirmService(
      baseOrder({ current_status: 'pending' })
    );
    await service.confirmOrder({ orderId: 'o1', table_label: 'Terrasse 2' });
    expect(calls).toEqual(['table:Terrasse 2', 'status:confirmed']);
    // Merged into the confirm notification, not a second push.
    expect(sendOrderTablePush).not.toHaveBeenCalled();
  });

  it('ignores an empty table', async () => {
    const { service, calls } = confirmService(baseOrder({ current_status: 'pending' }));
    await service.confirmOrder({ orderId: 'o1', table_label: '   ' });
    expect(calls).toEqual(['status:confirmed']);
  });

  it('rejects a table on a take-out order before confirming', async () => {
    const { service, calls } = confirmService(
      baseOrder({ current_status: 'pending', eat_in: false })
    );
    const err = await service
      .confirmOrder({ orderId: 'o1', table_label: 'T4' })
      .catch((e: any) => e);
    expect(errorCode(err)).toBe('TABLE_NOT_EAT_IN');
    expect(calls).toEqual([]);
  });

  it('restores the previous table when the status flip fails', async () => {
    const { service, calls } = confirmService(baseOrder({ current_status: 'pending' }));
    service.confirmPendingOrderStatus = jest.fn(async () => {
      throw new Error('boom');
    });
    await expect(
      service.confirmOrder({ orderId: 'o1', table_label: 'T4' })
    ).rejects.toThrow('boom');
    expect(calls).toEqual(['table:T4', 'table:null']);
  });
});

describe('table_id on assign and confirm', () => {
  const table5: TableRow = { id: T5, business_location_id: LOC, name: 'Table 5', archived_at: null };
  const atLoc = (over: AnyOrder = {}) => baseOrder({ business_location_id: LOC, ...over });

  it('assign with table_id copies the table name into table_label', async () => {
    const { service, calls, sendOrderTablePush } = createService(atLoc(), [table5]);
    const res = await service.assignOrderTable('o1', 'ignored', undefined, T5.toUpperCase());
    expect(res).toMatchObject({ table_label: 'Table 5', table_id: T5, changed: true });
    expect(calls).toEqual([`table:Table 5#${T5}`]);
    expect(sendOrderTablePush).toHaveBeenCalledWith(expect.objectContaining({ table: 'Table 5' }));
  });

  it('rejects a table of another location', async () => {
    const { service, executeMutation } = createService(atLoc(), [
      { ...table5, business_location_id: OTHER_LOC },
    ]);
    const err = await service.assignOrderTable('o1', null, undefined, T5).catch((e: any) => e);
    expect(errorCode(err)).toBe('TABLE_NOT_AT_LOCATION');
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('rejects an archived or unknown table', async () => {
    const archived = createService(atLoc(), [{ ...table5, archived_at: '2026-12-01T00:00:00Z' }]);
    expect(
      errorCode(await archived.service.assignOrderTable('o1', null, undefined, T5).catch((e: any) => e))
    ).toBe('TABLE_NOT_AT_LOCATION');
    const unknown = createService(atLoc(), []);
    expect(
      errorCode(await unknown.service.assignOrderTable('o1', null, undefined, T5).catch((e: any) => e))
    ).toBe('TABLE_NOT_AT_LOCATION');
  });

  it('rejects a table_id that is not a uuid', async () => {
    const { service } = createService(atLoc(), [table5]);
    const err = await service.assignOrderTable('o1', null, undefined, 'T5').catch((e: any) => e);
    expect(errorCode(err)).toBe('TABLE_ID_INVALID');
  });

  it('links free text to the matching table (any case) so busy marks stay right', async () => {
    const { service, calls } = createService(atLoc(), [table5]);
    const res = await service.assignOrderTable('o1', ' table 5 ');
    expect(res).toMatchObject({ table_label: 'table 5', table_id: T5 });
    expect(calls).toEqual([`table:table 5#${T5}`]);
  });

  it('free text with no matching table clears table_id', async () => {
    const { service, calls } = createService(
      atLoc({ table_label: 'Table 5', table_id: T5 }),
      [table5]
    );
    const res = await service.assignOrderTable('o1', 'Bar 2');
    expect(res).toMatchObject({ table_label: 'Bar 2', table_id: null });
    expect(calls).toEqual(['table:Bar 2']);
  });

  it('treats LIKE wildcards in free text literally', async () => {
    const { service, executeQuery } = createService(atLoc(), [table5]);
    const res = await service.assignOrderTable('o1', 'Table_5%');
    expect(res.table_id).toBeNull();
    expect(executeQuery).toHaveBeenCalledWith(expect.any(String), {
      locationId: LOC,
      name: 'Table\\_5\\%',
    });
  });

  it('linking the same label to its table writes but sends no push', async () => {
    const { service, calls, sendOrderTablePush } = createService(
      atLoc({ table_label: 'Table 5', table_id: null }),
      [table5]
    );
    const res = await service.assignOrderTable('o1', null, undefined, T5);
    expect(res.changed).toBe(false);
    expect(calls).toEqual([`table:Table 5#${T5}`]);
    expect(sendOrderTablePush).not.toHaveBeenCalled();
  });

  it('confirm with table_id writes the table name before the status flip', async () => {
    const ctx = createService(atLoc({ current_status: 'pending' }), [table5]);
    const s = ctx.service;
    s.orderAcceptanceService = {
      assertConfirmableAcceptance: jest.fn(),
      markAccepted: jest.fn(async () => undefined),
    };
    s.assertMerchantConfirmPhoneReady = jest.fn(async () => undefined);
    s.resolveOrderDeliveryTimezone = jest.fn(async () => 'Africa/Douala');
    s.cookedFoodPickupFlow = {
      isCookedFoodAsapReadyInCohort: () => false,
      isPayAfterMerchantConfirm: () => false,
    };
    s.confirmPendingOrderStatus = jest.fn(async () => {
      ctx.calls.push('status:confirmed');
      return { order: { current_status: 'confirmed' }, alreadyConfirmed: false };
    });
    s.fulfillmentPromiseService = { persistForOrder: jest.fn(async () => undefined) };
    s.createStatusHistoryEntry = jest.fn(async () => undefined);
    s.orderMarkReadyService = { scheduleAfterConfirm: jest.fn(async () => undefined) };
    await s.confirmOrder({ orderId: 'o1', table_id: T5, table_label: 'old text' });
    expect(ctx.calls).toEqual([`table:Table 5#${T5}`, 'status:confirmed']);

    const bad = createService(atLoc({ current_status: 'pending' }), [
      { ...table5, business_location_id: OTHER_LOC },
    ]);
    Object.assign(bad.service, {
      orderAcceptanceService: s.orderAcceptanceService,
      assertMerchantConfirmPhoneReady: s.assertMerchantConfirmPhoneReady,
      resolveOrderDeliveryTimezone: s.resolveOrderDeliveryTimezone,
      cookedFoodPickupFlow: s.cookedFoodPickupFlow,
      confirmPendingOrderStatus: jest.fn(),
    });
    const err = await bad.service.confirmOrder({ orderId: 'o1', table_id: T5 }).catch((e: any) => e);
    expect(errorCode(err)).toBe('TABLE_NOT_AT_LOCATION');
    expect(bad.service.confirmPendingOrderStatus).not.toHaveBeenCalled();
  });
});
