import { useCallback, useEffect, useRef, useState } from 'react';
import { loadBonusHistory } from '../services/referralBonusApi';
import { referralsApi } from '../services/referralsApi';
import type { ReferredBusinessFollowUp } from '../types/referredBusiness';
import { appendHistory, type BonusHistory } from '../utils/referralBonus';

/** Loaded only when the My referrals screen opens. */
export function useMyReferrals() {
  const [history, setHistory] = useState<BonusHistory | null>(null);
  const [list, setList] = useState<ReferredBusinessFollowUp[]>([]);
  const [failed, setFailed] = useState(false);
  const [listFailed, setListFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    setFailed(false);
    setMoreFailed(false);
    setLoadingMore(false);
    const [h, l] = await Promise.allSettled([loadBonusHistory(), referralsApi.listReferredBusinesses()]);
    if (ticket !== latest.current) return;
    if (h.status === 'fulfilled' && h.value) setHistory(h.value);
    else setFailed(true);
    const ok = l.status === 'fulfilled' && !!l.value?.success;
    if (ok && l.status === 'fulfilled') setList(l.value.businesses ?? []);
    setListFailed(!ok);
  }, []);

  useEffect(() => {
    void load();
    return () => {
      latest.current++;
    };
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (!history || history.nextOffset == null || loadingMore) return;
    const ticket = latest.current;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const next = await loadBonusHistory(history.nextOffset);
      if (ticket === latest.current) setHistory((prev) => (prev ? appendHistory(prev, next) : prev));
    } catch {
      if (ticket === latest.current) setMoreFailed(true);
    } finally {
      if (ticket === latest.current) setLoadingMore(false);
    }
  }, [history, loadingMore]);

  return { history, list, failed, listFailed, refreshing, loadingMore, moreFailed, refresh, retry: load, loadMore };
}
