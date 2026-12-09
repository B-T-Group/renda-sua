import { Injectable } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import type { LocationTablesActor } from './location-tables-access.service';
import {
  ACTIVE_TABLE_NAMES_QUERY,
  INSERT_TABLES_MUTATION,
  LIST_LOCATION_TABLES_QUERY,
  REORDER_TABLES_MUTATION,
  TABLE_BY_ID_QUERY,
  UPDATE_TABLE_MUTATION,
} from './location-tables.queries';
import {
  type BulkTablesInput,
  expandBulkTables,
  isUuid,
  locationTableError,
  MAX_TABLES_PER_LOCATION,
  type NewTable,
  normalizeTableName,
  normalizeTableSeats,
  normalizeTableZone,
  TABLE_IN_USE_STATUSES,
  tableNameKey,
  validateReorder,
} from './location-tables.util';

export type LocationTableRow = {
  id: string;
  business_location_id: string;
  name: string;
  zone: string | null;
  seats: number | null;
  sort_order: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LocationTableActiveOrder = {
  id: string;
  order_number: string;
  current_status: string;
};

export type LocationTableView = Omit<LocationTableRow, 'archived_at'> & {
  /** Open eat-in orders at this table (confirmed, preparing or ready). */
  active_orders: LocationTableActiveOrder[];
};

type ActiveName = { id: string; name: string; sort_order: number };

function isUniqueViolation(error: unknown): boolean {
  const message = String((error as { message?: string })?.message ?? error ?? '');
  return (
    message.includes('Uniqueness violation') ||
    message.includes('unique constraint') ||
    message.includes('duplicate key')
  );
}

/** A location's own tables for eat-in orders. Access is checked by the caller. */
@Injectable()
export class LocationTablesService {
  constructor(private readonly hasura: HasuraSystemService) {}

  async list(locationId: string): Promise<{ tables: LocationTableView[] }> {
    const res = await this.hasura.executeQuery<{
      business_location_tables: LocationTableRow[];
      orders: Array<LocationTableActiveOrder & { table_id: string }>;
    }>(LIST_LOCATION_TABLES_QUERY, {
      locationId,
      statuses: [...TABLE_IN_USE_STATUSES],
    });
    const byTable = new Map<string, LocationTableActiveOrder[]>();
    for (const o of res.orders ?? []) {
      const list = byTable.get(o.table_id) ?? [];
      list.push({ id: o.id, order_number: o.order_number, current_status: o.current_status });
      byTable.set(o.table_id, list);
    }
    return {
      tables: (res.business_location_tables ?? []).map((t) => toView(t, byTable.get(t.id) ?? [])),
    };
  }

  async create(
    actor: LocationTablesActor,
    body: { name?: unknown; zone?: unknown; seats?: unknown }
  ): Promise<{ table: LocationTableView }> {
    const row: NewTable = {
      name: normalizeTableName(body?.name),
      zone: normalizeTableZone(body?.zone),
      seats: normalizeTableSeats(body?.seats),
    };
    const active = await this.activeNames(actor.locationId);
    if (active.length + 1 > MAX_TABLES_PER_LOCATION) {
      throw locationTableError('TABLE_LIMIT_REACHED');
    }
    if (active.some((t) => tableNameKey(t.name) === tableNameKey(row.name))) {
      throw locationTableError('TABLE_NAME_TAKEN');
    }
    const [created] = await this.insert(actor, [row], nextSortOrder(active));
    return { table: toView(created, []) };
  }

  /**
   * prefix + from–to (e.g. "T", 1, 12 → T1…T12), all with the same zone and
   * seats. Names the location already uses are skipped and reported.
   */
  async bulkCreate(
    actor: LocationTablesActor,
    body: BulkTablesInput
  ): Promise<{ tables: LocationTableView[]; skipped: string[] }> {
    const rows = expandBulkTables(body ?? {});
    const active = await this.activeNames(actor.locationId);
    const taken = new Set(active.map((t) => tableNameKey(t.name)));
    const fresh = rows.filter((r) => !taken.has(tableNameKey(r.name)));
    const skipped = rows.filter((r) => taken.has(tableNameKey(r.name))).map((r) => r.name);
    if (active.length + fresh.length > MAX_TABLES_PER_LOCATION) {
      throw locationTableError('TABLE_LIMIT_REACHED');
    }
    if (!fresh.length) return { tables: [], skipped };
    const created = await this.insert(actor, fresh, nextSortOrder(active));
    return { tables: created.map((t) => toView(t, [])), skipped };
  }

  async update(
    actor: LocationTablesActor,
    tableId: string,
    body: { name?: unknown; zone?: unknown; seats?: unknown }
  ): Promise<{ table: LocationTableRow }> {
    const table = await this.requireActiveTable(actor.locationId, tableId);
    const set: Partial<Pick<LocationTableRow, 'name' | 'zone' | 'seats'>> = {};
    if (body && 'name' in body) set.name = normalizeTableName(body.name);
    if (body && 'zone' in body) set.zone = normalizeTableZone(body.zone);
    if (body && 'seats' in body) set.seats = normalizeTableSeats(body.seats);
    if (!Object.keys(set).length) return { table };
    if (set.name && tableNameKey(set.name) !== tableNameKey(table.name)) {
      const active = await this.activeNames(actor.locationId);
      if (active.some((t) => t.id !== tableId && tableNameKey(t.name) === tableNameKey(set.name as string))) {
        throw locationTableError('TABLE_NAME_TAKEN');
      }
    }
    const updated = await this.writeTable(tableId, set);
    return { table: updated };
  }

  /**
   * Soft archive. Orders already at this table keep their table_label (the
   * name the customer was given) and their table_id.
   */
  async archive(
    actor: LocationTablesActor,
    tableId: string
  ): Promise<{ table: LocationTableRow }> {
    await this.requireActiveTable(actor.locationId, tableId);
    const updated = await this.writeTable(tableId, { archived_at: new Date().toISOString() });
    return { table: updated };
  }

  /** Body: every active table id, in the new order. */
  async reorder(
    actor: LocationTablesActor,
    tableIds: unknown
  ): Promise<{ tables: LocationTableView[] }> {
    const active = await this.activeNames(actor.locationId);
    const ids = validateReorder(tableIds, active.map((t) => t.id));
    if (ids.length) {
      await this.hasura.executeMutation(REORDER_TABLES_MUTATION, {
        updates: ids.map((id, index) => ({
          where: {
            id: { _eq: id },
            business_location_id: { _eq: actor.locationId },
            archived_at: { _is_null: true },
          },
          _set: { sort_order: index },
        })),
      });
    }
    return this.list(actor.locationId);
  }

  private async activeNames(locationId: string): Promise<ActiveName[]> {
    const res = await this.hasura.executeQuery<{ business_location_tables: ActiveName[] }>(
      ACTIVE_TABLE_NAMES_QUERY,
      { locationId }
    );
    return res.business_location_tables ?? [];
  }

  private async requireActiveTable(locationId: string, tableId: string): Promise<LocationTableRow> {
    if (!isUuid(tableId)) throw locationTableError('TABLE_NOT_FOUND');
    const res = await this.hasura.executeQuery<{
      business_location_tables_by_pk: LocationTableRow | null;
    }>(TABLE_BY_ID_QUERY, { id: tableId });
    const table = res.business_location_tables_by_pk;
    if (!table || table.business_location_id !== locationId || table.archived_at) {
      throw locationTableError('TABLE_NOT_FOUND');
    }
    return table;
  }

  private async insert(
    actor: LocationTablesActor,
    rows: NewTable[],
    firstSortOrder: number
  ): Promise<LocationTableRow[]> {
    try {
      const res = await this.hasura.executeMutation<{
        insert_business_location_tables: { returning: LocationTableRow[] };
      }>(INSERT_TABLES_MUTATION, {
        objects: rows.map((r, i) => ({
          business_location_id: actor.locationId,
          name: r.name,
          zone: r.zone,
          seats: r.seats,
          sort_order: firstSortOrder + i,
          created_by_user_id: actor.userId,
        })),
      });
      return res.insert_business_location_tables?.returning ?? [];
    } catch (error) {
      // Two people adding the same name at once: the unique index wins.
      if (isUniqueViolation(error)) throw locationTableError('TABLE_NAME_TAKEN');
      throw error;
    }
  }

  private async writeTable(
    tableId: string,
    set: Record<string, unknown>
  ): Promise<LocationTableRow> {
    try {
      const res = await this.hasura.executeMutation<{
        update_business_location_tables_by_pk: LocationTableRow | null;
      }>(UPDATE_TABLE_MUTATION, { id: tableId, set });
      const row = res.update_business_location_tables_by_pk;
      if (!row) throw locationTableError('TABLE_NOT_FOUND');
      return row;
    } catch (error) {
      if (isUniqueViolation(error)) throw locationTableError('TABLE_NAME_TAKEN');
      throw error;
    }
  }
}

function nextSortOrder(active: ActiveName[]): number {
  return active.reduce((max, t) => Math.max(max, t.sort_order + 1), 0);
}

function toView(row: LocationTableRow, orders: LocationTableActiveOrder[]): LocationTableView {
  const { archived_at: _archived, ...rest } = row;
  return { ...rest, active_orders: orders };
}
