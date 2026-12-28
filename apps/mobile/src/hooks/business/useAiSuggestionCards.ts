import { useCallback, useEffect, useRef, useState } from 'react';
import { businessApi } from '../../services/businessApi';
import {
  acceptBusinessItemAiProposal,
  fetchBusinessItemAiProposal,
} from '../../services/adminItemsApi';
import type { BusinessItemAiProposalPayload } from '../../types/adminItems';
import type { ReviewQueueEntry } from '../../types/reviewQueue';
import {
  AI_SUGGESTION_CARDS_LIMIT,
  IGNORE_EDITS,
  restoreAt,
  runOptimistic,
  suggestionEntries,
  type AcceptEdits,
} from '../../utils/aiReview/aiReviewCards';

export type SuggestionDetail =
  | { state: 'loading' }
  | { state: 'ready'; payload: BusinessItemAiProposalPayload }
  | { state: 'error' };

type Options = {
  /**
   * Items with a pending AI proposal, from the dashboard's actions-needed
   * response. Nothing is requested while it is 0, and a change refreshes the list.
   */
  pendingCount: number;
  /** Called once the last loaded card is done, so the to-do counts catch up. */
  onEmptied?: () => void;
};

const itemKey = (e: ReviewQueueEntry) => e.item_id;

/**
 * AI listing suggestions for the business dashboard: one small review-queue
 * page when the dashboard says suggestions are waiting, then each item's
 * suggestion only when its card is on screen. Accept and Ignore remove the
 * card at once and put it back if the request fails.
 */
export function useAiSuggestionCards({ pendingCount, onEmptied }: Options) {
  const [entries, setEntries] = useState<ReviewQueueEntry[]>([]);
  const [loaded, setLoaded] = useState(pendingCount <= 0);
  const [failed, setFailed] = useState(false);
  const [details, setDetails] = useState<Record<string, SuggestionDetail>>({});
  const inFlight = useRef<Set<string>>(new Set());
  const detailsRef = useRef(details);
  detailsRef.current = details;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const onEmptiedRef = useRef(onEmptied);
  onEmptiedRef.current = onEmptied;

  useEffect(() => {
    if (pendingCount <= 0) {
      setEntries([]);
      setFailed(false);
      setLoaded(true);
      return undefined;
    }
    let cancelled = false;
    void businessApi.aiImageCleanup
      .reviewQueue({ limit: AI_SUGGESTION_CARDS_LIMIT })
      .then((res) => {
        if (cancelled) return;
        if (!res.data) throw new Error('No data');
        setFailed(false);
        const next = suggestionEntries(res.data.items);
        setEntries(next);
        // Drop details for items that are no longer waiting.
        setDetails((prev) => {
          const keep: Record<string, SuggestionDetail> = {};
          for (const e of next) if (prev[e.item_id]) keep[e.item_id] = prev[e.item_id];
          return keep;
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [pendingCount]);

  /** Load one item's suggestion (the card on screen); deduped and cached. */
  const ensureDetail = useCallback((itemId: string, force = false) => {
    if (inFlight.current.has(itemId)) return;
    const cur = detailsRef.current[itemId];
    if (!force && cur && cur.state !== 'error') return;
    inFlight.current.add(itemId);
    setDetails((prev) => ({ ...prev, [itemId]: { state: 'loading' } }));
    void fetchBusinessItemAiProposal(itemId)
      .then((payload) => {
        const pending =
          (payload.item?.moderation_status === 'proposal_pending' ||
            payload.item?.moderation_status === 'approved') &&
          !!payload.proposal;
        if (!pending) {
          // Already decided elsewhere (web, inbox): the card leaves quietly.
          setEntries((prev) => prev.filter((e) => e.item_id !== itemId));
          return;
        }
        setDetails((prev) => ({ ...prev, [itemId]: { state: 'ready', payload } }));
      })
      .catch(() => setDetails((prev) => ({ ...prev, [itemId]: { state: 'error' } })))
      .finally(() => inFlight.current.delete(itemId));
  }, []);

  const decide = useCallback(
    (itemId: string, edits: AcceptEdits, onError: (e: unknown, entry: ReviewQueueEntry) => void) => {
      const list = entriesRef.current;
      const position = list.findIndex((e) => e.item_id === itemId);
      const entry = list[position];
      if (!entry) return Promise.resolve(false);
      return runOptimistic({
        hide: () => setEntries((prev) => prev.filter((e) => e.item_id !== itemId)),
        request: () => acceptBusinessItemAiProposal(itemId, edits),
        restore: () => setEntries((prev) => restoreAt(prev, entry, position, itemKey)),
        onError: (e) => onError(e, entry),
        onSuccess: () => {
          if (entriesRef.current.length === 0) onEmptiedRef.current?.();
        },
      });
    },
    []
  );

  const accept = useCallback(
    (itemId: string, edits: AcceptEdits, onError: (e: unknown, entry: ReviewQueueEntry) => void) =>
      decide(itemId, edits, onError),
    [decide]
  );
  const ignore = useCallback(
    (itemId: string, onError: (e: unknown, entry: ReviewQueueEntry) => void) =>
      decide(itemId, IGNORE_EDITS, onError),
    [decide]
  );

  return { entries, loaded, failed, details, ensureDetail, accept, ignore };
}
