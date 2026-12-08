import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildAiReadyCleanupCards,
  countNonCardPending,
  type AiReadyCleanupCard,
} from '../utils/aiReadyCleanup';
import { useAiImageCleanup } from './useAiImageCleanup';

export type AiReadyOutcome = 'accepted' | 'rejected';

/** How long the "done" confirmation stays before the card leaves. */
export const AI_READY_DONE_MS = 2200;

/**
 * Finished AI photo cleanups for the business dashboard.
 * Reuses the existing cleanup pending / accept / reject endpoints.
 */
export function useAiReadyCleanupCards(enabled: boolean) {
  const { getPending, acceptResult, rejectResult } = useAiImageCleanup();
  const [cards, setCards] = useState<AiReadyCleanupCard[]>([]);
  const [nonCardPending, setNonCardPending] = useState(0);
  const [firstNonCardJobId, setFirstNonCardJobId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, AiReadyOutcome>>({});
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    []
  );

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await getPending();
      const jobs = data.jobs ?? [];
      setCards(buildAiReadyCleanupCards(jobs));
      setNonCardPending(countNonCardPending(jobs));
      const withOther = jobs.find((job) =>
        (job.results ?? []).some((r) => !(r.status === 'ready' && r.cleaned_image_url))
      );
      setFirstNonCardJobId(withOther?.id ?? null);
    } catch {
      // Keep what is on screen; the dashboard stays usable without the cards.
    } finally {
      setLoaded(true);
    }
  }, [enabled, getPending]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const finish = useCallback(
    (id: string, outcome: AiReadyOutcome) => {
      setDone((prev) => ({ ...prev, [id]: outcome }));
      const timer = setTimeout(() => {
        setCards((prev) => prev.filter((c) => c.id !== id));
        setDone((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        void refresh();
      }, AI_READY_DONE_MS);
      timers.current.push(timer);
    },
    [refresh]
  );

  const run = useCallback(
    async (id: string, outcome: AiReadyOutcome, action: () => Promise<unknown>) => {
      setBusyId(id);
      setFailedId(null);
      try {
        await action();
        finish(id, outcome);
      } catch {
        setFailedId(id);
      } finally {
        setBusyId(null);
      }
    },
    [finish]
  );

  const accept = useCallback(
    (id: string) => run(id, 'accepted', () => acceptResult(id)),
    [run, acceptResult]
  );
  const reject = useCallback(
    (id: string) => run(id, 'rejected', () => rejectResult(id)),
    [run, rejectResult]
  );

  return {
    cards,
    /** True once the first pending-jobs request has settled. */
    loaded,
    nonCardPending,
    firstNonCardJobId,
    busyId,
    failedId,
    done,
    accept,
    reject,
    refresh,
  };
}
