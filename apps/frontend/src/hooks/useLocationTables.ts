import type { AxiosInstance } from 'axios';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  BulkTablesInput,
  LocationTable,
  LocationTableInput,
} from '../types/locationTables';
import { createLocationTablesCache } from '../utils/locationTablesCache';
import { useApiClient } from './useApiClient';

let client: AxiosInstance | null = null;

const base = (locationId: string) =>
  `/business-locations/${encodeURIComponent(locationId)}/tables`;

/** Backend TABLE_* code on an Error, like the orders hooks do. */
function wrap(err: unknown, fallback: string): Error & { code?: string } {
  const e = err as { response?: { data?: { error?: unknown; message?: string } }; message?: string };
  const raw = e?.response?.data?.error;
  const wrapped = new Error(e?.response?.data?.message || e?.message || fallback) as Error & {
    code?: string;
  };
  wrapped.code = typeof raw === 'string' && /^[A-Z][A-Z0-9_]+$/.test(raw) ? raw : undefined;
  return wrapped;
}

async function call<T>(fn: (c: AxiosInstance) => Promise<{ data: T }>, fallback: string): Promise<T> {
  if (!client) throw new Error('API client not available');
  try {
    return (await fn(client)).data;
  } catch (err) {
    throw wrap(err, fallback);
  }
}

/** One cache for the session: confirm modal, change-table dialog and settings share it. */
export const locationTablesCache = createLocationTablesCache(async (locationId) => {
  const data = await call<{ tables?: LocationTable[] }>(
    (c) => c.get(base(locationId)),
    'Failed to load tables'
  );
  return data?.tables ?? [];
});

export const locationTablesApi = {
  create: (locationId: string, body: LocationTableInput) =>
    call<{ table: LocationTable }>((c) => c.post(base(locationId), body), 'Failed to save').then(
      (d) => d.table
    ),
  bulkCreate: (locationId: string, body: BulkTablesInput) =>
    call<{ tables?: LocationTable[]; skipped?: string[] }>(
      (c) => c.post(`${base(locationId)}/bulk`, body),
      'Failed to save'
    ).then((d) => ({ tables: d.tables ?? [], skipped: d.skipped ?? [] })),
  update: (locationId: string, tableId: string, body: LocationTableInput) =>
    call<{ table: LocationTable }>(
      (c) => c.patch(`${base(locationId)}/${encodeURIComponent(tableId)}`, body),
      'Failed to save'
    ).then((d) => d.table),
  archive: (locationId: string, tableId: string) =>
    call<unknown>(
      (c) => c.delete(`${base(locationId)}/${encodeURIComponent(tableId)}`),
      'Failed to delete'
    ).then(() => undefined),
  reorder: (locationId: string, tableIds: string[]) =>
    call<{ tables?: LocationTable[] }>(
      (c) => c.put(`${base(locationId)}/order`, { table_ids: tableIds }),
      'Failed to save'
    ).then((d) => d.tables ?? []),
};

const MAX_AGE_MS = 30_000;

/**
 * A location's tables, loaded only while `enabled` (the modal or section is
 * open) and shared through the cache; stale lists refresh in the background.
 */
export function useLocationTables(locationId: string | null | undefined, enabled = true) {
  const apiClient = useApiClient();
  client = apiClient ?? client;
  const id = locationId ?? null;
  const [tables, setTables] = useState<LocationTable[] | null>(() =>
    id ? locationTablesCache.get(id) : null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setTables(null);
      return undefined;
    }
    setTables(locationTablesCache.get(id));
    return locationTablesCache.subscribe(id, () => setTables(locationTablesCache.get(id)));
  }, [id]);

  const refresh = useCallback(
    async (maxAgeMs = 0) => {
      if (!id || !client) return;
      setLoading(locationTablesCache.get(id) == null);
      setError(null);
      try {
        await locationTablesCache.load(id, maxAgeMs);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load tables');
      } finally {
        setLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    if (enabled && id) void refresh(MAX_AGE_MS);
  }, [enabled, id, refresh]);

  return useMemo(() => ({ tables, loading, error, refresh }), [tables, loading, error, refresh]);
}
