import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApiClient } from './useApiClient';
import { boostErrorMessage } from './useBusinessBoosts';
import type { AdminBoostQueueItem, AdminBoostQueueResponse } from '../utils/adminBoosts';

const BASE = '/admin/business-boosts';

/**
 * Ops boost queue. Loads the queue with one GET /admin/business-boosts/queue
 * and reloads it after each action. Nothing is fetched when `enabled` is false
 * (the admin lacks MANAGE_BUSINESSES).
 */
export function useAdminBoosts(enabled: boolean) {
  const api = useApiClient();
  const [items, setItems] = useState<AdminBoostQueueItem[]>([]);
  const [metaClient, setMetaClient] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await api.get<AdminBoostQueueResponse>(BASE + '/queue');
      if (mine !== seq.current) return;
      setItems(Array.isArray(res.data?.data) ? res.data.data : []);
      setMetaClient(res.data?.meta_client ?? null);
      setError(null);
    } catch (e) {
      if (mine !== seq.current) return;
      setError(boostErrorMessage(e, 'load'));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  const act = useCallback(
    async (id: string, action: 'approve' | 'reject' | 'activate' | 'pause', body?: Record<string, unknown>) => {
      setBusyId(id);
      try {
        await api.post(BASE + '/' + encodeURIComponent(id) + '/' + action, body ?? {});
        await load();
        return { ok: true as const };
      } catch (e) {
        return { ok: false as const, message: boostErrorMessage(e, 'action') };
      } finally {
        setBusyId(null);
      }
    },
    [api, load]
  );

  return useMemo(
    () => ({
      items,
      metaClient,
      loading,
      error,
      busyId,
      refresh: load,
      approve: (id: string, notes?: string) => act(id, 'approve', notes?.trim() ? { notes: notes.trim() } : {}),
      reject: (id: string, reason: string) => act(id, 'reject', { reason: reason.trim() }),
      activate: (id: string) => act(id, 'activate'),
      pause: (id: string) => act(id, 'pause'),
    }),
    [items, metaClient, loading, error, busyId, load, act]
  );
}
