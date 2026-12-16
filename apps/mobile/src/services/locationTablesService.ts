/**
 * Location tables REST calls (owner, or a delegate of the location through
 * the shared client's delegation header).
 */
import { api } from './apiClient';
import type {
  BulkTablesInput,
  LocationTable,
  LocationTableInput,
} from '../types/locationTables';

const base = (locationId: string) =>
  `/business-locations/${encodeURIComponent(locationId)}/tables`;

export const locationTablesService = {
  list: async (locationId: string): Promise<LocationTable[]> => {
    const res = await api.get<{ success: boolean; tables?: LocationTable[] }>(base(locationId));
    return res?.tables ?? [];
  },
  create: async (locationId: string, body: LocationTableInput): Promise<LocationTable> => {
    const res = await api.post<{ table: LocationTable }>(base(locationId), body);
    return res.table;
  },
  bulkCreate: async (
    locationId: string,
    body: BulkTablesInput
  ): Promise<{ tables: LocationTable[]; skipped: string[] }> => {
    const res = await api.post<{ tables?: LocationTable[]; skipped?: string[] }>(
      `${base(locationId)}/bulk`,
      body
    );
    return { tables: res?.tables ?? [], skipped: res?.skipped ?? [] };
  },
  update: async (
    locationId: string,
    tableId: string,
    body: LocationTableInput
  ): Promise<LocationTable> => {
    const res = await api.patch<{ table: LocationTable }>(
      `${base(locationId)}/${encodeURIComponent(tableId)}`,
      body
    );
    return res.table;
  },
  archive: async (locationId: string, tableId: string): Promise<void> => {
    await api.delete(`${base(locationId)}/${encodeURIComponent(tableId)}`);
  },
  reorder: async (locationId: string, tableIds: string[]): Promise<LocationTable[]> => {
    const res = await api.put<{ tables?: LocationTable[] }>(`${base(locationId)}/order`, {
      table_ids: tableIds,
    });
    return res?.tables ?? [];
  },
};
