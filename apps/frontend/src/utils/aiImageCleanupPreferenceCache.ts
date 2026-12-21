import type { AiImageCleanupPreference } from '../hooks/useAiImageCleanup';

/**
 * Shared cache for GET /business-items/ai-image-cleanup/preference.
 *
 * One entry per signed-in user + active business context (own business or an
 * active delegation), so a value never leaks across accounts or businesses.
 * Concurrent callers share one in-flight request. Cleared on logout.
 */

type Entry = { value: AiImageCleanupPreference; storedAt: number };

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<AiImageCleanupPreference>>();
/** Bumped on clear so a request started before logout cannot repopulate the cache. */
let generation = 0;

export function readAiImageCleanupPreference(
  key: string
): AiImageCleanupPreference | undefined {
  return cache.get(key)?.value;
}

export function writeAiImageCleanupPreference(
  key: string,
  value: AiImageCleanupPreference
): void {
  cache.set(key, { value, storedAt: Date.now() });
}

/** Merge a saved auto-enhance value into the cached preference, if cached. */
export function updateCachedAiImageCleanupPreference(
  key: string,
  patch: Partial<AiImageCleanupPreference>
): void {
  const hit = cache.get(key);
  if (!hit) return;
  cache.set(key, { value: { ...hit.value, ...patch }, storedAt: Date.now() });
}

/**
 * Run `factory` unless the same key already has a request in flight, in which
 * case the running promise is shared. Stores successful results in the cache.
 */
export function shareAiImageCleanupPreferenceRequest(
  key: string,
  factory: () => Promise<AiImageCleanupPreference>
): Promise<AiImageCleanupPreference> {
  const running = inflight.get(key);
  if (running) return running;
  const startedGeneration = generation;
  const request = factory()
    .then((value) => {
      if (startedGeneration === generation) {
        writeAiImageCleanupPreference(key, value);
      }
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === request) inflight.delete(key);
    });
  inflight.set(key, request);
  return request;
}

export function clearAiImageCleanupPreferenceCache(): void {
  generation += 1;
  cache.clear();
  inflight.clear();
}
