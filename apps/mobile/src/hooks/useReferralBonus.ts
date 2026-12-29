import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { loadActiveBonus, loadBonusDetail } from '../services/referralBonusApi';
import type { ActiveBonus, BonusDetail } from '../utils/referralBonus';

export function useActiveBonus(userId: string | null | undefined): ActiveBonus | null {
  const [found, setFound] = useState<{ userId: string; bonus: ActiveBonus | null } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!userId) return undefined;
      let live = true;
      void loadActiveBonus(userId).then((bonus) => {
        if (live) setFound({ userId, bonus });
      });
      return () => {
        live = false;
      };
    }, [userId])
  );
  const bonus = found && found.userId === userId ? found.bonus : null;
  return bonus && Date.parse(bonus.endsAt) > Date.now() ? bonus : null;
}

export function useBonusDetail(id: string) {
  const [detail, setDetail] = useState<BonusDetail | null>(null);
  const [error, setError] = useState<'missing' | 'failed' | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const res = await loadBonusDetail(id);
      if (ticket !== latest.current) return;
      setDetail(res);
      setError(null);
    } catch (e) {
      if (ticket !== latest.current) return;
      const missing = (e as { status?: number })?.status === 404;
      if (missing) setDetail(null);
      setError(missing ? 'missing' : 'failed');
    }
  }, [id]);

  // Also picks up a Mobile Money number added from this screen.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return { detail, error, refreshing, refresh, retry: load };
}

export function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
