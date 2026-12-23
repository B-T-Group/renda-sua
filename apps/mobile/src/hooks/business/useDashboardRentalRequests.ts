import { useCallback, useEffect, useState } from 'react';
import { rentalsApi } from '../../services/rentalsApi';
import { shareInflight } from '../../utils/dashboardDataCache';
import { compareSoonestRequestStart } from '../../utils/rentals/dashboardRentalRequests';

type RequestPage = Awaited<ReturnType<typeof rentalsApi.getDashboardRequests>>;
type Mode = 'off' | 'badge' | 'cards';
type Snapshot = RequestPage & { owner: string; cards: boolean; updatedAt: number };
const FRESH_MS = 10_000;

function loadRequests(owner: string, cards: boolean) {
  // The paginated endpoint includes the aggregate total even on its smallest page.
  const limit = cards ? 100 : 1;
  return shareInflight(`home:requests:${owner}:${limit}`, async (): Promise<Snapshot> => {
    const page = await rentalsApi.getDashboardRequests({ limit });
    return {
      owner,
      cards,
      updatedAt: Date.now(),
      total: page.total,
      requests: cards ? [...page.requests].sort(compareSoonestRequestStart) : [],
      expiryNotices: cards ? page.expiryNotices : [],
    };
  });
}

export function useDashboardRentalRequests(mode: Mode, owner: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const data = snapshot?.owner === owner ? snapshot : null;
  const cards = mode === 'cards';
  const ready = !!data && (mode === 'badge' || data.cards);

  useEffect(() => {
    setFailed(false);
    if (mode === 'off' || (ready && Date.now() - data.updatedAt < FRESH_MS)) return;
    let active = true;
    void loadRequests(owner, cards).then(
      (page) => {
        if (active) setSnapshot(page);
      },
      () => {
        if (active && !ready) setFailed(true);
      }
    );
    return () => {
      active = false;
    };
  }, [mode, owner, cards, ready, data?.updatedAt]);

  const removeRequest = useCallback((id: string) => {
    setSnapshot((prev) => prev && ({
      ...prev,
      total: Math.max(0, prev.total - 1),
      requests: prev.requests.filter((row) => row.id !== id),
    }));
  }, []);
  const removeNotice = useCallback((id: string) => {
    setSnapshot((prev) => prev && ({
      ...prev,
      expiryNotices: prev.expiryNotices.filter((row) => row.id !== id),
    }));
  }, []);

  return {
    count: data?.total ?? null,
    loaded: ready || failed,
    failed,
    requests: data?.requests ?? [],
    notices: data?.expiryNotices ?? [],
    removeRequest,
    removeNotice,
  };
}
