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
