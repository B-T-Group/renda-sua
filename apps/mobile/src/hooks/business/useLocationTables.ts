import { useCallback, useEffect, useState } from 'react';
import { locationTablesService } from '../../services/locationTablesService';
import type { LocationTable } from '../../types/locationTables';
import { createLocationTablesCache } from '../../utils/locationTablesCache';

/** One cache for the app session (cleared on sign-out by the process ending). */
export const locationTablesCache = createLocationTablesCache((id) =>
  locationTablesService.list(id)
);

/** Busy marks may be this old when a sheet reopens; older lists refresh. */
const MAX_AGE_MS = 30_000;

/**
 * A location's tables, loaded only while `enabled` (the sheet or screen is
 * open) and shared through the cache. Shows the cached list at once and
 * refreshes it in the background when it is stale.
 */
export function useLocationTables(locationId: string | null | undefined, enabled = true) {
  const id = locationId ?? null;
  const [tables, setTables] = useState<LocationTable[] | null>(() =>
    id ? locationTablesCache.get(id) : null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setTables(null);
      return;
    }
    setTables(locationTablesCache.get(id));
    return locationTablesCache.subscribe(id, () => setTables(locationTablesCache.get(id)));
  }, [id]);

  const refresh = useCallback(
    async (maxAgeMs = 0) => {
      if (!id) return;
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

  return { tables, loading, error, refresh };
}
