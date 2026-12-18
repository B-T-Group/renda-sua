import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApiClient } from './useApiClient';
import { boostErrorMessage } from './useBusinessBoosts';
import type { AdminBoostQueueItem, AdminBoostQueueResponse } from '../utils/adminBoosts';

const BASE = '/admin/business-boosts';

/**
 * Ops boost queue. Loads the live queue (paid/in_review/submitted/in_meta_review/active/paused)
 * with one GET /admin/business-boosts/queue. Completed boosts are fetched on demand via
 * GET /admin/business-boosts/queue?status=completed only when the Completed tab is opened.
 * Nothing is fetched when `enabled` is false (the admin lacks MANAGE_BUSINESSES).
 */
export function useAdminBoosts(enabled: boolean) {
  const api = useApiClient();
  const [items, setItems] = useState<AdminBoostQueueItem[]>([]);
  const [completedItems, setCompletedItems] = useState<AdminBoostQueueItem[] | null>(null);
  const [completedLoading, setCompletedLoading] = useState(false);
  const [metaClient, setMetaClient] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const seq = useRef(0);
  const completedSeq = useRef(0);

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

  const loadCompleted = useCallback(async () => {
    const mine = ++completedSeq.current;
    setCompletedLoading(true);
    try {
      const res = await api.get<AdminBoostQueueResponse>(BASE + '/queue?status=completed');
      if (mine !== completedSeq.current) return;
      setCompletedItems(Array.isArray(res.data?.data) ? res.data.data : []);
      setError(null);
    } catch (e) {
      if (mine !== completedSeq.current) return;
      setError(boostErrorMessage(e, 'load'));
    } finally {
      if (mine === completedSeq.current) setCompletedLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  const act = useCallback(
    async (id: string, action: 'approve' | 'reject' | 'activate' | 'pause' | 'resume', body?: Record<string, unknown>) => {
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
      completedItems,
      completedLoading,
      metaClient,
      loading,
      error,
      busyId,
      refresh: load,
      loadCompleted,
      approve: (id: string, notes?: string) => act(id, 'approve', notes?.trim() ? { notes: notes.trim() } : {}),
      reject: (id: string, reason: string) => act(id, 'reject', { reason: reason.trim() }),
      activate: (id: string) => act(id, 'activate'),
      pause: (id: string) => act(id, 'pause'),
      resume: (id: string) => act(id, 'resume'),
    }),
    [items, completedItems, completedLoading, metaClient, loading, error, busyId, load, loadCompleted, act]
  );
}
