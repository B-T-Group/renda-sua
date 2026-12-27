import { useEffect, useSyncExternalStore } from 'react';
import StorageService from '../services/storage/StorageService';
import { STORAGE_KEYS } from '../constants/storageKeys';

export type AgentActivationProgress = {
  started: boolean;
  /** Vehicle explicitly confirmed on this device, including "other". */
  confirmedVehicle: string | null;
  available: boolean;
  completed: boolean;
};

type Entry = { progress: AgentActivationProgress; settled: boolean };

const EMPTY: Entry = {
  progress: {
    started: false,
    confirmedVehicle: null,
    available: false,
    completed: false,
  },
  settled: false,
};
const entries = new Map<string, Entry>();
const loading = new Map<string, Promise<void>>();
const writes = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

const keyFor = (userId: string) => `${STORAGE_KEYS.agentActivation}:${userId}`;

function emit(userId: string, entry: Entry) {
  entries.set(userId, entry);
  listeners.forEach((listener) => listener());
}

function load(userId: string): Promise<void> {
  if (entries.get(userId)?.settled) return Promise.resolve();
  const existing = loading.get(userId);
  if (existing) return existing;
  const promise = (async () => {
    let progress: AgentActivationProgress;
    try {
      const stored = await StorageService.getObject<
        Partial<AgentActivationProgress>
      >(keyFor(userId));
      if (stored) {
        progress = {
          started: stored.started === true,
          confirmedVehicle:
            typeof stored.confirmedVehicle === 'string'
              ? stored.confirmedVehicle
              : null,
          available: stored.available === true,
          completed: stored.completed === true,
        };
      } else {
        const legacyAvailable = await StorageService.getString(
          STORAGE_KEYS.agentWentAvailable
        );
        progress = { ...EMPTY.progress, available: !!legacyAvailable };
      }
    } catch {
      progress = EMPTY.progress;
    }
    emit(userId, { progress, settled: true });
  })().finally(() => {
    loading.delete(userId);
  });
  loading.set(userId, promise);
  return promise;
}

export async function updateAgentActivationProgress(
  userId: string,
  patch: Partial<AgentActivationProgress>
): Promise<void> {
  await load(userId);
  const previous = writes.get(userId) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      const current = entries.get(userId)?.progress ?? EMPTY.progress;
      const progress = { ...current, ...patch };
      await StorageService.setObject(keyFor(userId), progress);
      emit(userId, { progress, settled: true });
    });
  writes.set(userId, next);
  try {
    await next;
  } finally {
    if (writes.get(userId) === next) writes.delete(userId);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAgentActivationProgress(userId: string | null): Entry {
  const entry = useSyncExternalStore(
    subscribe,
    () => (userId ? entries.get(userId) ?? EMPTY : EMPTY),
    () => EMPTY
  );
  useEffect(() => {
    if (userId) void load(userId);
  }, [userId]);
  return entry;
}

/** Test helper. */
export function resetAgentActivationProgressCache() {
  entries.clear();
  loading.clear();
  writes.clear();
  listeners.forEach((listener) => listener());
}
