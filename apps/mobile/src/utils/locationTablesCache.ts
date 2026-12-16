import type { LocationTable } from '../types/locationTables';

type Entry = { tables: LocationTable[]; fetchedAt: number };
type Listener = () => void;

/**
 * Per-location cache of tables, shared by the confirm sheet, the change-table
 * sheet and the Tables screen. Nothing loads until a screen asks; a second
 * screen reuses the list and only refreshes it when it is older than maxAgeMs
 * (busy marks change as orders move). One request per location at a time.
 */
export function createLocationTablesCache(
  fetcher: (locationId: string) => Promise<LocationTable[]>,
  now: () => number = () => Date.now()
) {
  const entries = new Map<string, Entry>();
  const inflight = new Map<string, Promise<LocationTable[]>>();
  const listeners = new Map<string, Set<Listener>>();

  const emit = (locationId: string) => {
    listeners.get(locationId)?.forEach((l) => l());
  };

  return {
    get(locationId: string): LocationTable[] | null {
      return entries.get(locationId)?.tables ?? null;
    },
    set(locationId: string, tables: LocationTable[]) {
      entries.set(locationId, { tables, fetchedAt: now() });
      emit(locationId);
    },
    /** Applies a change to the cached list (no request). */
    update(locationId: string, change: (tables: LocationTable[]) => LocationTable[]) {
      const current = entries.get(locationId);
      if (!current) return;
      entries.set(locationId, { tables: change(current.tables), fetchedAt: current.fetchedAt });
      emit(locationId);
    },
    isFresh(locationId: string, maxAgeMs: number): boolean {
      const entry = entries.get(locationId);
      return !!entry && now() - entry.fetchedAt < maxAgeMs;
    },
    async load(locationId: string, maxAgeMs = 0): Promise<LocationTable[]> {
      const entry = entries.get(locationId);
      if (entry && maxAgeMs > 0 && now() - entry.fetchedAt < maxAgeMs) return entry.tables;
      const pending = inflight.get(locationId);
      if (pending) return pending;
      const request = fetcher(locationId)
        .then((tables) => {
          entries.set(locationId, { tables, fetchedAt: now() });
          emit(locationId);
          return tables;
        })
        .finally(() => inflight.delete(locationId));
      inflight.set(locationId, request);
      return request;
    },
    subscribe(locationId: string, listener: Listener): () => void {
      const set = listeners.get(locationId) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(locationId, set);
      return () => set.delete(listener);
    },
    clear() {
      entries.clear();
      inflight.clear();
    },
  };
}

export type LocationTablesCache = ReturnType<typeof createLocationTablesCache>;
