import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { businessApi } from '../../services/businessApi';
import {
  deriveDraftSuggestionItems,
  type DerivedDraftSuggestions,
  type DraftReadyCleanedPhoto,
  type DraftSuggestionsView,
} from '../../utils/draftSuggestions';
import { hasPendingPhotoQuality } from '../../utils/photoQuality';

/** Delay before one follow-up fetch when server photo scoring is still pending. */
export const PHOTO_QUALITY_RECHECK_DELAY_MS = 4000;

export interface UseDraftSuggestionsOptions {
  itemId: string | undefined;
  enabled: boolean;
  onAppliedField?: (field: 'title' | 'description', value: string) => void;
  onAcceptedCleanedPhoto?: (photo: DraftReadyCleanedPhoto) => void;
  /** Changes when the draft's photos change, so the result is read again. */
  refreshKey?: string;
}

export interface UseDraftSuggestionsResult {
  view: DraftSuggestionsView | null;
  derived: DerivedDraftSuggestions;
  loading: boolean;
  busyKey: string | null;
  error: string | null;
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

/**
 * Loads pre-publish AI suggestions and ready cleaned photos once when the
 * merchant reaches the Check & Publish step for a draft item.
 */
export function useDraftSuggestions({
  itemId,
  enabled,
  onAppliedField,
  onAcceptedCleanedPhoto,
  refreshKey = '',
}: UseDraftSuggestionsOptions): UseDraftSuggestionsResult {
  const [view, setView] = useState<DraftSuggestionsView | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchedItemIdRef = useRef<string | null>(null);
  const recheckedKeyRef = useRef<string | null>(null);
  const onAppliedFieldRef = useRef(onAppliedField);
  onAppliedFieldRef.current = onAppliedField;
  const onAcceptedCleanedPhotoRef = useRef(onAcceptedCleanedPhoto);
  onAcceptedCleanedPhotoRef.current = onAcceptedCleanedPhoto;

  const refresh = useCallback(async () => {
    if (!itemId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await businessApi.catalog.getDraftSuggestions(itemId);
      if (res.success && res.data) {
        setView(res.data);
      }
    } catch {
      // Non-fatal: keep the Check & Publish screen usable even if suggestions fail to load.
    } finally {
      setLoading(false);
    }
  }, [itemId]);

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
    const key = `${itemId}|${refreshKey}`;
    if (fetchedItemIdRef.current === key) return;
    fetchedItemIdRef.current = key;
    void refresh();
  }, [enabled, itemId, refresh, refreshKey]);

  // If server photo scoring was still pending on the first read, re-read once after a short wait.
  useEffect(() => {
    if (!enabled || !itemId || !hasPendingPhotoQuality(view)) return;
    const key = `${itemId}|${refreshKey}`;
    if (recheckedKeyRef.current === key) return;
    recheckedKeyRef.current = key;
    const timer = setTimeout(() => {
      void refresh();
    }, PHOTO_QUALITY_RECHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [enabled, itemId, refresh, refreshKey, view]);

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
        setView(res.data);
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
    [busyKey, itemId, view]
  );

  const dismissSuggestion = useCallback(
    async (field: 'title' | 'description' | 'image', imageId?: string) => {
      if (!itemId || busyKey) return;
      const key =
        field === 'image' ? `dismiss:image:${imageId ?? ''}` : `dismiss:${field}`;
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
        setView(res.data);
      } catch (e: unknown) {
        setError(
          e instanceof Error ? e.message : 'Could not dismiss suggestion'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, itemId]
  );

  const startCleanup = useCallback(
    async (imageId: string) => {
      if (!itemId || busyKey) return;
      setBusyKey(`cleanup:${imageId}`);
      setError(null);
      try {
        const res = await businessApi.aiImageCleanup.request(itemId, {
          imageIds: [imageId],
        });
        if (!res.success) {
          throw new Error(res.error || 'Could not start photo cleanup');
        }
        await refresh();
      } catch (e: unknown) {
        setError(
          e instanceof Error ? e.message : 'Could not start photo cleanup'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, itemId, refresh]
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
        onAcceptedCleanedPhotoRef.current?.(photo);
        await refresh();
      } catch (e: unknown) {
        setError(
          e instanceof Error ? e.message : 'Could not apply cleaned photo'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, itemId, refresh]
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
        await refresh();
      } catch (e: unknown) {
        setError(
          e instanceof Error ? e.message : 'Could not keep original photo'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, itemId, refresh]
  );

  const derived = useMemo(() => deriveDraftSuggestionItems(view), [view]);

  return {
    view,
    derived,
    loading,
    busyKey,
    error,
    applyField,
    dismissSuggestion,
    startCleanup,
    acceptCleanedPhoto,
    rejectCleanedPhoto,
    refresh,
  };
}
