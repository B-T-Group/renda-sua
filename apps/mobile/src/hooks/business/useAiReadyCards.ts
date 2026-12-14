import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { businessApi } from '../../services/businessApi';
import { listMerchantReels, setMerchantReelActive } from '../../services/merchantReelsApi';
import {
  buildCleanupCards,
  buildReelCards,
  countNonCardPending,
  mergeAiReadyCards,
  type AiReadyCard,
} from '../../utils/aiReady/aiReadyCards';
import {
  dismissReelCard,
  readDismissedReelIds,
} from '../../utils/aiReady/aiReadyReelDismissStorage';

export type AiReadyOutcome = 'accepted' | 'rejected' | 'kept' | 'hidden';

/** How long the "done" confirmation stays before the card leaves. */
export const AI_READY_DONE_MS = 2200;

type Options = {
  enabled: boolean;
  reelsEnabled: boolean;
  /** Called after an accept / reject so the Needs you list can re-count. */
  onChanged?: () => void;
};

/**
 * Finished AI photo cleanups and freshly live AI reels for the business dashboard.
 * The dashboard refreshes this on focus and on pull-to-refresh (`refresh`).
 * Reuses the existing cleanup accept / reject and reel show / hide endpoints.
 */
export function useAiReadyCards({ enabled, reelsEnabled, onChanged }: Options) {
  const [cleanup, setCleanup] = useState<ReturnType<typeof buildCleanupCards>>([]);
  const [reels, setReels] = useState<ReturnType<typeof buildReelCards>>([]);
  const [nonCardPending, setNonCardPending] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, AiReadyOutcome>>({});
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    []
  );

  const refresh = useCallback(async () => {
    if (!enabled) {
      setCleanup([]);
      setReels([]);
      setNonCardPending(0);
      setLoaded(false);
      return;
    }
    const [pendingRes, reelList, dismissed] = await Promise.all([
      businessApi.aiImageCleanup.pending().catch(() => null),
      reelsEnabled ? listMerchantReels().catch(() => null) : Promise.resolve(null),
      readDismissedReelIds(),
    ]);
    // A failed request keeps what is on screen rather than flashing the cards away.
    if (pendingRes) {
      const jobs = pendingRes.data?.jobs ?? [];
      setCleanup(buildCleanupCards(jobs));
      setNonCardPending(countNonCardPending(jobs));
    }
    if (reelsEnabled) {
      if (reelList) setReels(buildReelCards(reelList, dismissed, Date.now()));
    } else {
      setReels([]);
    }
    setLoaded(true);
  }, [enabled, reelsEnabled]);

  const cards: AiReadyCard[] = useMemo(
    () => mergeAiReadyCards(cleanup, reels),
    [cleanup, reels]
  );

  const finish = useCallback((id: string, outcome: AiReadyOutcome) => {
    setDone((prev) => ({ ...prev, [id]: outcome }));
    const timer = setTimeout(() => {
      setCleanup((prev) => prev.filter((c) => c.id !== id));
      setReels((prev) => prev.filter((c) => c.id !== id));
      setDone((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, AI_READY_DONE_MS);
    timers.current.push(timer);
  }, []);

  const run = useCallback(
    async (id: string, outcome: AiReadyOutcome, action: () => Promise<unknown>) => {
      setBusyId(id);
      setFailedId(null);
      try {
        await action();
        finish(id, outcome);
        onChangedRef.current?.();
      } catch {
        setFailedId(id);
      } finally {
        setBusyId(null);
      }
    },
    [finish]
  );

  const acceptCleanup = useCallback(
    (resultId: string) =>
      run(resultId, 'accepted', () => businessApi.aiImageCleanup.accept(resultId)),
    [run]
  );
  const rejectCleanup = useCallback(
    (resultId: string) =>
      run(resultId, 'rejected', () => businessApi.aiImageCleanup.reject(resultId)),
    [run]
  );
  const keepReel = useCallback(
    (reelId: string) => run(reelId, 'kept', () => dismissReelCard(reelId)),
    [run]
  );
  const hideReel = useCallback(
    (reelId: string) =>
      run(reelId, 'hidden', async () => {
        await setMerchantReelActive(reelId, false);
        await dismissReelCard(reelId);
      }),
    [run]
  );
  /**
   * The dashboard's cleanup carousel accepted or rejected this photo itself
   * (optimistic, with its own rollback): drop it here so every screen agrees.
   * When the last one goes, the Needs you list re-counts once.
   */
  const cleanupRef = useRef(cleanup);
  cleanupRef.current = cleanup;
  const dropCleanup = useCallback((resultId: string) => {
    const prev = cleanupRef.current;
    const next = prev.filter((c) => c.id !== resultId);
    if (next.length === prev.length) return;
    cleanupRef.current = next;
    setCleanup(next);
    if (next.length === 0) onChangedRef.current?.();
  }, []);
  /** Opening the reel counts as seen. */
  const markReelSeen = useCallback((reelId: string) => {
    void dismissReelCard(reelId);
    setReels((prev) => prev.filter((c) => c.id !== reelId));
  }, []);

  return {
    cards,
    /** Cleaned photos waiting (shown as the Home cleanup carousel). */
    cleanupCards: cleanup,
    /** New AI reels (still shown on To-do). */
    reelCards: reels,
    loaded,
    busyId,
    failedId,
    done,
    /** True when the Needs you "photos ready" row is fully covered by the cards. */
    coversCleanupRow: loaded && cleanup.length > 0 && nonCardPending === 0,
    refresh,
    acceptCleanup,
    rejectCleanup,
    keepReel,
    hideReel,
    markReelSeen,
    dropCleanup,
  };
}
