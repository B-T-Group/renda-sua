import { useCallback } from 'react';
import { useOptionalUserProfileContext } from '../contexts/UserProfileContext';
import {
  readAiImageCleanupPreference,
  shareAiImageCleanupPreferenceRequest,
  updateCachedAiImageCleanupPreference,
} from '../utils/aiImageCleanupPreferenceCache';
import {
  activeDelegationHeaderForUser,
  activePersonaHeaderForUser,
} from '../utils/activePersonaStorage';
import type { ReviewQueueResponse } from '../utils/reviewQueue';
import { useApiClient } from './useApiClient';

export type AiImageCleanupConfidenceTier = 'high' | 'medium' | 'low';

export interface AiImageCleanupResult {
  id: string;
  business_image_id: string | null;
  item_variant_image_id?: string | null;
  rental_item_image_id?: string | null;
  original_image_url: string;
  cleaned_image_url: string | null;
  status: string;
  error_message: string | null;
  retry_of_result_id?: string | null;
  confidence_score?: number | null;
  confidence_tier?: AiImageCleanupConfidenceTier | null;
  changes?: string[] | null;
  applied_at?: string | null;
  reverted_at?: string | null;
}

export interface AiImageCleanupJob {
  id: string;
  item_id: string;
  item_variant_id?: string | null;
  status: string;
  item?: { id: string; name: string } | null;
  item_variant?: { id: string; name: string } | null;
  results: AiImageCleanupResult[];
}

export interface AiImageCleanupPendingJob {
  id: string;
  item_id: string;
  item_variant_id?: string | null;
  status: string;
  item?: { id: string; name: string } | null;
  item_variant?: { id: string; name: string } | null;
  results?: Array<{
    id: string;
    status: string;
    kind?: string | null;
    rental_item_image_id?: string | null;
    original_image_url?: string | null;
    cleaned_image_url?: string | null;
    created_at?: string | null;
    completed_at?: string | null;
  }>;
}

export interface AiImageCleanupPendingData {
  jobs: AiImageCleanupPendingJob[];
  pendingResultCount: number;
  /** Paging info from the backend (pending is paged, 20 jobs by default). */
  totalJobs?: number;
  hasMore?: boolean;
}

export interface AiImageCleanupPendingParams {
  limit?: number;
  offset?: number;
}

export interface AiImageCleanupActivityData {
  results: AiImageCleanupResult[];
}

export interface AiImageCleanupPreference {
  auto_enhance_enabled: boolean;
  ai_tokens: number;
}

export function useAiImageCleanup() {
  const apiClient = useApiClient();
  const profileContext = useOptionalUserProfileContext();
  const profileUserId = profileContext?.profile?.id;
  const profileBusinessId = profileContext?.profile?.business?.id;

  const requestCleanup = useCallback(
    async (itemId: string, imageIds?: string[]) => {
      const res = await apiClient.post<{
        success: boolean;
        data?: { job: { id: string }; ai_tokens_remaining: number };
        error?: string;
      }>(`/business-items/items/${encodeURIComponent(itemId)}/ai-image-cleanup`, {
        imageIds,
      });
      return res.data;
    },
    [apiClient]
  );

  const getOpenForItem = useCallback(
    async (
      itemId: string
    ): Promise<{
      open: boolean;
      jobId: string | null;
      status: string | null;
      waiting_on_photo_review?: boolean;
    }> => {
      const res = await apiClient.get<{
        success: boolean;
        data?: {
          open: boolean;
          jobId: string | null;
          status: string | null;
          waiting_on_photo_review?: boolean;
        };
      }>(
        `/business-items/items/${encodeURIComponent(itemId)}/ai-image-cleanup/open`
      );
      return (
        res.data?.data ?? { open: false, jobId: null, status: null }
      );
    },
    [apiClient]
  );

  const requestVariantCleanup = useCallback(
    async (variantId: string, imageIds?: string[]) => {
      const res = await apiClient.post<{
        success: boolean;
        data?: { job: { id: string }; ai_tokens_remaining: number };
        error?: string;
      }>(`/item-variants/${encodeURIComponent(variantId)}/ai-image-cleanup`, {
        imageIds,
      });
      return res.data;
    },
    [apiClient]
  );

  const getPending = useCallback(
    async (
      params?: AiImageCleanupPendingParams
    ): Promise<AiImageCleanupPendingData> => {
    const query = params
      ? `?limit=${params.limit ?? 20}&offset=${params.offset ?? 0}`
      : '';
    const res = await apiClient.get<{
      success: boolean;
      data?: AiImageCleanupPendingData;
    }>(`/business-items/ai-image-cleanup/pending${query}`);
    return (
      res.data?.data ?? {
        jobs: [],
        pendingResultCount: 0,
      }
    );
    },
    [apiClient]
  );

  const getReviewQueue = useCallback(
    async (params?: AiImageCleanupPendingParams): Promise<ReviewQueueResponse | null> => {
      const res = await apiClient.get<{
        success: boolean;
        data?: ReviewQueueResponse;
      }>(
        `/business-items/review-queue?limit=${params?.limit ?? 20}&offset=${params?.offset ?? 0}`
      );
      return res.data?.data ?? null;
    },
    [apiClient]
  );

  const acceptMany = useCallback(
    async (
      resultIds: string[]
    ): Promise<{
      success: boolean;
      accepted: string[];
      failed: Array<{ id: string; error: string }>;
    }> => {
      const res = await apiClient.post<{
        success: boolean;
        accepted: string[];
        failed: Array<{ id: string; error: string }>;
      }>('/business-items/ai-image-cleanup/results/accept-many', { resultIds });
      return res.data;
    },
    [apiClient]
  );

  const getActivity = useCallback(async (): Promise<AiImageCleanupActivityData> => {
    const res = await apiClient.get<{
      success: boolean;
      data?: AiImageCleanupActivityData;
    }>('/business-items/ai-image-cleanup/activity');
    return res.data?.data ?? { results: [] };
  }, [apiClient]);

  /** Cache key: signed-in user + business (or active delegation), matching the request headers. */
  const preferenceCacheKey = [
    profileUserId ?? 'anonymous',
    profileBusinessId ?? '',
    profileUserId
      ? activeDelegationHeaderForUser(profileUserId) ??
        activePersonaHeaderForUser(profileUserId) ??
        ''
      : '',
  ].join('|');

  /**
   * Reads the AI cleanup preference. Served from the shared cache unless
   * `refresh` is set; concurrent callers share one in-flight request.
   */
  const getPreference = useCallback(
    async (
      options: { refresh?: boolean } = {}
    ): Promise<AiImageCleanupPreference> => {
      if (!options.refresh) {
        const cached = readAiImageCleanupPreference(preferenceCacheKey);
        if (cached) return cached;
      }
      return shareAiImageCleanupPreferenceRequest(preferenceCacheKey, async () => {
        const res = await apiClient.get<{
          success: boolean;
          data?: AiImageCleanupPreference;
        }>('/business-items/ai-image-cleanup/preference');
        return (
          res.data?.data ?? {
            auto_enhance_enabled: true,
            ai_tokens: 0,
          }
        );
      });
    },
    [apiClient, preferenceCacheKey]
  );

  const setPreference = useCallback(
    async (autoEnhanceEnabled: boolean) => {
      const res = await apiClient.patch<{
        success: boolean;
        data?: { auto_enhance_enabled: boolean };
      }>('/business-items/ai-image-cleanup/preference', {
        auto_enhance_enabled: autoEnhanceEnabled,
      });
      if (res.data?.success !== false) {
        // Keep the shared cache in sync with what was saved.
        updateCachedAiImageCleanupPreference(preferenceCacheKey, {
          auto_enhance_enabled:
            res.data?.data?.auto_enhance_enabled ?? autoEnhanceEnabled,
        });
      }
      return res.data;
    },
    [apiClient, preferenceCacheKey]
  );

  const getJob = useCallback(
    async (jobId: string): Promise<AiImageCleanupJob | null> => {
      const res = await apiClient.get<{
        success: boolean;
        data?: { job: AiImageCleanupJob };
      }>(`/business-items/ai-image-cleanup/jobs/${encodeURIComponent(jobId)}`);
      return res.data?.data?.job ?? null;
    },
    [apiClient]
  );

  const acceptResult = useCallback(
    async (resultId: string) => {
      const res = await apiClient.post(
        `/business-items/ai-image-cleanup/results/${encodeURIComponent(resultId)}/accept`,
        {}
      );
      return res.data;
    },
    [apiClient]
  );

  const rejectResult = useCallback(
    async (resultId: string) => {
      const res = await apiClient.post(
        `/business-items/ai-image-cleanup/results/${encodeURIComponent(resultId)}/reject`,
        {}
      );
      return res.data;
    },
    [apiClient]
  );

  const revertResult = useCallback(
    async (resultId: string) => {
      const res = await apiClient.post(
        `/business-items/ai-image-cleanup/results/${encodeURIComponent(resultId)}/revert`,
        {}
      );
      return res.data;
    },
    [apiClient]
  );

  const reapplyResult = useCallback(
    async (resultId: string) => {
      const res = await apiClient.post(
        `/business-items/ai-image-cleanup/results/${encodeURIComponent(resultId)}/reapply`,
        {}
      );
      return res.data;
    },
    [apiClient]
  );

  const retryResult = useCallback(
    async (resultId: string) => {
      const res = await apiClient.post<{
        success: boolean;
        data?: { ai_tokens_remaining: number };
      }>(
        `/business-items/ai-image-cleanup/results/${encodeURIComponent(resultId)}/retry`,
        {}
      );
      return res.data;
    },
    [apiClient]
  );

  const cancelJob = useCallback(
    async (jobId: string) => {
      const res = await apiClient.post(
        `/business-items/ai-image-cleanup/jobs/${encodeURIComponent(jobId)}/cancel`,
        {}
      );
      return res.data;
    },
    [apiClient]
  );

  return {
    requestCleanup,
    requestVariantCleanup,
    getOpenForItem,
    getPending,
    getReviewQueue,
    acceptMany,
    getActivity,
    getPreference,
    setPreference,
    getJob,
    acceptResult,
    rejectResult,
    revertResult,
    reapplyResult,
    retryResult,
    cancelJob,
  };
}
