import { useCallback, useEffect, useState } from 'react';
import { agentApi } from '../services/agentApi';
import type { ReceivedRatingApi } from '../types/ratingsApi';

const PAGE_SIZE = 20;

/**
 * Paginated ratings received by the current user for a persona.
 */
export function useMyReceivedRatings(
  persona: 'agent' | 'client' | 'business' | null
) {
  const [ratings, setRatings] = useState<ReceivedRatingApi[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (offset: number, append: boolean) => {
      if (!persona) {
        setRatings([]);
        setHasMore(false);
        return;
      }
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await agentApi.ratings.getReceived(persona, PAGE_SIZE, offset);
        const next = res.success ? res.ratings ?? [] : [];
        setRatings((prev) => (append ? [...prev, ...next] : next));
        setHasMore(next.length >= PAGE_SIZE);
        if (!res.success) setError(res.message ?? 'Failed to load ratings');
      } catch {
        if (!append) setRatings([]);
        setError('Failed to load ratings');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [persona]
  );

  useEffect(() => {
    void loadPage(0, false);
  }, [loadPage]);

  const refresh = useCallback(() => loadPage(0, false), [loadPage]);
  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore) return;
    void loadPage(ratings.length, true);
  }, [hasMore, loadPage, loading, loadingMore, ratings.length]);

  return { ratings, loading, loadingMore, hasMore, error, refresh, loadMore };
}
