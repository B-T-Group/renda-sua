import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { businessApi } from '../../services/businessApi';
import {
  deriveDraftSuggestionItems,
  isDraftCleanupRunning,
  type DerivedDraftSuggestions,
  type DraftReadyCleanedPhoto,
  type DraftSuggestionsView,
} from '../../utils/draftSuggestions';
import { hasPendingPhotoQuality } from '../../utils/photoQuality';

/** Delay before one follow-up fetch when server photo scoring is still pending. */
export const PHOTO_QUALITY_RECHECK_DELAY_MS = 4000;
export const CLEANUP_POLL_INTERVAL_MS = 3000;
export const CLEANUP_POLL_TIMEOUT_MS = 60000;

interface CleanupTracking {
  id: number;
  itemId: string;
  imageIds: string[];
  deadline: number;
  phase: 'starting' | 'running' | 'timeout' | 'done';
}

interface FocusNavigation {
  addListener: (event: 'focus' | 'blur', listener: () => void) => () => void;
  isFocused?: () => boolean;
}

export interface DraftCleanupState {
  imageIds: string[];
  timedOut: boolean;
  /** Local photo URIs already shown by the wizard, used when the server has no thumbnail. */
  photoUris: Record<string, string>;
}

export interface UseDraftSuggestionsOptions {
  itemId: string | undefined;
  enabled: boolean;
  onAppliedField?: (field: 'title' | 'description', value: string) => void;
  onAcceptedCleanedPhoto?: (photo: DraftReadyCleanedPhoto) => void;
  /** Changes when the draft's photos change, so the result is read again. */
  refreshKey?: string;
  /** Stops cleanup polling as soon as the hosting screen loses focus. */
  navigation?: FocusNavigation;
  /** Photos selected for cleanup before reaching Check & Publish (older or resumed drafts). */
  initialCleanupImageIds?: string[];
  photoUris?: Record<string, string>;
}

export interface UseDraftSuggestionsResult {
  view: DraftSuggestionsView | null;
  derived: DerivedDraftSuggestions;
  loading: boolean;
  busyKey: string | null;
  error: string | null;
  cleanup?: DraftCleanupState | null;
  photoUris?: Record<string, string>;
  applyField: (field: 'title' | 'description') => Promise<void>;
  dismissSuggestion: (
    field: 'title' | 'description' | 'image',
    imageId?: string
  ) => Promise<void>;
  startCleanup: (imageId: string) => Promise<void>;
  acceptCleanedPhoto: (photo: DraftReadyCleanedPhoto) => Promise<void>;
  rejectCleanedPhoto: (photo: DraftReadyCleanedPhoto) => Promise<void>;
  refresh: () => Promise<void>;
}

const NO_IDS: string[] = [];
const NO_URIS: Record<string, string> = {};

function appIsForeground(state: string | null | undefined): boolean {
  return state !== 'background' && state !== 'inactive';
}

function inferCleanupImages(
  view: DraftSuggestionsView,
  initialIds: string[]
): string[] {
  const ready = new Set(
    (view.readyCleanedPhotos ?? []).map((p) => p.itemImageId)
  );
  const initial = initialIds.filter((id) => !ready.has(id));
  if (initial.length) return initial;
  const suggested = (view.suggestions?.imageActions ?? [])
    .filter(
      (a) =>
        a?.action === 'cleanup' &&
        a.imageId &&
        !ready.has(a.imageId) &&
        !view.suggestionDecisions?.[`image:${a.imageId}`]
    )
    .map((a) => a.imageId);
  if (suggested.length === 1) return suggested;
  const photos = view.photoQuality ?? [];
  if (photos.length === 1 && !ready.has(photos[0].imageId)) {
    return [photos[0].imageId];
  }
  return [];
}

/**
 * Loads pre-publish AI suggestions and ready cleaned photos once when the
 * merchant reaches the Check & Publish step for a draft item. While a photo
 * cleanup is in flight, re-reads them for up to 60 seconds.
 */
export function useDraftSuggestions({
  itemId,
  enabled,
  onAppliedField,
  onAcceptedCleanedPhoto,
  refreshKey = '',
  navigation,
  initialCleanupImageIds = NO_IDS,
  photoUris = NO_URIS,
}: UseDraftSuggestionsOptions): UseDraftSuggestionsResult {
  const [view, setView] = useState<DraftSuggestionsView | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tracking, setTracking] = useState<CleanupTracking | null>(null);
  const [foreground, setForeground] = useState(() =>
    appIsForeground(AppState.currentState)
  );
  const [visibilityEpoch, setVisibilityEpoch] = useState(0);
  const [focused, setFocused] = useState(
    () => navigation?.isFocused?.() ?? true
  );

  const trackingRef = useRef<CleanupTracking | null>(null);
  const trackingIdRef = useRef(0);
  const mountedRef = useRef(true);
  const itemRef = useRef(itemId);
  itemRef.current = itemId;
  const foregroundRef = useRef(foreground);
  const focusedRef = useRef(focused);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const stopTimersRef = useRef<(() => void) | null>(null);
  const pausedRef = useRef(false);
  const initialIdsRef = useRef(initialCleanupImageIds);
  initialIdsRef.current = initialCleanupImageIds;
  const mutationVersionRef = useRef(0);
  const startingRef = useRef(false);
  const readsRef = useRef<{
    itemId: string;
    promise: Promise<void>;
    next?: Promise<void>;
  } | null>(null);

  const saveTracking = useCallback((next: CleanupTracking | null) => {
    trackingRef.current = next;
    if (mountedRef.current) setTracking(next);
  }, []);

  const reconcileCleanup = useCallback(
    (next: DraftSuggestionsView, forItem: string) => {
      const current =
        trackingRef.current?.itemId === forItem ? trackingRef.current : null;
      if (current?.phase === 'starting') return;
      if (!isDraftCleanupRunning(next)) {
        if (current) saveTracking(null);
        pausedRef.current = false;
        return;
      }
      if (current?.phase === 'done') return;
      const imageIds = current?.imageIds.length
        ? current.imageIds
        : inferCleanupImages(next, initialIdsRef.current);
      const ready = new Set(
        (next.readyCleanedPhotos ?? []).map((p) => p.itemImageId)
      );
      const allReady =
        imageIds.length > 0 && imageIds.every((id) => ready.has(id));
      if (!current) {
        saveTracking({
          id: ++trackingIdRef.current,
          itemId: forItem,
          imageIds,
          deadline: Date.now() + CLEANUP_POLL_TIMEOUT_MS,
          phase: allReady ? 'done' : 'running',
        });
      } else if (allReady) {
        saveTracking({ ...current, phase: 'done' });
      } else if (!current.imageIds.length && imageIds.length > 0) {
        saveTracking({ ...current, imageIds });
      }
    },
    [saveTracking]
  );

  const commitMutation = useCallback(
    (next: DraftSuggestionsView) => {
      mutationVersionRef.current += 1;
      setView(next);
      if (itemRef.current) reconcileCleanup(next, itemRef.current);
    },
    [reconcileCleanup]
  );

  const isVisible = useCallback(
    () =>
      mountedRef.current &&
      enabledRef.current &&
      foregroundRef.current &&
      focusedRef.current,
    []
  );

  const fetchedItemIdRef = useRef<string | null>(null);
  const recheckedKeyRef = useRef<string | null>(null);
  const onAppliedFieldRef = useRef(onAppliedField);
  onAppliedFieldRef.current = onAppliedField;
  const onAcceptedCleanedPhotoRef = useRef(onAcceptedCleanedPhoto);
  onAcceptedCleanedPhotoRef.current = onAcceptedCleanedPhoto;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTimersRef.current?.();
    };
  }, []);

  const previousItemRef = useRef(itemId);
  useEffect(() => {
    if (previousItemRef.current !== itemId) {
      previousItemRef.current = itemId;
      saveTracking(null);
      pausedRef.current = false;
    }
  }, [itemId, saveTracking]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const active = appIsForeground(state);
      foregroundRef.current = active;
      if (!active) {
        if (trackingRef.current?.phase === 'running') pausedRef.current = true;
        stopTimersRef.current?.();
      }
      setForeground(active);
      setVisibilityEpoch((n) => n + 1);
    });
    return () => sub?.remove();
  }, []);

  useEffect(() => {
    if (!navigation) return;
    const initial = navigation.isFocused?.() ?? true;
    focusedRef.current = initial;
    setFocused(initial);
    const unsubBlur = navigation.addListener('blur', () => {
      focusedRef.current = false;
      if (trackingRef.current?.phase === 'running') pausedRef.current = true;
      stopTimersRef.current?.();
      setFocused(false);
      setVisibilityEpoch((n) => n + 1);
    });
    const unsubFocus = navigation.addListener('focus', () => {
      focusedRef.current = true;
      setFocused(true);
      setVisibilityEpoch((n) => n + 1);
    });
    return () => {
      unsubBlur();
      unsubFocus();
    };
  }, [navigation]);

  // All draft-suggestions reads share one request at a time. A read requested
  // after a change waits for any earlier read and then fetches fresh data.
  const load = useCallback(
    (
      options: { silent?: boolean; fresh?: boolean; poll?: boolean } = {}
    ): Promise<void> => {
      if (!itemId || !mountedRef.current) return Promise.resolve();
      const active = readsRef.current;
      if (active) {
        if (active.itemId === itemId && !options.fresh) {
          return active.next ?? active.promise;
        }
        if (active.itemId === itemId && active.next) return active.next;
        const next = (active.next ?? active.promise).then(() => {
          if (!mountedRef.current || itemRef.current !== itemId) return;
          if (options.poll && !isVisible()) return;
          return load(options);
        });
        if (active.itemId === itemId) active.next = next;
        return next;
      }

      if (!options.silent) {
        setLoading(true);
        setError(null);
      }
      const version = mutationVersionRef.current;
      let stale = false;
      const entry = {
        itemId,
        promise: Promise.resolve(),
        next: undefined as Promise<void> | undefined,
      };
      readsRef.current = entry;
      entry.promise = (async () => {
        try {
          const res = await businessApi.catalog.getDraftSuggestions(itemId);
          if (mountedRef.current && itemRef.current === itemId) {
            if (res.success && res.data) {
              if (version !== mutationVersionRef.current) {
                stale = true;
              } else {
                setView(res.data);
                reconcileCleanup(res.data, itemId);
              }
            }
          }
        } catch {
          // Non-fatal: keep the Check & Publish screen usable even if suggestions fail to load.
        } finally {
          if (readsRef.current === entry) readsRef.current = null;
          if (mountedRef.current) setLoading(false);
        }
      })().then(() => {
        if (stale && !entry.next && mountedRef.current) {
          // A suggestion change replaced the view while this read was running.
          // Polling reads again on its own; other reads need fresh data.
          if (!options.poll && trackingRef.current?.phase !== 'running') {
            return load({ silent: true, fresh: true });
          }
        }
      });
      return entry.promise;
    },
    [isVisible, itemId, reconcileCleanup]
  );

  const refresh = useCallback(() => load(), [load]);
  const refreshFresh = useCallback(() => load({ fresh: true }), [load]);

  useEffect(() => {
    if (!enabled || !itemId) {
      if (!itemId) {
        fetchedItemIdRef.current = null;
        recheckedKeyRef.current = null;
        setView(null);
        setError(null);
      }
      return;
    }
    const key = itemId + '|' + refreshKey;
    if (fetchedItemIdRef.current === key) return;
    const changing = fetchedItemIdRef.current !== null;
    fetchedItemIdRef.current = key;
    void (changing ? refreshFresh() : refresh());
  }, [enabled, itemId, refresh, refreshFresh, refreshKey]);

  const cleanupPollId =
    tracking && tracking.itemId === itemId && tracking.phase === 'running'
      ? tracking.id
      : null;

  // If server photo scoring was still pending on the first read, re-read once
  // after a short wait. Cleanup polling already re-reads the same response.
  const photoQualityPending = hasPendingPhotoQuality(view);
  useEffect(() => {
    if (!enabled || !itemId || !photoQualityPending || cleanupPollId !== null)
      return;
    const key = itemId + '|' + refreshKey;
    if (recheckedKeyRef.current === key) return;
    const timer = setTimeout(() => {
      recheckedKeyRef.current = key;
      void load({ silent: true });
    }, PHOTO_QUALITY_RECHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [cleanupPollId, enabled, itemId, load, refreshKey, photoQualityPending]);

  useEffect(() => {
    if (cleanupPollId === null) return;
    const current = trackingRef.current;
    if (!current || current.id !== cleanupPollId) return;
    if (!enabled || !foreground || !focused || !isVisible()) {
      if (!isVisible()) pausedRef.current = true;
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
    const active = () =>
      !cancelled &&
      isVisible() &&
      trackingRef.current?.id === cleanupPollId &&
      trackingRef.current.phase === 'running';

    const stop = () => {
      if (timer) clearTimeout(timer);
      if (deadlineTimer) clearTimeout(deadlineTimer);
      timer = undefined;
      deadlineTimer = undefined;
    };
    const cancel = () => {
      cancelled = true;
      stop();
    };
    stopTimersRef.current = cancel;

    const expire = () => {
      const t = trackingRef.current;
      stop();
      if (t?.id === cleanupPollId && t.phase === 'running') {
        saveTracking({ ...t, phase: 'timeout' });
      }
    };

    const schedule = (delay: number) => {
      if (timer) clearTimeout(timer);
      if (!active()) return;
      timer = setTimeout(() => {
        timer = undefined;
        void tick();
      }, delay);
    };

    const tick = async () => {
      if (!active()) return;
      const t = trackingRef.current;
      if (!t) return;
      if (Date.now() >= t.deadline) {
        expire();
        return;
      }
      await load({ silent: true, poll: true });
      // Schedule only after the previous read settles: never overlap reads.
      if (active()) schedule(CLEANUP_POLL_INTERVAL_MS);
    };

    const resumed = pausedRef.current;
    pausedRef.current = false;
    const remaining = current.deadline - Date.now();
    if (remaining <= 0) {
      if (resumed) {
        // The seller came back after the window ended: read once to catch up.
        expire();
        void load({ silent: true, poll: true });
      } else {
        expire();
      }
    } else {
      deadlineTimer = setTimeout(expire, remaining);
      // Returning to the screen checks once right away; otherwise wait 3 s.
      schedule(resumed ? 0 : CLEANUP_POLL_INTERVAL_MS);
    }

    return () => {
      cancel();
      if (stopTimersRef.current === cancel) stopTimersRef.current = null;
    };
  }, [
    cleanupPollId,
    enabled,
    focused,
    foreground,
    isVisible,
    load,
    saveTracking,
    visibilityEpoch,
  ]);

  const applyField = useCallback(
    async (field: 'title' | 'description') => {
      if (!itemId || busyKey) return;
      const proposed =
        field === 'title'
          ? view?.suggestions?.proposedTitle?.trim()
          : view?.suggestions?.proposedDescription?.trim();
      setBusyKey(`apply:${field}`);
      setError(null);
      try {
        const res = await businessApi.catalog.applyDraftSuggestion(
          itemId,
          field
        );
        if (!res.success || !res.data) {
          throw new Error(res.error || 'Could not apply suggestion');
        }
        commitMutation(res.data);
        const appliedValue =
          res.data.suggestionDecisions?.[field]?.value?.trim() || proposed;
        if (appliedValue) {
          onAppliedFieldRef.current?.(field, appliedValue);
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Could not apply suggestion');
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, commitMutation, itemId, view]
  );

  const dismissSuggestion = useCallback(
    async (field: 'title' | 'description' | 'image', imageId?: string) => {
      if (!itemId || busyKey) return;
      const key =
        field === 'image'
          ? `dismiss:image:${imageId ?? ''}`
          : `dismiss:${field}`;
      setBusyKey(key);
      setError(null);
      try {
        const res = await businessApi.catalog.dismissDraftSuggestion(itemId, {
          field,
          ...(imageId ? { imageId } : {}),
        });
        if (!res.success || !res.data) {
          throw new Error(res.error || 'Could not dismiss suggestion');
        }
        commitMutation(res.data);
      } catch (e: unknown) {
        setError(
          e instanceof Error ? e.message : 'Could not dismiss suggestion'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, commitMutation, itemId]
  );

  const startCleanup = useCallback(
    async (imageId: string) => {
      if (!itemId || busyKey || startingRef.current) return;
      const existing = trackingRef.current;
      if (
        existing?.itemId === itemId &&
        (existing.phase === 'starting' ||
          existing.phase === 'running' ||
          existing.phase === 'timeout')
      ) {
        return;
      }
      startingRef.current = true;
      setBusyKey('cleanup:' + imageId);
      setError(null);
      pausedRef.current = false;
      saveTracking({
        id: ++trackingIdRef.current,
        itemId,
        imageIds: [imageId],
        deadline: Date.now() + CLEANUP_POLL_TIMEOUT_MS,
        phase: 'starting',
      });
      try {
        const res = await businessApi.aiImageCleanup.request(itemId, {
          imageIds: [imageId],
        });
        if (!res.success) {
          throw new Error(res.error || 'Could not start photo cleanup');
        }
        if (!mountedRef.current || itemRef.current !== itemId) return;
        const t = trackingRef.current;
        // Ignore any read that started before this cleanup was queued.
        mutationVersionRef.current += 1;
        if (t) {
          saveTracking({
            ...t,
            deadline: Date.now() + CLEANUP_POLL_TIMEOUT_MS,
            phase: 'running',
          });
        }
      } catch (err: unknown) {
        if (mountedRef.current && itemRef.current === itemId) {
          saveTracking(null);
          setError(
            err instanceof Error ? err.message : 'Could not start photo cleanup'
          );
        }
      } finally {
        startingRef.current = false;
        if (mountedRef.current) setBusyKey(null);
      }
    },
    [busyKey, itemId, saveTracking]
  );

  const acceptCleanedPhoto = useCallback(
    async (photo: DraftReadyCleanedPhoto) => {
      if (!itemId || busyKey) return;
      setBusyKey(`accept:${photo.resultId}`);
      setError(null);
      try {
        const res = await businessApi.aiImageCleanup.accept(photo.resultId);
        if (!res.success) {
          throw new Error('Could not apply cleaned photo');
        }
        mutationVersionRef.current += 1;
        onAcceptedCleanedPhotoRef.current?.(photo);
        await refreshFresh();
      } catch (e: unknown) {
        setError(
          e instanceof Error ? e.message : 'Could not apply cleaned photo'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, itemId, refreshFresh]
  );

  const rejectCleanedPhoto = useCallback(
    async (photo: DraftReadyCleanedPhoto) => {
      if (!itemId || busyKey) return;
      setBusyKey(`reject:${photo.resultId}`);
      setError(null);
      try {
        const res = await businessApi.aiImageCleanup.reject(photo.resultId);
        if (!res.success) {
          throw new Error('Could not keep original photo');
        }
        mutationVersionRef.current += 1;
        await refreshFresh();
      } catch (e: unknown) {
        setError(
          e instanceof Error ? e.message : 'Could not keep original photo'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, itemId, refreshFresh]
  );

  const derived = useMemo(() => deriveDraftSuggestionItems(view), [view]);
  const cleanup = useMemo<DraftCleanupState | null>(() => {
    if (!tracking || tracking.itemId !== itemId || tracking.phase === 'done') {
      return null;
    }
    return {
      imageIds: tracking.imageIds,
      timedOut: tracking.phase === 'timeout',
      photoUris,
    };
  }, [itemId, photoUris, tracking]);

  return {
    view,
    derived,
    loading,
    busyKey,
    error,
    cleanup,
    photoUris,
    applyField,
    dismissSuggestion,
    startCleanup,
    acceptCleanedPhoto,
    rejectCleanedPhoto,
    refresh,
  };
}
