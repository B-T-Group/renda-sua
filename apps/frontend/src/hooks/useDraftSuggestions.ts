import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deriveDraftSuggestionItems,
  type DerivedDraftSuggestions,
  type DraftReadyCleanedPhoto,
  type DraftSuggestionsView,
} from '../utils/draftSuggestions';
import { hasPendingPhotoQuality } from '../utils/photoQuality';
import { useAiImageCleanup } from './useAiImageCleanup';
import { useItems } from './useItems';

export const PHOTO_QUALITY_RECHECK_DELAY_MS = 4000;

export interface UseDraftSuggestionsOptions {
  itemId: string | undefined;
  businessId?: string;
  onAppliedField?: (field: 'title' | 'description', value: string) => void;
  onAcceptedCleanedPhoto?: (photo: DraftReadyCleanedPhoto) => void;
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
 * Fetches pre-publish AI suggestions and ready cleaned photos once for a draft
 * item on the Check & Publish step.
 */
export function useDraftSuggestions({
  itemId,
  businessId,
  onAppliedField,
  onAcceptedCleanedPhoto,
}: UseDraftSuggestionsOptions): UseDraftSuggestionsResult {
  const {
    getDraftSuggestions,
    applyDraftSuggestion,
    dismissDraftSuggestion,
  } = useItems(businessId, { skipInitialItemsFetch: true });
  const { requestCleanup, acceptResult, rejectResult } = useAiImageCleanup();

  const [view, setView] = useState<DraftSuggestionsView | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchedItemIdRef = useRef<string | null>(null);
  const recheckedItemIdRef = useRef<string | null>(null);
  const onAppliedFieldRef = useRef(onAppliedField);
  onAppliedFieldRef.current = onAppliedField;
  const onAcceptedCleanedPhotoRef = useRef(onAcceptedCleanedPhoto);
  onAcceptedCleanedPhotoRef.current = onAcceptedCleanedPhoto;

  const refresh = useCallback(async () => {
    if (!itemId) return;
    setLoading(true);
    setError(null);
    try {
      const next = await getDraftSuggestions(itemId);
      if (next) {
        setView(next);
      }
    } catch {
      // Non-fatal: keep the Publish step usable if draft suggestions fail to load.
    } finally {
      setLoading(false);
    }
  }, [getDraftSuggestions, itemId]);

  useEffect(() => {
    if (!itemId) {
      fetchedItemIdRef.current = null;
      recheckedItemIdRef.current = null;
      setView(null);
      setError(null);
      return;
    }
    if (fetchedItemIdRef.current === itemId) return;
    fetchedItemIdRef.current = itemId;
    void refresh();
  }, [itemId, refresh]);

  useEffect(() => {
    if (!itemId || !hasPendingPhotoQuality(view)) return;
    if (recheckedItemIdRef.current === itemId) return;
    const timer = setTimeout(() => {
      // Mark as done only when it runs, so a view change before then reschedules it.
      recheckedItemIdRef.current = itemId;
      void refresh();
    }, PHOTO_QUALITY_RECHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [itemId, refresh, view]);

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
        const next = await applyDraftSuggestion(itemId, field);
        if (!next) {
          throw new Error('Could not apply suggestion');
        }
        setView(next);
        const appliedValue =
          next.suggestionDecisions?.[field]?.value?.trim() || proposed;
        if (appliedValue) {
          onAppliedFieldRef.current?.(field, appliedValue);
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Could not apply suggestion');
      } finally {
        setBusyKey(null);
      }
    },
    [applyDraftSuggestion, busyKey, itemId, view]
  );

  const dismissSuggestion = useCallback(
    async (field: 'title' | 'description' | 'image', imageId?: string) => {
      if (!itemId || busyKey) return;
      const key =
        field === 'image' ? `dismiss:image:${imageId ?? ''}` : `dismiss:${field}`;
      setBusyKey(key);
      setError(null);
      try {
        const next = await dismissDraftSuggestion(itemId, {
          field,
          ...(imageId ? { imageId } : {}),
        });
        if (!next) {
          throw new Error('Could not dismiss suggestion');
        }
        setView(next);
      } catch (e: unknown) {
        setError(
          e instanceof Error ? e.message : 'Could not dismiss suggestion'
        );
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, dismissDraftSuggestion, itemId]
  );

  const startCleanup = useCallback(
    async (imageId: string) => {
      if (!itemId || busyKey) return;
      setBusyKey(`cleanup:${imageId}`);
      setError(null);
      try {
        const res = await requestCleanup(itemId, [imageId]);
        if (res?.success === false) {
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
    [busyKey, itemId, refresh, requestCleanup]
  );

  const acceptCleanedPhoto = useCallback(
    async (photo: DraftReadyCleanedPhoto) => {
      if (!itemId || busyKey) return;
      setBusyKey(`accept:${photo.resultId}`);
      setError(null);
      try {
        const res = await acceptResult(photo.resultId);
        if (res?.success === false) {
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
    [acceptResult, busyKey, itemId, refresh]
  );

  const rejectCleanedPhoto = useCallback(
    async (photo: DraftReadyCleanedPhoto) => {
      if (!itemId || busyKey) return;
      setBusyKey(`reject:${photo.resultId}`);
      setError(null);
      try {
        const res = await rejectResult(photo.resultId);
        if (res?.success === false) {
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
    [busyKey, itemId, refresh, rejectResult]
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
