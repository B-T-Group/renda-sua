import { LocationTablesService } from './location-tables.service';
import { MAX_TABLES_PER_LOCATION } from './location-tables.util';

const actor = { userId: 'u1', locationId: 'L1', businessId: 'B1', via: 'owner' as const };

type Active = { id: string; name: string; sort_order: number };

function setup(active: Active[] = []) {
  const executeQuery = jest.fn(async (q: string, _vars?: unknown): Promise<any> => {
    if (q.includes('ActiveTableNames')) return { business_location_tables: active };
    return { business_location_tables: [], orders: [] };
  });
  const executeMutation = jest.fn(async (_q: string, vars: any) => ({
    insert_business_location_tables: {
      returning: (vars.objects ?? []).map((o: any, i: number) => ({
        id: `new-${i}`,
        archived_at: null,
        created_at: 'now',
        updated_at: 'now',
        ...o,
      })),
    },
  }));
  const service = new LocationTablesService({ executeQuery, executeMutation } as any);
  return { service, executeQuery, executeMutation };
}

function status(e: any) {
  return { code: e?.getResponse?.()?.error, http: e?.getStatus?.() };
}

describe('LocationTablesService.bulkCreate', () => {
  it('creates T1–T4 after the existing tables and skips names already used (any case)', async () => {
    const { service, executeMutation } = setup([
      { id: 'x', name: 't2', sort_order: 0 },
      { id: 'y', name: 'Bar', sort_order: 5 },
    ]);
    const res = await service.bulkCreate(actor as any, { prefix: 'T', from: 1, to: 4, seats: 2 });
    expect(res.skipped).toEqual(['T2']);
    expect(res.tables.map((t: { name: string }) => t.name)).toEqual(['T1', 'T3', 'T4']);
    const objects = executeMutation.mock.calls[0][1].objects;
    expect(objects.map((o: any) => o.sort_order)).toEqual([6, 7, 8]);
    expect(objects[0]).toMatchObject({ business_location_id: 'L1', seats: 2, created_by_user_id: 'u1' });
    expect(res.tables[0]).not.toHaveProperty('archived_at');
    expect(res.tables[0].active_orders).toEqual([]);
  });

  it('writes nothing when every name exists', async () => {
    const { service, executeMutation } = setup([{ id: 'x', name: 'T1', sort_order: 0 }]);
    const res = await service.bulkCreate(actor as any, { prefix: 'T', from: 1, to: 1 });
    expect(res).toEqual({ tables: [], skipped: ['T1'] });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('refuses to go over the per-location limit', async () => {
    const active = Array.from({ length: MAX_TABLES_PER_LOCATION - 2 }, (_, i) => ({
      id: `t${i}`,
      name: `Old ${i}`,
      sort_order: i,
    }));
    const { service, executeMutation } = setup(active);
    const err = await service
      .bulkCreate(actor as any, { prefix: 'T', from: 1, to: 3 })
      .catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_LIMIT_REACHED', http: 400 });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('validates the range before reading anything', async () => {
    const { service, executeQuery } = setup();
    const err = await service.bulkCreate(actor as any, { from: 5, to: 1 }).catch((e: any) => e);
    expect(status(err).code).toBe('TABLE_BULK_RANGE_INVALID');
    expect(executeQuery).not.toHaveBeenCalled();
  });

  it('maps a unique-index race to 409 TABLE_NAME_TAKEN', async () => {
    const { service, executeMutation } = setup();
    executeMutation.mockRejectedValueOnce(new Error('Uniqueness violation. duplicate key value'));
    const err = await service
      .bulkCreate(actor as any, { prefix: 'T', from: 1, to: 2 })
      .catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_NAME_TAKEN', http: 409 });
  });
});

describe('LocationTablesService.create', () => {
  it('rejects a duplicate name with 409', async () => {
    const { service } = setup([{ id: 'x', name: 'Table 5', sort_order: 0 }]);
    const err = await service.create(actor as any, { name: ' table  5 ' }).catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_NAME_TAKEN', http: 409 });
  });

  it('adds a table at the end', async () => {
    const { service, executeMutation } = setup([{ id: 'x', name: 'T1', sort_order: 3 }]);
    const res = await service.create(actor as any, { name: 'T2', zone: 'Inside', seats: 4 });
    expect(res.table).toMatchObject({ name: 'T2', zone: 'Inside', seats: 4, sort_order: 4 });
    expect(executeMutation).toHaveBeenCalledTimes(1);
  });
});

describe('LocationTablesService.list', () => {
  it('attaches open orders to their table', async () => {
    const { service, executeQuery } = setup();
    executeQuery.mockResolvedValueOnce({
      business_location_tables: [
        { id: 't1', business_location_id: 'L1', name: 'T1', zone: null, seats: null, sort_order: 0, archived_at: null, created_at: 'c', updated_at: 'u' },
        { id: 't2', business_location_id: 'L1', name: 'T2', zone: null, seats: null, sort_order: 1, archived_at: null, created_at: 'c', updated_at: 'u' },
      ],
      orders: [{ id: 'o1', order_number: 'ORD-1', current_status: 'preparing', table_id: 't2' }],
    } as any);
    const res = await service.list('L1');
    expect(res.tables[0].active_orders).toEqual([]);
    expect(res.tables[1].active_orders).toEqual([
      { id: 'o1', order_number: 'ORD-1', current_status: 'preparing' },
    ]);
    expect(executeQuery.mock.calls[0][1]).toEqual({
      locationId: 'L1',
      statuses: ['confirmed', 'preparing', 'ready_for_pickup'],
    });
  });
});

describe('LocationTablesService.reorder / archive / update', () => {
  it('rejects a reorder that misses a table', async () => {
    const { service, executeMutation } = setup([
      { id: 'a', name: 'A', sort_order: 0 },
      { id: 'b', name: 'B', sort_order: 1 },
    ]);
    const err = await service.reorder(actor as any, ['b']).catch((e: any) => e);
    expect(status(err).code).toBe('TABLE_REORDER_MISMATCH');
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('reorders scoped to the location and active tables', async () => {
    const { service, executeMutation } = setup([
      { id: 'a', name: 'A', sort_order: 0 },
      { id: 'b', name: 'B', sort_order: 1 },
    ]);
    await service.reorder(actor as any, ['b', 'a']);
    const updates = executeMutation.mock.calls[0][1].updates;
    expect(updates[0]).toEqual({
      where: { id: { _eq: 'b' }, business_location_id: { _eq: 'L1' }, archived_at: { _is_null: true } },
      _set: { sort_order: 0 },
    });
  });

  it('404s a table of another location', async () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
    const { service, executeQuery } = setup();
    executeQuery.mockResolvedValueOnce({
      business_location_tables_by_pk: { id, business_location_id: 'L2', name: 'T', archived_at: null },
    } as any);
    const err = await service.archive(actor as any, id).catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_NOT_FOUND', http: 404 });
  });

  it('404s a non-uuid table id without a query', async () => {
    const { service, executeQuery } = setup();
    const err = await service.update(actor as any, 'nope', { name: 'X' }).catch((e: any) => e);
    expect(status(err).code).toBe('TABLE_NOT_FOUND');
    expect(executeQuery).not.toHaveBeenCalled();
  });
});

function fill(count: number, nameAt: (i: number) => string): Active[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i}`,
    name: nameAt(i),
    sort_order: i,
  }));
}

describe('LocationTablesService capacity', () => {
  it('allows the 200th table and refuses the 201st', async () => {
    const almost = fill(MAX_TABLES_PER_LOCATION - 1, (i) => `Old ${i}`);
    const ok = setup(almost);
    const created = await ok.service.create(actor as any, { name: 'Last' });
    expect(created.table).toMatchObject({
      name: 'Last',
      sort_order: MAX_TABLES_PER_LOCATION - 1,
    });
    expect(ok.executeMutation).toHaveBeenCalledTimes(1);

    const full = setup([
      ...almost,
      { id: 'last', name: 'Last', sort_order: MAX_TABLES_PER_LOCATION - 1 },
    ]);
    const err = await full.service.create(actor as any, { name: 'One more' }).catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_LIMIT_REACHED', http: 400 });
    expect(full.executeMutation).not.toHaveBeenCalled();
  });

  it('does not count skipped names toward the cap', async () => {
    const active = fill(MAX_TABLES_PER_LOCATION - 1, (i) => (i === 0 ? 'T1' : `Old ${i}`));
    const { service, executeMutation } = setup(active);
    const res = await service.bulkCreate(actor as any, { prefix: 'T', from: 1, to: 2 });
    expect(res.skipped).toEqual(['T1']);
    expect(res.tables.map((t: { name: string }) => t.name)).toEqual(['T2']);
    expect(executeMutation).toHaveBeenCalledTimes(1);
  });

  it('refuses when the new names alone would pass the cap', async () => {
    const { service, executeMutation } = setup(
      fill(MAX_TABLES_PER_LOCATION - 1, (i) => `Old ${i}`)
    );
    const err = await service
      .bulkCreate(actor as any, { prefix: 'T', from: 1, to: 2 })
      .catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_LIMIT_REACHED', http: 400 });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('re-running a range on a full location skips every name and does not fail', async () => {
    const { service, executeMutation } = setup(
      fill(MAX_TABLES_PER_LOCATION, (i) => `T${i + 1}`)
    );
    const res = await service.bulkCreate(actor as any, { prefix: 'T', from: 1, to: 1 });
    expect(res).toEqual({ tables: [], skipped: ['T1'] });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('does not turn a database outage into a name conflict', async () => {
    const { service, executeMutation } = setup();
    executeMutation.mockRejectedValueOnce(new Error('timeout'));
    await expect(service.create(actor as any, { name: 'T9' })).rejects.toThrow('timeout');
  });

  it('maps a unique-constraint error that is not the Hasura phrase', async () => {
    const { service, executeMutation } = setup();
    executeMutation.mockRejectedValueOnce(
      new Error('unique constraint business_location_tables_active_name_key')
    );
    const err = await service.create(actor as any, { name: 'T9' }).catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_NAME_TAKEN', http: 409 });
  });
});

const TABLE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

function tableRow(over: Record<string, unknown> = {}) {
  return {
    id: TABLE_ID,
    business_location_id: 'L1',
    name: 'T1',
    zone: 'Inside',
    seats: 4,
    sort_order: 0,
    archived_at: null,
    created_at: 'c',
    updated_at: 'u',
    ...over,
  };
}

function setupTable(table: Record<string, unknown> | null, active: Active[] = []) {
  const executeQuery = jest.fn(async (q: string) => {
    if (q.includes('ActiveTableNames')) return { business_location_tables: active };
    if (q.includes('LocationTableById')) return { business_location_tables_by_pk: table };
    return { business_location_tables: [], orders: [] };
  });
  const executeMutation = jest.fn(async (_q: string, vars: any) => ({
    update_business_location_tables_by_pk: table ? { ...table, ...vars.set } : null,
  }));
  const service = new LocationTablesService({ executeQuery, executeMutation } as any);
  return { service, executeQuery, executeMutation };
}

describe('LocationTablesService.update / archive', () => {
  it('rejects a rename onto another table, in any case, and does not write', async () => {
    const { service, executeMutation } = setupTable(tableRow(), [
      { id: TABLE_ID, name: 'T1', sort_order: 0 },
      { id: 'other', name: 'Patio', sort_order: 1 },
    ]);
    const err = await service
      .update(actor as any, TABLE_ID, { name: '  patio ' })
      .catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_NAME_TAKEN', http: 409 });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('lets a table change only its own letter case', async () => {
    const { service, executeMutation } = setupTable(tableRow(), [
      { id: TABLE_ID, name: 'T1', sort_order: 0 },
    ]);
    const res = await service.update(actor as any, TABLE_ID, { name: 't1' });
    expect(res.table.name).toBe('t1');
    expect(executeMutation.mock.calls[0][1].set).toEqual({ name: 't1' });
  });

  it('returns the row and writes nothing when the patch is empty', async () => {
    const { service, executeMutation } = setupTable(tableRow());
    const res = await service.update(actor as any, TABLE_ID, {});
    expect(res.table).toMatchObject({ id: TABLE_ID, name: 'T1' });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('clears zone and seats without touching the name', async () => {
    const { service, executeMutation } = setupTable(tableRow());
    await service.update(actor as any, TABLE_ID, { zone: '  ', seats: null });
    expect(executeMutation.mock.calls[0][1].set).toEqual({ zone: null, seats: null });
  });

  it('404s an already archived table and does not write', async () => {
    const { service, executeMutation } = setupTable(
      tableRow({ archived_at: '2026-12-01T00:00:00.000Z' })
    );
    const err = await service.archive(actor as any, TABLE_ID).catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_NOT_FOUND', http: 404 });
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('archives by setting only archived_at', async () => {
    const { service, executeMutation } = setupTable(tableRow());
    const res = await service.archive(actor as any, TABLE_ID);
    const set = executeMutation.mock.calls[0][1].set;
    expect(Object.keys(set)).toEqual(['archived_at']);
    expect(Number.isNaN(Date.parse(set.archived_at))).toBe(false);
    expect(res.table.name).toBe('T1');
  });

  it('maps a duplicate-key race on update to 409', async () => {
    const { service, executeMutation } = setupTable(tableRow(), [
      { id: 'other', name: 'Patio', sort_order: 1 },
    ]);
    executeMutation.mockRejectedValueOnce(new Error('duplicate key'));
    const err = await service
      .update(actor as any, TABLE_ID, { name: 'Window' })
      .catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_NAME_TAKEN', http: 409 });
  });

  it('404s when the update matches no row', async () => {
    const { service, executeMutation } = setupTable(tableRow());
    executeMutation.mockResolvedValueOnce({ update_business_location_tables_by_pk: null });
    const err = await service
      .update(actor as any, TABLE_ID, { name: 'Window' })
      .catch((e: any) => e);
    expect(status(err)).toEqual({ code: 'TABLE_NOT_FOUND', http: 404 });
  });
});

describe('LocationTablesService.list payload edges', () => {
  it('drops orders whose table is not in the active list', async () => {
    const { service, executeQuery } = setup();
    executeQuery.mockResolvedValueOnce({
      business_location_tables: [
        tableRow({ id: 't1', name: 'T1' }),
        tableRow({ id: 't2', name: 'T2', sort_order: 1 }),
      ],
      orders: [
        { id: 'o1', order_number: 'ORD-1', current_status: 'confirmed', table_id: 't2' },
        { id: 'gone', order_number: 'ORD-X', current_status: 'ready_for_pickup', table_id: 'missing' },
      ],
    });
    const res = await service.list('L1');
    expect(res.tables[0].active_orders).toEqual([]);
    expect(res.tables[1].active_orders).toEqual([
      { id: 'o1', order_number: 'ORD-1', current_status: 'confirmed' },
    ]);
    const query = String(executeQuery.mock.calls[0][0]);
    expect(query).toContain('$statuses: [order_status!]!');
    expect(query).not.toContain('[String!]!');
  });

  it('treats a null tables or orders payload as empty', async () => {
    const { service, executeQuery } = setup();
    executeQuery.mockResolvedValueOnce({ business_location_tables: null, orders: null });
    await expect(service.list('L1')).resolves.toEqual({ tables: [] });
  });
});
